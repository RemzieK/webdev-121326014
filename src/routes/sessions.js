import {
  getSessionDetails,
  listMyRegistrations,
  listClubRegistrations,
  NotFound,
  NotAllowed,
  Validation
} from '../services/sessions.js';
import { Conflict } from '../services/registrations.js';
import { createSession, updateSession, cancelSession } from '../services/ownerSessions.js';

function handleServiceError(err, res) {
  if (err instanceof NotFound) {
    return res.status(404).json({ success: false, message: err.message });
  }
  if (err instanceof NotAllowed) {
    return res.status(403).json({ success: false, message: err.message });
  }
  if (err instanceof Validation) {
    return res.status(422).json({ success: false, message: err.message });
  }
  if (err instanceof Conflict) {
    return res.status(409).json({ success: false, message: err.message });
  }
  console.error('Error in session route:', err);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

export function setupSessionRoutes(app) {
  app.get('/api/events/:id', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    try {
      const event = await getSessionDetails(req.user, eventId);
      return res.json({ success: true, event });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.get('/api/registrations', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const registrations = await listMyRegistrations(req.user);
      return res.json({ success: true, registrations });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.get('/api/club/registrations', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const events = await listClubRegistrations(req.user);
      return res.json({ success: true, events });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.post('/api/events', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const { event, suggestion } = await createSession(req.user, req.body);
      return res.status(201).json({ success: true, event, suggestion });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.patch('/api/events/:id', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    try {
      const event = await updateSession(req.user, eventId, req.body);
      return res.json({ success: true, event });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.delete('/api/events/:id', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    try {
      await cancelSession(req.user, eventId);
      return res.status(204).send();
    } catch (err) {
      return handleServiceError(err, res);
    }
  });
}
