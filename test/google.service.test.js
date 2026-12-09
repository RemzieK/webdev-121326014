import test from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpDbPath = path.join(os.tmpdir(), `test-google-service-${Date.now()}-${crypto.randomUUID()}.sqlite`);
process.env.DATABASE_PATH = tmpDbPath;
process.env.SESSION_SECRET = 'test-session-secret';

const dbModule = await import('../src/data/db.js');
const db = dbModule.default;
dbModule.runMigrations();

const { signInWithGoogle, authenticateUser } = await import('../src/services/auth.js');
const { Validation } = await import('../src/services/sessions.js');

function seedUser(email, passwordHash, role = 'student', studyLevel = 'Undergraduate') {
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  return insertUser.run(email, passwordHash, role, studyLevel).lastInsertRowid;
}

test('AC-11 an existing password account with the same verified e-mail is linked, users still has one row and google_id is stored', async () => {
  db.exec('DELETE FROM users;');
  seedUser('existing@uni.edu', 'salt:hash', 'student', 'Undergraduate');

  const profile = { sub: 'google-sub-123', email: 'existing@uni.edu', email_verified: true };
  const user = await signInWithGoogle(profile);

  assert.ok(user);
  assert.strictEqual(user.email, 'existing@uni.edu');

  const users = db.prepare('SELECT * FROM users').all();
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, 'google-sub-123');
});

test('AC-11 the same google_id signs into the same account again with no new row', async () => {
  db.exec('DELETE FROM users;');
  const profile = { sub: 'google-sub-456', email: 'googleuser@uni.edu', email_verified: true };

  const user1 = await signInWithGoogle(profile);
  const user2 = await signInWithGoogle(profile);

  assert.strictEqual(user1.id, user2.id);

  const users = db.prepare('SELECT * FROM users').all();
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, 'google-sub-456');
});

test('AC-15 a new Google user creates one student row with password_hash "!google"', async () => {
  db.exec('DELETE FROM users;');
  const profile = { sub: 'google-sub-789', email: 'brandnew@uni.edu', email_verified: true };

  const user = await signInWithGoogle(profile);
  assert.ok(user);
  assert.strictEqual(user.role, 'student');

  const dbUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  assert.strictEqual(dbUser.password_hash, '!google');
  assert.strictEqual(dbUser.google_id, 'google-sub-789');

  const users = db.prepare('SELECT * FROM users').all();
  assert.strictEqual(users.length, 1);
});

test('AC-15 an unverified e-mail that matches an existing account is refused and creates no row', async () => {
  db.exec('DELETE FROM users;');
  seedUser('victim@uni.edu', 'salt:hash', 'student', 'Undergraduate');

  const profile = { sub: 'attacker-sub', email: 'victim@uni.edu', email_verified: false };

  await assert.rejects(
    async () => await signInWithGoogle(profile),
    Validation
  );

  const users = db.prepare('SELECT * FROM users').all();
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, null);
});

test('AC-15 an unverified e-mail with no existing account is refused', async () => {
  db.exec('DELETE FROM users;');
  const profile = { sub: 'unverified-sub', email: 'unverified@uni.edu', email_verified: false };

  await assert.rejects(
    async () => await signInWithGoogle(profile),
    Validation
  );

  const users = db.prepare('SELECT * FROM users').all();
  assert.strictEqual(users.length, 0);
});

test('AC-15 a Google-created user cannot sign in with a password (use the existing password check from auth.js with any password)', async () => {
  db.exec('DELETE FROM users;');
  const profile = { sub: 'google-only-sub', email: 'gonly@uni.edu', email_verified: true };
  await signInWithGoogle(profile);

  const resultRandom = await authenticateUser('gonly@uni.edu', 'somepassword123');
  assert.strictEqual(resultRandom.success, false);

  const resultGoogle = await authenticateUser('gonly@uni.edu', '!google');
  assert.strictEqual(resultGoogle.success, false);
});
