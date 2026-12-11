import './lib/testDb.mjs';
import test from 'node:test';
import assert from 'node:assert';
import express from 'express';
import app from '../src/server.js';
import { pool } from './lib/testDb.mjs';
import { notFound, errorHandler, createHealthHandler } from '../src/middleware/errors.js';

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const address = server.address();
      baseUrl = `http://localhost:${address.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => {
    server.close(() => {
      pool.end().then(resolve);
    });
  });
});

test('GET /health returns 200 ok when db is up', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.deepStrictEqual(data, { status: 'ok', db: 'ok' });
});

test('GET /unknown-path returns 404 Not found', async () => {
  const res = await fetch(`${baseUrl}/does-not-exist-at-all`);
  assert.strictEqual(res.status, 404);
  const data = await res.json();
  assert.deepStrictEqual(data, { error: 'Not found' });
});

test('POST /api/events with broken JSON returns 400', async () => {
  const res = await fetch(`${baseUrl}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'invalid-json{'
  });
  assert.strictEqual(res.status, 400);
  const data = await res.json();
  assert.ok(data.error);
});

test('Error handler and health check failure test using real exports on test-only Express app', async () => {
  const testApp = express();
  
  testApp.get('/health-down', createHealthHandler(async () => {
    throw new Error('db down');
  }));

  testApp.get('/error-500', (req, res, next) => {
    next(new Error('Internal explosion'));
  });

  testApp.use(notFound);
  testApp.use(errorHandler);

  const testServer = await new Promise((resolve) => {
    const s = testApp.listen(0, () => resolve(s));
  });
  const port = testServer.address().port;

  const res503 = await fetch(`http://localhost:${port}/health-down`);
  assert.strictEqual(res503.status, 503);
  const data503 = await res503.json();
  assert.deepStrictEqual(data503, { status: 'error', db: 'down' });

  const res500 = await fetch(`http://localhost:${port}/error-500`);
  assert.strictEqual(res500.status, 500);
  const data500 = await res500.json();
  assert.strictEqual(data500.error, 'Something went wrong on our side.');

  await new Promise((resolve) => testServer.close(resolve));
});
