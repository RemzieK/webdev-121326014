import { registerForSession, cancelRegistration, NotFound, NotAllowed, Conflict } from '../services/registrations.js';

export function setupRegistrationRoutes(app) {
  app.post('/api/events/:id/registrations', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }

    try {
      const regId = await registerForSession(req.user.id, eventId, new Date());
      return res.status(201).json({ id: regId });
    } catch (err) {
      if (err instanceof NotFound) {
        return res.status(404).json({ success: false, message: err.message });
      }
      if (err instanceof NotAllowed) {
        return res.status(403).json({ success: false, message: err.message });
      }
      if (err instanceof Conflict) {
        return res.status(409).json({ success: false, message: err.message });
      }
      console.error('Error registering for session:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });

  app.delete('/api/registrations/:id', async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const registrationId = Number(req.params.id);
    if (!Number.isInteger(registrationId) || registrationId <= 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }

    try {
      await cancelRegistration(req.user.id, registrationId, new Date());
      return res.status(204).send();
    } catch (err) {
      if (err instanceof NotFound) {
        return res.status(404).json({ success: false, message: err.message });
      }
      if (err instanceof NotAllowed) {
        return res.status(403).json({ success: false, message: err.message });
      }
      if (err instanceof Conflict) {
        return res.status(409).json({ success: false, message: err.message });
      }
      console.error('Error cancelling registration:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  });
}
