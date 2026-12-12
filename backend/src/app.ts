import bcrypt from 'bcryptjs';
import cors from 'cors';
import type Database from 'better-sqlite3';
import type { Request, Response } from 'express';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createDatabase, ensureAdmin, seedEvents } from './db/database';
import { authenticate, type AuthenticatedRequest, requireAdmin } from './middleware/auth';

export interface AppConfig {
  databasePath: string;
  jwtSecret: string;
  jwtExpiresIn?: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  seedDemoData?: boolean;
}

interface EventInput {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: number;
  seatsAvailable: number;
}

interface EventRecord extends EventInput {
  id: number;
  createdAt: string;
}

type ApiFailure = { error: string; status: 400 | 403 | 404 };
type BookingResult = ApiFailure | { booking: unknown };

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function sendError(res: Response, status: number, error: string): void {
  res.status(status).json({ error });
}

function toEventInput(body: Partial<EventInput>, partial: true): Partial<EventInput> | string;
function toEventInput(body: Partial<EventInput>, partial?: false): EventInput | string;
function toEventInput(
  body: Partial<EventInput>,
  partial = false,
): Partial<EventInput> | string {
  const fields: Array<keyof EventInput> = [
    'eventCode',
    'name',
    'venue',
    'category',
    'startsAt',
    'ticketPrice',
    'seatsAvailable',
  ];
  const result: Partial<EventInput> = {};

  for (const field of fields) {
    const value = body[field];
    if (value === undefined && partial) continue;
    if (typeof value !== 'string' && typeof value !== 'number') {
      return `A valid ${field} is required.`;
    }

    switch (field) {
      case 'eventCode':
      case 'name':
      case 'venue':
      case 'category':
        if (typeof value !== 'string' || value.trim().length === 0) {
          return `${field} cannot be empty.`;
        }
        result[field] = value.trim() as never;
        break;
      case 'startsAt':
        if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
          return 'A valid event date and time is required.';
        }
        result.startsAt = new Date(value).toISOString();
        break;
      case 'ticketPrice':
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
          return 'Ticket price must be a non-negative number.';
        }
        result.ticketPrice = value;
        break;
      case 'seatsAvailable':
        if (!Number.isInteger(value) || Number(value) < 0) {
          return 'Available seats must be a non-negative whole number.';
        }
        result.seatsAvailable = Number(value);
        break;
    }
  }

  return partial ? result : (result as EventInput);
}

function isUniqueConstraint(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed');
}

function getEvent(db: Database.Database, id: number) {
  return db
    .prepare(
      `SELECT id, event_code AS eventCode, name, venue, category, starts_at AS startsAt,
              ticket_price AS ticketPrice, seats_available AS seatsAvailable,
              created_at AS createdAt
       FROM events WHERE id = ?`,
    )
    .get(id) as EventRecord | undefined;
}

function getBooking(db: Database.Database, id: number) {
  return db
    .prepare(
      `SELECT id, user_id AS userId, event_id AS eventId, tickets,
              total_price AS totalPrice, booked_at AS bookedAt, status
       FROM bookings WHERE id = ?`,
    )
    .get(id);
}

