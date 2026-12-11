export function notFound(req, res, next) {
  res.status(404).json({ error: 'Not found' });
}

export function errorHandler(err, req, res, next) {
  console.error(err);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body could not be parsed.' });
  }
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'The request was invalid.' });
  }
  res.status(500).json({ error: 'Something went wrong on our side.' });
}

export function createHealthHandler(check) {
  return async (req, res) => {
    try {
      await check();
      res.json({ status: 'ok', db: 'ok' });
    } catch (err) {
      res.status(503).json({ status: 'error', db: 'down' });
    }
  };
}
