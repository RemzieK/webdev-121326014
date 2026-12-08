import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpDbPath = path.join(os.tmpdir(), `test-api-${Date.now()}-${crypto.randomUUID()}.sqlite`);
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
  const student1Id = insertUser.run('student1@uni.edu', hash, 'student', 'Undergraduate').lastInsertRowid;
  const student2Id = insertUser.run('student2@uni.edu', hash, 'student', 'Graduate').lastInsertRowid;
  const ownerId = insertUser.run('owner@uni.edu', hash, 'club_owner', null).lastInsertRowid;

  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const clubId = insertClub.run('Test Club', ownerId).lastInsertRowid;

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const openEventId = insertEvent.run(clubId, 'Open Session', '2030-06-03', 'Monday', '14:00', 'Room 1', 2, 1).lastInsertRowid;
  const fullEventId = insertEvent.run(clubId, 'Full Session', '2030-06-03', 'Monday', '15:00', 'Room 2', 1, 1).lastInsertRowid;
  const closedEventId = insertEvent.run(clubId, 'Closed Session', '2025-01-06', 'Monday', '14:00', 'Room 3', 30, 1).lastInsertRowid;

  return { student1Id, student2Id, ownerId, clubId, openEventId, fullEventId, closedEventId };
}

async function login(email, password = 'password123') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const cookie = res.headers.get('set-cookie');
  return cookie;
}

test('AC-22 AC-3 201 and one row', async () => {
  const { student1Id, openEventId } = seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 201);
  const data = await res.json();
  assert.ok(data.id);

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(openEventId).count;
  assert.strictEqual(count, 1);
});

test('AC-23 AC-4 full gives 409 "Event is full" and no row', async () => {
  const { student1Id, student2Id, fullEventId } = seedTestData();
  const cookie1 = await login('student1@uni.edu');
  const cookie2 = await login('student2@uni.edu');

  await fetch(`${baseUrl}/api/events/${fullEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie1 }
  });

  const res = await fetch(`${baseUrl}/api/events/${fullEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie2 }
  });
  assert.strictEqual(res.status, 409);
  const data = await res.json();
  assert.strictEqual(data.success, false);
  assert.strictEqual(data.message, 'Event is full');

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(fullEventId).count;
  assert.strictEqual(count, 1);
});

test('AC-24 AC-6 duplicate gives 409 and one row', async () => {
  const { student1Id, openEventId } = seedTestData();
  const cookie = await login('student1@uni.edu');

  await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 409);
  const data = await res.json();
  assert.strictEqual(data.success, false);

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE user_id = ? AND event_id = ?').get(student1Id, openEventId).count;
  assert.strictEqual(count, 1);
});

test('AC-25 AC-13 closed gives 409 "Registration is closed"', async () => {
  const { student1Id, closedEventId } = seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/${closedEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 409);
  const data = await res.json();
  assert.strictEqual(data.success, false);
  assert.strictEqual(data.message, 'Registration is closed');
});

test('AC-26 missing event gives 404', async () => {
  seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/99999/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 404);
});

test('AC-27 no session gives 401 and no row', async () => {
  const { openEventId } = seedTestData();

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST'
  });
  assert.strictEqual(res.status, 401);

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(openEventId).count;
  assert.strictEqual(count, 0);
});

test('AC-28 AC-5 own cancel gives 204 and the row is deleted', async () => {
  const { student1Id, openEventId } = seedTestData();
  const cookie = await login('student1@uni.edu');

  const regRes = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  const { id: regId } = await regRes.json();

  const res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 204);

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.strictEqual(reg, undefined);
});

test('AC-29 another student\'s cancel gives 403 and the row stays', async () => {
  const { student1Id, student2Id, openEventId } = seedTestData();
  const cookie1 = await login('student1@uni.edu');
  const cookie2 = await login('student2@uni.edu');

  const regRes = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie1 }
  });
  const { id: regId } = await regRes.json();

  const res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie2 }
  });
  assert.strictEqual(res.status, 403);

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.ok(reg);
});

test('AC-29 missing registration gives 404', async () => {
  seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/registrations/99999`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 404);
});

test('AC-27 delete with no session gives 401', async () => {
  const { student1Id, openEventId } = seedTestData();
  const cookie = await login('student1@uni.edu');
  const regRes = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  const { id: regId } = await regRes.json();

  const res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
    method: 'DELETE'
  });
  assert.strictEqual(res.status, 401);
});

test('AC-30 cancel after the deadline gives 409 and the row stays', async () => {
  const { student1Id, closedEventId } = seedTestData();
  const insertReg = db.prepare('INSERT INTO registrations (user_id, event_id, registered_at) VALUES (?, ?, ?)');
  const regId = insertReg.run(student1Id, closedEventId, new Date().toISOString()).lastInsertRowid;

  const cookie = await login('student1@uni.edu');
  const res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 409);

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.ok(reg);
});

test('AC-32 club owner gives 403 and no row', async () => {
  const { ownerId, openEventId } = seedTestData();
  const cookie = await login('owner@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 403);

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(openEventId).count;
  assert.strictEqual(count, 0);
});
