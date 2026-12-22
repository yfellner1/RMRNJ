# Reliable Tasks

Task tracking for Reliable Management & Rentals — a simple, phone-friendly
replacement for keeping track of to-dos over WhatsApp.

## What it does

- **Separate sign-ins** for each person (username + password). An administrator can add people and reset passwords.
- **Tasks** with an assignee, due date (defaults to the next business day), property, urgent flag, details, link, photos/files, reminders and comments.
- **Tagging**: tap a name under a comment (or type `@Name`) to tag someone; they get an alert.
- **Properties**: starts with the current property directory; add new ones from the Properties tab or right inside the task form.
- **Repeating tasks**: "Generate landlord statements" is created automatically every month, due on the 5th, with a button that opens the statements tool. More can be added under More → Repeating tasks.
- **Alerts**: in-app alerts plus optional push notifications for new tasks, tags, comments, completed tasks, reminders and a morning summary.
- **Installable**: add it to a phone's Home Screen and it opens like a regular app (instructions are under the More tab).

## Tech

Next.js (App Router) · Postgres · Tailwind CSS · Web Push. Files are stored in
Postgres (4 MB per file; large photos are shrunk on the phone before upload).
Database tables are created automatically on first run.

## Running it

1. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` and `AUTH_SECRET`.
2. `npm install`, then `npm run dev`.
3. Open the app. The first visit shows a one-time setup screen that creates the three sign-ins.

### Deploying on Vercel

Set these environment variables on the project:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (e.g. Neon) |
| `AUTH_SECRET` | Long random string that signs login sessions |
| `CRON_SECRET` | Random string; Vercel Cron uses it to call `/api/cron` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Push notifications (`npx web-push generate-vapid-keys`) |
| `SETUP_CODE` *(optional)* | Require a code on the first-time setup screen |

`vercel.json` schedules `/api/cron` every 15 minutes. It sends due reminders,
creates the monthly tasks 5 days before they are due, and sends the morning summary.
All dates use the America/New_York timezone.
