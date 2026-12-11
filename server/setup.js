import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { isoToday } from './domain.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  if (process.argv.includes('--seed')) {
    const password = process.env.DEMO_PASSWORD;
    if (!password || password.length < 8 || Buffer.byteLength(password) > 72)
      throw new Error('Set DEMO_PASSWORD (8 characters minimum, 72 bytes maximum).');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [user] } = await client.query(
        'INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash RETURNING id',
        ['Demo User', 'demo@example.test', await bcrypt.hash(password, 12)],
      );
      const today = isoToday(process.env.APP_TIMEZONE);
      for (const [days, slot, value] of [[0, 'fasting', 105], [0, 'breakfast', 147], [0, 'lunch', 131], [1, 'dinner', 155], [35, 'breakfast', 143]]) {
        await client.query('INSERT INTO readings(user_id,reading_date,slot,value) VALUES($1,$2::date-$3::int,$4,$5) ON CONFLICT DO NOTHING',
          [user.id, today, days, slot, value]);
      }
      await client.query('COMMIT');
      console.log('Seeded demo@example.test with sample readings.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } else console.log('Database schema ready.');
} finally {
  await pool.end();
}
