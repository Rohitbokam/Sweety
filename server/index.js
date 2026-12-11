import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (error) => console.error('Idle database connection error:', error.code || error.name));
await pool.query('SELECT 1');
const port = Number(process.env.PORT || 3000);
const server = createApp({
  pool,
  origin: process.env.APP_ORIGIN,
  timeZone: process.env.APP_TIMEZONE,
  secure: process.env.COOKIE_SECURE === 'true',
  staticPath: fileURLToPath(new URL('../dist', import.meta.url)),
}).listen(port, '127.0.0.1', () => console.log('Sweety API listening on port ' + port));
function stop() {
  server.close(() => pool.end());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
