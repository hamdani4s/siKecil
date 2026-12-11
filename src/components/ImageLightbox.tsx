import React, { useEffect } from 'react';
import { X, ZoomIn } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

interface ImageLightboxProps {
  src: string | null;
  alt?: string;
  caption?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  alt = 'Pratinjau gambar',
  caption,
  onClose,
}) => {
  useBodyScrollLock(Boolean(src));

  useEffect(() => {
    if (!src) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl w-full flex flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full flex items-center justify-between gap-3 text-white">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 truncate">
            <ZoomIn className="w-4 h-4 shrink-0" />
            <span className="truncate">{caption || alt}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau gambar"
            className="rounded-lg bg-white/10 p-2 text-white hover:bg-white/20 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className="max-h-[82vh] max-w-full rounded-xl border border-white/15 bg-white object-contain shadow-2xl"
        />
      </div>
    </div>
  );
};
