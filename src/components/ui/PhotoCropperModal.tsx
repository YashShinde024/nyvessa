import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RefreshCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import exifr from 'exifr';
import { triggerHaptic } from '../../utils/haptics';

interface PhotoCropperModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  onClose: () => void;
  onCropComplete: (croppedDataUrl: string) => void;
}

const CROP_SIZE = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

type Point = { x: number; y: number };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** EXIF orientation tag (1-8). Camera photos are commonly 6/8/3. */
async function readExifOrientation(blob: Blob): Promise<number> {
  try {
    const fn = (exifr as unknown as { orientation?: (f: Blob) => Promise<number | undefined> }).orientation;
    if (typeof fn === 'function') {
      const v = await fn(blob);
      if (v !== undefined && v >= 1 && v <= 8) return v;
    }
  } catch {
    // unreadable EXIF — treat as orientation 1
  }
  return 1;
}

/**
 * Render the source into an orientation-normalized working image (EXIF
 * applied, capped at 2048px). Canvas drawImage ignores EXIF, so without
 * this the crop math and the JPEG output rotate portrait phone photos.
 * All orientations including mirrors/flips (2/4/5/7) are handled explicitly.
 */
async function normalizeOrientation(dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const orientation = await readExifOrientation(blob);
  // Even orientation 1 must be downscaled: a 12MP camera photo as dataURL
  // triple-retained (raw + working + custom) blows memory + localStorage.
  const bitmap = await createImageBitmap(blob);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    const swap = orientation >= 5;
    const sw = swap ? h : w;
    const sh = swap ? w : h;
    const scale = Math.min(1, 2048 / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    const W = canvas.width;
    const H = canvas.height;
    switch (orientation) {
      case 2: ctx.setTransform(-1, 0, 0, 1, W, 0); break;
      case 3: ctx.setTransform(-1, 0, 0, -1, W, H); break;
      case 4: ctx.setTransform(1, 0, 0, -1, 0, H); break;
      case 5: ctx.setTransform(0, 1, 1, 0, 0, 0); break;
      case 6: ctx.setTransform(0, 1, -1, 0, W, 0); break;
      case 7: ctx.setTransform(0, -1, -1, 0, W, H); break;
      case 8: ctx.setTransform(0, -1, 1, 0, 0, H); break;
      default: ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w * scale, h * scale);
    return canvas.toDataURL('image/jpeg', 0.92);
  } finally {
    bitmap.close();
  }
}

/**
 * Touch-first avatar cropper. Pointer capture and `touchAction: none` keep
 * drags/pinches inside the crop surface instead of fighting WebView scroll.
 */
