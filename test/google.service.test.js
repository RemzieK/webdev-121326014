import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

const { signInWithGoogle, authenticateUser } = await import('../src/services/auth.js');
const { Validation } = await import('../src/services/sessions.js');

test.after(async () => {
  await pool.end();
});

async function seedUser(email, passwordHash, role = 'student', studyLevel = 'Undergraduate') {
  const res = await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id',
    [email, passwordHash, role, studyLevel]
  );
  return res.rows[0].id;
}

test('AC-11 an existing password account with the same verified e-mail is linked, users still has one row and google_id is stored', async () => {
  await cleanDb();
  await seedUser('existing@uni.edu', 'salt:hash', 'student', 'Undergraduate');

  const profile = { sub: 'google-sub-123', email: 'existing@uni.edu', email_verified: true };
  const user = await signInWithGoogle(profile);

  assert.ok(user);
  assert.strictEqual(user.email, 'existing@uni.edu');

  const usersRes = await pool.query('SELECT * FROM users');
  const users = usersRes.rows;
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, 'google-sub-123');
});

test('AC-11 the same google_id signs into the same account again with no new row', async () => {
  await cleanDb();
  const profile = { sub: 'google-sub-456', email: 'googleuser@uni.edu', email_verified: true };

  const user1 = await signInWithGoogle(profile);
  const user2 = await signInWithGoogle(profile);

  assert.strictEqual(user1.id, user2.id);

  const usersRes = await pool.query('SELECT * FROM users');
  const users = usersRes.rows;
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, 'google-sub-456');
});

test('AC-15 a new Google user creates one student row with password_hash "!google"', async () => {
  await cleanDb();
  const profile = { sub: 'google-sub-789', email: 'brandnew@uni.edu', email_verified: true };

  const user = await signInWithGoogle(profile);
  assert.ok(user);
  assert.strictEqual(user.role, 'student');

  const dbUserRes = await pool.query('SELECT * FROM users WHERE id = $1', [user.id]);
  const dbUser = dbUserRes.rows[0];
  assert.strictEqual(dbUser.password_hash, '!google');
  assert.strictEqual(dbUser.google_id, 'google-sub-789');

  const usersRes = await pool.query('SELECT * FROM users');
  const users = usersRes.rows;
  assert.strictEqual(users.length, 1);
});

test('AC-15 an unverified e-mail that matches an existing account is refused and creates no row', async () => {
  await cleanDb();
  await seedUser('victim@uni.edu', 'salt:hash', 'student', 'Undergraduate');

  const profile = { sub: 'attacker-sub', email: 'victim@uni.edu', email_verified: false };

  await assert.rejects(
    async () => await signInWithGoogle(profile),
    Validation
  );

  const usersRes = await pool.query('SELECT * FROM users');
  const users = usersRes.rows;
  assert.strictEqual(users.length, 1);
  assert.strictEqual(users[0].google_id, null);
});

test('AC-15 an unverified e-mail with no existing account is refused', async () => {
  await cleanDb();
  const profile = { sub: 'unverified-sub', email: 'unverified@uni.edu', email_verified: false };

  await assert.rejects(
    async () => await signInWithGoogle(profile),
    Validation
  );

  const usersRes = await pool.query('SELECT * FROM users');
  const users = usersRes.rows;
  assert.strictEqual(users.length, 0);
});

test('AC-15 a Google-created user cannot sign in with a password (use the existing password check from auth.js with any password)', async () => {
  await cleanDb();
  const profile = { sub: 'google-only-sub', email: 'gonly@uni.edu', email_verified: true };
  await signInWithGoogle(profile);

  const resultRandom = await authenticateUser('gonly@uni.edu', 'somepassword123');
  assert.strictEqual(resultRandom.success, false);

  const resultGoogle = await authenticateUser('gonly@uni.edu', '!google');
  assert.strictEqual(resultGoogle.success, false);
});
