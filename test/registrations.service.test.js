import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

const {
  registerForSession,
  cancelRegistration,
  NotFound,
  NotAllowed,
  Conflict
} = await import('../src/services/registrations.js');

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

  const userRes3 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner@uni.edu', hash, 'club_owner', null]);
  const ownerId = userRes3.rows[0].id;

  const clubRes = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Test Club', ownerId]);
  const clubId = clubRes.rows[0].id;

  // Event date: Monday 2026-12-14. Week before Friday 18:00 is 2026-12-11T18:00:00.
  const eventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Test Session', '2026-12-14', 'Monday', '14:00', 'Room 1', 2, 1]);
  const eventId = eventRes.rows[0].id;

  const fullEventRes = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Full Session', '2026-12-14', 'Monday', '15:00', 'Room 2', 1, 1]);
  const fullEventId = fullEventRes.rows[0].id;

  return { student1Id, student2Id, ownerId, clubId, eventId, fullEventId };
}

test('AC-22 AC-3 success creates one row', async () => {
  const { student1Id, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const regId = await registerForSession(student1Id, eventId, now);
  assert.ok(regId);

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [eventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-23 AC-4 full session refused with Conflict and no row', async () => {
  const { student1Id, student2Id, fullEventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  // Fill capacity (capacity = 1)
  await registerForSession(student1Id, fullEventId, now);

  await assert.rejects(
    async () => await registerForSession(student2Id, fullEventId, now),
    Conflict
  );

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [fullEventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-24 AC-6 duplicate refused with Conflict and one row', async () => {
  const { student1Id, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await registerForSession(student1Id, eventId, now);

  await assert.rejects(
    async () => await registerForSession(student1Id, eventId, now),
    Conflict
  );

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE user_id = $1 AND event_id = $2', [student1Id, eventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 1);
});

test('AC-25 AC-13 after Friday 18:00 Europe/Sofia of the previous week refused with Conflict', async () => {
  const { student1Id, student2Id, eventId } = await seedTestData();
  // Event date is 2026-12-14 (Monday).
  // Prior week Friday 18:00 Europe/Sofia (UTC+2 in Dec: 18:00 local = 16:00 UTC).
  // Just before deadline: 2026-12-11T15:59:59Z (17:59:59 Sofia)
  const beforeDeadline = new Date('2026-12-11T15:59:59Z');
  const regId = await registerForSession(student1Id, eventId, beforeDeadline);
  assert.ok(regId);

  // Just after deadline: 2026-12-11T16:00:01Z (18:00:01 Sofia)
  const afterDeadline = new Date('2026-12-11T16:00:01Z');
  await assert.rejects(
    async () => await registerForSession(student2Id, eventId, afterDeadline),
    Conflict
  );
});

test('AC-26 missing event gives NotFound', async () => {
  const { student1Id } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await assert.rejects(
    async () => await registerForSession(student1Id, 99999, now),
    NotFound
  );
});

test('AC-28 AC-5 own cancel before deadline deletes the row', async () => {
  const { student1Id, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const regId = await registerForSession(student1Id, eventId, now);

  await cancelRegistration(student1Id, regId, now);

  const regRes = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  const reg = regRes.rows[0];
  assert.strictEqual(reg, undefined);
});

test('AC-29 cancelling another student\'s registration gives NotAllowed and the row stays', async () => {
  const { student1Id, student2Id, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const regId = await registerForSession(student1Id, eventId, now);

  await assert.rejects(
    async () => await cancelRegistration(student2Id, regId, now),
    NotAllowed
  );

  const regRes = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  const reg = regRes.rows[0];
  assert.ok(reg);
});

test('AC-30 cancel after deadline gives Conflict and the row stays', async () => {
  const { student1Id, eventId } = await seedTestData();
  const beforeDeadline = new Date('2026-12-10T12:00:00Z');
  const regId = await registerForSession(student1Id, eventId, beforeDeadline);

  const afterDeadline = new Date('2026-12-11T16:00:01Z');
  await assert.rejects(
    async () => await cancelRegistration(student1Id, regId, afterDeadline),
    Conflict
  );

  const regRes = await pool.query('SELECT * FROM registrations WHERE id = $1', [regId]);
  const reg = regRes.rows[0];
  assert.ok(reg);
});

test('AC-32 club owner gives NotAllowed and no row', async () => {
  const { ownerId, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await assert.rejects(
    async () => await registerForSession(ownerId, eventId, now),
    NotAllowed
  );

  const countRes = await pool.query('SELECT COUNT(*) as count FROM registrations WHERE event_id = $1', [eventId]);
  const count = parseInt(countRes.rows[0].count, 10);
  assert.strictEqual(count, 0);
});

test('concurrent registrations for a capacity-1 event: one succeeds, one gets Conflict', async () => {
  const { student1Id, student2Id, fullEventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const results = await Promise.allSettled([
    registerForSession(student1Id, fullEventId, now),
    registerForSession(student2Id, fullEventId, now)
  ]);

  const successes = results.filter(r => r.status === 'fulfilled');
  const rejections = results.filter(r => r.status === 'rejected');

  assert.strictEqual(successes.length, 1);
  assert.strictEqual(rejections.length, 1);
  assert.ok(rejections[0].reason instanceof Conflict);
});
test('registration is refused with NotFound when the locked insert finds no event', async (t) => {
  const { student1Id, eventId } = await seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const statements = [];
  let released = 0;
  const fakeClient = {
    query: async (sql) => {
      statements.push(sql);
      return { rows: [] };            // BEGIN, the FOR UPDATE lookup and ROLLBACK all answer "nothing"
    },
    release: () => { released++; }
  };
    const realConnect = pool.connect.bind(pool);
  t.mock.method(pool, 'connect', (...args) => {
    if (typeof args[0] === 'function') return realConnect(...args);
    return Promise.resolve(fakeClient);
  });

  await assert.rejects(
    async () => await registerForSession(student1Id, eventId, now),
    (err) => err instanceof NotFound && err.message === 'Event not found'
  );

  assert.ok(statements.some((s) => s.includes('FOR UPDATE')), 'the locked lookup must run');
  assert.strictEqual(statements.at(-1), 'ROLLBACK', 'the transaction must be rolled back');
  assert.strictEqual(released, 1, 'the connection must be released');

  t.mock.restoreAll();
  const countRes = await pool.query('SELECT COUNT(*) AS count FROM registrations WHERE event_id = $1', [eventId]);
  assert.strictEqual(parseInt(countRes.rows[0].count, 10), 0);
});