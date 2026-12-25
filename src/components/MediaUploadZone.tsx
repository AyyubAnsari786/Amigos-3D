import { useRef, useState } from 'react';
import { Upload, X, Star, Loader2, Film, Image as ImageIcon } from 'lucide-react';
import { uploadMediaToBucket } from '../lib/storeService';
import type { StorageBucketName } from '../types';

interface MediaUploadZoneProps {
  label: string;
  bucket: StorageBucketName;
  accept: string;
  multiple?: boolean;
  mediaKind: 'image' | 'video';
  urls: string[];
  onChange: (urls: string[]) => void;
  productId?: string | null;
  helperText?: string;
}

export function MediaUploadZone({
  label,
  bucket,
  accept,
  multiple = true,
  mediaKind,
  urls,
  onChange,
  productId,
  helperText,
}: MediaUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setUploading(true);
    setProgress(0);

    const files = Array.from(fileList);
    const addedUrls: string[] = [];
    const errors: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const res = await uploadMediaToBucket(file, bucket, productId, (pct) => {
          const overall = Math.round(((i + pct / 100) / files.length) * 100);
          setProgress(overall);
        });
        addedUrls.push(res.url);
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Upload failed.'}`);
      }
    }

    if (addedUrls.length > 0) {
      const next = multiple ? [...urls, ...addedUrls] : [addedUrls[addedUrls.length - 1]];
      onChange(next);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }

    setUploading(false);
    setProgress(0);
  };

  const handleRemove = (idx: number) => {
    onChange(urls.filter((_, i) => i !== idx));
  };

  const handleSetPrimary = (idx: number) => {
    if (idx === 0) return;
    const copy = [...urls];
    const [picked] = copy.splice(idx, 1);
    onChange([picked, ...copy]);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-zinc-300">{label}</label>
        <span className="text-[11px] text-zinc-500">
          {helperText || (mediaKind === 'video' ? 'WEBM up to 50 MB' : 'JPG, PNG, WebP up to 8 MB')}
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`relative rounded-lg border border-dashed p-5 text-center transition-colors ${
          dragOver
            ? 'border-[#d4af37] bg-[#d4af37]/10'
            : 'border-white/15 bg-[#0b0b12] hover:border-[#d4af37]/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            const fl = e.target.files;
            handleFiles(fl);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 disabled:opacity-60"
        >
          {uploading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin text-[#d4af37]" />
              <span className="text-xs text-zinc-200">Uploading to Supabase Storage… {progress}%</span>
              <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-[#d4af37] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </>
          ) : (
            <>
              {mediaKind === 'video' ? (
                <Film className="h-5 w-5 text-[#a78bfa]" />
              ) : (
                <Upload className="h-5 w-5 text-[#d4af37]" />
              )}
              <span className="text-xs font-medium text-zinc-200">
                Drag &amp; drop {mediaKind === 'video' ? 'WEBM video' : 'photos'} here, or click to browse
              </span>
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {urls.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {urls.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="group relative overflow-hidden rounded-lg border border-white/12 bg-[#14141e]"
            >
              {mediaKind === 'video' ? (
                <video
                  src={url}
                  controls
                  preload="metadata"
                  className="aspect-video w-full object-cover"
                />
              ) : (
                <img
                  src={url}
                  alt={`Preview ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              )}

              <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                {mediaKind === 'image' && (
                  <button
                    type="button"
                    onClick={() => handleSetPrimary(idx)}
                    title={idx === 0 ? 'Primary image' : 'Set as primary'}
                    className={`rounded-md p-1 transition-colors ${
                      idx === 0
                        ? 'bg-[#d4af37] text-[#0b0b10]'
                        : 'bg-black/70 text-zinc-200 hover:bg-[#d4af37] hover:text-[#0b0b10]'
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  title="Remove"
                  className="rounded-md bg-black/70 p-1 text-zinc-200 transition-colors hover:bg-rose-600 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {mediaKind === 'image' && idx === 0 && (
                <div className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-[10px] font-medium text-[#f0d27a]">
                  <ImageIcon className="h-2.5 w-2.5" />
                  <span>Primary</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
