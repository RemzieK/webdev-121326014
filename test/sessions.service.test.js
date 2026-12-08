import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';

const tmpDbPath = path.join(os.tmpdir(), `test-sessions-service-${Date.now()}-${crypto.randomUUID()}.sqlite`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret';

const dbModule = await import('../src/data/db.js');
const db = dbModule.default;
dbModule.runMigrations();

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

function seedTestData() {
  db.exec('DELETE FROM registrations;');
  db.exec('DELETE FROM events;');
  db.exec('DELETE FROM clubs;');
  db.exec('DELETE FROM users;');

  const hash = 'salt:hash';
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  const student1Id = insertUser.run('student1@uni.edu', hash, 'student', 'Undergraduate').lastInsertRowid;
  const student2Id = insertUser.run('student2@uni.edu', hash, 'student', 'Graduate').lastInsertRowid;
  const owner1Id = insertUser.run('owner1@uni.edu', hash, 'club_owner', null).lastInsertRowid;
  const owner2Id = insertUser.run('owner2@uni.edu', hash, 'club_owner', null).lastInsertRowid;

  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const club1Id = insertClub.run('Club One', owner1Id).lastInsertRowid;
  const club2Id = insertClub.run('Club Two', owner2Id).lastInsertRowid;

  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  // Session on 2050-06-06 (Monday). Deadline is Friday 2050-06-03 18:00 Europe/Sofia.
  const event1Id = insertEvent.run(club1Id, 'Session One', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1).lastInsertRowid;
  // Event on 2050-06-13 (next week)
  const event2Id = insertEvent.run(club1Id, 'Session Two Next Week', '2050-06-13', 'Monday', '10:00', 'Room B', 30, 1).lastInsertRowid;
  // Club 2 event on 2050-06-06
  const event3Id = insertEvent.run(club2Id, 'Club Two Session', '2050-06-06', 'Monday', '12:00', 'Room C', 30, 1).lastInsertRowid;

  const insertReg = db.prepare('INSERT INTO registrations (user_id, event_id, registered_at) VALUES (?, ?, ?)');
  insertReg.run(student1Id, event1Id, '2050-06-01T10:00:00Z');
  insertReg.run(student2Id, event1Id, '2050-06-01T11:00:00Z');
  insertReg.run(student1Id, event3Id, '2050-06-01T12:00:00Z');

  return { student1Id, student2Id, owner1Id, owner2Id, club1Id, club2Id, event1Id, event2Id, event3Id };
}

test('AC-2 upcoming sessions have club name, date, time, room and available places', async () => {
  const { owner1Id } = seedTestData();
  const caller = resolveCaller('student1@uni.edu');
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

test('AC-7 club owner gets names and study levels only for sessions whose deadline has passed, and not for others', async () => {
  const seed = seedTestData();
  const owner = resolveCaller('owner1@uni.edu');

  // Before deadline: 2050-05-20T12:00:00Z (deadline is Friday 2050-06-03 18:00 Europe/Sofia)
  const beforeNow = new Date('2050-05-20T12:00:00Z');
  const regsBefore = await listClubRegistrations(owner, beforeNow);
  for (const sessionRegs of regsBefore) {
    assert.deepStrictEqual(sessionRegs.registrations, []);
  }

  // After deadline: 2050-06-04T12:00:00Z
  const afterNow = new Date('2050-06-04T12:00:00Z');
  const regsAfter = await listClubRegistrations(owner, afterNow);
  const sessionOneRegs = regsAfter.find(s => s.event_id === seed.event1Id || s.id === seed.event1Id || s.name === 'Session One');
  assert.ok(sessionOneRegs);
  // Session One must have exactly one registration with email student1@uni.edu and study_level Undergraduate (or check registered students)
  assert.strictEqual(sessionOneRegs.registrations.length, 1);
  assert.strictEqual(sessionOneRegs.registrations[0].email, 'student1@uni.edu');
  assert.strictEqual(sessionOneRegs.registrations[0].study_level, 'Undergraduate');
});

test('AC-7 club owner never sees registrations of another owner\'s club', async () => {
  seedTestData();
  const owner1 = resolveCaller('owner1@uni.edu');
  const owner2 = resolveCaller('owner2@uni.edu');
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
  seedTestData();
  const student = resolveCaller('student1@uni.edu');
  const now = new Date('2050-06-04T12:00:00Z');

  await assert.rejects(
    async () => await listClubRegistrations(student, now),
    NotAllowed
  );
});

test('AC-9 a student sees only their own registrations', async () => {
  seedTestData();
  const student1 = resolveCaller('student1@uni.edu');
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
  seedTestData();
  const owner = resolveCaller('owner1@uni.edu');

  await assert.rejects(
    async () => await listMyRegistrations(owner),
    NotAllowed
  );
});

test('Error cases: unknown event, unknown email, invalid week', async () => {
  seedTestData();
  const student = resolveCaller('student1@uni.edu');
  const now = new Date('2050-05-20T12:00:00Z');

  // Unknown event gives NotFound
  await assert.rejects(
    async () => await getSessionDetails(student, 99999),
    NotFound
  );

  // Unknown email gives NotAllowed (synchronous resolveCaller)
  assert.throws(
    () => resolveCaller('unknown@uni.edu'),
    NotAllowed
  );

  // Invalid week gives Validation
  await assert.rejects(
    async () => await listUpcomingSessions(student, 'not-a-week', now),
    Validation
  );
});
