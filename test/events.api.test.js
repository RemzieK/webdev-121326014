import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';

const tmpDbPath = path.join(os.tmpdir(), `test-events-api-${Date.now()}-${crypto.randomUUID()}.sqlite`);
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
  const userId = insertUser.run('student@uni.edu', hash, 'student', 'Undergraduate').lastInsertRowid;

  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const clubId = insertClub.run('Test Club', userId).lastInsertRowid;

  return { userId, clubId };
}

async function login(email = 'student@uni.edu', password = 'password123') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const cookie = res.headers.get('set-cookie');
  return cookie;
}

test('AC-17 events are ordered by date then time', async () => {
  const { clubId } = seedTestData();
  const cookie = await login();

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insertEvent.run(clubId, 'Event C', '2030-06-05', 'Wednesday', '10:00', 'Room 1', 10, 1);
  insertEvent.run(clubId, 'Event A', '2030-06-03', 'Monday', '09:00', 'Room 1', 10, 1);
  insertEvent.run(clubId, 'Event B', '2030-06-03', 'Monday', '14:00', 'Room 1', 10, 1);

  const res = await fetch(`${baseUrl}/api/events`, {
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.events.length, 3);
  assert.strictEqual(data.events[0].name, 'Event A');
  assert.strictEqual(data.events[1].name, 'Event B');
  assert.strictEqual(data.events[2].name, 'Event C');
});

test('AC-18 empty list when nothing is published', async () => {
  seedTestData();
  const cookie = await login();

  const res = await fetch(`${baseUrl}/api/events`, {
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.deepStrictEqual(data.events, []);
});

test('AC-19 and AC-20 loading and error states are tested via static strings in public/events.html', () => {
  const htmlPath = path.join(process.cwd(), 'public', 'events.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');

  // AC-19: loading state indicator
  assert.ok(htmlContent.includes('Loading sessions...'));
  assert.ok(htmlContent.includes('id="loading"'));

  // AC-20: error state message and retry button
  assert.ok(htmlContent.includes('Failed to load sessions.'));
  assert.ok(htmlContent.includes('id="retry-btn"'));
  assert.ok(htmlContent.includes('Retry'));
});

test('AC-21 past events are not returned (use fixed dates far in the past and future)', async () => {
  const { clubId } = seedTestData();
  const cookie = await login();

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  // Past event
  insertEvent.run(clubId, 'Past Event', '2020-01-01', 'Wednesday', '10:00', 'Room 1', 10, 1);
  // Future event
  insertEvent.run(clubId, 'Future Event', '2050-01-01', 'Monday', '10:00', 'Room 1', 10, 1);

  const res = await fetch(`${baseUrl}/api/events`, {
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.events.length, 1);
  assert.strictEqual(data.events[0].name, 'Future Event');
});
