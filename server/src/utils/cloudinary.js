import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

function readCloudinaryEnv() {
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
  };
}

function getCloudinaryConfig() {
  const cfg = readCloudinaryEnv();
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    throw new AppError('Cloudinary is not configured', 500);
  }
  return cfg;
}

/**
 * Sign Cloudinary request parameters using SHA-1 hex digest.
 * Non-empty keys are sorted alphabetically and joined as `k=v&...<apiSecret>`.
 */
export function signCloudinaryParams(params, apiSecret) {
  const toSign = Object.keys(params || {})
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

/**
 * Inject Cloudinary delivery transformations cleanly after `/upload/` if not already transformed.
 */
export function applyDeliveryTransforms(url, transformStr = 'f_auto,q_auto:good,dpr_auto') {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if (!transformStr) return url;
  const [, rest] = url.split('/upload/');
  if (!rest) return url;
  // Avoid double-transforming if a transform segment already precedes the version/publicId
  const firstSegment = rest.split('/')[0] || '';
  if (firstSegment.includes(',') || /^(?:w|h|c|f|q|dpr)_/.test(firstSegment)) {
    return url;
  }
  return url.replace('/upload/', `/upload/${transformStr}/`);
}

export function optimizeDeliveryUrl(secureUrl) {
  return applyDeliveryTransforms(secureUrl, 'f_auto,q_auto:good,dpr_auto');
}

/**
 * Upload an image buffer directly to Cloudinary via signed REST upload.
 */
export async function uploadImageBuffer({ buffer, mimeType, companyId, folder = 'products' }) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Image buffer is required', 400);
  }
  if (!companyId) {
    throw new AppError('Company context is required for upload', 400);
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const safeFolder = String(folder || 'products').replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'products';
  const targetFolder = `tyreflow/${companyId}/${safeFolder}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const transformation = 'c_limit,w_1600,h_1600,q_auto:good';

  const signature = signCloudinaryParams(
    {
      folder: targetFolder,
      timestamp,
      transformation,
    },
    apiSecret
  );

  const ext = MIME_TO_EXT[mimeType] || 'bin';
  const formData = new FormData();
  formData.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), `upload.${ext}`);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', targetFolder);
  formData.append('transformation', transformation);
  formData.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `Cloudinary upload failed (${response.status})`;
    const status = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw new AppError(message, status);
  }

  return {
    url: data.secure_url,
    publicId: data.public_id,
    width: data.width,
    height: data.height,
    bytes: data.bytes,
    format: data.format,
  };
}

/**
 * Best-effort deletion of a Cloudinary image by public_id.
 * Never throws so main entity updates/deletes are never blocked.
 */
export async function destroyCloudinaryImage(publicId) {
  if (!publicId || typeof publicId !== 'string') return null;
  const { cloudName, apiKey, apiSecret } = readCloudinaryEnv();
  if (!cloudName || !apiKey || !apiSecret) return null;

  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      {
        invalidate: 'true',
        public_id: publicId,
        timestamp,
      },
      apiSecret
    );

    const body = new URLSearchParams({
      public_id: publicId,
      api_key: apiKey,
      timestamp: String(timestamp),
      invalidate: 'true',
      signature,
    });

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      body,
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      console.warn('[Cloudinary] Destroy returned non-OK status:', response.status, errData?.error?.message || '');
      return null;
    }
    return await response.json().catch(() => ({}));
  } catch (err) {
    console.warn('[Cloudinary] Failed to destroy image:', publicId, err?.message || err);
    return null;
  }
}
