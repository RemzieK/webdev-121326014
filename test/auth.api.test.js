import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpDbPath = path.join(os.tmpdir(), `test-auth-api-${Date.now()}-${crypto.randomUUID()}.sqlite`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret';
process.env.NODE_ENV = 'test';

const dbModule = await import('../src/data/db.js');
const db = dbModule.default;
dbModule.runMigrations();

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
    server.close(resolve);
  });
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

function seedTestData() {
  db.exec('DELETE FROM registrations;');
  db.exec('DELETE FROM events;');
  db.exec('DELETE FROM clubs;');
  db.exec('DELETE FROM users;');

  const hash = hashPassword('password123');
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  insertUser.run('student@uni.edu', hash, 'student', 'Undergraduate');
}

test('AC-14 valid login succeeds and the page redirects to /events', async () => {
  seedTestData();

  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'student@uni.edu', password: 'password123' })
  });

  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.redirect, '/events');

  const cookie = res.headers.get('set-cookie');
  assert.ok(cookie);
  assert.ok(cookie.includes('session='));
});

test('AC-16 wrong password and unknown e-mail get the same message and stay unauthenticated', async () => {
  seedTestData();

  // Wrong password
  const resWrongPass = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'student@uni.edu', password: 'wrongpassword' })
  });

  assert.strictEqual(resWrongPass.status, 401);
  const dataWrongPass = await resWrongPass.json();
  assert.strictEqual(dataWrongPass.success, false);
  assert.strictEqual(dataWrongPass.message, 'Invalid email or password.');
  assert.strictEqual(resWrongPass.headers.get('set-cookie'), null);

  // Unknown email
  const resUnknownEmail = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'unknown@uni.edu', password: 'password123' })
  });

  assert.strictEqual(resUnknownEmail.status, 401);
  const dataUnknownEmail = await resUnknownEmail.json();
  assert.strictEqual(dataUnknownEmail.success, false);
  assert.strictEqual(dataUnknownEmail.message, 'Invalid email or password.');
  assert.strictEqual(resUnknownEmail.headers.get('set-cookie'), null);

  // Verify messages are identical
  assert.strictEqual(dataWrongPass.message, dataUnknownEmail.message);
});
