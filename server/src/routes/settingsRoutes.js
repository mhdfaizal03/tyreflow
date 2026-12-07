import { Router } from 'express';
import multer from 'multer';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import {
  getProfile,
  updateProfile,
  listUsers,
  createUser,
  updateUser,
  listBackups,
  createBackup,
  downloadBackup,
  restoreBackup,
} from '../controllers/settingsController.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const router = Router();
router.use(requireAuth);

router.get('/profile', getProfile);
router.put('/profile', requirePermission('manageUsers'), updateProfile);

router.get('/users', requirePermission('manageUsers'), listUsers);
router.post('/users', requirePermission('manageUsers'), createUser);
router.put('/users/:id', requirePermission('manageUsers'), updateUser);

router.get('/backups', requirePermission('manageBackups'), listBackups);
router.post('/backups', requirePermission('manageBackups'), createBackup);
router.get('/backups/:id/download', requirePermission('manageBackups'), downloadBackup);
router.post('/backups/:id/restore', requirePermission('manageBackups'), restoreBackup);
router.post('/backups/restore-upload', requirePermission('manageBackups'), upload.single('file'), restoreBackup);

export default router;
