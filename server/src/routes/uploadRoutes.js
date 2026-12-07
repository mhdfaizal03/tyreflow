import { Router } from 'express';
import multer from 'multer';
import { requireAuth, hasPermission } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { uploadImageBuffer } from '../utils/cloudinary.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const ALLOWED_FOLDERS = new Set(['products', 'logos', 'avatars']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError('Unsupported image format. Allowed: JPEG, PNG, WebP, AVIF', 400), false);
    }
    return cb(null, true);
  },
});

const router = Router();
router.use(requireAuth);

router.post(
  '/image',
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('Image file is required', 400);
    }

    const folder = String(req.body?.folder || 'products').trim().toLowerCase();
    if (!ALLOWED_FOLDERS.has(folder)) {
      throw new AppError('Invalid upload folder. Allowed: products, logos, avatars', 400);
    }

    if (folder === 'products' && !hasPermission(req.user, 'editStock')) {
      throw new AppError("Permission denied: requires 'editStock' access", 403);
    }
    if (folder === 'logos' && !hasPermission(req.user, 'manageUsers')) {
      throw new AppError("Permission denied: requires 'manageUsers' access", 403);
    }

    const result = await uploadImageBuffer({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      companyId: req.companyId,
      folder,
    });

    res.status(201).json(result);
  })
);

export default router;
