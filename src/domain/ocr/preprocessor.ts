/**
 * Image transport helpers for on-device OCR.
 *
 * The webview side only performs lossless-ish downscaling so the payload sent
 * over the Capacitor bridge stays small. All contrast/sharpening/binarization
 * happens natively in OcrEngine (per OCR pass), so no destructive filters are
 * applied here.
 */

const OCR_MAX_DIMENSION = 2048;
const OCR_JPEG_QUALITY = 0.92;

async function loadImage(source: File | Blob | string): Promise<{ img: HTMLImageElement; objectUrl: string | null }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl: string | null = null;

    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image for OCR processing'));
    };

    if (typeof source === 'string') {
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }
  });
}

function drawScaled(img: HTMLImageElement, maxDim: number): HTMLCanvasElement {
  const origWidth = img.naturalWidth || img.width;
  const origHeight = img.naturalHeight || img.height;
  if (!origWidth || !origHeight) {
    throw new Error('Invalid image dimensions');
  }

  let targetWidth = origWidth;
  let targetHeight = origHeight;
  if (targetWidth > maxDim || targetHeight > maxDim) {
    const ratio = Math.min(maxDim / targetWidth, maxDim / targetHeight);
    targetWidth = Math.round(targetWidth * ratio);
    targetHeight = Math.round(targetHeight * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas;
}

/**
 * Downscales an image to OCR-friendly resolution and returns a JPEG data URL
 * for the native bridge. Single encode, single decode on the native side.
 */
export async function preprocessImageForOcr(source: File | Blob | string): Promise<string> {
  const { img, objectUrl } = await loadImage(source);
  try {
    const canvas = drawScaled(img, OCR_MAX_DIMENSION);
    return canvas.toDataURL('image/jpeg', OCR_JPEG_QUALITY);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export interface ImageModeAnalysis {
  meanLuminance: number;
  darkPixelPct: number;
  brightPixelPct: number;
  foregroundContrast: number;
  edgeDensity: number;
  isDarkScreenshot: boolean;
}

/**
 * Pixel-based light/dark screenshot detector (Phase 2.2). Mirrors the native
 * OcrEngine.analyzeLuminance thresholds: dark screenshots are dominated by a
 * dark background with bright text standing out and real edge structure.
 * Conservative — normal receipts/photos of paper never satisfy all signals,
 * so they keep the receipt OCR ladder.
 */
export async function analyzeImageMode(source: File | Blob | string): Promise<ImageModeAnalysis> {
  const result: ImageModeAnalysis = {
    meanLuminance: 255,
    darkPixelPct: 0,
    brightPixelPct: 0,
    foregroundContrast: 0,
    edgeDensity: 0,
    isDarkScreenshot: false,
  };
  try {
    const { img, objectUrl } = await loadImage(source);
    try {
      const canvas = drawScaled(img, 480);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return result;

      const { width: w, height: h } = canvas;
      const data = ctx.getImageData(0, 0, w, h).data;
      const total = w * h;
      if (total === 0) return result;

      let lumSum = 0;
      let darkCount = 0;
      let brightCount = 0;
      let brightLumSum = 0;
      const gray = new Uint8ClampedArray(total);
      for (let i = 0; i < total; i++) {
        const o = i * 4;
        const g = (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) | 0;
        gray[i] = g;
        lumSum += g;
        if (g < 60) darkCount++;
        else if (g > 200) {
          brightCount++;
          brightLumSum += g;
        }
      }

      result.meanLuminance = lumSum / total;
      result.darkPixelPct = (darkCount * 100) / total;
      result.brightPixelPct = (brightCount * 100) / total;
      result.foregroundContrast = brightCount > 0 ? brightLumSum / brightCount - result.meanLuminance : 0;

      let edgeCount = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const gx = gray[i + 1] - gray[i - 1];
          const gy = gray[i + w] - gray[i - w];
          if (Math.abs(gx) + Math.abs(gy) > 90) edgeCount++;
        }
      }
      result.edgeDensity = (edgeCount * 100) / Math.max(1, (w - 2) * (h - 2));

      result.isDarkScreenshot =
        result.darkPixelPct >= 45 &&
        result.brightPixelPct >= 1.5 &&
        result.foregroundContrast >= 70 &&
        result.edgeDensity >= 0.4;
      return result;
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return result;
  }
}

/** Small preview thumbnail for the review sheet (never full-res). */
export async function createThumbnail(source: string | File | Blob, maxDim = 512, quality = 0.7): Promise<string> {
  const { img, objectUrl } = await loadImage(source);
  try {
    const canvas = drawScaled(img, maxDim);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas export failed'))),
      'image/jpeg',
      0.92
    );
  });
}

/** Rotates an image blob by 90-degree steps, returning a new JPEG blob. */
export async function rotateImageBlob(source: File | Blob, degrees: 90 | 180 | 270): Promise<Blob> {
  const { img, objectUrl } = await loadImage(source);
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const swap = degrees === 90 || degrees === 270;
    const canvas = document.createElement('canvas');
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2);
    return await canvasToBlob(canvas);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Automatic border trim: removes near-uniform edge rows/columns (scanner
 * background, table surface) using a luminance variance check. Conservative —
 * never trims more than 15% per edge.
 */
export async function autoTrimBorders(source: File | Blob): Promise<Blob> {
  const { img, objectUrl } = await loadImage(source);
  let objectUrl2: string | null = null;
  try {
    const scaled = drawScaled(img, 640);
    const ctx = scaled.getContext('2d', { willReadFrequently: true });
    if (!ctx) return source;

    const { width: w, height: h } = scaled;
    const data = ctx.getImageData(0, 0, w, h).data;
    const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

    const rowVar = new Array(h).fill(0);
    const colVar = new Array(w).fill(0);
    let globalMean = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        globalMean += lum((y * w + x) * 4);
      }
    }
    globalMean /= w * h;

    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) {
        const d = lum((y * w + x) * 4) - globalMean;
        s += d * d;
      }
      rowVar[y] = s / w;
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = 0; y < h; y++) {
        const d = lum((y * w + x) * 4) - globalMean;
        s += d * d;
      }
      colVar[x] = s / h;
    }

    const threshold = 40; // rows/cols flatter than this are considered background
    const maxTrim = 0.15;
    let top = 0;
    let bottom = h - 1;
    let left = 0;
    let right = w - 1;
    while (top < h * maxTrim && rowVar[top] < threshold) top++;
    while (bottom > h * (1 - maxTrim) && rowVar[bottom] < threshold) bottom--;
    while (left < w * maxTrim && colVar[left] < threshold) left++;
    while (right > w * (1 - maxTrim) && colVar[right] < threshold) right--;

    // Nothing meaningful to trim
    if (top < 4 && left < 4 && h - 1 - bottom < 4 && w - 1 - right < 4) return source;

    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    if (cropW < 100 || cropH < 100) return source;

    // Crop on the full-res image, not the 640px analysis copy
    const fullWidth = img.naturalWidth || img.width;
    const fullHeight = img.naturalHeight || img.height;
    const out = document.createElement('canvas');
    out.width = Math.round(fullWidth * (cropW / w));
    out.height = Math.round(fullHeight * (cropH / h));
    const outCtx = out.getContext('2d');
    if (!outCtx) return source;
    outCtx.drawImage(
      img,
      (left / w) * fullWidth,
      (top / h) * fullHeight,
      fullWidth * (cropW / w),
      fullHeight * (cropH / h),
      0,
      0,
      out.width,
      out.height
    );
    return await canvasToBlob(out);
  } catch {
    return source;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    if (objectUrl2) URL.revokeObjectURL(objectUrl2);
  }
}
