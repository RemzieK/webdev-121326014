import path from 'node:path';
import fs from 'node:fs';
import { getUpcomingEvents } from '../services/events.js';
import { listUpcomingSessions, Validation } from '../services/sessions.js';
import { sessionMiddleware } from '../middleware/auth.js';

export function setupEventRoutes(app) {
  app.use(sessionMiddleware);

  app.get('/events', (req, res) => {
    if (!req.user) {
      return res.redirect(302, '/login');
    }
    const filePath = path.join(process.cwd(), 'public', 'events.html');
    if (fs.existsSync(filePath)) {
      return res.sendFile(filePath);
    }
    return res.status(404).send('Events page not found');
  });

  app.get('/api/events', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const events = req.query.week
        ? await listUpcomingSessions(req.user, req.query.week)
        : await getUpcomingEvents(undefined, req.user.id);
      return res.json({ success: true, events });
    } catch (err) {
      if (err instanceof Validation) {
        return res.status(422).json({ success: false, message: err.message });
      }
      console.error('Error fetching events:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });
}
