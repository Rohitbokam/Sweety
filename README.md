# Sweety

A small glucose tracker with React, Express, and PostgreSQL. Use demo data only.

## Setup

1. Install Node.js 22.12+ and PostgreSQL.
2. In psql or pgAdmin, create a database named sweety.
3. Copy .env.example to .env and set DATABASE_URL to your PostgreSQL connection string.
4. Run npm ci, then npm run db:init.
5. Run npm run server and npm run dev in separate terminals. Open http://localhost:5173.

For sample readings, set DEMO_PASSWORD in .env and run npm run seed. Sign in as demo@example.test with that password.

## Tests

Run npm test for dates, validation and summaries. Set TEST_DATABASE_URL to a separate database and run npm run test:integration for the API. Run npm run build for the frontend build.

## Notes

Reports cover the selected day, month to date, and the complete previous month. Dates default to Asia/Kolkata. There is one reading per slot, up to four per day. Users see only their own readings. With more time I would add account recovery and more accessibility checks. AI assisted the implementation.
