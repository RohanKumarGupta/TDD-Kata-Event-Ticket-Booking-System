import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import bcrypt from 'bcryptjs';
import { ensureAdmin } from '../src/db/database';

const config = {
  databasePath: ':memory:',
  jwtSecret: 'test-secret',
  adminEmail: 'admin@example.com',
  adminPassword: 'Admin@123',
  adminName: 'Test Admin',
};

describe('Event booking API', () => {
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let userToken: string;
  let eventId: number;

  const futureEvent = {
    eventCode: 'TEST-001',
    name: 'Test Concert',
    venue: 'The Grand Hall',
    category: 'concert',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    ticketPrice: 42.5,
    seatsAvailable: 5,
  };

  async function register(email: string) {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Test User', email, password: 'Password123!' });
    return response.body.token as string;
  }

  async function createEvent(token = adminToken, event = futureEvent) {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${token}`)
      .send(event);
    return response;
  }

  beforeEach(async () => {
    app = createApp(config);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword });
    adminToken = login.body.token;
    userToken = await register('user@example.com');
    const event = await createEvent();
    eventId = event.body.id;
  });

  afterEach(() => {
    app.locals.closeDatabase();
  });

  it('registers and logs in users, and rejects unauthenticated event creation', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'Password123!' });

    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));

    const unauthorized = await request(app).post('/api/events').send(futureEvent);
    expect(unauthorized.status).toBe(401);
  });

  it('resynchronizes demo admin credentials when an existing password hash is stale', async () => {
    app.locals.db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(
      bcrypt.hashSync('OutdatedPassword!', 10),
      config.adminEmail,
    );
    ensureAdmin(
      app.locals.db,
      config.adminEmail,
      config.adminPassword,
      config.adminName,
    );

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: config.adminEmail, password: config.adminPassword });
    expect(login.status).toBe(200);
  });

  it('allows only admins to create events and rejects duplicate event codes', async () => {
    const forbidden = await createEvent(userToken, {
      ...futureEvent,
      eventCode: 'USER-001',
    });
    expect(forbidden.status).toBe(403);

    const duplicate = await createEvent();
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/event code/i);
  });

  it('prevents duplicate event codes on update and lets admins add seats', async () => {
    const second = await createEvent(adminToken, {
      ...futureEvent,
      eventCode: 'TEST-002',
    });
    const duplicateUpdate = await request(app)
      .put(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ eventCode: 'TEST-002' });
    expect(duplicateUpdate.status).toBe(409);

    const added = await request(app)
      .post(`/api/events/${second.body.id}/add-seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ seats: 10 });
    expect(added.status).toBe(200);
    expect(added.body.seatsAvailable).toBe(15);
  });

  it('books tickets atomically and leaves inventory unchanged for invalid quantities', async () => {
    const invalid = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 6 });
    expect(invalid.status).toBe(400);

    const fractional = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1.5 });
    expect(fractional.status).toBe(400);

    const event = await request(app).get('/api/events');
    expect(event.body[0].seatsAvailable).toBe(5);

    const booked = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });
    expect(booked.status).toBe(201);
    expect(booked.body.totalPrice).toBe(85);

    const bookings = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(bookings.body).toHaveLength(1);
    expect(bookings.body[0].tickets).toBe(2);
  });

  it('prevents non-owners cancelling and restores seats exactly once on cancellation', async () => {
    const booking = await request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 2 });
    const otherToken = await register('other@example.com');

    const forbidden = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbidden.status).toBe(403);

    const cancelled = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');

    const duplicate = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(duplicate.status).toBe(400);

    const event = await request(app).get('/api/events');
    expect(event.body[0].seatsAvailable).toBe(5);
  });

  it('searches upcoming events by name and category', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ name: 'concert', category: 'concert' });

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].eventCode).toBe('TEST-001');
  });

  it('searches events by venue', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({ query: 'Grand Hall' });

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].eventCode).toBe('TEST-001');
  });

  it('filters search results by date and price range', async () => {
    const response = await request(app)
      .get('/api/events/search')
      .query({
        dateFrom: new Date(Date.now() + 60_000).toISOString(),
        dateTo: new Date(Date.now() + 2 * 86_400_000).toISOString(),
        priceMin: '40',
        priceMax: '45',
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].eventCode).toBe('TEST-001');
  });

  it('rejects booking events that have already started', async () => {
    const past = await createEvent(adminToken, {
      ...futureEvent,
      eventCode: 'PAST-001',
      startsAt: new Date(Date.now() - 60_000).toISOString(),
    });

    const booking = await request(app)
      .post(`/api/events/${past.body.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(booking.status).toBe(400);
    expect(booking.body.error).toMatch(/started|past/i);
  });

  it('does not allow cancellation once the event has started', async () => {
    const past = await createEvent(adminToken, {
      ...futureEvent,
      eventCode: 'PAST-002',
    });
    const booking = await request(app)
      .post(`/api/events/${past.body.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    const db = app.locals.db;
    db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(
      new Date(Date.now() - 60_000).toISOString(),
      past.body.id,
    );

    const cancelled = await request(app)
      .post(`/api/bookings/${booking.body.id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelled.status).toBe(400);
    expect(cancelled.body.error).toMatch(/after the event starts/i);
  });
});
