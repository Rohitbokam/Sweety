# Sweety

A small glucose tracker with React, Express, and PostgreSQL. Use demo data only.

The GitHub Pages version is a sample-data preview. It does not run the server or save to a database.

## Setup

1. Install Node.js 22.12+ and PostgreSQL.
2. Create a PostgreSQL database named sweety.
3. Copy .env.example to .env and set DATABASE_URL to your local database connection string.
4. Run npm install (npm generates the lockfile), then npm run db:init.
5. Run npm run server and npm run dev in separate terminals. Open http://localhost:5173.

For sample readings, set DEMO_PASSWORD in .env and run npm run seed. Sign in as demo@example.test with the password you set.

## Tests

- npm test checks dates, validation, and report calculations.
- Set TEST_DATABASE_URL to a separate database, then run npm run test:integration.
- npm run build builds the frontend.

## Notes

Dates default to Asia/Kolkata. Reports show the selected day, month to date, and the complete previous month. The database allows one reading per slot, up to four per day. Each account sees only its own readings. With more time, I would add account recovery and more accessibility checks. AI assisted the implementation.
