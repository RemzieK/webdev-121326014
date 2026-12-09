import './config.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { runMigrations } from './data/db.js';
import { seedDatabase } from './data/seed.js';
import { setupAuthRoutes } from './routes/auth.js';
import { setupEventRoutes } from './routes/events.js';
import { setupRegistrationRoutes } from './routes/registrations.js';
import { setupSessionRoutes } from './routes/sessions.js';

// Ensure migrations and seeding run at startup synchronously and in correct order
runMigrations();
seedDatabase();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Prevent express.static from serving events.html directly
app.use((req, res, next) => {
  if (req.path === '/events.html') {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(express.static(path.join(process.cwd(), 'public')));

// Setup routes
setupAuthRoutes(app);
setupEventRoutes(app);
setupRegistrationRoutes(app);
setupSessionRoutes(app);

app.get('/', (req, res) => {
  res.redirect('/login');
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
