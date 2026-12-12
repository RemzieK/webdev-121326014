import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

const appModule = await import('../src/server.js');
const app = appModule.default;

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
  await cleanDb();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = `${salt}:${crypto.scryptSync('password123', salt, 64).toString('hex')}`;
  await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4)',
    ['student1@uni.edu', hash, 'student', 'Undergraduate']
  );
});

test.after(async () => {
  await new Promise((resolve) => {
    server.close(() => {
      pool.end().then(resolve);
    });
  });
});

async function signIn() {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'student1@uni.edu', password: 'password123' })
  });
  assert.strictEqual(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}

const PAGES = ['/my-registrations', '/owner', '/owner/registrations', '/sessions/1'];

test('every signed-in page redirects to /login when there is no session', async () => {
  for (const path of PAGES) {
    const res = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });
    assert.strictEqual(res.status, 302, path);
    assert.strictEqual(res.headers.get('location'), '/login', path);
  }
});

test('every signed-in page returns its HTML when the user is signed in', async () => {
  const cookie = await signIn();
  for (const path of PAGES) {
    const res = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie } });
    assert.strictEqual(res.status, 200, path);
    assert.ok((res.headers.get('content-type') || '').includes('text/html'), path);
    const html = await res.text();
    assert.ok(html.includes('/assets/app.js'), `${path} loads the shared script`);
  }
});

test('the shared stylesheet and script are served', async () => {
  const css = await fetch(`${baseUrl}/assets/style.css`);
  assert.strictEqual(css.status, 200);
  assert.ok((css.headers.get('content-type') || '').includes('text/css'));

  const js = await fetch(`${baseUrl}/assets/app.js`);
  assert.strictEqual(js.status, 200);
  assert.ok((await js.text()).includes('UniClubs'));
});

test('the raw HTML files of the signed-in pages cannot be fetched directly', async () => {
  for (const file of ['events', 'my-registrations', 'owner', 'owner-registrations', 'session']) {
    const res = await fetch(`${baseUrl}/${file}.html`);
    assert.strictEqual(res.status, 404, file);
  }
});

test('POST /api/auth/logout clears the session cookie and points to /login', async () => {
  const cookie = await signIn();
  const res = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { success: true, redirect: '/login' });
  const setCookie = res.headers.get('set-cookie') || '';
  assert.ok(setCookie.startsWith('session=;'), 'the cookie value is emptied');
  assert.ok(setCookie.includes('Expires=Thu, 01 Jan 1970'), 'the cookie is expired');
  assert.ok(setCookie.includes('HttpOnly'), 'same flags as when it was set');
});