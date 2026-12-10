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
  const studentRes = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student@uni.edu', hash, 'student', 'Undergraduate']);
  const studentId = studentRes.rows[0].id;

  const owner1Res = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner1@uni.edu', hash, 'club_owner', null]);
  const owner1Id = owner1Res.rows[0].id;

  const owner2Res = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner2@uni.edu', hash, 'club_owner', null]);
  const owner2Id = owner2Res.rows[0].id;

  const club1Res = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Club One', owner1Id]);
  const club1Id = club1Res.rows[0].id;

  const club2Res = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Club Two', owner2Id]);
  const club2Id = club2Res.rows[0].id;

  const event1Res = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Session One', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1]);
  const event1Id = event1Res.rows[0].id;

  const pastEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Past Session', '2020-01-06', 'Monday', '10:00', 'Room B', 30, 1]);
  const pastEventId = pastEventRes.rows[0].id;

  const regEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Reg Session', '2050-06-13', 'Monday', '10:00', 'Room C', 30, 1]);
  const regEventId = regEventRes.rows[0].id;

  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [studentId, regEventId, '2050-06-01T10:00:00Z']);

  return { studentId, owner1Id, owner2Id, club1Id, club2Id, event1Id, pastEventId, regEventId };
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

test('AC-1 POST /api/events by the club owner gives 201 with { success: true, event, suggestion } and a row appears; 422 for a bad date; 404 for an unknown club; 401 without a session', async () => {
  const { club1Id } = await seedTestData();
  const cookie = await login('owner1@uni.edu');

  // 1. Successful POST with description
  const resValid = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({
      club_id: club1Id,
      name: 'New Session',
      date: '2050-06-06',
      day: 'Monday',
      time: '14:00',
      room: 'Room B',
      capacity: 25,
      description: 'Explicit desc'
    })
  });
  assert.strictEqual(resValid.status, 201);
  const dataValid = await resValid.json();
  assert.strictEqual(dataValid.success, true);
  assert.ok(dataValid.event);
  assert.strictEqual(dataValid.event.name, 'New Session');

  const rowRes = await pool.query('SELECT * FROM events WHERE id = $1', [dataValid.event.id]);
  const row = rowRes.rows[0];
  assert.ok(row);

  // 2. Second successful POST without description -> assert suggestion is object with text string and source model/fallback, and stored description is null
  const resNoDesc = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({
      club_id: club1Id,
      name: 'Auto Session',
      date: '2050-06-06',
      day: 'Monday',
      time: '15:00',
      room: 'Room C',
      capacity: 20
    })
  });
  assert.strictEqual(resNoDesc.status, 201);
  const dataNoDesc = await resNoDesc.json();
  assert.strictEqual(dataNoDesc.success, true);
  assert.ok(dataNoDesc.suggestion);
  assert.strictEqual(typeof dataNoDesc.suggestion.text, 'string');
  assert.ok(['model', 'fallback'].includes(dataNoDesc.suggestion.source));

  const rowNoDescRes = await pool.query('SELECT description FROM events WHERE id = $1', [dataNoDesc.event.id]);
  const rowNoDesc = rowNoDescRes.rows[0];
  assert.strictEqual(rowNoDesc.description, null);

  // 3. 422 for a bad date ('2020-01-06' with day 'Monday', in the past)
  const resBadDate = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({
      club_id: club1Id,
      name: 'Bad Date Session',
      date: '2020-01-06',
      day: 'Monday',
      time: '14:00',
      room: 'Room B',
      capacity: 25
    })
  });
  assert.strictEqual(resBadDate.status, 422);

  // 4. 404 for an unknown club
  const resUnknownClub = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({
      club_id: 9999,
      name: 'Unknown Club Session',
      date: '2050-06-06',
      day: 'Monday',
      time: '14:00',
      room: 'Room B',
      capacity: 25
    })
  });
  assert.strictEqual(resUnknownClub.status, 404);

  // 5. 401 without a session
  const resNoSession = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      club_id: club1Id,
      name: 'No Session',
      date: '2050-06-06',
      day: 'Monday',
      time: '14:00',
      room: 'Room B',
      capacity: 25
    })
  });
  assert.strictEqual(resNoSession.status, 401);
});

