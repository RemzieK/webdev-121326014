if (process.env.NODE_ENV !== 'test' && !process.env.SESSION_SECRET) {
  console.error('missing SESSION_SECRET: see .env.example');
  process.exit(1);
}
