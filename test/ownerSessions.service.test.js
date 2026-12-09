import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpDbPath = path.join(os.tmpdir(), `test-owner-sessions-${Date.now()}-${crypto.randomUUID()}.sqlite`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret';

const dbModule = await import('../src/data/db.js');
const db = dbModule.default;
dbModule.runMigrations();

const { NotFound, NotAllowed, Conflict, getDeadlineDate } = await import('../src/services/registrations.js');
const { Validation } = await import('../src/services/sessions.js');
const { createSession, updateSession, cancelSession } = await import('../src/services/ownerSessions.js');

function seedTestData() {
  db.exec('DELETE FROM registrations;');
  db.exec('DELETE FROM events;');
  db.exec('DELETE FROM clubs;');
  db.exec('DELETE FROM users;');

  const hash = 'salt:hash';
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  const studentId = insertUser.run('student@uni.edu', hash, 'student', 'Undergraduate').lastInsertRowid;
  const owner1Id = insertUser.run('owner1@uni.edu', hash, 'club_owner', null).lastInsertRowid;
  const owner2Id = insertUser.run('owner2@uni.edu', hash, 'club_owner', null).lastInsertRowid;

  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const club1Id = insertClub.run('Club One', owner1Id).lastInsertRowid;
  const club2Id = insertClub.run('Club Two', owner2Id).lastInsertRowid;

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  // 2050-06-06 is Monday
  const eventId = insertEvent.run(club1Id, 'Existing Session', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1, 'Desc').lastInsertRowid;

  const insertReg = db.prepare('INSERT INTO registrations (user_id, event_id, registered_at) VALUES (?, ?, ?)');
  insertReg.run(studentId, eventId, '2050-06-01T10:00:00Z');

  return { studentId, owner1Id, owner2Id, club1Id, club2Id, eventId };
}

test('AC-1 an owner creates a session of their own club and a row appears in events', async () => {
  const { owner1Id, club1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-01T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Model desc', source: 'model' });

  const fields = {
    club_id: club1Id,
    name: 'New Session',
    date: '2050-06-06',
    day: 'Monday',
    time: '14:00',
    room: 'Room B',
    capacity: 25,
    description: 'Manual desc'
  };

  const result = await createSession(owner, fields, now, { describe: fakeDescribe });
  assert.ok(result.event);
  assert.strictEqual(result.event.name, 'New Session');

  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(result.event.id);
  assert.ok(row);
  assert.strictEqual(row.name, 'New Session');
  assert.strictEqual(row.description, 'Manual desc');
});

test('AC-1 a past date, a wrong weekday, a bad time and capacity 0 are each a Validation error', async () => {
  const { owner1Id, club1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  // Past date
  await assert.rejects(
    async () => await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-05-10', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    Validation
  );

  // Wrong weekday (2050-06-06 is Monday, passing Tuesday)
  await assert.rejects(
    async () => await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Tuesday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    Validation
  );

  // Bad time
  await assert.rejects(
    async () => await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '25:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    Validation
  );

  // Capacity 0
  await assert.rejects(
    async () => await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 0 }, now, { describe: fakeDescribe }),
    Validation
  );
});

test('AC-1 an unknown club gives NotFound', async () => {
  const { owner1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  await assert.rejects(
    async () => await createSession(owner, { club_id: 9999, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    NotFound
  );
});

test('AC-10 a student gets NotAllowed', async () => {
  const { studentId, club1Id } = seedTestData();
  const student = { id: studentId, role: 'student', email: 'student@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  await assert.rejects(
    async () => await createSession(student, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    NotAllowed
  );
});

test('AC-10 an owner of another club gets NotAllowed on create, update and cancel', async () => {
  const { owner2Id, club1Id, eventId } = seedTestData();
  const owner2 = { id: owner2Id, role: 'club_owner', email: 'owner2@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  // Create on another club
  await assert.rejects(
    async () => await createSession(owner2, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    NotAllowed
  );

  // Update another club's event
  await assert.rejects(
    async () => await updateSession(owner2, eventId, { room: 'New Room' }, now),
    NotAllowed
  );

  // Cancel another club's event
  await assert.rejects(
    async () => await cancelSession(owner2, eventId),
    NotAllowed
  );
});

test('AC-8 an owner updates room and time and the row changes', async () => {
  const { owner1Id, eventId } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');

  await updateSession(owner, eventId, { room: 'Updated Room', time: '11:00' }, now);

  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  assert.strictEqual(row.room, 'Updated Room');
  assert.strictEqual(row.time, '11:00');
});

test('AC-8 capacity below the number of registrations gives Validation', async () => {
  const { owner1Id, eventId } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');

  // Event has 1 registration already seeded. Setting capacity to 0.
  await assert.rejects(
    async () => await updateSession(owner, eventId, { capacity: 0 }, now),
    Validation
  );
});

test('AC-8 an edit after the registration deadline gives Conflict', async () => {
  const { owner1Id, eventId } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  // Deadline for 2050-06-06 is Friday 2050-06-03 18:00 Europe/Sofia
  const afterDeadline = new Date('2050-06-03T17:00:00Z'); // after deadline in Sofia (UTC+3 in June -> 15:00 UTC is 18:00 Sofia? Let's use 2050-06-03T16:00:00Z which is 19:00 Sofia)
  const deadline = getDeadlineDate('2050-06-06');
  const pastDeadline = new Date(deadline.getTime() + 1000);

  await assert.rejects(
    async () => await updateSession(owner, eventId, { room: 'New Room' }, pastDeadline),
    Conflict
  );
});

test('AC-8 cancel sets is_published to 0, keeps the registrations and works twice', async () => {
  const { owner1Id, eventId, studentId } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };

  await cancelSession(owner, eventId);

  const eventRow = db.prepare('SELECT is_published FROM events WHERE id = ?').get(eventId);
  assert.strictEqual(eventRow.is_published, 0);

  const regCount = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(eventId).count;
  assert.strictEqual(regCount, 1);

  // Works twice (idempotent / 24 / no error)
  await cancelSession(owner, eventId);
  const eventRow2 = db.prepare('SELECT is_published FROM events WHERE id = ?').get(eventId);
  assert.strictEqual(eventRow2.is_published, 0);
});

test('AC-12 without a description the suggestion comes from the fake and is not stored', async () => {
  const { owner1Id, club1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Suggested AI Desc', source: 'model' });

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe });

  assert.strictEqual(result.suggestion.text, 'Suggested AI Desc');
  assert.strictEqual(result.suggestion.source, 'model');

  const row = db.prepare('SELECT description FROM events WHERE id = ?').get(result.event.id);
  assert.strictEqual(row.description, null);
});

test('AC-12 when the fake returns source fallback the session is still created', async () => {
  const { owner1Id, club1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Fallback desc', source: 'fallback' });

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe });

  assert.ok(result.event);
  assert.strictEqual(result.suggestion.source, 'fallback');
});

test('AC-12 with fields.description that text is stored and the fake is not called', async () => {
  const { owner1Id, club1Id } = seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  let called = false;
  const fakeDescribe = async () => {
    called = true;
    return { text: 'Should not be called', source: 'model' };
  };

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10, description: 'Explicit desc' }, now, { describe: fakeDescribe });

  assert.strictEqual(called, false);
  const row = db.prepare('SELECT description FROM events WHERE id = ?').get(result.event.id);
  assert.strictEqual(row.description, 'Explicit desc');
});
