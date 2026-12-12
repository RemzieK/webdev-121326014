import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

const {
  listUpcomingSessions,
  getSessionDetails,
  listMyRegistrations,
  listClubRegistrations,
  resolveCaller,
  NotFound,
  NotAllowed,
  Validation
} = await import('../src/services/sessions.js');

test.after(async () => {
  await pool.end();
});

async function seedTestData() {
  await cleanDb();

  const hash = 'salt:hash';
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

  // Session on 2050-06-06 (Monday). Deadline is Friday 2050-06-03 18:00 Europe/Sofia.
  const eventRes1 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Session One', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1]);
  const event1Id = eventRes1.rows[0].id;

  // Event on 2050-06-13 (next week)
  const eventRes2 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club1Id, 'Session Two Next Week', '2050-06-13', 'Monday', '10:00', 'Room B', 30, 1]);
  const event2Id = eventRes2.rows[0].id;

  // Club 2 event on 2050-06-06
  const eventRes3 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [club2Id, 'Club Two Session', '2050-06-06', 'Monday', '12:00', 'Room C', 30, 1]);
  const event3Id = eventRes3.rows[0].id;

  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, event1Id, '2050-06-01T10:00:00Z']);
  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student2Id, event1Id, '2050-06-01T11:00:00Z']);
  await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, event3Id, '2050-06-01T12:00:00Z']);

  return { student1Id, student2Id, owner1Id, owner2Id, club1Id, club2Id, event1Id, event2Id, event3Id };
}

test('AC-2 upcoming sessions have club name, date, time, room and available places', async () => {
  const { owner1Id } = await seedTestData();
  const caller = await resolveCaller('student1@uni.edu');
  const now = new Date('2050-05-20T12:00:00Z');

  const sessions = await listUpcomingSessions(caller, '2050-06-06', now);
  assert.ok(sessions.length > 0);

  // Verify event on 2050-06-13 is not returned for week 2050-06-06
  const weekDates = sessions.map(s => s.date);
  assert.strictEqual(weekDates.includes('2050-06-13'), false);

  for (const s of sessions) {
    assert.ok(typeof s.club_name === 'string');
    assert.ok(typeof s.name === 'string');
    assert.ok(typeof s.date === 'string');
    assert.ok(typeof s.time === 'string');
    assert.ok(typeof s.room === 'string');
    assert.ok(typeof s.available_places === 'number');
  }
});

test('AC-7 club owner gets names and study levels as soon as students register, and not for others', async () => {
  const seed = await seedTestData();
  const owner = await resolveCaller('owner1@uni.edu');

  // The owner now sees registrations as soon as they exist, before the deadline too
  const beforeNow = new Date('2050-05-20T12:00:00Z');
  const regsBefore = await listClubRegistrations(owner, beforeNow);
  const first = regsBefore.find(s => s.name === 'Session One');
  assert.strictEqual(first.registrations.length, 2);
  const second = regsBefore.find(s => s.name === 'Session Two Next Week');
  assert.deepStrictEqual(second.registrations, []);

  // After deadline: 2050-06-04T12:00:00Z
  const afterNow = new Date('2050-06-04T12:00:00Z');
  const regsAfter = await listClubRegistrations(owner, afterNow);
  const sessionOneRegs = regsAfter.find(s => s.event_id === seed.event1Id || s.id === seed.event1Id || s.name === 'Session One');
  assert.ok(sessionOneRegs);
  const sortedRegs = [...sessionOneRegs.registrations].sort((a, b) => a.email.localeCompare(b.email));
  const expectedRegs = [
    { email: 'student1@uni.edu', study_level: 'Undergraduate' },
    { email: 'student2@uni.edu', study_level: 'Graduate' }
  ].sort((a, b) => a.email.localeCompare(b.email));
  assert.deepStrictEqual(sortedRegs, expectedRegs);
});

test('AC-7 club owner never sees registrations of another owner\'s club', async () => {
  await seedTestData();
  const owner1 = await resolveCaller('owner1@uni.edu');
  const owner2 = await resolveCaller('owner2@uni.edu');
  const afterNow = new Date('2050-06-04T12:00:00Z');

  const regs1 = await listClubRegistrations(owner1, afterNow);
  const regs2 = await listClubRegistrations(owner2, afterNow);

  assert.ok(regs1.length > 0);
  assert.ok(regs2.length > 0);

  // Ensure owner1 does not see owner2's club sessions/registrations and vice versa
  for (const r of regs1) {
    assert.notStrictEqual(r.club_name, 'Club Two');
  }
  for (const r of regs2) {
    assert.notStrictEqual(r.club_name, 'Club One');
  }
});

