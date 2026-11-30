import { HttpStatus } from '@nestjs/common';
import { detectContentType } from '@nestjs/storage';
import sharp from 'sharp';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';

// iOS sends HEIC unless told otherwise.
const ACCEPTED = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/avif',
]);
const MAX_EDGE = 1600; // px: sharp on a 3x phone screen, far smaller than the original
const MAX_INPUT_PIXELS = 50_000_000; // refuse "decompression bombs" (tiny file, huge image)

export interface ProcessedImage {
  buffer: Buffer;
  width: number;
  height: number;
}

/**
 * Re-encodes an upload as a small JPEG. The type is sniffed from the bytes, not trusted
 * from the client. Re-encoding strips all metadata, including EXIF GPS (often the
 * user's home), so rotate() first bakes the orientation into the pixels.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  const type = detectContentType(input.subarray(0, 16));
  if (!type || !ACCEPTED.has(type)) throw unsupported();
  try {
    const { data, info } = await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .rotate()
      .resize({
        width: MAX_EDGE,
        height: MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  } catch {
    throw unsupported(); // corrupt file, or a format this build can't decode
  }
}

function unsupported() {
  return new AppException(
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    ErrorCode.UNSUPPORTED_PHOTO,
    'Use a JPEG, PNG or WebP photo.',
  );
}
