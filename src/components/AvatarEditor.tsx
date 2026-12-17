import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  FlipHorizontal2,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface AvatarEditorProps {
  file: File | null;
  busy: boolean;
  onCancel: () => void;
  onApply: (blob: Blob) => void;
}

const VIEWPORT = 320;
const OUTPUT = 512;

interface EditState {
  zoom: number;
  rotation: number; // 0 | 90 | 180 | 270
  flipped: boolean;
  offsetX: number;
  offsetY: number;
  brightness: number; // percent
  contrast: number;
  saturation: number;
}

const DEFAULT_EDIT: EditState = {
  zoom: 1,
  rotation: 0,
  flipped: false,
  offsetX: 0,
  offsetY: 0,
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

/**
 * Complete profile-photo editor: drag to position, zoom, rotate, flip and
 * brightness/contrast/saturation, with a circular preview of exactly how
 * the avatar will look. Nothing uploads until "Use this photo" is pressed.
 */
export function AvatarEditor({ file, busy, onCancel, onApply }: AvatarEditorProps) {
  const prefersReduced = useReducedMotion();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditState>(DEFAULT_EDIT);
  const [loadError, setLoadError] = useState<string | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!file) {
      setImg(null);
      setObjectUrl(null);
      return;
    }
    setEdit(DEFAULT_EDIT);
    setLoadError(null);
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    const image = new Image();
    image.onload = () => setImg(image);
    image.onerror = () => setLoadError('Could not read that image. Try a different file.');
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!file) return;
    const t = window.setTimeout(() => cancelRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [file, busy, onCancel]);

  const rotated = edit.rotation % 180 !== 0;
  const effW = img ? (rotated ? img.naturalHeight : img.naturalWidth) : 1;
  const effH = img ? (rotated ? img.naturalWidth : img.naturalHeight) : 1;
  const baseScale = Math.max(VIEWPORT / effW, VIEWPORT / effH);
  const scale = baseScale * edit.zoom;
  const dispW = img ? img.naturalWidth * scale : VIEWPORT;
  const dispH = img ? img.naturalHeight * scale : VIEWPORT;
  const coverW = effW * scale;
  const coverH = effH * scale;
  const maxX = Math.max(0, (coverW - VIEWPORT) / 2);
  const maxY = Math.max(0, (coverH - VIEWPORT) / 2);
  const offsetX = Math.min(maxX, Math.max(-maxX, edit.offsetX));
  const offsetY = Math.min(maxY, Math.max(-maxY, edit.offsetY));
  const filter = `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturation}%)`;

  const patch = useCallback((p: Partial<EditState>) => {
    setEdit((prev) => ({ ...prev, ...p }));
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: offsetX, oy: offsetY };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    patch({
      offsetX: Math.min(maxX, Math.max(-maxX, d.ox + (e.clientX - d.startX))),
      offsetY: Math.min(maxY, Math.max(-maxY, d.oy + (e.clientY - d.startY))),
    });
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  const apply = async () => {
    if (!img || busy) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const k = OUTPUT / VIEWPORT;
    ctx.fillStyle = '#001619';
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    ctx.filter = filter;
    ctx.translate(OUTPUT / 2 + offsetX * k, OUTPUT / 2 + offsetY * k);
    ctx.rotate((edit.rotation * Math.PI) / 180);
    ctx.scale(edit.flipped ? -1 : 1, 1);
    ctx.drawImage(img, (-dispW * k) / 2, (-dispH * k) / 2, dispW * k, dispH * k);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (blob) onApply(blob);
  };

  const sliderRow = (
    label: string,
    value: number,
    min: number,
    max: number,
    onChange: (v: number) => void
  ) => (
    <label className="flex items-center gap-3 text-xs text-[#8FB8C4]">
      <span className="w-20 shrink-0 font-mono-tech text-[10px] uppercase tracking-[0.08em]">
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 accent-[#50E8F4]"
        aria-label={label}
      />
      <span className="w-10 shrink-0 text-right font-mono-tech text-[11px] text-[#C7F8FE]">
        {value}%
      </span>
    </label>
  );

  const toolBtn =
    'flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-[#00202A] text-[#C7F8FE] transition-colors hover:border-[#50E8F4]/50 hover:text-[#C7F8FE] focus:outline-none focus:ring-2 focus:ring-[#50E8F4]/60 disabled:opacity-50';

  return createPortal(
    <AnimatePresence>
      {file && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReduced ? 0.1 : 0.18, ease: 'easeOut' }}
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/75 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) onCancel();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Edit profile photo"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: prefersReduced ? 0.1 : 0.22, ease: 'easeOut' }}
            className="my-auto w-full max-w-md rounded-2xl border border-white/12 bg-[#001619] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#C7F8FE]">
                Edit profile photo
              </h2>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                aria-label="Cancel editing"
                className="rounded-lg p-1.5 text-[#8FB8C4] hover:bg-[#C7F8FE]/5 hover:text-[#C7F8FE] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#8FB8C4]">
              Drag the photo to position it inside the circle.
            </p>

            {loadError ? (
              <p role="alert" className="mt-4 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#C7F8FE]">
                {loadError}
              </p>
            ) : (
              <>
                {/* Crop viewport with circular mask guide */}
                <div
                  className="relative mx-auto mt-4 cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-[#001619] active:cursor-grabbing"
                  style={{ width: VIEWPORT, height: VIEWPORT, maxWidth: '100%' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  role="application"
                  aria-label="Drag to position photo"
                >
                  {objectUrl && img && (
                    <img
                      src={objectUrl}
                      alt=""
                      draggable={false}
                      className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                      style={{
                        width: dispW,
                        height: dispH,
                        filter,
                        transform: `translate(-50%, -50%) translate(${offsetX}px, ${offsetY}px) rotate(${edit.rotation}deg) scaleX(${edit.flipped ? -1 : 1})`,
                      }}
                    />
                  )}
                  {!img && (
                    <div className="flex h-full items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[#50E8F4]" />
                    </div>
                  )}
                  {/* Dim everything outside the circle */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/70 shadow-[0_0_0_999px_rgba(0,0,0,0.55)]"
                  />
                </div>

                {/* Zoom */}
                <div className="mt-4 flex items-center gap-3">
                  <ZoomOut className="h-4 w-4 shrink-0 text-[#8FB8C4]" aria-hidden="true" />
                  <input
                    type="range"
                    min={100}
                    max={300}
                    value={Math.round(edit.zoom * 100)}
                    onChange={(e) => patch({ zoom: Number(e.target.value) / 100 })}
                    className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 accent-[#50E8F4]"
                    aria-label="Zoom"
                  />
                  <ZoomIn className="h-4 w-4 shrink-0 text-[#8FB8C4]" aria-hidden="true" />
                </div>

                {/* Rotate / flip / reset + live circular preview */}
                <div className="mt-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={toolBtn}
                      aria-label="Rotate left"
                      title="Rotate left"
                      onClick={() => patch({ rotation: (edit.rotation + 270) % 360, offsetX: 0, offsetY: 0 })}
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className={toolBtn}
                      aria-label="Rotate right"
                      title="Rotate right"
                      onClick={() => patch({ rotation: (edit.rotation + 90) % 360, offsetX: 0, offsetY: 0 })}
                    >
                      <RotateCw className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className={toolBtn}
                      aria-label="Flip horizontally"
                      title="Flip horizontally"
                      onClick={() => patch({ flipped: !edit.flipped })}
                    >
                      <FlipHorizontal2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className={toolBtn}
                      aria-label="Reset edits"
                      title="Reset"
                      onClick={() => setEdit(DEFAULT_EDIT)}
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-[10px] uppercase tracking-[0.08em] text-[#8FB8C4]">
                      Preview
                    </span>
                    <span className="relative block h-12 w-12 overflow-hidden rounded-full border border-[#50E8F4]/20 bg-[#001619]">
                      {objectUrl && img && (
                        <img
                          src={objectUrl}
                          alt=""
                          draggable={false}
                          className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                          style={{
                            width: dispW * (48 / VIEWPORT),
                            height: dispH * (48 / VIEWPORT),
                            filter,
                            transform: `translate(-50%, -50%) translate(${offsetX * (48 / VIEWPORT)}px, ${offsetY * (48 / VIEWPORT)}px) rotate(${edit.rotation}deg) scaleX(${edit.flipped ? -1 : 1})`,
                          }}
                        />
                      )}
                    </span>
                  </div>
                </div>

                {/* Adjustments */}
                <div className="mt-4 space-y-2.5">
                  {sliderRow('Brightness', edit.brightness, 50, 150, (v) => patch({ brightness: v }))}
                  {sliderRow('Contrast', edit.contrast, 50, 150, (v) => patch({ contrast: v }))}
                  {sliderRow('Saturation', edit.saturation, 0, 200, (v) => patch({ saturation: v }))}
                </div>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 text-sm font-medium text-[#C7F8FE] transition-colors hover:border-white/30 focus:outline-none focus:ring-2 focus:ring-white/40 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void apply()}
                disabled={busy || !img}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#50E8F4] px-4 py-2 text-sm font-semibold text-[#001619] transition-colors hover:bg-[#50E8F4] focus:outline-none focus:ring-2 focus:ring-[#50E8F4]/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )}
                {busy ? 'Uploading…' : 'Use this photo'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