export const PhotoCropperModal: React.FC<PhotoCropperModalProps> = ({ isOpen, imageSrc, onClose, onCropComplete }) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const panStart = useRef<{ point: Point; offset: Point } | null>(null);
  const pinchStart = useRef<{ distance: number; center: Point; zoom: number; offset: Point } | null>(null);
  const lastTapAt = useRef(0);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [preview, setPreview] = useState<string | null>(null);
  /** EXIF-normalized working image (null while preparing / on fallback). */
  const [workingSrc, setWorkingSrc] = useState<string | null>(null);
  /**
   * On-screen crop-square size. Landscape / short viewports get less than
   * 280px of vertical space, so the circle shrinks instead of clipping
   * (Phase 8). All gesture + crop math runs on this measured pixel size.
   */
  const [cropPx, setCropPx] = useState(CROP_SIZE);

  useEffect(() => {
    if (!isOpen || preview) return;
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? CROP_SIZE;
      const w = entries[0]?.contentRect.width ?? CROP_SIZE;
      setCropPx(Math.max(160, Math.min(CROP_SIZE, Math.floor(Math.min(h, w)))));
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [isOpen, preview, workingSrc]);

  // Normalize orientation once per source image. The <img> below and the
  // crop math then operate on identical, correctly-oriented pixels.
  useEffect(() => {
    let cancelled = false;
    setWorkingSrc(null);
    setNaturalSize({ width: 0, height: 0 });
    if (!imageSrc) return;
    void (async () => {
      try {
        const normalized = await normalizeOrientation(imageSrc);
        if (!cancelled) setWorkingSrc(normalized);
      } catch {
        if (!cancelled) setWorkingSrc(imageSrc);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  const baseScale = useMemo(() => {
    if (!naturalSize.width || !naturalSize.height) return 1;
    return Math.max(cropPx / naturalSize.width, cropPx / naturalSize.height);
  }, [naturalSize, cropPx]);

  const clampOffset = (next: Point, candidateZoom = zoom): Point => {
    const renderedWidth = naturalSize.width * baseScale * candidateZoom;
    const renderedHeight = naturalSize.height * baseScale * candidateZoom;
    const maxX = Math.max(0, (renderedWidth - cropPx) / 2);
    const maxY = Math.max(0, (renderedHeight - cropPx) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, next.x)), y: Math.max(-maxY, Math.min(maxY, next.y)) };
  };

  const reset = () => {
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    setPreview(null);
  };

  useEffect(() => {
    if (isOpen) reset();
    pointers.current.clear();
    panStart.current = null;
    pinchStart.current = null;
  }, [isOpen, imageSrc]);

  const applyZoom = (nextZoom: number, center?: Point) => {
    const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    setZoom(clampedZoom);
    setOffset((current) => {
      // Keep the point beneath the gesture centre stable while zooming.
      if (!center) return clampOffset(current, clampedZoom);
      const ratio = clampedZoom / zoom;
      const relative = { x: center.x - cropPx / 2 - current.x, y: center.y - cropPx / 2 - current.y };
      return clampOffset({ x: center.x - cropPx / 2 - relative.x * ratio, y: center.y - cropPx / 2 - relative.y * ratio }, clampedZoom);
    });
  };

  const pointerPosition = (event: React.PointerEvent): Point => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  const beginGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, pointerPosition(event));
    const points = [...pointers.current.values()];
    if (points.length === 1) {
      panStart.current = { point: points[0], offset };
      pinchStart.current = null;
    } else if (points.length === 2) {
      pinchStart.current = { distance: Math.max(1, distance(points[0], points[1])), center: midpoint(points[0], points[1]), zoom, offset };
      panStart.current = null;
    }
  };

  const moveGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    event.preventDefault();
    pointers.current.set(event.pointerId, pointerPosition(event));
    const points = [...pointers.current.values()];
    if (points.length >= 2 && pinchStart.current) {
      const currentCenter = midpoint(points[0], points[1]);
      const start = pinchStart.current;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, start.zoom * distance(points[0], points[1]) / start.distance));
      setZoom(nextZoom);
      setOffset(clampOffset({ x: start.offset.x + currentCenter.x - start.center.x, y: start.offset.y + currentCenter.y - start.center.y }, nextZoom));
    } else if (points.length === 1 && panStart.current) {
      const start = panStart.current;
      setOffset(clampOffset({ x: start.offset.x + points[0].x - start.point.x, y: start.offset.y + points[0].y - start.point.y }));
    }
  };

  const endGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const wasSinglePointer = pointers.current.size === 1;
    pointers.current.delete(event.pointerId);
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Capture may already be released on pointercancel — harmless.
    }
    const remaining = [...pointers.current.values()];
    if (remaining.length === 1) panStart.current = { point: remaining[0], offset };
    else panStart.current = null;
    pinchStart.current = null;
    if (!wasSinglePointer) return;
    const now = Date.now();
    if (now - lastTapAt.current < 280) {
      if (zoom > 1.05) reset();
      else applyZoom(2.25, pointerPosition(event));
      lastTapAt.current = 0;
      triggerHaptic('light');
    } else lastTapAt.current = now;
  };

  const createPreview = () => {
    const image = imageRef.current;
    if (!image || !naturalSize.width || !naturalSize.height) return;
    const sourceScale = baseScale * zoom;
    const sourceCropSize = cropPx / sourceScale;
    const sx = naturalSize.width / 2 - sourceCropSize / 2 - offset.x / sourceScale;
    const sy = naturalSize.height / 2 - sourceCropSize / 2 - offset.y / sourceScale;
    const size = Math.min(2048, Math.max(640, Math.round(sourceCropSize)));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, sx, sy, sourceCropSize, sourceCropSize, 0, 0, size, size);
    setPreview(canvas.toDataURL('image/jpeg', 0.94));
    triggerHaptic('success');
  };

  if (!isOpen || !imageSrc) return null;
  const renderedWidth = naturalSize.width * baseScale;
  const renderedHeight = naturalSize.height * baseScale;

  return (
    <div className="fixed inset-0 z-dialog flex flex-col bg-slate-950 text-white" style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }} role="dialog" aria-modal="true" aria-label="Crop profile photo">
      <header className="flex min-h-[64px] items-center justify-between px-5">
        <div><h2 className="text-base font-semibold">Crop profile photo</h2><p className="text-xs text-white/60">Pinch to zoom, drag to position</p></div>
        <button type="button" onClick={onClose} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white/80" aria-label="Cancel crop"><X className="h-5 w-5" /></button>
      </header>

      <div ref={stageRef} className="flex flex-1 min-h-0 items-center justify-center px-4">
        {preview ? (
          <div className="text-center"><img src={preview} alt="Avatar crop preview" style={{ width: CROP_SIZE, height: CROP_SIZE }} className="rounded-full object-cover shadow-2xl" /><p className="mt-4 text-sm text-white/70">Preview looks good?</p></div>
        ) : !workingSrc ? (
          <div className="text-center" role="status" aria-label="Preparing photo">
            <div style={{ width: cropPx, height: cropPx }} className="rounded-full bg-white/5 animate-pulse" />
            <p className="mt-4 text-sm text-white/70">Preparing photo…</p>
          </div>
        ) : (
          <div ref={viewportRef} className="relative overflow-hidden rounded-full bg-black shadow-2xl ring-2 ring-white/70" style={{ width: cropPx, height: cropPx, touchAction: 'none' }} onPointerDown={beginGesture} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture}>
            <img ref={imageRef} src={workingSrc} alt="Photo to crop" draggable={false} onLoad={(event) => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} className="absolute left-1/2 top-1/2 max-w-none select-none pointer-events-none" style={{ width: renderedWidth || cropPx, height: renderedHeight || cropPx, transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`, transformOrigin: 'center' }} />
            <div className="pointer-events-none absolute inset-0 rounded-full border border-white/60" />
            <div className="pointer-events-none absolute inset-8 rounded-full border border-dashed border-white/25" />
          </div>
        )}
      </div>

      <div className="space-y-3 px-5 pb-5">
        {!preview && <div className="flex justify-center gap-3"><button type="button" onClick={() => { triggerHaptic('light'); applyZoom(zoom - 0.25); }} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10" aria-label="Zoom out"><ZoomOut className="h-5 w-5" /></button><button type="button" onClick={() => { triggerHaptic('light'); applyZoom(zoom + 0.25); }} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10" aria-label="Zoom in"><ZoomIn className="h-5 w-5" /></button><button type="button" onClick={() => { triggerHaptic('light'); reset(); }} className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10" aria-label="Reset crop"><RefreshCw className="h-5 w-5" /></button></div>}
        <div className="grid grid-cols-2 gap-3"><button type="button" onClick={preview ? reset : onClose} className="min-h-[48px] rounded-2xl bg-white/10 text-sm font-semibold">{preview ? 'Adjust crop' : 'Cancel'}</button><button type="button" onClick={preview ? () => { triggerHaptic('success'); onCropComplete(preview); } : createPreview} className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white text-sm font-bold text-slate-950"><Check className="h-4 w-4" />{preview ? 'Done' : 'Crop preview'}</button></div>
      </div>
    </div>
  );
};
