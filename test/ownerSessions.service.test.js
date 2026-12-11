import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

const { NotFound, NotAllowed, Conflict, getDeadlineDate } = await import('../src/services/registrations.js');
const { Validation } = await import('../src/services/sessions.js');
const { createSession, updateSession, cancelSession } = await import('../src/services/ownerSessions.js');

test.after(async () => {
  await pool.end();
});

async function seedTestData() {
  await cleanDb();

  const hash = 'salt:hash';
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

  const eventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published, description) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id', [club1Id, 'Existing Session', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1, 'Desc']);
  // 2050-06-06 is Monday
  const eventId = eventRes.rows[0].id;

  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [studentId, eventId, '2050-06-01T10:00:00Z']);

  return { studentId, owner1Id, owner2Id, club1Id, club2Id, eventId };
}

test('AC-1 an owner creates a session of their own club and a row appears in events', async () => {
  const { owner1Id, club1Id } = await seedTestData();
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

  const rowRes = await pool.query('SELECT * FROM events WHERE id = $1', [result.event.id]);
  const row = rowRes.rows[0];
  assert.ok(row);
  assert.strictEqual(row.name, 'New Session');
  assert.strictEqual(row.description, 'Manual desc');
});

test('AC-1 a past date, a wrong weekday, a bad time and capacity 0 are each a Validation error', async () => {
  const { owner1Id, club1Id } = await seedTestData();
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
  const { owner1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  await assert.rejects(
    async () => await createSession(owner, { club_id: 9999, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    NotFound
  );
});

test('AC-10 a student gets NotAllowed', async () => {
  const { studentId, club1Id } = await seedTestData();
  const student = { id: studentId, role: 'student', email: 'student@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Desc', source: 'model' });

  await assert.rejects(
    async () => await createSession(student, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe }),
    NotAllowed
  );
});

test('AC-10 an owner of another club gets NotAllowed on create, update and cancel', async () => {
  const { owner2Id, club1Id, eventId } = await seedTestData();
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
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');

  await updateSession(owner, eventId, { room: 'Updated Room', time: '11:00' }, now);

  const rowRes = await pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
  const row = rowRes.rows[0];
  assert.strictEqual(row.room, 'Updated Room');
  assert.strictEqual(row.time, '11:00');
});

test('AC-8 capacity below the number of registrations gives Validation', async () => {
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');

  // Event has 1 registration already seeded. Setting capacity to 0.
  await assert.rejects(
    async () => await updateSession(owner, eventId, { capacity: 0 }, now),
    Validation
  );
});

test('AC-8 an edit after the registration deadline gives Conflict', async () => {
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const afterDeadline = new Date('2050-06-03T17:00:00Z');
  const deadline = getDeadlineDate('2050-06-06');
  const pastDeadline = new Date(deadline.getTime() + 1000);

  await assert.rejects(
    async () => await updateSession(owner, eventId, { room: 'New Room' }, pastDeadline),
    Conflict
  );
});

test('AC-8 cancel sets is_published to 0, keeps the registrations and works twice', async () => {
  const { owner1Id, eventId, studentId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };

  await cancelSession(owner, eventId);

  const eventRowRes = await pool.query('SELECT is_published FROM events WHERE id = $1', [eventId]);
  const eventRow = eventRowRes.rows[0];
  assert.strictEqual(eventRow.is_published, 0);

  const regCountRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [eventId]);
  const regCount = parseInt(regCountRes.rows[0].count, 10);
  assert.strictEqual(regCount, 1);

  // Works twice (idempotent / 24 / no error)
  await cancelSession(owner, eventId);
  const eventRow2Res = await pool.query('SELECT is_published FROM events WHERE id = $1', [eventId]);
  const eventRow2 = eventRow2Res.rows[0];
  assert.strictEqual(eventRow2.is_published, 0);
});

test('AC-12 without a description the suggestion comes from the fake and is not stored', async () => {
  const { owner1Id, club1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Suggested AI Desc', source: 'model' });

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe });

  assert.strictEqual(result.suggestion.text, 'Suggested AI Desc');
  assert.strictEqual(result.suggestion.source, 'model');

  const rowRes = await pool.query('SELECT description FROM events WHERE id = $1', [result.event.id]);
  const row = rowRes.rows[0];
  assert.strictEqual(row.description, null);
});

test('AC-12 when the fake returns source fallback the session is still created', async () => {
  const { owner1Id, club1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const fakeDescribe = async () => ({ text: 'Fallback desc', source: 'fallback' });

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10 }, now, { describe: fakeDescribe });

  assert.ok(result.event);
  assert.strictEqual(result.suggestion.source, 'fallback');
});

