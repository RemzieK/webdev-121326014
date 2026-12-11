import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ProviderError,
  isConfigured,
  redirectUri,
  buildAuthUrl,
  fetchProfile
} from '../src/services/google.js';

const ENV = {
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  PUBLIC_BASE_URL: 'https://example.test'
};

function jsonResponse(body, ok = true) {
  return { ok, json: async () => body };
}

// Returns a fake fetch that answers from a queue and records every call.
function makeFetch(...responses) {
  const calls = [];
  const fn = async (url, options) => {
    calls.push({ url, options });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  fn.calls = calls;
  return fn;
}

const goodToken = () => jsonResponse({ access_token: 'tok-123' });
const goodProfile = (extra = {}) =>
  jsonResponse({ sub: 'g-1', email: 'a@uni.edu', email_verified: true, ...extra });

test('ProviderError has the name ProviderError and keeps its message', () => {
  const err = new ProviderError('boom');
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'ProviderError');
  assert.equal(err.message, 'boom');
});

test('isConfigured is true only when both client id and secret are set', () => {
  assert.equal(isConfigured(ENV), true);
  assert.equal(isConfigured({ GOOGLE_CLIENT_ID: 'x' }), false);
  assert.equal(isConfigured({ GOOGLE_CLIENT_SECRET: 'y' }), false);
  assert.equal(isConfigured({}), false);
});

test('isConfigured, redirectUri and buildAuthUrl read process.env by default', () => {
  const saved = { ...process.env };
  try {
    process.env.GOOGLE_CLIENT_ID = 'env-id';
    process.env.GOOGLE_CLIENT_SECRET = 'env-secret';
    process.env.PUBLIC_BASE_URL = 'https://env.test';
    assert.equal(isConfigured(), true);
    assert.equal(redirectUri(), 'https://env.test/api/auth/google/callback');
    const url = new URL(buildAuthUrl('s1'));
    assert.equal(url.searchParams.get('client_id'), 'env-id');
  } finally {
    for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'PUBLIC_BASE_URL']) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test('redirectUri falls back to localhost and strips trailing slashes', () => {
  assert.equal(redirectUri({}), 'http://localhost:3000/api/auth/google/callback');
  assert.equal(
    redirectUri({ PUBLIC_BASE_URL: 'https://example.test///' }),
    'https://example.test/api/auth/google/callback'
  );
});

test('buildAuthUrl points at Google and carries client id, redirect, scope and state', () => {
  const url = new URL(buildAuthUrl('state-abc', ENV));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), 'test-client-id');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.test/api/auth/google/callback');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
  assert.equal(url.searchParams.get('state'), 'state-abc');
});

test('buildAuthUrl with no client id uses an empty client_id', () => {
  const url = new URL(buildAuthUrl('s', {}));
  assert.equal(url.searchParams.get('client_id'), '');
});

test('fetchProfile returns sub, email and email_verified, and sends the right requests', async () => {
  const fetchImpl = makeFetch(goodToken(), goodProfile());
  const profile = await fetchProfile('code-1', { fetchImpl, env: ENV });
  assert.deepEqual(profile, { sub: 'g-1', email: 'a@uni.edu', email_verified: true });

  assert.equal(fetchImpl.calls.length, 2);
  const [tokenCall, infoCall] = fetchImpl.calls;

  assert.equal(tokenCall.url, 'https://oauth2.googleapis.com/token');
  assert.equal(tokenCall.options.method, 'POST');
  const body = new URLSearchParams(tokenCall.options.body);
  assert.equal(body.get('code'), 'code-1');
  assert.equal(body.get('client_id'), 'test-client-id');
  assert.equal(body.get('client_secret'), 'test-client-secret');
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('redirect_uri'), 'https://example.test/api/auth/google/callback');

  assert.equal(infoCall.url, 'https://openidconnect.googleapis.com/v1/userinfo');
  assert.equal(infoCall.options.headers.Authorization, 'Bearer tok-123');
});

