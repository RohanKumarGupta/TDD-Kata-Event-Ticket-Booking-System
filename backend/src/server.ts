import 'dotenv/config';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 5000);
const app = createApp({
  databasePath: process.env.DB_PATH ?? './data/events.db',
  jwtSecret: process.env.JWT_SECRET ?? 'development-only-secret-change-before-deploying',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '24h',
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@eventhub.com',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'Admin@123',
  adminName: process.env.ADMIN_NAME ?? 'System Admin',
  seedDemoData: true,
});

app.listen(port, () => {
  console.log(`EventHub API listening at http://localhost:${port}`);
});
