import path from 'node:path';

const pub = (file) => path.join(process.cwd(), 'public', file);

const PAGES = {
  '/my-registrations': 'my-registrations.html',
  '/owner': 'owner.html',
  '/owner/registrations': 'owner-registrations.html',
  '/sessions/:id': 'session.html'
};

export function setupPageRoutes(app) {
  app.get('/assets/style.css', (req, res) => res.sendFile(pub('style.css')));
  app.get('/assets/app.js', (req, res) => res.sendFile(pub('app.js')));

  for (const [route, file] of Object.entries(PAGES)) {
    app.get(route, (req, res) => {
      if (!req.user) return res.redirect(302, '/login');
      return res.sendFile(pub(file));
    });
  }

  app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('session', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production'
    });
    return res.json({ success: true, redirect: '/login' });
  });
}