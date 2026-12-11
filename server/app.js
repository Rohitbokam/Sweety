import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { InputError, slots, isoToday, parseReading, reportRanges, summarize } from './domain.js';

const cookie = 'sweety_session';
const maxAge = 12 * 60 * 60 * 1000;
const digest = token => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, name, email }) => ({ id, name, email });
const columns = "id, to_char(reading_date,'YYYY-MM-DD') AS date, slot, value";
const slotOrder = "CASE slot WHEN 'fasting' THEN 0 WHEN 'breakfast' THEN 1 WHEN 'lunch' THEN 2 ELSE 3 END";
const emailOf = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validPassword = value => typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72;
const badLogin = () => new InputError('Email or password is incorrect.', 401);

function readingId(req) {
  if (!/^[1-9]\d{0,17}$/.test(req.params.id)) throw new InputError('Reading not found.', 404);
  return req.params.id;
}

export function createApp({ pool, origin = 'http://localhost:5173', timeZone = 'Asia/Kolkata', secure = false, staticPath }) {
  const app = express();
  const flags = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': secure ? [] : null } } }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const requestOrigin = req.get('origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && requestOrigin && requestOrigin !== origin)
      throw new InputError('Request origin not allowed.', 403);
    next();
  });
  app.use(express.json({ limit: '16kb' }), cookieParser());
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30,
    message: { error: 'Too many attempts. Try again later.' } });

  async function requireUser(req, res, next) {
    const token = req.cookies[cookie];
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new InputError('Please sign in first.', 401);
    const { rows: [user] } = await pool.query(
      'SELECT u.id,u.name,u.email FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()',
      [digest(token)],
    );
    if (!user) throw new InputError('Your session ended. Please sign in again.', 401);
    req.user = user;
    next();
  }

  async function signIn(req, res, user, status = 200) {
    const token = randomBytes(32).toString('hex');
    const old = req.cookies[cookie];
    await pool.query('DELETE FROM sessions WHERE expires_at<=now() OR token_hash=$1',
      [typeof old === 'string' ? digest(old) : null]);
    await pool.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)',
      [digest(token), user.id, new Date(Date.now() + maxAge)]);
    res.cookie(cookie, token, { ...flags, maxAge }).status(status).json({ user: publicUser(user) });
  }

  app.post('/api/auth/register', limiter, async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = emailOf(req.body?.email);
    const password = req.body?.password;
    if (!name || name.length > 100) throw new InputError('Enter a name of up to 100 characters.');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Enter a valid email address.');
    if (!validPassword(password)) throw new InputError('Enter a password with at least 8 characters and at most 72 bytes.');
    const hash = await bcrypt.hash(password, 12);
    const { rows: [user] } = await pool.query(
      'INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id,name,email',
      [name, email, hash],
    );
    if (!user) throw new InputError('An account already exists for this email.', 409);
    await signIn(req, res, user, 201);
  });

  let dummyHash;
  app.post('/api/auth/login', limiter, async (req, res) => {
    const email = emailOf(req.body?.email);
    const password = req.body?.password;
    if (!email || email.length > 254 || !validPassword(password)) throw badLogin();
    const { rows: [user] } = await pool.query('SELECT id,name,email,password_hash FROM users WHERE email=$1', [email]);
    if (!user) dummyHash ??= await bcrypt.hash(randomBytes(24).toString('hex'), 12);
    if (!(await bcrypt.compare(password, user?.password_hash ?? dummyHash)) || !user) throw badLogin();
    await signIn(req, res, user);
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = req.cookies[cookie];
    if (typeof token === 'string') await pool.query('DELETE FROM sessions WHERE token_hash=$1', [digest(token)]);
    res.clearCookie(cookie, flags).status(204).end();
  });
  app.get('/api/me', requireUser, (req, res) => res.json({ user: publicUser(req.user), today: isoToday(timeZone) }));

  async function saveReading(req, res, update) {
    const entry = parseReading(req.body, isoToday(timeZone));
    const values = [entry.date, entry.slot, entry.value, req.user.id];
    const sql = update
      ? 'UPDATE readings SET reading_date=$1,slot=$2,value=$3 WHERE user_id=$4 AND id=$5'
      : 'INSERT INTO readings(reading_date,slot,value,user_id) VALUES($1,$2,$3,$4)';
    if (update) values.push(readingId(req));
    try {
      const { rows: [reading] } = await pool.query(sql + ' RETURNING ' + columns, values);
      if (!reading) throw new InputError('Reading not found.', 404);
      res.status(update ? 200 : 201).json({ reading });
    } catch (error) {
      if (error.code !== '23505') throw error;
      throw new InputError('You already have a reading for ' + slots[entry.slot] + ' on this date.', 409);
    }
  }
  app.post('/api/readings', requireUser, (req, res) => saveReading(req, res, false));
  app.put('/api/readings/:id', requireUser, (req, res) => saveReading(req, res, true));
  app.delete('/api/readings/:id', requireUser, async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM readings WHERE user_id=$1 AND id=$2', [req.user.id, readingId(req)]);
    if (!rowCount) throw new InputError('Reading not found.', 404);
    res.status(204).end();
  });

  app.get('/api/reports', requireUser, async (req, res) => {
    const today = isoToday(timeZone);
    const date = req.query.date ?? today;
    if (date > today) throw new InputError('Date cannot be in the future.');
    const ranges = reportRanges(date);
    const { rows } = await pool.query('SELECT ' + columns +
      ' FROM readings WHERE user_id=$1 AND reading_date BETWEEN $2 AND $3 ORDER BY reading_date, ' + slotOrder,
      [req.user.id, ranges.previousMonth[0], date]);
    const reports = {};
    for (const [name, [start, end]] of Object.entries(ranges)) {
      const readings = rows.filter(row => row.date >= start && row.date <= end);
      reports[name] = { start, end, ...summarize(readings.map(row => row.value)) };
      if (name === 'daily') reports[name].readings = readings;
    }
    res.json(reports);
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'This endpoint does not exist.' }));
  if (staticPath) app.use(express.static(staticPath));
  app.use((error, _req, res, _next) => {
    if (error instanceof InputError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    console.error('Unhandled request error:', error.code || error.name);
    res.status(500).json({ error: 'Something went wrong. Try again.' });
  });
  return app;
}
