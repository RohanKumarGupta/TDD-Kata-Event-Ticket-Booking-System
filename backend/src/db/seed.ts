import 'dotenv/config';
import { createDatabase, ensureAdmin, seedEvents } from './database';

const db = createDatabase(process.env.DB_PATH ?? './data/events.db');
ensureAdmin(
  db,
  process.env.ADMIN_EMAIL ?? 'admin@eventhub.com',
  process.env.ADMIN_PASSWORD ?? 'Admin@123',
  process.env.ADMIN_NAME ?? 'System Admin',
);
seedEvents(db);
db.close();
console.log('Admin account and sample events are ready.');
