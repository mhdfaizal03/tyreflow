import { ZodError } from 'zod';

/**
 * Express async wrapper so thrown errors reach errorHandler cleanly.
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Custom application error with HTTP status code.
 */
export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Central Express error handler.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; '),
    });
  }
  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err?.status === 400)) {
    return res.status(400).json({ error: 'Invalid JSON request payload' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload too large' });
  }
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {}).join(', ');
    return res.status(409).json({
      error: `Duplicate value for ${fields || 'unique field'}`,
    });
  }
  if (err?.name === 'ValidationError') {
    const msgs = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({ error: msgs.join('; ') || err.message });
  }
  if (err?.name === 'MulterError') {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: err.message || 'File upload error' });
  }
  if (err?.name === 'CastError' || err?.name === 'BSONError') {
    return res.status(400).json({ error: `Invalid ID or format${err.path ? ` for ${err.path}` : ''}` });
  }
  if (err?.code === 112 || err?.codeName === 'WriteConflict') {
    return res.status(503).json({ error: 'Database is busy with a concurrent update; please retry.' });
  }
  if (err?.name === 'MongooseServerSelectionError' || err?.name === 'MongoNetworkTimeoutError') {
    return res.status(503).json({ error: 'Database connection temporarily unavailable; please retry.' });
  }
  const status = err.statusCode || err.status || 500;
  if (status >= 500) {
    console.error('[Server Error]', err);
  }
  return res.status(status).json({
    error: err.message || 'Internal server error',
  });
}
