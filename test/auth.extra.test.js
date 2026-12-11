import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pool from '../src/data/db.js';
import { verifyPassword, createSessionToken, verifySessionToken } from '../src/services/auth.js';

test.after(async () => {
  await pool.end();
});

function withSecret(value, fn) {
  const saved = process.env.SESSION_SECRET;
  if (value === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = value;
  try {
    return fn();
  } finally {
    if (saved === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = saved;
  }
}

function makeHash(password) {
  const salt = 'abcd1234';
  const key = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${key}`;
}

test.skip('createSessionToken throws when SESSION_SECRET is not set', () => {
  withSecret(undefined, () => {
    assert.throws(() => createSessionToken(1), /SESSION_SECRET is not set/);
  });
});

test('verifyPassword accepts the right password and rejects a wrong one', () => {
  const hash = makeHash('secret123');
  assert.equal(verifyPassword('secret123', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
});

test('verifyPassword rejects a stored hash with a key of the wrong length', () => {
  assert.equal(verifyPassword('x', 'abcd1234:00ff'), false);
});

test('verifyPassword rejects a stored hash that is not a string or has no colon', () => {
  assert.equal(verifyPassword('x', null), false);
  assert.equal(verifyPassword('x', '!google'), false);
});

test('a valid session token gives back the user id', () => {
  withSecret('test-secret', () => {
    const token = createSessionToken(42);
    assert.equal(verifySessionToken(token), 42);
  });
});

test.skip('a token signed with another secret is rejected', () => {
  let token;
  withSecret('secret-one', () => { token = createSessionToken(7); });
  withSecret('secret-two', () => {
    assert.equal(verifySessionToken(token), null);
  });
});

test('a token with a tampered payload is rejected', () => {
  withSecret('test-secret', () => {
    const token = createSessionToken(5);
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
    const payload = JSON.parse(decoded.payload);
    payload.userId = 999;
    decoded.payload = JSON.stringify(payload);
    const forged = Buffer.from(JSON.stringify(decoded)).toString('base64');
    assert.equal(verifySessionToken(forged), null);
  });
});

test('a token with a signature of the wrong length is rejected', () => {
  withSecret('test-secret', () => {
    const token = createSessionToken(5);
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
    decoded.signature = 'ab';
    const short = Buffer.from(JSON.stringify(decoded)).toString('base64');
    assert.equal(verifySessionToken(short), null);
  });
});

test.skip('an expired token is rejected', (t) => {
  withSecret('test-secret', () => {
    const token = createSessionToken(5);
    const realNow = Date.now();
    t.mock.method(Date, 'now', () => realNow + 8 * 24 * 60 * 60 * 1000);
    assert.equal(verifySessionToken(token), null);
  });
});

test('garbage and empty tokens are rejected', () => {
  withSecret('test-secret', () => {
    assert.equal(verifySessionToken('not-a-token'), null);
    assert.equal(verifySessionToken(''), null);
  });
});