test('fetchProfile treats email_verified "true" as true and everything else as false', async () => {
  const asString = await fetchProfile('c', {
    fetchImpl: makeFetch(goodToken(), goodProfile({ email_verified: 'true' })),
    env: ENV
  });
  assert.equal(asString.email_verified, true);

  const asFalse = await fetchProfile('c', {
    fetchImpl: makeFetch(goodToken(), goodProfile({ email_verified: false })),
    env: ENV
  });
  assert.equal(asFalse.email_verified, false);

  const missing = await fetchProfile('c', {
    fetchImpl: makeFetch(goodToken(), jsonResponse({ sub: 'g-1', email: 'a@uni.edu' })),
    env: ENV
  });
  assert.equal(missing.email_verified, false);
});

test('fetchProfile with an empty env still sends empty credentials', async () => {
  const fetchImpl = makeFetch(goodToken(), goodProfile());
  await fetchProfile('c', { fetchImpl, env: {} });
  const body = new URLSearchParams(fetchImpl.calls[0].options.body);
  assert.equal(body.get('client_id'), '');
  assert.equal(body.get('client_secret'), '');
});

test('fetchProfile uses the global fetch, process.env and the default timeout when no options are given', async (t) => {
  const mocked = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('oauth2.googleapis.com')) return goodToken();
    return goodProfile();
  });
  const profile = await fetchProfile('c');
  assert.equal(profile.sub, 'g-1');
  assert.equal(mocked.mock.callCount(), 2);
});

test('fetchProfile: a token response that is not ok gives ProviderError', async () => {
  const fetchImpl = makeFetch(jsonResponse({}, false));
  await assert.rejects(
    fetchProfile('c', { fetchImpl, env: ENV }),
    (err) => err instanceof ProviderError && err.message === 'Token exchange failed'
  );
  assert.equal(fetchImpl.calls.length, 1);
});

test('fetchProfile: a token response without access_token gives ProviderError', async () => {
  const fetchImpl = makeFetch(jsonResponse({}));
  await assert.rejects(
    fetchProfile('c', { fetchImpl, env: ENV }),
    (err) => err instanceof ProviderError && err.message === 'Missing access token'
  );
  assert.equal(fetchImpl.calls.length, 1);
});

test('fetchProfile: a userinfo response that is not ok gives ProviderError', async () => {
  const fetchImpl = makeFetch(goodToken(), jsonResponse({}, false));
  await assert.rejects(
    fetchProfile('c', { fetchImpl, env: ENV }),
    (err) => err instanceof ProviderError && err.message === 'Userinfo request failed'
  );
});

test('fetchProfile: a profile without sub or without email gives ProviderError', async () => {
  await assert.rejects(
    fetchProfile('c', {
      fetchImpl: makeFetch(goodToken(), jsonResponse({ email: 'a@uni.edu' })),
      env: ENV
    }),
    (err) => err instanceof ProviderError && err.message === 'Incomplete user profile'
  );
  await assert.rejects(
    fetchProfile('c', {
      fetchImpl: makeFetch(goodToken(), jsonResponse({ sub: 'g-1' })),
      env: ENV
    }),
    (err) => err instanceof ProviderError && err.message === 'Incomplete user profile'
  );
});

test('fetchProfile: a network error on the token request becomes ProviderError', async () => {
  const fetchImpl = makeFetch(new Error('network down'));
  await assert.rejects(
    fetchProfile('c', { fetchImpl, env: ENV }),
    (err) => err instanceof ProviderError && err.message === 'Provider request failed or timed out'
  );
});

test('fetchProfile: a network error on the userinfo request becomes ProviderError', async () => {
  const fetchImpl = makeFetch(goodToken(), new Error('network down'));
  await assert.rejects(
    fetchProfile('c', { fetchImpl, env: ENV }),
    (err) => err instanceof ProviderError && err.message === 'Provider request failed or timed out'
  );
  assert.equal(fetchImpl.calls.length, 2);
});

test('fetchProfile: a request that never answers is aborted after timeoutMs', async () => {
  let sawSignal = false;
  const hangingFetch = (url, options) =>
    new Promise((resolve, reject) => {
      sawSignal = options.signal instanceof AbortSignal;
      options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
  const started = Date.now();
  await assert.rejects(
    fetchProfile('c', { fetchImpl: hangingFetch, env: ENV, timeoutMs: 30 }),
    (err) => err instanceof ProviderError
  );
  assert.equal(sawSignal, true);
  assert.ok(Date.now() - started < 2000, 'the timeout must fire long before the default 5 s');
});