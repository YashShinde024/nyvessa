/**
 * Image preprocessor for on-device OCR.
 * Optimizes resolution, enhances contrast, and binarizes text for maximum recognition accuracy.
 */

export interface PreprocessedImage {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}

const MAX_DIMENSION = 1600;

export async function preprocessImage(imageSource: File | Blob | string): Promise<PreprocessedImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let objectUrl: string | null = null;

    img.onload = () => {
      try {
        const origWidth = img.naturalWidth || img.width;
        const origHeight = img.naturalHeight || img.height;

        if (!origWidth || !origHeight) {
          throw new Error('Invalid image dimensions');
        }

        // Calculate aspect-ratio preserved downscaling if image exceeds MAX_DIMENSION
        let targetWidth = origWidth;
        let targetHeight = origHeight;

        if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
          const ratio = Math.min(MAX_DIMENSION / targetWidth, MAX_DIMENSION / targetHeight);
          targetWidth = Math.round(targetWidth * ratio);
          targetHeight = Math.round(targetHeight * ratio);
        }

        // Create canvas
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }

        // Draw resized image
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        // Image Enhancement: Contrast boost + Grayscale filtering for high OCR accuracy
        const imgData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          // Standard Luminance calculation
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;

          // Contrast stretch
          const contrast = 1.25;
          const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
          let adjusted = factor * (gray - 128) + 128;
          adjusted = Math.min(255, Math.max(0, adjusted));

          data[i] = adjusted;
          data[i + 1] = adjusted;
          data[i + 2] = adjusted;
        }

        ctx.putImageData(imgData, 0, 0);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }

        resolve({
          canvas,
          dataUrl,
          width: targetWidth,
          height: targetHeight,
          originalWidth: origWidth,
          originalHeight: origHeight,
        });
      } catch (err) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = (err) => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image for OCR processing'));
    };

    if (typeof imageSource === 'string') {
      img.src = imageSource;
    } else {
      objectUrl = URL.createObjectURL(imageSource);
      img.src = objectUrl;
    }
  });
}
