import { useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import { formatBytes, optimizeImageUrl, uploadToCloudinary } from '../../lib/imageUpload.js';
import { Icon, Modal } from './UI.jsx';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

export function ImageUploadField({
  label,
  value = '',
  publicId = '',
  folder = 'products',
  maxDim = 1200,
  preserveAlpha = false,
  shape = 'square',
  disabled = false,
  onChange,
}) {
  const { showToast } = useToast();
  const inputRef = useRef(null);

  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [stats, setStats] = useState(null);

  const placeholderIcon =
    shape === 'circle' ? 'person' : shape === 'logo' ? 'storefront' : 'tire_repair';

  const frameClass =
    shape === 'circle'
      ? 'w-20 h-20 rounded-full'
      : shape === 'logo'
      ? 'w-24 h-20 rounded-lg'
      : 'w-20 h-20 rounded-lg';

  const imgClass =
    shape === 'circle'
      ? 'w-full h-full rounded-full object-cover'
      : shape === 'logo'
      ? 'w-full h-full rounded-lg object-contain p-1'
      : 'w-full h-full rounded-lg object-cover';

  const handleFile = async (file) => {
    if (!file || disabled || uploading) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast('Please select a JPEG, PNG, WebP, or AVIF image.', 'error');
      return;
    }

    setUploading(true);
    try {
      const res = await uploadToCloudinary(file, {
        folder,
        maxDim,
        preserveAlpha,
      });
      setStats({
        originalBytes: res.originalBytes,
        compressedBytes: res.compressedBytes,
      });
      onChange?.({ url: res.url, publicId: res.publicId });
      showToast('Image uploaded.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to upload image.', 'error');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = () => {
    setStats(null);
    onChange?.({ url: '', publicId: '' });
  };

  return (
    <div className="flex flex-col gap-1.5" data-public-id={publicId || undefined}>
      {label && <span className="font-label text-label-sm text-on-surface">{label}</span>}

      <div
        onDragOver={(e) => {
          if (disabled || uploading) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer?.files?.[0];
          if (dropped) handleFile(dropped);
        }}
        className={`flex flex-wrap items-center gap-4 p-3 rounded-lg border transition-colors ${
          dragging
            ? 'border-brand-purple bg-lavender-tint/40'
            : 'border-border bg-surface-subtle'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          disabled={disabled || uploading}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="hidden"
        />

        {value ? (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            title="Click to preview full image"
            className={`${frameClass} shrink-0 border border-border bg-surface overflow-hidden cursor-zoom-in relative group`}
          >
            <img
              src={optimizeImageUrl(value, { width: 240 })}
              alt={label || 'Uploaded preview'}
              className={imgClass}
            />
          </button>
        ) : (
          <div
            className={`${frameClass} shrink-0 border border-dashed border-border bg-surface flex items-center justify-center text-on-surface-muted`}
          >
            <Icon name={placeholderIcon} className="text-headline-md" />
          </div>
        )}

        <div className="flex-1 min-w-[180px] flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-lavender-tint border border-border rounded font-label text-label-sm text-on-surface cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Icon name={uploading ? 'hourglass_top' : 'upload'} className="text-body-md" />
              <span>{uploading ? 'Uploading...' : value ? 'Replace' : 'Upload Image'}</span>
            </button>

            {value && !disabled && (
              <button
                type="button"
                disabled={uploading}
                onClick={handleRemove}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-surface hover:bg-danger-bg hover:text-on-danger-bg border border-border rounded font-label text-label-sm text-on-surface-muted cursor-pointer disabled:opacity-50"
              >
                <Icon name="delete_outline" className="text-body-md" />
                <span>Remove</span>
              </button>
            )}

            {stats && value && (
              <span className="px-2 py-0.5 rounded-full bg-success-bg text-on-success-bg font-label text-label-sm tabular-nums">
                {formatBytes(stats.originalBytes)} &rarr; {formatBytes(stats.compressedBytes)}
              </span>
            )}
          </div>

          <p className="text-body-sm text-on-surface-muted">
            {value
              ? 'Click preview to zoom, or drag & drop a new image to replace.'
              : 'Drag & drop JPEG, PNG, WebP, or AVIF here (auto-compressed before upload).'}
          </p>
        </div>
      </div>

      <Modal
        open={zoomOpen && Boolean(value)}
        title={label || 'Image Preview'}
        onClose={() => setZoomOpen(false)}
        maxWidth="max-w-2xl"
      >
        <div className="flex justify-center bg-surface-subtle rounded-lg p-3 border border-border">
          <img
            src={optimizeImageUrl(value, { width: 1200 })}
            alt={label || 'Full preview'}
            className="w-auto max-h-[75vh] rounded object-contain"
          />
        </div>
      </Modal>
    </div>
  );
}
