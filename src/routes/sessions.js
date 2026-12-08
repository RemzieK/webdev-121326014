import {
  getSessionDetails,
  listMyRegistrations,
  listClubRegistrations,
  NotFound,
  NotAllowed,
  Validation
} from '../services/sessions.js';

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
  console.error('Error in session route:', err);
  return res.status(500).json({ success: false, message: 'Internal server error' });
}

export function setupSessionRoutes(app) {
  app.get('/api/events/:id', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    try {
      const event = getSessionDetails(req.user, eventId);
      return res.json({ success: true, event });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.get('/api/registrations', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const registrations = listMyRegistrations(req.user);
      return res.json({ success: true, registrations });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });

  app.get('/api/club/registrations', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    try {
      const events = listClubRegistrations(req.user);
      return res.json({ success: true, events });
    } catch (err) {
      return handleServiceError(err, res);
    }
  });
}
