import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';
process.env.PUBLIC_BASE_URL = 'http://localhost:3000';

const appModule = await import('../src/server.js');
const app = appModule.default;

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const address = server.address();
      baseUrl = `http://localhost:${address.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => {
    server.close(() => {
      pool.end().then(resolve);
    });
  });
});

test('AC-15 GET /api/auth/google without GOOGLE_CLIENT_ID gives 503 and the app still serves /login', async () => {
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;

  const resGoogle = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
  assert.strictEqual(resGoogle.status, 503);

  const resLogin = await fetch(`${baseUrl}/login`, { redirect: 'manual' });
  assert.strictEqual(resLogin.status, 200);
});

test('AC-15 GET /api/auth/google redirects (302) to accounts.google.com with a state and sets an httpOnly google_state cookie', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    const res = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    assert.strictEqual(res.status, 302);
    const location = res.headers.get('location');
    assert.ok(location.startsWith('https://accounts.google.com/o/oauth2/v2/auth'));
    assert.ok(location.includes('state='));

    const cookie = res.headers.get('set-cookie');
    assert.ok(cookie);
    assert.ok(cookie.includes('google_state='));
    assert.ok(cookie.toLowerCase().includes('httponly'));
  } finally {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});

test('AC-15 callback with a state that differs from the cookie gives 400', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    // Get state cookie first via GET /api/auth/google
    const resInit = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie = resInit.headers.get('set-cookie');

    const res = await fetch(`${baseUrl}/api/auth/google/callback?code=abc&state=wrong-state`, {
      headers: { 'Cookie': cookie },
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 400);
  } finally {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});

test('AC-15 callback with ?error=access_denied gives 400', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    const resInit = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie = resInit.headers.get('set-cookie');
    // Extract state value from cookie if needed or pass matching/mismatching
    // If error is present, should give 400
    const res = await fetch(`${baseUrl}/api/auth/google/callback?error=access_denied`, {
      headers: { 'Cookie': cookie },
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 400);
  } finally {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});

test('AC-15 callback without code gives 400', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    const resInit = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie = resInit.headers.get('set-cookie');
    const match = cookie.match(/google_state=([^;]+)/);
    const state = match ? match[1] : '';

    const res = await fetch(`${baseUrl}/api/auth/google/callback?state=${state}`, {
      headers: { 'Cookie': cookie },
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 400);
  } finally {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});

test('AC-15 callback where the fake provider throws ProviderError gives 502', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    const resInit = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie = resInit.headers.get('set-cookie');
    const match = cookie.match(/google_state=([^;]+)/);
    const state = match ? match[1] : '';

    app.locals.googleFetchProfile = async () => {
      const { ProviderError } = await import('../src/services/google.js');
      throw new ProviderError('Provider failure');
    };

    const res = await fetch(`${baseUrl}/api/auth/google/callback?code=valid-code&state=${state}`, {
      headers: { 'Cookie': cookie },
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 502);
  } finally {
    delete app.locals.googleFetchProfile;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});

test('AC-11 callback success via the fake sets the session cookie and redirects to /events, and a second sign-in with the same google_id gives the same user id and no new row', async () => {
  process.env.GOOGLE_CLIENT_ID = 'dummy-id';
  process.env.GOOGLE_CLIENT_SECRET = 'dummy-secret';
  try {
    await cleanDb();

    const resInit = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie = resInit.headers.get('set-cookie');
    const match = cookie.match(/google_state=([^;]+)/);
    const state = match ? match[1] : '';

    app.locals.googleFetchProfile = async () => {
      return {
        sub: 'google-sub-123',
        email: 'googleuser@uni.edu',
        email_verified: true
      };
    };

    // First sign-in
    const res = await fetch(`${baseUrl}/api/auth/google/callback?code=valid-code&state=${state}`, {
      headers: { 'Cookie': cookie },
      redirect: 'manual'
    });

    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), '/events');

    const sessionCookie = res.headers.get('set-cookie');
    assert.ok(sessionCookie);
    assert.ok(sessionCookie.includes('session='));
    assert.ok(sessionCookie.toLowerCase().includes('httponly'));

    const countRes1 = await pool.query('SELECT COUNT(*) as count FROM users');
    const userCount1 = parseInt(countRes1.rows[0].count, 10);
    assert.strictEqual(userCount1, 1);

    const userRes1 = await pool.query('SELECT id, google_id FROM users WHERE google_id = $1', ['google-sub-123']);
    const user1 = userRes1.rows[0];
    assert.ok(user1);
    const userId1 = user1.id;

    // Second sign-in with the same google_id (need new state cookie)
    const resInit2 = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    const cookie2 = resInit2.headers.get('set-cookie');
    const match2 = cookie2.match(/google_state=([^;]+)/);
    const state2 = match2 ? match2[1] : '';

    const res2 = await fetch(`${baseUrl}/api/auth/google/callback?code=valid-code&state=${state2}`, {
      headers: { 'Cookie': cookie2 },
      redirect: 'manual'
    });

    assert.strictEqual(res2.status, 302);
    const countRes2 = await pool.query('SELECT COUNT(*) as count FROM users');
    const userCount2 = parseInt(countRes2.rows[0].count, 10);
    assert.strictEqual(userCount2, 1);

    const userRes2 = await pool.query('SELECT id, google_id FROM users WHERE google_id = $1', ['google-sub-123']);
    const user2 = userRes2.rows[0];
    assert.strictEqual(user2.id, userId1);
  } finally {
    delete app.locals.googleFetchProfile;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});
