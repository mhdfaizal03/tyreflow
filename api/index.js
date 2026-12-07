import { connectDB } from '../server/src/config/db.js';
import { createApp } from '../server/src/app.js';
import { ensureMultiTenantMigrationOnce } from '../server/src/utils/migration.js';

export default async function handler(req, res) {
  try {
    await connectDB();
    await ensureMultiTenantMigrationOnce();
    const app = (globalThis.__tyreflowApp ??= createApp());
    return app(req, res);
  } catch (err) {
    console.error('[API Handler Error]', err);
    if (!res.headersSent) {
      res.status(503).json({ error: err?.message || 'Service temporarily unavailable' });
    }
  }
}
