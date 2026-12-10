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
  const userRes1 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student1@uni.edu', hash, 'student', 'Undergraduate']);
  const student1Id = userRes1.rows[0].id;

  const userRes2 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student2@uni.edu', hash, 'student', 'Graduate']);
  const student2Id = userRes2.rows[0].id;

  const userRes3 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner1@uni.edu', hash, 'club_owner', null]);
  const owner1Id = userRes3.rows[0].id;

  const userRes4 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner2@uni.edu', hash, 'club_owner', null]);
  const owner2Id = userRes4.rows[0].id;

  const clubRes1 = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Club One', owner1Id]);
  const club1Id = clubRes1.rows[0].id;

  const clubRes2 = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Club Two', owner2Id]);
  const club2Id = clubRes2.rows[0].id;

  // Published event on 2050-06-06 (Monday)
  const eventRes1 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Session One', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1]);
  const event1Id = eventRes1.rows[0].id;

  // Unpublished event on 2050-06-06
  const eventRes2 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Unpublished Session', '2050-06-06', 'Monday', '11:00', 'Room B', 30, 0]);
  const unpublishedEventId = eventRes2.rows[0].id;

  // Past event on 2020-01-06 (Monday) for Club One
  const eventRes3 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Past Session', '2020-01-06', 'Monday', '10:00', 'Room C', 30, 1]);
  const pastEventId = eventRes3.rows[0].id;

  // Club Two past event
  const eventRes4 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club2Id, 'Club Two Past Session', '2020-01-06', 'Monday', '10:00', 'Room D', 30, 1]);
  const club2PastEventId = eventRes4.rows[0].id;

  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, event1Id, '2050-06-01T10:00:00Z']);
  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student2Id, event1Id, '2050-06-01T11:00:00Z']);
  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, pastEventId, '2020-01-02T10:00:00Z']);
  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student2Id, club2PastEventId, '2020-01-02T10:00:00Z']);

  return { student1Id, student2Id, owner1Id, owner2Id, club1Id, club2Id, event1Id, unpublishedEventId, pastEventId, club2PastEventId };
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

