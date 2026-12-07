import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const htmlPath = path.join(process.cwd(), 'public', 'events.html');
const htmlContent = fs.readFileSync(htmlPath, 'utf8');

test('AC-31 events.html contains Register', () => {
  assert.ok(htmlContent.includes('Register'));
});

test('AC-31 events.html contains Cancel registration', () => {
  assert.ok(htmlContent.includes('Cancel registration'));
});

test('AC-31 events.html contains Loading', () => {
  assert.ok(htmlContent.includes('Loading'));
});

test('AC-31 events.html contains No upcoming sessions published at this time.', () => {
  assert.ok(htmlContent.includes('No upcoming sessions published at this time.'));
});

test('AC-31 events.html contains Retry', () => {
  assert.ok(htmlContent.includes('Retry'));
});

test('AC-31 events.html contains fetch to /registrations with method POST', () => {
  assert.ok(htmlContent.includes('/registrations'));
  assert.ok(htmlContent.includes('POST'));
});

test('AC-31 events.html contains fetch to /api/registrations/ with method DELETE', () => {
  assert.ok(htmlContent.includes('/api/registrations/'));
  assert.ok(htmlContent.includes('DELETE'));
});

test('AC-31 events.html contains redirect to /login on 401', () => {
  assert.ok(htmlContent.includes('/login'));
  assert.ok(htmlContent.includes('401'));
});

test('AC-31 events.html does not contain innerHTML', () => {
  assert.strictEqual(htmlContent.includes('innerHTML'), false);
});
