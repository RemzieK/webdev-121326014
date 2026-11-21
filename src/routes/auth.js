import { authenticateUser, createSessionToken } from '../services/auth.js';
import path from 'node:path';
import fs from 'node:fs';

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

      const token = createSessionToken(result.user.id);
      res.cookie('session', token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 7 * 24 * 60 * 60 * 1000
      });

      return res.json({ success: true, redirect: '/events' });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });
}
