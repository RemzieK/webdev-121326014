if (process.env.NODE_ENV !== 'test' && !process.env.DATABASE_URL) {
  console.error('missing DATABASE_URL: see .env.example');
  process.exit(1);
}

if (process.env.NODE_ENV !== 'test' && !process.env.SESSION_SECRET) {
  console.error('missing SESSION_SECRET: see .env.example');
  process.exit(1);
}