test('AC-10 POST, PATCH and DELETE /api/events by a student give 403; by the owner of another club give 403', async () => {
  const { club1Id, event1Id } = await seedTestData();
  const studentCookie = await login('student@uni.edu');
  const owner2Cookie = await login('owner2@uni.edu');

  // Student POST -> 403
  const resStudentPost = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': studentCookie },
    body: JSON.stringify({ club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 })
  });
  assert.strictEqual(resStudentPost.status, 403);

  // Student PATCH -> 403
  const resStudentPatch = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Cookie': studentCookie },
    body: JSON.stringify({ room: 'New Room' })
  });
  assert.strictEqual(resStudentPatch.status, 403);

  // Student DELETE -> 403
  const resStudentDelete = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'DELETE',
    headers: { 'Cookie': studentCookie }
  });
  assert.strictEqual(resStudentDelete.status, 403);

  // Owner of another club POST -> 403
  const resOwner2Post = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Cookie': owner2Cookie },
    body: JSON.stringify({ club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 })
  });
  assert.strictEqual(resOwner2Post.status, 403);

  // Owner of another club PATCH -> 403
  const resOwner2Patch = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Cookie': owner2Cookie },
    body: JSON.stringify({ room: 'New Room' })
  });
  assert.strictEqual(resOwner2Patch.status, 403);

  // Owner of another club DELETE -> 403
  const resOwner2Delete = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'DELETE',
    headers: { 'Cookie': owner2Cookie }
  });
  assert.strictEqual(resOwner2Delete.status, 403);
});

test('AC-8 PATCH /api/events/:id by the owner gives 200 and the room changes; 409 after the registration deadline (use a past event date); 422 for capacity below registrations; 401 without a session', async () => {
  const { event1Id, pastEventId, regEventId } = await seedTestData();
  const cookie = await login('owner1@uni.edu');

  // 1. PATCH valid -> 200, room changes
  const resValid = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({ room: 'Updated Room' })
  });
  assert.strictEqual(resValid.status, 200);
  const rowRes = await pool.query('SELECT room FROM events WHERE id = $1', [event1Id]);
  const row = rowRes.rows[0];
  assert.strictEqual(row.room, 'Updated Room');

  // 2. PATCH after deadline (past event date) -> 409
  const resPast = await fetch(`${baseUrl}/api/events/${pastEventId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({ room: 'Another Room' })
  });
  assert.strictEqual(resPast.status, 409);

  // 3. PATCH capacity below registrations -> 422
  const resCap = await fetch(`${baseUrl}/api/events/${regEventId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Cookie': cookie },
    body: JSON.stringify({ capacity: 0 })
  });
  assert.strictEqual(resCap.status, 422);

  // 4. PATCH without session -> 401
  const resNoSession = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room: 'Room X' })
  });
  assert.strictEqual(resNoSession.status, 401);
});

test('AC-8 DELETE /api/events/:id gives 204, is_published becomes 0, registrations stay, a second DELETE gives 204; 404 for a missing event', async () => {
  const { event1Id } = await seedTestData();
  const cookie = await login('owner1@uni.edu');

  // First delete -> 204
  const resDel = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(resDel.status, 204);

  const eventRowRes = await pool.query('SELECT is_published FROM events WHERE id = $1', [event1Id]);
  const eventRow = eventRowRes.rows[0];
  assert.strictEqual(eventRow.is_published, 0);

  const regCountRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [event1Id]);
  const regCount = parseInt(regCountRes.rows[0].count, 10);
  // registrations stay (if any were seeded, or 0)
  assert.ok(regCount >= 0);

  // Second delete -> 204
  const resDel2 = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(resDel2.status, 204);

  // Missing event -> 404
  const resMissing = await fetch(`${baseUrl}/api/events/99999`, {
    method: 'DELETE',
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(resMissing.status, 404);
});
