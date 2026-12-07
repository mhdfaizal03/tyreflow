import 'dotenv/config';
import cron from 'node-cron';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { ensureMultiTenantMigrationOnce } from './utils/migration.js';
import { runScheduledBackupsJob } from './controllers/settingsController.js';

const PORT = Number(process.env.PORT || 5000);

async function start() {
  await connectDB();
  console.log('[DB] Connected to MongoDB Atlas (tyreflow_erp)');
  await ensureMultiTenantMigrationOnce();

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[API] TyreFlow server running on http://localhost:${PORT}`);
  });

  // Auto-backup cron at 09:00 and 21:00 (supports Every 12 Hours, Daily 09:00 PM, Weekly Sunday)
  cron.schedule('0 9,21 * * *', async () => {
    try {
      const summary = await runScheduledBackupsJob({ forceHourCheck: true });
      console.log(`[Backup] Scheduled Atlas snapshot completed (${summary.processed} processed).`);
    } catch (err) {
      console.error('[Backup] Scheduled backup failed:', err.message);
    }
  });

  process.on('SIGINT', () => {
    server.close(() => process.exit(0));
  });
}

start().catch((err) => {
  console.error('[Startup Error]', err.message);
  process.exit(1);
});
