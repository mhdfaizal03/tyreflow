import { getToken } from './api.js';

export function optimizeImageUrl(url, { width, height, crop = 'limit' } = {}) {
  if (!url || typeof url !== 'string') return url || '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;

  const idx = url.indexOf('/upload/');
  const prefix = url.slice(0, idx + '/upload/'.length);
  const rest = url.slice(idx + '/upload/'.length);
  const firstSegment = rest.split('/')[0] || '';
  const alreadyTransformed =
    firstSegment &&
    !/^v\d+$/.test(firstSegment) &&
    (firstSegment.includes('f_') ||
      firstSegment.includes('q_') ||
      firstSegment.includes('w_') ||
      firstSegment.includes('h_') ||
      firstSegment.includes('c_'));

  if (alreadyTransformed) return url;

  const transforms = ['f_auto', 'q_auto:good', 'dpr_auto'];
  if (width || height) transforms.push(`c_${crop}`);
  if (width) transforms.push(`w_${width}`);
  if (height) transforms.push(`h_${height}`);

  return `${prefix}${transforms.join(',')}/${rest}`;
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) {
    const kb = n / 1024;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close?.(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressImageFile(file, { maxDim = 1200, quality = 0.85, preserveAlpha = false } = {}) {
  if (!file) throw new Error('No image file selected');

  const source = await decodeImageSource(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(source.width || 1, source.height || 1));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    source.draw(ctx, width, height);

    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    if (!blob) {
      const fallbackMime = preserveAlpha ? 'image/png' : 'image/jpeg';
      blob = await canvasToBlob(canvas, fallbackMime, quality);
    }
    if (!blob) throw new Error('Failed to encode compressed image');

    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
    const compressedFile = new File([blob], `${baseName}.${ext}`, {
      type: blob.type,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      width,
      height,
    };
  } finally {
    source.cleanup();
  }
}

export async function uploadToCloudinary(
  file,
  { folder = 'products', maxDim = 1200, quality = 0.85, preserveAlpha = false } = {}
) {
  const compressed = await compressImageFile(file, { maxDim, quality, preserveAlpha });
  const formData = new FormData();
  formData.append('image', compressed.file);
  formData.append('folder', folder);

  const token = getToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  const res = await fetch('/api/v1/uploads/image', {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Image upload failed (${res.status})`);
  }

  return {
    ...data,
    originalBytes: compressed.originalBytes,
    compressedBytes: compressed.compressedBytes,
  };
}