test('AC-12 with fields.description that text is stored and the fake is not called', async () => {
  const { owner1Id, club1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  let called = false;
  const fakeDescribe = async () => {
    called = true;
    return { text: 'Should not be called', source: 'model' };
  };

  const result = await createSession(owner, { club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday', time: '10:00', room: 'A', capacity: 10, description: 'Explicit desc' }, now, { describe: fakeDescribe });

  assert.strictEqual(called, false);
  const rowRes = await pool.query('SELECT description FROM events WHERE id = $1', [result.event.id]);
  const row = rowRes.rows[0];
  assert.strictEqual(row.description, 'Explicit desc');
});
const goodFields = (club1Id, over = {}) => ({
  club_id: club1Id, name: 'S', date: '2050-06-06', day: 'Monday',
  time: '10:00', room: 'A', capacity: 10, description: 'd', ...over
});

test('createSession rejects each invalid field with its own Validation message', async () => {
  const { owner1Id, club1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  const cases = [
    [{ name: '   ' }, 'Invalid name'],
    [{ name: 5 }, 'Invalid name'],
    [{ date: '2050-6-6' }, 'Invalid date format'],
    [{ date: undefined }, 'Invalid date format'],
    [{ date: '2050-02-30' }, 'Invalid real date'],
    [{ room: '  ' }, 'Invalid room'],
    [{ room: undefined }, 'Invalid room'],
    [{ time: undefined }, 'Invalid time format'],
    [{ capacity: 1.5 }, 'Invalid capacity']
  ];
  for (const [over, message] of cases) {
    await assert.rejects(
      async () => await createSession(owner, goodFields(club1Id, over), now),
      (err) => err instanceof Validation && err.message === message,
      message
    );
  }
});

test('createSession with a whitespace description asks the describer, and is_published 0 is kept', async () => {
  const { owner1Id, club1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  const now = new Date('2050-05-20T12:00:00Z');
  let called = 0;
  const describe = async () => { called++; return { text: 'x', source: 'model' }; };

  const result = await createSession(
    owner,
    goodFields(club1Id, { description: '   ', is_published: 0 }),
    now,
    { describe }
  );
  assert.strictEqual(called, 1);
  assert.strictEqual(result.event.is_published, 0);
  assert.strictEqual(result.event.description, null);
});

test('createSession with no fields at all gives NotFound for the club', async () => {
  const { owner1Id } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner', email: 'owner1@uni.edu' };
  await assert.rejects(async () => await createSession(owner, undefined), NotFound);
});

test('updateSession: a student gets NotAllowed and a missing event gives NotFound', async () => {
  const { studentId, owner1Id, eventId } = await seedTestData();
  const student = { id: studentId, role: 'student' };
  const owner = { id: owner1Id, role: 'club_owner' };
  const now = new Date('2050-05-20T12:00:00Z');
  await assert.rejects(async () => await updateSession(student, eventId, { room: 'X' }, now), NotAllowed);
  await assert.rejects(async () => await updateSession(owner, 999999, { room: 'X' }, now), NotFound);
});

test('updateSession rejects each invalid field with its own Validation message', async () => {
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner' };
  const now = new Date('2050-05-20T12:00:00Z');
  const cases = [
    [{ name: '  ' }, 'Invalid name'],
    [{ date: '2050-6-6' }, 'Invalid date format'],
    [{ date: '2050-02-30' }, 'Invalid real date'],
    [{ date: '2050-05-01', day: 'Sunday' }, 'Date cannot be in the past'],
    [{ date: '2050-06-06', day: 'Tuesday' }, 'Day does not match date weekday'],
    [{ time: '25:00' }, 'Invalid time format'],
    [{ room: '  ' }, 'Invalid room'],
    [{ capacity: 0 }, 'Invalid capacity']
  ];
  for (const [fields, message] of cases) {
    await assert.rejects(
      async () => await updateSession(owner, eventId, fields, now),
      (err) => err instanceof Validation && err.message === message,
      message
    );
  }
});

test('updateSession with a valid date and matching day, and with only a description, changes the row', async () => {
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner' };
  const now = new Date('2050-05-20T12:00:00Z');

  const moved = await updateSession(owner, eventId, { date: '2050-06-13', day: 'Monday' }, now);
  assert.strictEqual(moved.date, '2050-06-13');

  const described = await updateSession(owner, eventId, { description: '  New text  ' }, now);
  assert.strictEqual(described.description, 'New text');
});

test('cancelSession: a student gets NotAllowed and a missing event gives NotFound', async () => {
  const { studentId, owner1Id, eventId } = await seedTestData();
  await assert.rejects(async () => await cancelSession({ id: studentId, role: 'student' }, eventId), NotAllowed);
  await assert.rejects(async () => await cancelSession({ id: owner1Id, role: 'club_owner' }, 999999), NotFound);
});
test('updateSession: a valid capacity that is below the current registrations gives Validation and keeps the old capacity', async () => {
  const { owner1Id, eventId } = await seedTestData();
  const owner = { id: owner1Id, role: 'club_owner' };
  const now = new Date('2050-05-20T12:00:00Z');

  // The seed has one registration. Add a second student so 2 are registered.
  const hash = 'salt:hash';
  const second = await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id',
    ['student2@uni.edu', hash, 'student', 'Graduate']
  );
  await pool.query(
    'INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)',
    [second.rows[0].id, eventId, '2050-06-01T11:00:00Z']
  );

  await assert.rejects(
    async () => await updateSession(owner, eventId, { capacity: 1 }, now),
    (err) => err instanceof Validation &&
      err.message === 'Capacity cannot be below current number of registrations'
  );

  const row = await pool.query('SELECT capacity FROM events WHERE id = $1', [eventId]);
  assert.strictEqual(row.rows[0].capacity, 30);

  // Exactly equal to the number of registrations is allowed.
  const updated = await updateSession(owner, eventId, { capacity: 2 }, now);
  assert.strictEqual(updated.capacity, 2);
});