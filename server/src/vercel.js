import express from 'express';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { ensureMultiTenantMigrationOnce } from './utils/migration.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(async (_req, res, next) => {
  try {
    await connectDB();
    await ensureMultiTenantMigrationOnce();
    return next();
  } catch (err) {
    console.error('[Vercel Server Init Error]', err);
    if (!res.headersSent) {
      return res.status(503).json({ error: err?.message || 'Service temporarily unavailable' });
    }
    return next(err);
  }
});

const coreApp = (globalThis.__tyreflowApp ??= createApp());
app.use(coreApp);

export default app;
