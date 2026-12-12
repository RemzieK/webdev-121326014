import './config.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { runMigrations, checkHealth } from './data/db.js';
import { seedDatabase } from './data/seed.js';
import { setupAuthRoutes } from './routes/auth.js';
import { setupEventRoutes } from './routes/events.js';
import { setupPageRoutes } from './routes/pages.js';
import { setupRegistrationRoutes } from './routes/registrations.js';
import { setupSessionRoutes } from './routes/sessions.js';
import { notFound, errorHandler, createHealthHandler } from './middleware/errors.js';

// Ensure migrations and seeding run at startup and in correct order
await runMigrations();
await seedDatabase();

const app = express();
const PORT = process.env.PORT || 3000;

app.get('/health', createHealthHandler(checkHealth));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Prevent express.static from serving the signed-in pages directly
const PROTECTED_FILES = ['/events.html', '/my-registrations.html', '/owner.html', '/owner-registrations.html', '/session.html'];
app.use((req, res, next) => {
  if (PROTECTED_FILES.includes(req.path)) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(path.join(process.cwd(), 'public')));

// Setup routes
setupAuthRoutes(app);
setupEventRoutes(app);
setupPageRoutes(app);
setupRegistrationRoutes(app);
setupSessionRoutes(app);

app.get('/', (req, res) => {
  res.redirect('/login');
});

app.use(notFound);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;