export function createApp(config: AppConfig) {
  const db = createDatabase(config.databasePath);
  ensureAdmin(db, config.adminEmail, config.adminPassword, config.adminName);
  if (config.seedDemoData) seedEvents(db);
  const app = express();
  const auth = authenticate(config.jwtSecret);

  app.locals.db = db;
  app.locals.closeDatabase = () => db.close();
  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const { name, email, password } = req.body as Record<string, unknown>;
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      typeof email !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      sendError(res, 400, 'Enter a name, valid email, and password with at least 8 characters.');
      return;
    }

    try {
      const result = db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run(name.trim(), email.trim().toLowerCase(), bcrypt.hashSync(password, 10));
      const user = {
        id: Number(result.lastInsertRowid),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        role: 'user' as const,
      };
      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        config.jwtSecret,
        { expiresIn: config.jwtExpiresIn ?? '24h' } as jwt.SignOptions,
      );
      res.status(201).json({ token, user });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        sendError(res, 409, 'An account with this email already exists.');
        return;
      }
      throw error;
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body as Record<string, unknown>;
    if (typeof email !== 'string' || typeof password !== 'string') {
      sendError(res, 400, 'Email and password are required.');
      return;
    }

    const user = db
      .prepare('SELECT id, name, email, role, password_hash FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as
      | { id: number; name: string; email: string; role: 'user' | 'admin'; password_hash: string }
      | undefined;
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      sendError(res, 401, 'Email or password is incorrect.');
      return;
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn ?? '24h' } as jwt.SignOptions,
    );
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  });

  app.get('/api/events/search', (req: Request, res: Response) => {
    const clauses = ['starts_at >= ?'];
    const values: Array<string | number> = [new Date().toISOString()];
    const query = req.query.query;
    if (typeof query === 'string' && query.trim()) {
      clauses.push('(name LIKE ? OR venue LIKE ?)');
      values.push(`%${query.trim()}%`, `%${query.trim()}%`);
    }
    const filters: Array<[string, string, string]> = [
      ['name', 'name', 'LIKE'],
      ['venue', 'venue', 'LIKE'],
      ['category', 'category', '='],
    ];
    for (const [queryKey, column, operator] of filters) {
      const value = req.query[queryKey];
      if (typeof value === 'string' && value.trim()) {
        clauses.push(`${column} ${operator} ?`);
        values.push(operator === 'LIKE' ? `%${value.trim()}%` : value.trim().toLowerCase());
      }
    }

    const ranges: Array<[string, string, 'min' | 'max']> = [
      ['dateFrom', 'starts_at', 'min'],
      ['dateTo', 'starts_at', 'max'],
      ['priceMin', 'ticket_price', 'min'],
      ['priceMax', 'ticket_price', 'max'],
    ];
    for (const [queryKey, column, bound] of ranges) {
      const rawValue = req.query[queryKey];
      if (typeof rawValue !== 'string' || rawValue === '') continue;
      const numericColumn = column === 'ticket_price';
      const value = numericColumn ? Number(rawValue) : Date.parse(rawValue);
      if (!Number.isFinite(value)) {
        sendError(res, 400, `${queryKey} must be a valid ${numericColumn ? 'number' : 'date'}.`);
        return;
      }
      clauses.push(`${column} ${bound === 'min' ? '>=' : '<='} ?`);
      values.push(numericColumn ? value : new Date(value).toISOString());
    }

    const events = db
      .prepare(
        `SELECT id, event_code AS eventCode, name, venue, category, starts_at AS startsAt,
                ticket_price AS ticketPrice, seats_available AS seatsAvailable,
                created_at AS createdAt
         FROM events WHERE ${clauses.join(' AND ')} ORDER BY starts_at ASC`,
      )
      .all(...values);
    res.json(events);
  });

  app.get('/api/events', (_req: Request, res: Response) => {
    const events = db
      .prepare(
        `SELECT id, event_code AS eventCode, name, venue, category, starts_at AS startsAt,
                ticket_price AS ticketPrice, seats_available AS seatsAvailable,
                created_at AS createdAt
         FROM events WHERE starts_at >= ? ORDER BY starts_at ASC`,
      )
      .all(new Date().toISOString());
    res.json(events);
  });

  app.post('/api/events', auth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const event = toEventInput(req.body as Partial<EventInput>);
    if (typeof event === 'string') {
      sendError(res, 400, event);
      return;
    }
    try {
      const result = db
        .prepare(
          `INSERT INTO events
            (event_code, name, venue, category, starts_at, ticket_price, seats_available)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          event.eventCode,
          event.name,
          event.venue,
          event.category.toLowerCase(),
          event.startsAt,
          event.ticketPrice,
          event.seatsAvailable,
        );
      res.status(201).json(getEvent(db, Number(result.lastInsertRowid)));
    } catch (error) {
      if (isUniqueConstraint(error)) {
        sendError(res, 409, 'An event with this event code already exists.');
        return;
      }
      throw error;
    }
  });

  app.put('/api/events/:id', auth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = getEvent(db, id);
    if (!Number.isInteger(id) || !existing) {
      sendError(res, 404, 'Event not found.');
      return;
    }
    const update = toEventInput(req.body as Partial<EventInput>, true);
    if (typeof update === 'string') {
      sendError(res, 400, update);
      return;
    }
    if (Object.keys(update).length === 0) {
      sendError(res, 400, 'Provide at least one event field to update.');
      return;
    }

    const columns: Record<keyof EventInput, string> = {
      eventCode: 'event_code',
      name: 'name',
      venue: 'venue',
      category: 'category',
      startsAt: 'starts_at',
      ticketPrice: 'ticket_price',
      seatsAvailable: 'seats_available',
    };
    const entries = Object.entries(update) as Array<[keyof EventInput, string | number]>;
    try {
      db.prepare(
        `UPDATE events SET ${entries.map(([key]) => `${columns[key]} = ?`).join(', ')} WHERE id = ?`,
      ).run(
        ...entries.map(([key, value]) => (key === 'category' ? String(value).toLowerCase() : value)),
        id,
      );
      res.json(getEvent(db, id));
    } catch (error) {
      if (isUniqueConstraint(error)) {
        sendError(res, 409, 'An event with this event code already exists.');
        return;
      }
      throw error;
    }
  });

  app.delete(
    '/api/events/:id',
    auth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendError(res, 400, 'Invalid event ID.');
        return;
      }
      try {
        const result = db.prepare('DELETE FROM events WHERE id = ?').run(id);
        if (result.changes === 0) {
          sendError(res, 404, 'Event not found.');
          return;
        }
        res.status(204).end();
      } catch (error) {
        if (error instanceof Error && error.message.includes('FOREIGN KEY constraint failed')) {
          sendError(res, 409, 'Events with booking history cannot be deleted.');
          return;
        }
        throw error;
      }
    },
  );

  app.post(
    '/api/events/:id/add-seats',
    auth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const { seats } = req.body as { seats?: unknown };
      if (!Number.isInteger(id) || !isPositiveInteger(seats)) {
        sendError(res, 400, 'Seats must be a whole number of at least 1.');
        return;
      }
      const result = db
        .prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?')
        .run(seats, id);
      if (result.changes === 0) {
        sendError(res, 404, 'Event not found.');
        return;
      }
      res.json(getEvent(db, id));
    },
  );

  app.post(
    '/api/events/:id/book',
    auth,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      const { tickets } = req.body as { tickets?: unknown };
      if (!Number.isInteger(id)) {
        sendError(res, 400, 'Invalid event ID.');
        return;
      }
      if (!isPositiveInteger(tickets)) {
        sendError(res, 400, 'Ticket count must be a whole number of at least 1.');
        return;
      }

      const book = db.transaction((): BookingResult => {
        const event = getEvent(db, id);
        if (!event) return { error: 'Event not found.', status: 404 as const };
        if (Date.parse(event.startsAt) <= Date.now()) {
          return { error: 'This event has already started or passed.', status: 400 as const };
        }
        const inventory = db
          .prepare(
            'UPDATE events SET seats_available = seats_available - ? WHERE id = ? AND seats_available >= ?',
          )
          .run(tickets, id, tickets);
        if (inventory.changes === 0) {
          return { error: 'Not enough seats are available.', status: 400 as const };
        }
        const booking = db
          .prepare(
            'INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)',
          )
          .run(req.user!.id, id, tickets, event.ticketPrice * tickets);
        return {
          booking: getBooking(db, Number(booking.lastInsertRowid)),
        };
      });

      const result = book();
      if ('error' in result) {
        sendError(res, result.status, result.error);
        return;
      }
      res.status(201).json(result.booking);
    },
  );

  app.get('/api/bookings/me', auth, (req: AuthenticatedRequest, res: Response) => {
    const bookings = db
      .prepare(
        `SELECT b.id, b.user_id AS userId, b.event_id AS eventId, b.tickets,
                b.total_price AS totalPrice, b.booked_at AS bookedAt, b.status,
                e.event_code AS eventCode, e.name AS eventName, e.venue,
                e.category, e.starts_at AS startsAt, e.ticket_price AS ticketPrice
         FROM bookings b
         JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC, b.id DESC`,
      )
      .all(req.user!.id);
    res.json(bookings);
  });

  app.post(
    '/api/bookings/:id/cancel',
    auth,
    (req: AuthenticatedRequest, res: Response) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        sendError(res, 400, 'Invalid booking ID.');
        return;
      }

      const cancel = db.transaction((): BookingResult => {
        const booking = db
          .prepare(
            `SELECT b.*, e.starts_at FROM bookings b
             JOIN events e ON e.id = b.event_id WHERE b.id = ?`,
          )
          .get(id) as
          | { id: number; user_id: number; event_id: number; tickets: number; status: string; starts_at: string }
          | undefined;
        if (!booking) return { error: 'Booking not found.', status: 404 as const };
        if (booking.user_id !== req.user!.id) {
          return { error: 'You can only cancel your own bookings.', status: 403 as const };
        }
        if (booking.status !== 'confirmed') {
          return { error: 'This booking has already been cancelled.', status: 400 as const };
        }
        if (Date.parse(booking.starts_at) <= Date.now()) {
          return { error: 'Bookings cannot be cancelled after the event starts.', status: 400 as const };
        }
        db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
        db.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').run(
          booking.tickets,
          booking.event_id,
        );
        return {
          booking: getBooking(db, id),
        };
      });

      const result = cancel();
      if ('error' in result) {
        sendError(res, result.status, result.error);
        return;
      }
      res.json(result.booking);
    },
  );

  app.use((_req: Request, res: Response) => sendError(res, 404, 'Route not found.'));
  app.use((error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    console.error(error);
    sendError(res, 500, 'An unexpected server error occurred.');
  });

  return app;
}
