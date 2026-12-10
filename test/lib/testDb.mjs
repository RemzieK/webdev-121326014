process.env.NODE_ENV = 'test';

if (!process.env.DATABASE_URL) {
  console.error('Error: DATABASE_URL environment variable is required for tests.');
  process.exit(1);
}

const dbModule = await import('../../src/data/db.js');
export const pool = dbModule.default;
export const runMigrations = dbModule.runMigrations;

await runMigrations();

export async function cleanDb() {
  if (process.env.NODE_ENV === 'test') {
    await pool.query('TRUNCATE TABLE registrations, events, clubs, users RESTART IDENTITY CASCADE;');
  }
}