test('AC-7 a student gets NotAllowed when calling listClubRegistrations', async () => {
  await seedTestData();
  const student = await resolveCaller('student1@uni.edu');
  const now = new Date('2050-06-04T12:00:00Z');

  await assert.rejects(
    async () => await listClubRegistrations(student, now),
    NotAllowed
  );
});

test('AC-9 a student sees only their own registrations', async () => {
  await seedTestData();
  const student1 = await resolveCaller('student1@uni.edu');
  const regs = await listMyRegistrations(student1);

  assert.strictEqual(regs.length, 2);
  for (const r of regs) {
    assert.ok(typeof r.name === 'string');
    assert.ok(typeof r.date === 'string');
    assert.ok(typeof r.time === 'string');
    assert.ok(typeof r.room === 'string');
    // Do not assert on user_id
  }
});

test('AC-9 a club owner gets NotAllowed when calling listMyRegistrations', async () => {
  await seedTestData();
  const owner = await resolveCaller('owner1@uni.edu');

  await assert.rejects(
    async () => await listMyRegistrations(owner),
    NotAllowed
  );
});

test('Error cases: unknown event, unknown email, invalid week', async () => {
  await seedTestData();
  const student = await resolveCaller('student1@uni.edu');
  const now = new Date('2050-05-20T12:00:00Z');

  // Unknown event gives NotFound
  await assert.rejects(
    async () => await getSessionDetails(student, 99999),
    NotFound
  );

  // Unknown email gives NotAllowed
  await assert.rejects(
    async () => await resolveCaller('unknown@uni.edu'),
    NotAllowed
  );

  // Invalid week gives Validation
  await assert.rejects(
    async () => await listUpcomingSessions(student, 'not-a-week', now),
    Validation
  );
});
test('resolveCaller with an empty e-mail gives NotAllowed', async () => {
  await assert.rejects(
    async () => await resolveCaller(''),
    (err) => err instanceof NotAllowed && err.message === 'No email provided'
  );
});

test('listUpcomingSessions with a date that is not a Monday gives Validation', async () => {
  const caller = { id: 1, role: 'student' };
  // 2050-06-07 is a Tuesday
  await assert.rejects(
    async () => await listUpcomingSessions(caller, '2050-06-07'),
    (err) => err instanceof Validation && err.message === 'Invalid week date or not a Monday'
  );
  // wrong format and non-string week
  await assert.rejects(async () => await listUpcomingSessions(caller, '2050-6-6'), Validation);
  await assert.rejects(async () => await listUpcomingSessions(caller, 20500606), Validation);
});

test('listUpcomingSessions without a week uses the Monday of the current week, also on a Sunday', async () => {
  const { event1Id } = await seedTestData();
  const caller = await resolveCaller('student1@uni.edu');

  // 2050-06-08 is a Wednesday, 2050-06-12 is a Sunday: both belong to the week of Monday 2050-06-06
  for (const now of ['2050-06-08T10:00:00Z', '2050-06-12T10:00:00Z']) {
    const sessions = await listUpcomingSessions(caller, undefined, new Date(now));
    const ids = sessions.map((s) => s.id);
    assert.ok(ids.includes(event1Id), `Session One must be listed for now=${now}`);
    assert.ok(sessions.every((s) => s.date === '2050-06-06'), 'only that week is returned');
  }
});

test('getSessionDetails: an unpublished event is hidden from students but visible to its owner', async () => {
  const { event1Id } = await seedTestData();
  await pool.query('UPDATE events SET is_published = 0 WHERE id = $1', [event1Id]);

  const student = await resolveCaller('student1@uni.edu');
  const owner1 = await resolveCaller('owner1@uni.edu');
  const owner2 = await resolveCaller('owner2@uni.edu');

  await assert.rejects(async () => await getSessionDetails(student, event1Id), NotFound);
  await assert.rejects(async () => await getSessionDetails(owner2, event1Id), NotFound);

  const details = await getSessionDetails(owner1, event1Id);
  assert.strictEqual(details.id, event1Id);
  assert.strictEqual(details.available_places, 28);
});