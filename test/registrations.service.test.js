import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';

const tmpDbPath = path.join(os.tmpdir(), `test-registrations-${Date.now()}-${crypto.randomUUID()}.sqlite`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret';

const dbModule = await import('../src/data/db.js');
const db = dbModule.default;
dbModule.runMigrations();

const {
  registerForSession,
  cancelRegistration,
  NotFound,
  NotAllowed,
  Conflict
} = await import('../src/services/registrations.js');

function seedTestData() {
  db.exec('DELETE FROM registrations;');
  db.exec('DELETE FROM events;');
  db.exec('DELETE FROM clubs;');
  db.exec('DELETE FROM users;');

  const hash = 'salt:hash';
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  const student1Id = insertUser.run('student1@uni.edu', hash, 'student', 'Undergraduate').lastInsertRowid;
  const student2Id = insertUser.run('student2@uni.edu', hash, 'student', 'Graduate').lastInsertRowid;
  const ownerId = insertUser.run('owner@uni.edu', hash, 'club_owner', null).lastInsertRowid;

  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const clubId = insertClub.run('Test Club', ownerId).lastInsertRowid;

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  // Event date: Monday 2026-12-14. Week before Friday 18:00 is 2026-12-11T18:00:00.
  const eventId = insertEvent.run(clubId, 'Test Session', '2026-12-14', 'Monday', '14:00', 'Room 1', 2, 1).lastInsertRowid;
  const fullEventId = insertEvent.run(clubId, 'Full Session', '2026-12-14', 'Monday', '15:00', 'Room 2', 1, 1).lastInsertRowid;

  return { student1Id, student2Id, ownerId, clubId, eventId, fullEventId };
}

test('AC-22 AC-3 success creates one row', async () => {
  const { student1Id, eventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');
  
  const regId = await registerForSession(student1Id, eventId, now);
  assert.ok(regId);

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(eventId).count;
  assert.strictEqual(count, 1);
});

test('AC-23 AC-4 full session refused with Conflict and no row', async () => {
  const { student1Id, student2Id, fullEventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  // Fill capacity (capacity = 1)
  await registerForSession(student1Id, fullEventId, now);

  await assert.rejects(
    async () => await registerForSession(student2Id, fullEventId, now),
    Conflict
  );

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(fullEventId).count;
  assert.strictEqual(count, 1);
});

test('AC-24 AC-6 duplicate refused with Conflict and one row', async () => {
  const { student1Id, eventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await registerForSession(student1Id, eventId, now);

  await assert.rejects(
    async () => await registerForSession(student1Id, eventId, now),
    Conflict
  );

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE user_id = ? AND event_id = ?').get(student1Id, eventId).count;
  assert.strictEqual(count, 1);
});

test('AC-25 AC-13 after Friday 18:00 Europe/Sofia of the previous week refused with Conflict', async () => {
  const { student1Id, student2Id, eventId } = seedTestData();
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
  const { student1Id } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await assert.rejects(
    async () => await registerForSession(student1Id, 99999, now),
    NotFound
  );
});

test('AC-28 AC-5 own cancel before deadline deletes the row', async () => {
  const { student1Id, eventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const regId = await registerForSession(student1Id, eventId, now);
  
  await cancelRegistration(student1Id, regId, now);

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.strictEqual(reg, undefined);
});

test('AC-29 cancelling another student\'s registration gives NotAllowed and the row stays', async () => {
  const { student1Id, student2Id, eventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  const regId = await registerForSession(student1Id, eventId, now);

  await assert.rejects(
    async () => await cancelRegistration(student2Id, regId, now),
    NotAllowed
  );

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.ok(reg);
});

test('AC-30 cancel after deadline gives Conflict and the row stays', async () => {
  const { student1Id, eventId } = seedTestData();
  const beforeDeadline = new Date('2026-12-10T12:00:00Z');
  const regId = await registerForSession(student1Id, eventId, beforeDeadline);

  const afterDeadline = new Date('2026-12-11T16:00:01Z');
  await assert.rejects(
    async () => await cancelRegistration(student1Id, regId, afterDeadline),
    Conflict
  );

  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
  assert.ok(reg);
});

test('AC-32 club owner gives NotAllowed and no row', async () => {
  const { ownerId, eventId } = seedTestData();
  const now = new Date('2026-12-10T12:00:00Z');

  await assert.rejects(
    async () => await registerForSession(ownerId, eventId, now),
    NotAllowed
  );

  const count = db.prepare('SELECT COUNT(*) as count FROM registrations WHERE event_id = ?').get(eventId).count;
  assert.strictEqual(count, 0);
});
