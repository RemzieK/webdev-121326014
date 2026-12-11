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

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

async function seedTestData() {
  await cleanDb();

  const hash = hashPassword('password123');
  const student1Res = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student1@uni.edu', hash, 'student', 'Undergraduate']);
  const student1Id = student1Res.rows[0].id;

  const student2Res = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student2@uni.edu', hash, 'student', 'Graduate']);
  const student2Id = student2Res.rows[0].id;

  const ownerRes = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner@uni.edu', hash, 'club_owner', null]);
  const ownerId = ownerRes.rows[0].id;

  const clubRes = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Test Club', ownerId]);
  const clubId = clubRes.rows[0].id;

  const openEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Open Session', '2030-06-03', 'Monday', '14:00', 'Room 1', 2, 1]);
  const openEventId = openEventRes.rows[0].id;

  const fullEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Full Session', '2030-06-03', 'Monday', '15:00', 'Room 2', 1, 1]);
  const fullEventId = fullEventRes.rows[0].id;

  const closedEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Closed Session', '2025-01-06', 'Monday', '14:00', 'Room 3', 30, 1]);
  const closedEventId = closedEventRes.rows[0].id;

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
  const { student1Id, openEventId } = await seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 202);
  const data = await res.json();
  assert.ok(data.id);

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [openEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-23 AC-4 full gives 409 "Event is full" and no row', async () => {
  const { student1Id, student2Id, fullEventId } = await seedTestData();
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

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [fullEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-24 AC-6 duplicate gives 409 and one row', async () => {
  const { student1Id, openEventId } = await seedTestData();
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

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE user_id = $1 AND event_id = $2', [student1Id, openEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-25 AC-13 closed gives 409 "Registration is closed"', async () => {
  const { student1Id, closedEventId } = await seedTestData();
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
  await seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/99999/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 404);
});

test('AC-27 no session gives 401 and no row', async () => {
  const { openEventId } = await seedTestData();

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST'
  });
  assert.strictEqual(res.status, 401);

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [openEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 0);
});

test('AC-28 AC-5 own cancel gives 204 and the row is deleted', async () => {
  const { student1Id, openEventId } = await seedTestData();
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

  const regResCheck = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  assert.strictEqual(regResCheck.rows[0], undefined);
});

test('AC-29 another student\'s cancel gives 403 and the row stays', async () => {
  const { student1Id, student2Id, openEventId } = await seedTestData();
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

  const regResCheck = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  assert.ok(regResCheck.rows[0]);
});

test('AC-29 missing registration gives 404', async () => {
  await seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/registrations/99999`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 404);
});

test('AC-27 delete with no session gives 401', async () => {
  const { student1Id, openEventId } = await seedTestData();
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
  const { student1Id, closedEventId } = await seedTestData();
  const insertRegRes = await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3) RETURNING id', [student1Id, closedEventId, new Date().toISOString()]);
  const regId = insertRegRes.rows[0].id;

  const cookie = await login('student1@uni.edu');
  const res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 409);

  const regResCheck = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  assert.ok(regResCheck.rows[0]);
});

test('AC-32 club owner gives 403 and no row', async () => {
  const { ownerId, openEventId } = await seedTestData();
  const cookie = await login('owner@uni.edu');

  const res = await fetch(`${baseUrl}/api/events/${openEventId}/registrations`, {
    method: 'POST',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 403);

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [openEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 0);
});
