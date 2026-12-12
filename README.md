# EventHub

EventHub is a full-stack event ticket booking app. Browse upcoming concerts, conferences, sports, and theatre; filter by event details; reserve seats; and manage bookings. Administrators can publish and maintain events.

## Features

- React single-page app styled with Tailwind CSS and responsive custom styling.
- TypeScript/Express REST API backed by persistent SQLite.
- Password hashing with bcrypt and JWT-based authentication.
- Admin-only event creation, editing, deletion, and seat management.
- Event-code uniqueness enforced by the database and returned as a clear API error.
- Search by event name, venue, category, date range, and ticket-price range.
- Transactional ticket booking and cancellation, with inventory updates protected against overbooking.
- Booking history records the ticket count, booking-time total, timestamp, and status.
- Sample events and a local administrator are created automatically when the API starts.

## Run locally

Prerequisites: Node.js 20 or newer and npm.

1. Start the API (PowerShell):

   ```powershell
   cd backend
   Copy-Item .env.example .env
   # Edit .env and set JWT_SECRET to a long, random value before using real accounts.
   npm install
   npm run dev
   ```

   The API listens at `http://localhost:5000`. SQLite creates `backend/data/events.db` on first launch. Demo events are seeded automatically. To seed them again in an empty database, run `npm run seed` from `backend`.

2. In a second terminal, start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open **http://localhost:5173**. Vite forwards `/api` requests to the backend on port 5000.

3. Sign up as a regular user, or use the local admin account to try event management:

   - Email: `admin@eventhub.com`
   - Password: `Admin@123`

   The login dialog also includes a **Use demo admin login** button that fills these credentials automatically.

   Change the admin credentials and JWT secret in `backend/.env` before sharing or deploying the app. `.env` and the SQLite database are ignored by Git.

## API

| Method | Route | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Create an account |
| `POST` | `/api/auth/login` | Public | Log in and receive a JWT |
| `GET` | `/api/events` | Public | List upcoming events |
| `GET` | `/api/events/search` | Public | Search using `query` (name or venue), `name`, `venue`, `category`, `dateFrom`, `dateTo`, `priceMin`, and `priceMax` |
| `POST` | `/api/events` | Admin | Create an event |
| `PUT` | `/api/events/:id` | Admin | Update an event |
| `DELETE` | `/api/events/:id` | Admin | Delete an event without booking history |
| `POST` | `/api/events/:id/book` | Signed in | Book `{ "tickets": 2 }` |
| `POST` | `/api/events/:id/add-seats` | Admin | Add `{ "seats": 50 }` |
| `GET` | `/api/bookings/me` | Signed in | List the signed-in user's bookings |
| `POST` | `/api/bookings/:id/cancel` | Booking owner | Cancel before the event starts |

Send protected requests with `Authorization: Bearer <token>`. API errors return a JSON body with an `error` message. Events with booking history cannot be deleted so that booking records remain available.

## Tests and build report

Backend tests use Vitest and Supertest with an isolated, in-memory SQLite database per test. The persistence layer itself uses SQLite; the in-memory database is only test isolation.

Latest local verification:

- `cd backend; npm test` — **10 tests passed**.
- `cd backend; npm run build` — **passed**.
- `cd frontend; npm run build` — **passed**.
- `npm audit --omit=dev` in both packages — **0 production dependency vulnerabilities**.

The API tests cover registration/login, authorization, duplicate event codes on create and update, seat additions, booking validation and inventory, name/category/venue/date/price search, cancellation ownership, duplicate cancellation, and past-event restrictions.

## Screenshots

| Event discovery | My tickets |
| --- | --- |
| ![Event discovery page](docs/screenshots/event-discovery.png) | ![My tickets page](docs/screenshots/my-tickets.png) |

## My AI Usage

I used **GitHub Copilot (Copilot SDK in VS Code)** during this assessment. I used it to help shape the API and SQLite data model, draft focused API integration tests before implementing the routes, build the React interface, and iterate on type-checking and test failures. I reviewed the generated code against the booking and cancellation rules and ran the test suite and production builds locally.

AI accelerated the initial implementation and helped surface edge cases such as duplicate event codes, preserving seat counts after invalid requests, and preventing cancellation after an event starts. The tests and manual run-through were important: they caught response-shape and typing issues that needed correction. I remain responsible for understanding and validating the code I submit.

The assessment prompt and this session's visible conversation are recorded in [`prompts/copilot-sdk-vscode.md`](prompts/copilot-sdk-vscode.md).
