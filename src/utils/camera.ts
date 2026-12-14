/**
 * §11. Зураг шалгах (MIME + magic bytes + хэмжээ), шахах болон EXIF арилгах.
 * Бүх зураг <canvas> дээр дахин зурагдсанаар GPS болон бусад EXIF мэдээлэл бүрэн устана.
 */

export const ALLOWED_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedPhotoMime = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export const MAX_RAW_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB (камерын түүхий файл)
export const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB (Storage bucket-ийн хатуу хязгаар)
export const TARGET_COMPRESSED_BYTES = 800 * 1024; // 800 KB (шахсаны дараах зорилтот хэмжээ)

export function isAllowedPhotoMime(mime: string): mime is AllowedPhotoMime {
  return (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(mime);
}

/**
 * Файлын эхний байтуудаар (magic bytes) жинхэнэ JPEG / PNG / WebP эсэхийг шалгана.
 * Нэр эсвэл MIME хуурамчаар өөрчилсөн файлуудыг хаана.
 */
export function detectImageMimeFromMagicBytes(
  bytes: Uint8Array,
): AllowedPhotoMime | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function validateDataUrlImage(dataUrl: string): {
  mimeType: AllowedPhotoMime;
  bytes: Uint8Array;
} {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl,
  );
  if (!match) {
    throw new Error('Зөвхөн зөвшөөрөгдсөн зургийн формат сонгоно уу.');
  }

  const declaredMime = match[1] as AllowedPhotoMime;
  const binary = atob(match[2]);
  if (binary.length === 0 || binary.length > MAX_UPLOAD_PHOTO_BYTES) {
    throw new Error('Зургийн хэмжээ 5 мегабайтаас хэтрэхгүй байх ёстой.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const detected = detectImageMimeFromMagicBytes(bytes);
  if (!detected || detected !== declaredMime) {
    throw new Error('Зургийн файлын агуулга эвдэрсэн эсвэл формат таарахгүй байна.');
  }

  return { mimeType: detected, bytes };
}

export async function validateImageFile(file: File): Promise<AllowedPhotoMime> {
  if (!isAllowedPhotoMime(file.type)) {
    throw new Error('Зөвхөн зураг (зургийн стандарт формат) сонгох боломжтой.');
  }
  if (file.size <= 0 || file.size > MAX_RAW_PHOTO_BYTES) {
    throw new Error('Зургийн хэмжээ 10 мегабайтаас хэтрэхгүй байх ёстой.');
  }

  const headerSlice = file.slice(0, 16);
  const buf = await headerSlice.arrayBuffer();
  const detected = detectImageMimeFromMagicBytes(new Uint8Array(buf));
  if (!detected) {
    throw new Error('Энэ файл жинхэнэ зураг биш байна. Өөр зураг сонгоно уу.');
  }
  return detected;
}

/**
 * Камераас авсан эсвэл файлаас уншсан зургийг шахаж, EXIF байршлын мэдээллийг
 * canvas-аар дахин зурж арилгана (§11).
 */
export async function compressAndStripExifFromCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  maxDimension = 1280,
  quality = 0.78,
): Promise<string> {
  const rawWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const rawHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!rawWidth || !rawHeight) {
    throw new Error('Зургийн хэмжээ уншигдсангүй.');
  }

  const scale = Math.min(1, maxDimension / Math.max(rawWidth, rawHeight));
  const width = Math.max(1, Math.round(rawWidth * scale));
  const height = Math.max(1, Math.round(rawHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Зураг боловсруулах орчин дэмжигдсэнгүй.');
  }

  ctx.drawImage(source, 0, 0, width, height);

  const qualitySteps = [quality, 0.62, 0.48];
  let result = canvas.toDataURL('image/jpeg', qualitySteps[0]);

  for (let i = 1; i < qualitySteps.length; i++) {
    if (estimateDataUrlBytes(result) <= TARGET_COMPRESSED_BYTES) {
      break;
    }
    result = canvas.toDataURL('image/jpeg', qualitySteps[i]);
  }

  if (estimateDataUrlBytes(result) > MAX_UPLOAD_PHOTO_BYTES) {
    throw new Error('Зургийн хэмжээ хэт том байна. Дахин дарна уу.');
  }

  return result;
}

export async function compressImageFile(file: File): Promise<string> {
  await validateImageFile(file);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Зураг ачаалахад алдаа гарлаа.'));
      image.src = objectUrl;
    });
    return await compressAndStripExifFromCanvas(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
