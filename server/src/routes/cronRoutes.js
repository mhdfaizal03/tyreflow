import { Router } from 'express';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { runScheduledBackupsJob } from '../controllers/settingsController.js';

const router = Router();

const handleScheduledBackups = asyncHandler(async (req, res) => {
  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  const isProdOrVercel = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

  if (isProdOrVercel && !cronSecret) {
    throw new AppError('CRON_SECRET is not configured', 500);
  }

  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      throw new AppError('Unauthorized cron request', 401);
    }
  }

  const summary = await runScheduledBackupsJob({ forceHourCheck: false });
  res.json({ ok: true, ...summary });
});

router.get('/backups', handleScheduledBackups);
router.post('/backups', handleScheduledBackups);

export default router;
