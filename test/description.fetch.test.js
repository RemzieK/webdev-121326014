import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestDescription } from '../src/services/description.js';

const details = {
  name: 'Chess Night',
  category: 'Chess Club',
  date: '2050-06-06',
  location: 'Room 5',
  notes: 'bring a board, mail me at a@uni.edu'
};

const FALLBACK = 'Chess Night is a Chess Club session scheduled on 2050-06-06 at Room 5.';

function geminiResponse(text, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] })
  };
}

test('no api key gives the fallback built from the details', async () => {
  const result = await suggestDescription(details, { apiKey: '' });
  assert.deepEqual(result, { text: FALLBACK, source: 'fallback' });
});

test('the fallback uses defaults when details are empty', async () => {
  const result = await suggestDescription({}, { apiKey: '' });
  assert.deepEqual(result, {
    text: 'Session is a General session scheduled on  at .',
    source: 'fallback'
  });
});

test('the api key is read from process.env.GEMINI_API_KEY by default', async (t) => {
  const saved = process.env.GEMINI_API_KEY;
  t.after(() => {
    if (saved === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved;
  });
  delete process.env.GEMINI_API_KEY;
  const result = await suggestDescription(details);
  assert.equal(result.source, 'fallback');
});

test('the default client calls Gemini with the key and the prompt, and returns the model text', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async () => geminiResponse('A fun evening of chess.'));
  const result = await suggestDescription(details, { apiKey: 'key-123' });
  assert.deepEqual(result, { text: 'A fun evening of chess.', source: 'model' });

  assert.equal(mocked.mock.callCount(), 1);
  const [url, options] = mocked.mock.calls[0].arguments;
  assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['x-goog-api-key'], 'key-123');
  const prompt = JSON.parse(options.body).contents[0].parts[0].text;
  assert.ok(prompt.includes('Chess Night'));
  assert.ok(prompt.includes('Room 5'));
  assert.ok(!prompt.includes('a@uni.edu'), 'e-mail addresses must be removed from the notes');
});

test('non-string notes are sent as empty notes', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async () => geminiResponse('ok text'));
  await suggestDescription({ ...details, notes: 42 }, { apiKey: 'k' });
  const prompt = JSON.parse(mocked.mock.calls[0].arguments[1].body).contents[0].parts[0].text;
  assert.ok(prompt.endsWith('Notes: '));
});

test('a Gemini error status gives the fallback', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => geminiResponse('x', false, 500));
  const result = await suggestDescription(details, { apiKey: 'k' });
  assert.deepEqual(result, { text: FALLBACK, source: 'fallback' });
});

test('a Gemini answer without candidates gives the fallback', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => ({}) }));
  const result = await suggestDescription(details, { apiKey: 'k' });
  assert.deepEqual(result, { text: FALLBACK, source: 'fallback' });
});

test('missing details still build a prompt and fall back on failure', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('network down');
  });
  const result = await suggestDescription(undefined, { apiKey: 'k' });
  assert.equal(result.source, 'fallback');
  assert.equal(result.text, 'Session is a General session scheduled on  at .');
});

test('a client that never answers gives the fallback after timeoutMs and receives an abort signal', async () => {
  let receivedSignal = null;
  const neverAnswers = (prompt, signal) => {
    receivedSignal = signal;
    return new Promise(() => {}); // never settles
  };
  const started = Date.now();
  const result = await suggestDescription(details, {
    client: neverAnswers,
    apiKey: 'k',
    timeoutMs: 30
  });
  assert.deepEqual(result, { text: FALLBACK, source: 'fallback' });
  assert.equal(receivedSignal.aborted, true);
  assert.ok(Date.now() - started < 2000, 'must not wait for the default 5 s');
});

test('a whitespace-only model answer gives the fallback', async () => {
  const result = await suggestDescription(details, {
    client: async () => '   ',
    apiKey: 'k'
  });
  assert.deepEqual(result, { text: FALLBACK, source: 'fallback' });
});

test('a model answer over 600 characters gives the fallback, and exactly 600 is accepted', async () => {
  const tooLong = await suggestDescription(details, {
    client: async () => 'x'.repeat(601),
    apiKey: 'k'
  });
  assert.equal(tooLong.source, 'fallback');

  const limit = await suggestDescription(details, {
    client: async () => 'x'.repeat(600),
    apiKey: 'k'
  });
  assert.deepEqual(limit, { text: 'x'.repeat(600), source: 'model' });
});