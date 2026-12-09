import { authenticateUser, createSessionToken, signInWithGoogle } from '../services/auth.js';
import { isConfigured, buildAuthUrl, fetchProfile, ProviderError } from '../services/google.js';
import { Validation } from '../services/sessions.js';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

function setSessionCookie(res, userId) {
  const token = createSessionToken(userId);
  res.cookie('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

export function setupAuthRoutes(app) {
  // Serve login page at /login (not .html)
  app.get('/login', (req, res) => {
    const filePath = path.join(process.cwd(), 'public', 'login.html');
    if (fs.existsSync(filePath)) {
      res.sendFile(filePath);
    } else {
      res.status(404).send('Login page not found');
    }
  });

  // Handle login API
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Invalid email or password.' });
      }

      const result = await authenticateUser(email, password);
      if (!result.success) {
        return res.status(401).json({ success: false, message: result.message });
      }

      setSessionCookie(res, result.user.id);

      return res.json({ success: true, redirect: '/events' });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });

  // GET /api/auth/google
  app.get('/api/auth/google', (req, res) => {
    if (!isConfigured()) {
      return res.status(503).json({ success: false, message: 'Google authentication is not configured' });
    }

    const state = crypto.randomBytes(32).toString('hex');
    res.cookie('google_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 10 * 60 * 1000
    });

    return res.redirect(302, buildAuthUrl(state));
  });

  // GET /api/auth/google/callback
  app.get('/api/auth/google/callback', async (req, res) => {
    try {
      const { code, state, error } = req.query || {};
      const cookieState = req.cookies?.google_state;

      if (error || !code) {
        if (cookieState) res.clearCookie('google_state');
        return res.status(400).json({ success: false, message: 'Invalid request' });
      }

      if (!state || !cookieState || state !== cookieState) {
        if (cookieState) res.clearCookie('google_state');
        return res.status(400).json({ success: false, message: 'State mismatch' });
      }

      res.clearCookie('google_state');

      const fetchFn = req.app.locals.googleFetchProfile || fetchProfile;
      const profile = await fetchFn(code);

      const user = await signInWithGoogle(profile);
      setSessionCookie(res, user.id);
      return res.redirect(302, '/events');
    } catch (err) {
      if (err instanceof ProviderError) {
        return res.status(502).json({ success: false, message: 'Provider error' });
      }
      if (err instanceof Validation) {
        return res.status(403).json({ success: false, message: err.message });
      }
      console.error(err.name);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });
}
