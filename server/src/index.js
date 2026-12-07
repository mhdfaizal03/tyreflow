import 'dotenv/config';
import cron from 'node-cron';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { BusinessProfile } from './models/BusinessProfile.js';
import { ensureMultiTenantMigration } from './utils/migration.js';
import { generateBackupSnapshot, pruneExpiredBackups } from './controllers/settingsController.js';

const PORT = Number(process.env.PORT || 5000);

async function start() {
  await connectDB();
  console.log('[DB] Connected to MongoDB Atlas (tyreflow_erp)');
  await ensureMultiTenantMigration();

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[API] TyreFlow server running on http://localhost:${PORT}`);
  });

  // Auto-backup cron at 09:00 and 21:00 (supports Every 12 Hours, Daily 09:00 PM, Weekly Sunday)
  cron.schedule('0 9,21 * * *', async () => {
    try {
      const profiles = await BusinessProfile.find({}).lean();
      const now = new Date();
      const hour = now.getHours();
      const day = now.getDay();

      for (const profile of profiles) {
        if (!profile || profile.backupFrequency === 'Manual Only') continue;
        if (profile.backupFrequency === 'Daily 09:00 PM' && hour !== 21) continue;
        if (profile.backupFrequency === 'Weekly Sunday' && (day !== 0 || hour !== 21)) continue;
        try {
          await generateBackupSnapshot({ companyId: profile._id, type: 'Auto' });
          await pruneExpiredBackups(profile.retentionDays || 30, profile._id);
          console.log(`[Backup] Scheduled Atlas snapshot completed for ${profile.shopName || profile._id}.`);
        } catch (companyErr) {
          console.error(`[Backup] Scheduled backup failed for ${profile._id}:`, companyErr.message);
        }
      }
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
