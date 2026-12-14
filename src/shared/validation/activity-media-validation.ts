/**
 * GC-06: Shared Activity Photo & Video Media Validation Rules
 * Single source of truth used by both frontend and backend so client-side
 * pre-checks and server-side security enforcement always stay aligned.
 */

export type SupportedActivityPhotoMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp';

export type SupportedActivityVideoMimeType = 'video/mp4';

export type SupportedActivityMediaMimeType =
  | SupportedActivityPhotoMimeType
  | SupportedActivityVideoMimeType;

export type ActivityMediaKind = 'IMAGE' | 'VIDEO';
export type ActivityMediaUploadStatus = 'COMPLETED' | 'PENDING' | 'FAILED';

export const DEFAULT_ACTIVITY_PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const DEFAULT_ACTIVITY_VIDEO_MAX_BYTES = 20 * 1024 * 1024; // 20 MB (matches storage_object_blobs 20 MiB ceiling)

export const SUPPORTED_ACTIVITY_PHOTO_MIME_TYPES: readonly SupportedActivityPhotoMimeType[] =
  ['image/jpeg', 'image/png', 'image/webp'];

export const SUPPORTED_ACTIVITY_VIDEO_MIME_TYPES: readonly SupportedActivityVideoMimeType[] =
  ['video/mp4'];

export const SUPPORTED_ACTIVITY_MEDIA_MIME_TYPES: readonly SupportedActivityMediaMimeType[] =
  [
    ...SUPPORTED_ACTIVITY_PHOTO_MIME_TYPES,
    ...SUPPORTED_ACTIVITY_VIDEO_MIME_TYPES,
  ];

export const ACTIVITY_MEDIA_FILE_ACCEPT =
  'image/jpeg,image/png,image/webp,video/mp4,.jpg,.jpeg,.png,.webp,.mp4';

const EXTENSION_TO_MIME: Readonly<Record<string, SupportedActivityMediaMimeType>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
};

const MIME_TO_EXTENSIONS: Readonly<Record<SupportedActivityMediaMimeType, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'video/mp4': ['.mp4', '.m4v'],
};

const PHOTO_MIME_SET = new Set<string>(SUPPORTED_ACTIVITY_PHOTO_MIME_TYPES);
const VIDEO_MIME_SET = new Set<string>(SUPPORTED_ACTIVITY_VIDEO_MIME_TYPES);
const ALL_MEDIA_MIME_SET = new Set<string>(SUPPORTED_ACTIVITY_MEDIA_MIME_TYPES);

export function normalizeMediaMimeType(mimeType: string | undefined | null): string {
  return (mimeType ?? '').split(';')[0].trim().toLowerCase();
}

export function isSupportedPhotoMimeType(
  mimeType: string | undefined | null
): mimeType is SupportedActivityPhotoMimeType {
  return PHOTO_MIME_SET.has(normalizeMediaMimeType(mimeType));
}

export function isSupportedVideoMimeType(
  mimeType: string | undefined | null
): mimeType is SupportedActivityVideoMimeType {
  return VIDEO_MIME_SET.has(normalizeMediaMimeType(mimeType));
}

export function isSupportedActivityMediaMimeType(
  mimeType: string | undefined | null
): mimeType is SupportedActivityMediaMimeType {
  return ALL_MEDIA_MIME_SET.has(normalizeMediaMimeType(mimeType));
}

export function getActivityMediaKind(
  mimeType: string | undefined | null
): ActivityMediaKind {
  return isSupportedVideoMimeType(mimeType) ? 'VIDEO' : 'IMAGE';
}

export function extractFileExtension(fileName: string | undefined | null): string {
  const clean = (fileName ?? '').trim().toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) {
    return '';
  }
  return clean.slice(lastDot);
}

/**
 * Resolves a browser-reported MIME type + file extension without silently
 * coercing unsupported formats (e.g., .avi, .exe, .mkv) into image/jpeg.
 */
export function resolveActivityMediaMimeType(
  fileName: string,
  declaredMimeType?: string | null
): SupportedActivityMediaMimeType | null {
  const normalizedDeclared = normalizeMediaMimeType(declaredMimeType);
  const ext = extractFileExtension(fileName);
  const extMime = ext ? EXTENSION_TO_MIME[ext] ?? null : null;

  if (normalizedDeclared && normalizedDeclared !== 'application/octet-stream') {
    if (!isSupportedActivityMediaMimeType(normalizedDeclared)) {
      return null;
    }
    if (ext && !MIME_TO_EXTENSIONS[normalizedDeclared].includes(ext)) {
      return null;
    }
    return normalizedDeclared;
  }

  return extMime;
}

export interface ActivityMediaValidationInput {
  readonly fileName: string;
  readonly mimeType?: string | null;
  readonly sizeBytes: number;
  readonly maxPhotoBytes?: number;
  readonly maxVideoBytes?: number;
}

export type ActivityMediaValidationResult =
  | {
      readonly valid: true;
      readonly mediaKind: ActivityMediaKind;
      readonly normalizedMimeType: SupportedActivityMediaMimeType;
      readonly extension: string;
    }
  | {
      readonly valid: false;
      readonly errorCode: string;
      readonly httpStatus: 400 | 413 | 415;
      readonly title: string;
      readonly farmerFriendlyDetail: string;
    };

