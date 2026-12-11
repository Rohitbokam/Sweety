import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {createApp} from '../server/app.js';

const url = process.env.TEST_DATABASE_URL;
if (!url || url === process.env.DATABASE_URL) throw new Error('Use a separate TEST_DATABASE_URL.');
const pool = new Pool({connectionString: url});
const prefix = randomUUID();
const email = prefix + '@example.test';
const other = prefix + '-other@example.test';
let server, base;
before(async () => {
  await pool.query(await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  server = createApp({pool}).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  try { await pool.query('DELETE FROM users WHERE email IN ($1,$2)', [email, other]); }
  finally { await pool.end(); }
});

async function request(path, method = 'GET', body, cookie) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(base + path, {method, headers, body: body && JSON.stringify(body)});
  return {status: response.status, data: response.status === 204 ? null : await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0]};
}

test('signed-in users can manage their own readings only', async () => {
  const date = '2026-01-15';
  const password = 'Only-A-Test-123';
  const a = await request('/auth/register','POST',{name:'Demo A',email,password});
  const b = await request('/auth/register','POST',{name:'Demo B',email:other,password});
  assert.equal(a.status,201);
  assert.equal(b.status,201);
  const {rows: [saved]} = await pool.query('SELECT password_hash FROM users WHERE email=$1',[email]);
  assert.match(saved.password_hash,/^\$2[ab]\$/);
  const login = await request('/auth/login','POST',{email,password},a.cookie);
  assert.equal(login.status,200);
  assert.equal((await request('/me','GET',null,a.cookie)).status,401);
  const cookie = login.cookie;
  const item = {date,slot:'fasting',value:105};
  const added = await request('/readings','POST',item,cookie);
  assert.equal(added.status,201);
  const path = '/readings/' + added.data.reading.id;
  assert.equal((await request('/readings','POST',item,cookie)).status,409);
  assert.equal((await request(path,'PUT',{...item,value:111},b.cookie)).status,404);
  assert.equal((await request(path,'DELETE',null,b.cookie)).status,404);
  assert.equal((await request(path,'PUT',{...item,value:111},cookie)).data.reading.value,111);
  assert.equal((await request('/reports?date='+date,'GET',null,cookie)).data.daily.average,111);
  assert.equal((await request('/reports?date='+date,'GET',null,b.cookie)).data.daily.count,0);
  assert.equal((await request(path,'DELETE',null,cookie)).status,204);
  assert.equal((await request('/reports?date='+date,'GET',null,cookie)).data.daily.count,0);
  assert.equal((await request('/auth/logout','POST',null,cookie)).status,204);
  assert.equal((await request('/me','GET',null,cookie)).status,401);
});
