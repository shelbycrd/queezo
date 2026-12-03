import { MAX_IMAGE_BYTES } from './logic';

export const MAX_PIXELS = 16_000_000;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Standard base64 for raw bytes (no dependency on platform btoa). */
export function toBase64(bytes: Uint8Array) {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index], b = bytes[index + 1], c = bytes[index + 2];
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(triple >> 18) & 63] + ALPHABET[(triple >> 12) & 63]
      + (b === undefined ? '=' : ALPHABET[(triple >> 6) & 63]) + (c === undefined ? '=' : ALPHABET[triple & 63]);
  }
  return out;
}

/** Image type from the file's first bytes (PNG, JPEG or WebP signatures); null for anything else. */
export function mimeFromBytes(bytes: Uint8Array): 'png' | 'jpeg' | 'webp' | null {
  const at = (index: number) => bytes[index];
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'png';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg';
  if (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return 'webp';
  return null;
}

export type Attempt = readonly [edge: number, format: 'png' | 'jpeg', compress: number];
const EDGES = [2048, 1600, 1200, 900];
const JPEG_QUALITIES = [0.9, 0.8, 0.65, 0.5];

/**
 * How to fit a picked image into the server's limits (PNG/JPEG/WebP, ≤ 1.5 MiB, ≤ 16 MP). Pure and unit tested.
 * - 'original': keep the file byte for byte (format and transparency preserved);
 * - otherwise a list of encodings to try in order, stopping at the first that fits. PNG and WebP (which may
 *   be transparent) try lossless PNG at shrinking sizes first and only then JPEG, so transparency is removed
 *   only when no PNG fits; everything else (JPEG, HEIC…) goes straight to JPEG quality steps.
 */
export function photoPlan(mime: 'png' | 'jpeg' | 'webp' | null, bytes: number, width: number, height: number): 'original' | Attempt[] {
  if (mime && bytes <= MAX_IMAGE_BYTES && width * height <= MAX_PIXELS) return 'original';
  const jpeg = EDGES.flatMap((edge) => JPEG_QUALITIES.map((quality) => [edge, 'jpeg', quality] as const));
  return mime === 'png' || mime === 'webp' ? [...EDGES.map((edge) => [edge, 'png', 1] as const), ...jpeg] : jpeg;
}
