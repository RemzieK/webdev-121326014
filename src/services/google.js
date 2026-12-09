export class ProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProviderError';
  }
}

export function isConfigured(env = process.env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(env = process.env) {
  const base = (env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/api/auth/google/callback`;
}

export function buildAuthUrl(state, env = process.env) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', env.GOOGLE_CLIENT_ID || '');
  url.searchParams.set('redirect_uri', redirectUri(env));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  return url.toString();
}

async function fetchWithTimeout(url, options, timeoutMs, fetchImpl) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);
    return res;
  } catch (err) {
    clearTimeout(timeoutId);
    throw new ProviderError('Provider request failed or timed out');
  }
}

export async function fetchProfile(code, { fetchImpl = fetch, env = process.env, timeoutMs = 5000 } = {}) {
  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID || '',
    client_secret: env.GOOGLE_CLIENT_SECRET || '',
    redirect_uri: redirectUri(env),
    grant_type: 'authorization_code'
  });

  const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: body.toString()
  }, timeoutMs, fetchImpl);

  if (!tokenRes.ok) {
    throw new ProviderError('Token exchange failed');
  }

  const tokenData = await tokenRes.json();
  const accessToken = tokenData.access_token;
  if (!accessToken) {
    throw new ProviderError('Missing access token');
  }

  const userinfoRes = await fetchWithTimeout('https://openidconnect.googleapis.com/v1/userinfo', {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${accessToken}`
    }
  }, timeoutMs, fetchImpl);

  if (!userinfoRes.ok) {
    throw new ProviderError('Userinfo request failed');
  }

  const profileData = await userinfoRes.json();
  const sub = profileData.sub;
  const email = profileData.email;
  const email_verified = profileData.email_verified === true || profileData.email_verified === 'true';

  if (!sub || !email) {
    throw new ProviderError('Incomplete user profile');
  }

  return { sub, email, email_verified };
}
