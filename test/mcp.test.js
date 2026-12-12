import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { pool, cleanDb } from './lib/testDb.mjs';

process.env.SESSION_SECRET = 'test-session-secret';

// Own data, inserted once: the tools only read.
await cleanDb();
const userRes1 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student1@uni.edu', 'not-a-real-hash', 'student', 'Undergraduate']);
const student1Id = userRes1.rows[0].id;
const userRes2 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['student2@uni.edu', 'not-a-real-hash', 'student', 'Graduate']);
const student2Id = userRes2.rows[0].id;
const userRes3 = await pool.query('INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id', ['owner1@uni.edu', 'not-a-real-hash', 'club_owner', null]);
const ownerId = userRes3.rows[0].id;
const clubRes = await pool.query('INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id', ['Club One', ownerId]);
const clubId = clubRes.rows[0].id;
const eventRes1 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Session One', '2050-06-06', 'Monday', '10:00', 'Room A', 30, 1]);
const futureId = eventRes1.rows[0].id;
const eventRes2 = await pool.query('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id', [clubId, 'Past Session', '2020-01-06', 'Monday', '10:00', 'Room C', 30, 1]);
const pastId = eventRes2.rows[0].id;
await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, futureId, '2050-06-01T10:00:00Z']);
await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student1Id, pastId, '2020-01-02T10:00:00Z']);
await pool.query('INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3)', [student2Id, pastId, '2020-01-02T11:00:00Z']);

test.after(async () => {
  await pool.end();
});

// Starts the MCP server as the given person, sends the requests, returns the replies by id.
function runServer(email, requests) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['mcp-server/server.js'], {
      env: { ...process.env, MCP_USER_EMAIL: email },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const replies = {};
    let waiting = requests.filter((r) => r.id !== undefined).length;
    const timer = setTimeout(() => { child.kill(); reject(new Error('MCP server did not answer in time')); }, 15000);
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      const message = JSON.parse(line);
      replies[message.id] = message;
      waiting -= 1;
      if (waiting === 0) { clearTimeout(timer); child.kill(); resolve(replies); }
    });
    child.on('error', reject);
    for (const request of requests) child.stdin.write(JSON.stringify(request) + '\n');
  });
}

const initialize = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
};

async function callTool(email, name, args = {}) {
  const replies = await runServer(email, [
    initialize,
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } },
  ]);
  const result = replies[2].result;
  assert.ok(result, 'tools/call must return a result, not a protocol error');
  const text = result.content[0].text;
  return { isError: result.isError === true, text, data: result.isError ? null : JSON.parse(text) };
}

test('AC-2 list_upcoming_sessions returns the sessions of the requested week with available places', async () => {
  const res = await callTool('student1@uni.edu', 'list_upcoming_sessions', { week: '2050-06-06' });
  assert.strictEqual(res.isError, false);
  assert.strictEqual(res.data.length, 1);
  assert.strictEqual(res.data[0].name, 'Session One');
  assert.strictEqual(res.data[0].club_name, 'Club One');
  assert.strictEqual(res.data[0].available_places, 29);
});

test('AC-2 list_upcoming_sessions with an invalid week is a tool error, not a crash', async () => {
  const res = await callTool('student1@uni.edu', 'list_upcoming_sessions', { week: 'not-a-date' });
  assert.strictEqual(res.isError, true);
});

test('AC-9 list_my_registrations returns only the registrations of the calling student', async () => {
  const res = await callTool('student2@uni.edu', 'list_my_registrations');
  assert.strictEqual(res.isError, false);
  assert.deepStrictEqual(res.data.map((r) => r.name), ['Past Session']);
  assert.strictEqual(JSON.stringify(res.data).includes('password_hash'), false);
});

test('AC-9 list_my_registrations for a club owner is a tool error', async () => {
  const res = await callTool('owner1@uni.edu', 'list_my_registrations');
  assert.strictEqual(res.isError, true);
});

test('AC-7 list_club_registrations shows student e-mails as soon as students register', async () => {
  const res = await callTool('owner1@uni.edu', 'list_club_registrations');
  assert.strictEqual(res.isError, false);
  const past = res.data.find((e) => e.name === 'Past Session');
  const future = res.data.find((e) => e.name === 'Session One');
  assert.deepStrictEqual(
    past.registrations.map((r) => r.email).sort(),
    ['student1@uni.edu', 'student2@uni.edu']
  );
  assert.deepStrictEqual(
    future.registrations.map((r) => r.email),
    ['student1@uni.edu']
  );
});

test('AC-7 list_club_registrations for a student is a tool error', async () => {
  const res = await callTool('student1@uni.edu', 'list_club_registrations');
  assert.strictEqual(res.isError, true);
});

test('an unknown caller gets a tool error on every project tool', async () => {
  for (const name of ['list_upcoming_sessions', 'list_my_registrations', 'list_club_registrations']) {
    const res = await callTool('nobody@uni.edu', name);
    assert.strictEqual(res.isError, true, name);
  }
});

test('tools/list exposes the three project tools with real descriptions', async () => {
  const replies = await runServer('student1@uni.edu', [
    initialize,
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ]);
  const tools = replies[2].result.tools;
  for (const name of ['list_upcoming_sessions', 'list_my_registrations', 'list_club_registrations']) {
    const tool = tools.find((t) => t.name === name);
    assert.ok(tool, `${name} is listed`);
    assert.ok(tool.description.length >= 20, `${name} has a description of at least 20 characters`);
  }
});