test('AC-2 GET /api/events?week=2050-06-06 returns only that week\'s sessions with available_places', async () => {
  await seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events?week=2050-06-06`, {
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.success, true);
  for (const event of data.events) {
    assert.strictEqual(event.date, '2050-06-06');
    assert.ok(typeof event.available_places === 'number');
  }
});

test('AC-2 invalid week gives 422', async () => {
  await seedTestData();
  const cookie = await login('student1@uni.edu');

  const res = await fetch(`${baseUrl}/api/events?week=not-a-date`, {
    headers: { 'Cookie': cookie }
  });
  assert.strictEqual(res.status, 422);
});

test('AC-2 GET /api/events/:id gives 200 for a published event, 404 for a missing or unpublished one (for a non-owner), 200 for club owner for unpublished, and no password_hash', async () => {
  const { event1Id, unpublishedEventId } = await seedTestData();
  const studentCookie = await login('student1@uni.edu');
  const ownerCookie = await login('owner1@uni.edu');

  // Published event for student -> 200
  const resPub = await fetch(`${baseUrl}/api/events/${event1Id}`, {
    headers: { 'Cookie': studentCookie }
  });
  assert.strictEqual(resPub.status, 200);
  const dataPub = await resPub.json();
  assert.strictEqual(dataPub.success, true);
  assert.strictEqual(dataPub.event.id, event1Id);
  assert.strictEqual(dataPub.event.password_hash, undefined);

  // Unpublished event for student -> 404
  const resUnpubStudent = await fetch(`${baseUrl}/api/events/${unpublishedEventId}`, {
    headers: { 'Cookie': studentCookie }
  });
  assert.strictEqual(resUnpubStudent.status, 404);

  // Unpublished event for club owner -> 200
  const resUnpubOwner = await fetch(`${baseUrl}/api/events/${unpublishedEventId}`, {
    headers: { 'Cookie': ownerCookie }
  });
  assert.strictEqual(resUnpubOwner.status, 200);
  const dataUnpubOwner = await resUnpubOwner.json();
  assert.strictEqual(dataUnpubOwner.success, true);
  assert.strictEqual(dataUnpubOwner.event.id, unpublishedEventId);
  assert.strictEqual(dataUnpubOwner.event.password_hash, undefined);

  // Missing event -> 404
  const resMissing = await fetch(`${baseUrl}/api/events/99999`, {
    headers: { 'Cookie': studentCookie }
  });
  assert.strictEqual(resMissing.status, 404);

  // Without session -> 401
  const resNoSession = await fetch(`${baseUrl}/api/events/${event1Id}`);
  assert.strictEqual(resNoSession.status, 401);
});

test('AC-9 GET /api/registrations gives 200 with the student\'s own registrations, 403 for a club owner, 401 without a session, and no extra keys or other student data', async () => {
  await seedTestData();
  const student1Cookie = await login('student1@uni.edu');
  const ownerCookie = await login('owner1@uni.edu');

  // Student 1 registrations -> 200
  const resRegs = await fetch(`${baseUrl}/api/registrations`, {
    headers: { 'Cookie': student1Cookie }
  });
  assert.strictEqual(resRegs.status, 200);
  const dataRegs = await resRegs.json();
  assert.strictEqual(dataRegs.success, true);
  assert.ok(dataRegs.registrations.length > 0);
  for (const r of dataRegs.registrations) {
    assert.ok(typeof r.name === 'string');
    assert.ok(typeof r.date === 'string');
    assert.ok(typeof r.time === 'string');
    assert.ok(typeof r.room === 'string');
    assert.strictEqual(r.user_id, undefined);
    assert.strictEqual(r.registration_id, undefined);
    assert.strictEqual(r.password_hash, undefined);
  }

  // Club owner getting registrations -> 403
  const resOwner = await fetch(`${baseUrl}/api/registrations`, {
    headers: { 'Cookie': ownerCookie }
  });
  assert.strictEqual(resOwner.status, 403);

  // Without session -> 401
  const resNoSession = await fetch(`${baseUrl}/api/registrations`);
  assert.strictEqual(resNoSession.status, 401);
});

test('AC-7 GET /api/club/registrations gives 200 for the owner of the club, 403 for a student, 401 without a session', async () => {
  await seedTestData();
  const owner1Cookie = await login('owner1@uni.edu');
  const studentCookie = await login('student1@uni.edu');

  // Owner 1 club registrations -> 200
  const resClubRegs = await fetch(`${baseUrl}/api/club/registrations`, {
    headers: { 'Cookie': owner1Cookie }
  });
  assert.strictEqual(resClubRegs.status, 200);
  const dataClubRegs = await resClubRegs.json();
  assert.strictEqual(dataClubRegs.success, true);

  // Verify past session has student registrations, 2050 session has registrations []
  const pastSessionEntry = dataClubRegs.events.find(e => e.date === '2020-01-06');
  assert.ok(pastSessionEntry);
  assert.ok(pastSessionEntry.registrations.length > 0);
  const studentReg = pastSessionEntry.registrations.find(r => r.email === 'student1@uni.edu');
  assert.ok(studentReg);
  assert.strictEqual(studentReg.study_level, 'Undergraduate');

  const futureSessionEntry = dataClubRegs.events.find(e => e.date === '2050-06-06' && e.name === 'Session One');
  assert.ok(futureSessionEntry);
  assert.deepStrictEqual(futureSessionEntry.registrations, []);

  // Second owner's session and student never appear
  for (const entry of dataClubRegs.events) {
    assert.notStrictEqual(entry.club_name, 'Club Two');
    for (const r of entry.registrations) {
      assert.notStrictEqual(r.email, 'student2@uni.edu');
    }
  }

  // Student calling club registrations -> 403
  const resStudent = await fetch(`${baseUrl}/api/club/registrations`, {
    headers: { 'Cookie': studentCookie }
  });
  assert.strictEqual(resStudent.status, 403);

  // Without session -> 401
  const resNoSession = await fetch(`${baseUrl}/api/club/registrations`);
  assert.strictEqual(resNoSession.status, 401);
});
