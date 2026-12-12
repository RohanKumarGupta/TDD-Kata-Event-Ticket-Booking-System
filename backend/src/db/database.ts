import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function createDatabase(databasePath: string): Database.Database {
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  }
  const db = new Database(databasePath);
  db.pragma('foreign_keys = ON');
  if (databasePath !== ':memory:') db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ticket_price REAL NOT NULL CHECK (ticket_price >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      total_price REAL NOT NULL CHECK (total_price >= 0),
      booked_at TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled'))
    );

    CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
  `);

  return db;
}

export function ensureAdmin(
  db: Database.Database,
  email: string,
  password: string,
  name: string,
): void {
  const existing = db
    .prepare('SELECT id, name, role, password_hash FROM users WHERE email = ?')
    .get(email.toLowerCase()) as
    | { id: number; name: string; role: 'user' | 'admin'; password_hash: string }
    | undefined;
  if (existing) {
    if (existing.role !== 'admin') {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', existing.id);
    }
    if (!bcrypt.compareSync(password, existing.password_hash)) {
      db.prepare('UPDATE users SET password_hash = ?, name = ? WHERE id = ?').run(
        bcrypt.hashSync(password, 10),
        name,
        existing.id,
      );
    }
    return;
  }

  db.prepare(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
  ).run(name, email.toLowerCase(), bcrypt.hashSync(password, 10), 'admin');
}

export function seedEvents(db: Database.Database): void {
  const count = db.prepare('SELECT COUNT(*) AS count FROM events').get() as { count: number };
  if (count.count > 0) return;

  const events = [
    {
      code: 'NIGHT-001',
      name: 'Midnight in the Garden',
      venue: 'The Glasshouse, Brooklyn',
      category: 'concert',
      daysAhead: 12,
      price: 64,
      seats: 120,
    },
    {
      code: 'IDEAS-026',
      name: 'The Future Is a Feeling',
      venue: 'Marlow Convention Center',
      category: 'conference',
      daysAhead: 24,
      price: 110,
      seats: 84,
    },
    {
      code: 'COURT-009',
      name: 'City Finals: Home vs. Away',
      venue: 'Northside Arena',
      category: 'sports',
      daysAhead: 8,
      price: 38,
      seats: 210,
    },
    {
      code: 'STAGE-011',
      name: 'A Little More Human',
      venue: 'The Lantern Theatre',
      category: 'theatre',
      daysAhead: 31,
      price: 52,
      seats: 65,
    },
  ];

  const insert = db.prepare(`
    INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available)
    VALUES (@code, @name, @venue, @category, @startsAt, @price, @seats)
  `);
  const addSeedEvents = db.transaction(() => {
    for (const event of events) {
      const startsAt = new Date();
      startsAt.setDate(startsAt.getDate() + event.daysAhead);
      startsAt.setHours(19, 30, 0, 0);
      insert.run({
        ...event,
        startsAt: startsAt.toISOString(),
      });
    }
  });
  addSeedEvents();
}