export function formatMediaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatMediaDuration(
  durationSeconds: number | null | undefined
): string | null {
  if (
    durationSeconds === null ||
    durationSeconds === undefined ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 0
  ) {
    return null;
  }
  const totalSeconds = Math.round(durationSeconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function validateActivityMediaFile(
  input: ActivityMediaValidationInput
): ActivityMediaValidationResult {
  const cleanName = (input.fileName ?? '').trim();
  if (!cleanName) {
    return {
      valid: false,
      errorCode: 'ERR_ACTIVITY_MEDIA_FILENAME_REQUIRED',
      httpStatus: 400,
      title: 'File Name Missing',
      farmerFriendlyDetail:
        'Please select a valid photo (JPG, PNG, WebP) or MP4 video file.',
    };
  }

  const normalizedDeclared = normalizeMediaMimeType(input.mimeType);
  const ext = extractFileExtension(cleanName);
  const resolvedMime = resolveActivityMediaMimeType(cleanName, normalizedDeclared);

  if (!resolvedMime) {
    return {
      valid: false,
      errorCode: 'ERR_ACTIVITY_MEDIA_UNSUPPORTED_FORMAT',
      httpStatus: 415,
      title: 'Unsupported Media Format',
      farmerFriendlyDetail:
        'Only JPG, PNG, WebP photos and MP4 (H.264/AAC) videos are supported for farming activities.',
    };
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return {
      valid: false,
      errorCode: 'ERR_ACTIVITY_MEDIA_EMPTY',
      httpStatus: 400,
      title: 'Empty Media File',
      farmerFriendlyDetail:
        'The selected file is empty. Please choose a valid photo or MP4 video.',
    };
  }

  const mediaKind = getActivityMediaKind(resolvedMime);
  const maxPhotoBytes = input.maxPhotoBytes ?? DEFAULT_ACTIVITY_PHOTO_MAX_BYTES;
  const maxVideoBytes = input.maxVideoBytes ?? DEFAULT_ACTIVITY_VIDEO_MAX_BYTES;
  const limitBytes = mediaKind === 'VIDEO' ? maxVideoBytes : maxPhotoBytes;

  if (input.sizeBytes > limitBytes) {
    const label = mediaKind === 'VIDEO' ? 'Video' : 'Photo';
    return {
      valid: false,
      errorCode:
        mediaKind === 'VIDEO'
          ? 'ERR_ACTIVITY_VIDEO_TOO_LARGE'
          : 'ERR_ACTIVITY_PHOTO_TOO_LARGE',
      httpStatus: 413,
      title: `${label} Exceeds Size Limit`,
      farmerFriendlyDetail: `${label} size (${formatMediaBytes(input.sizeBytes)}) exceeds the maximum allowed limit of ${formatMediaBytes(limitBytes)}. Please choose a smaller ${label.toLowerCase()}.`,
    };
  }

  return {
    valid: true,
    mediaKind,
    normalizedMimeType: resolvedMime,
    extension: ext || MIME_TO_EXTENSIONS[resolvedMime][0],
  };
}

/**
 * Validates binary file signature (magic bytes) to prevent spoofed file
 * extensions or MIME types (e.g., renamed executables or unsupported codecs).
 */
export function validateActivityMediaSignature(
  bytes: Uint8Array,
  mimeType: SupportedActivityMediaMimeType
): { readonly valid: true } | { readonly valid: false; readonly reason: string } {
  if (!bytes || bytes.byteLength < 8) {
    return {
      valid: false,
      reason: 'File header is too small to be a valid media file.',
    };
  }

  if (mimeType === 'video/mp4') {
    if (bytes.byteLength < 12) {
      return {
        valid: false,
        reason: 'MP4 video header is incomplete.',
      };
    }
    // ISO Base Media File Format (MP4) starts with a box whose type bytes 4..7 are ASCII "ftyp"
    const isFtyp =
      bytes[4] === 0x66 && // f
      bytes[5] === 0x74 && // t
      bytes[6] === 0x79 && // y
      bytes[7] === 0x70; // p
    if (!isFtyp) {
      return {
        valid: false,
        reason:
          'File content does not match a valid MP4 video container (missing ISO BMFF ftyp header).',
      };
    }
    return { valid: true };
  }

  if (mimeType === 'image/png') {
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    return isPng
      ? { valid: true }
      : { valid: false, reason: 'File content is not a valid PNG image.' };
  }

  if (mimeType === 'image/jpeg') {
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    return isJpeg
      ? { valid: true }
      : { valid: false, reason: 'File content is not a valid JPEG image.' };
  }

  if (mimeType === 'image/webp') {
    const isWebp =
      bytes.byteLength >= 12 &&
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50; // P
    return isWebp
      ? { valid: true }
      : { valid: false, reason: 'File content is not a valid WebP image.' };
  }

  return { valid: false, reason: 'Unsupported media file signature.' };
}
