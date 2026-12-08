import test from 'node:test';
import assert from 'node:assert';

// All tests use a fake client injected into suggestDescription: no network, no real key.
const { suggestDescription } = await import('../src/services/description.js');

test('AC-12 a good model answer is returned with source "model"', async () => {
  const details = {
    name: 'Intro to Coding',
    category: 'Computer Science',
    date: '2026-12-15',
    location: 'Room 101',
    notes: 'Beginner friendly'
  };
  const fakeClient = async (prompt, signal) => {
    return 'This is a great session about coding.';
  };
  const result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.strictEqual(result.source, 'model');
  assert.strictEqual(result.text, 'This is a great session about coding.');
});

test('AC-12 a client that rejects gives the fallback text built from the details, source "fallback"', async () => {
  const details = {
    name: 'Advanced Math',
    category: 'Mathematics',
    date: '2026-12-16',
    location: 'Room 202',
    notes: 'Calculus overview'
  };
  const fakeClient = async (prompt, signal) => {
    throw new Error('API error');
  };
  const result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.strictEqual(result.source, 'fallback');
  assert.ok(result.text.includes('Advanced Math'));
  assert.ok(result.text.includes('Mathematics'));
});

test('AC-12 no apiKey and no client gives the fallback without calling anything', async () => {
  const details = {
    name: 'Physics Lab',
    category: 'Science',
    date: '2026-12-17',
    location: 'Lab B',
    notes: 'Wear lab coat'
  };
  let called = false;
  const fakeClient = async (prompt, signal) => {
    called = true;
    return 'Should not be called';
  };
  const result = await suggestDescription(details, { client: fakeClient, apiKey: '' });
  assert.strictEqual(called, false);
  assert.strictEqual(result.source, 'fallback');
  assert.ok(result.text.includes('Physics Lab'));
});

test('AC-12 a client that never resolves gives the fallback after timeoutMs (use timeoutMs 50)', async () => {
  const details = {
    name: 'Art Workshop',
    category: 'Arts',
    date: '2026-12-18',
    location: 'Studio 1',
    notes: 'Bring paints'
  };
  const fakeClient = async (prompt, signal) => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve('Too late'), 1000);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('Aborted'));
        });
      }
    });
  };
  const result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key', timeoutMs: 50 });
  assert.strictEqual(result.source, 'fallback');
  assert.ok(result.text.includes('Art Workshop'));
});

test('AC-12 an empty, whitespace-only or over 600 characters answer is rejected and the fallback is used', async () => {
  const details = {
    name: 'Music Jam',
    category: 'Music',
    date: '2026-12-19',
    location: 'Auditorium',
    notes: 'Bring instruments'
  };

  // Empty answer
  let fakeClient = async (prompt, signal) => '';
  let result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.strictEqual(result.source, 'fallback');

  // Whitespace-only answer
  fakeClient = async (prompt, signal) => '   \n   ';
  result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.strictEqual(result.source, 'fallback');

  // Over 600 characters answer
  fakeClient = async (prompt, signal) => 'a'.repeat(601);
  result = await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.strictEqual(result.source, 'fallback');
});

test('AC-12 the prompt passed to the client contains the session name and no e-mail address', async () => {
  const details = {
    name: 'Secret Seminar',
    category: 'General',
    date: '2026-12-20',
    location: 'Online',
    notes: 'Contact admin@uni.edu for access info'
  };
  let capturedPrompt = '';
  const fakeClient = async (prompt, signal) => {
    capturedPrompt = prompt;
    return 'A good description about Secret Seminar.';
  };
  await suggestDescription(details, { client: fakeClient, apiKey: 'test-key' });
  assert.ok(capturedPrompt.includes('Secret Seminar'));
  assert.strictEqual(capturedPrompt.includes('admin@uni.edu'), false);
});
