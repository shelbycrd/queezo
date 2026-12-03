import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { photoDataUrl } from './logic';
import { mimeFromBytes, photoPlan, toBase64 } from './photoPlan';

async function encode(uri: string, width: number, height: number, edge: number, format: SaveFormat, compress: number) {
  const scale = Math.min(1, edge / Math.max(width || edge, height || edge));
  const context = ImageManipulator.manipulate(uri);
  if (scale < 1) context.resize({ width: Math.round(width * scale), height: Math.round(height * scale) });
  const image = await context.renderAsync();
  return image.saveAsync({ format, compress, base64: true });
}

/**
 * Pick one library photo and return a data URL the server accepts, or null when cancelled.
 * The type comes from the first bytes, so a large original (e.g. a 10 MB HEIC) is never base64-encoded in
 * JavaScript unless it is kept as is. See `photoPlan` for the order of fallbacks.
 */
export async function pickCardPhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  const size = file.size ?? asset.fileSize ?? Number.MAX_SAFE_INTEGER;
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const plan = photoPlan(mimeFromBytes(head), size, asset.width, asset.height);
  if (plan === 'original') {
    return photoDataUrl(toBase64(new Uint8Array(await file.arrayBuffer())), asset.width, asset.height);
  }
  let lastError: unknown = null;
  for (const [edge, format, compress] of plan) {
    const saved = await encode(asset.uri, asset.width, asset.height, edge, format === 'png' ? SaveFormat.PNG : SaveFormat.JPEG, compress);
    try {
      return photoDataUrl(saved.base64 ?? '', saved.width, saved.height);
    } catch (error) {
      lastError = error; // Still too large: try the next, smaller step.
    }
  }
  throw lastError instanceof Error ? lastError : new Error('This photo could not be made small enough. Try another image.');
}
