import { z } from 'zod';
import { STORAGE_BUCKETS, type StorageBucketId } from '@school360/shared';
import { uuidSchema } from './common';

export const storageBucketSchema = z.enum(STORAGE_BUCKETS);

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
] as const;

export type UploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export interface BucketUploadPolicy {
  readonly allowedMimeTypes: readonly UploadMimeType[];
  readonly maxSizeBytes: number;
}

const MB = 1024 * 1024;
export const MAX_UPLOAD_SIZE_BYTES = 25 * MB;

export const BUCKET_UPLOAD_POLICIES: Record<StorageBucketId, BucketUploadPolicy> = {
  'school-branding': {
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxSizeBytes: 2 * MB,
  },
  'student-documents': {
    allowedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    maxSizeBytes: 10 * MB,
  },
  'staff-documents': {
    allowedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    maxSizeBytes: 10 * MB,
  },
  'finance-receipts': {
    allowedMimeTypes: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    maxSizeBytes: 5 * MB,
  },
  'exports-reports': {
    allowedMimeTypes: [
      'application/pdf',
      'text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
    ],
    maxSizeBytes: 25 * MB,
  },
};

const ENCODED_PATH_TRAVERSAL_REGEX = /(?:%2e%2e|\.%2e|%2e\.|%2f|%5c|%00|%25|%3a)/i;
const ENCODED_SINGLE_DOT_SEGMENT_REGEX = /(?:^|\/)%2e(?:$|\/)/i;
const SVG_EXTENSION_REGEX = /(?:\.|%2e)svgz?(?:\.|%2e)*(?:$|[/?#\s]|%3f|%23|%20)/i;

function hasAsciiControlChars(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

function isSafeStorageToken(value: string): boolean {
  return (
    value !== '.' &&
    value !== '..' &&
    !value.includes('..') &&
    !value.includes('\\') &&
    !value.includes(':') &&
    !value.includes('?') &&
    !value.includes('#') &&
    !/\s/.test(value) &&
    !hasAsciiControlChars(value) &&
    !ENCODED_PATH_TRAVERSAL_REGEX.test(value) &&
    !ENCODED_SINGLE_DOT_SEGMENT_REGEX.test(value) &&
    !SVG_EXTENSION_REGEX.test(value)
  );
}

export const safeUploadFilenameSchema = z
  .string()
  .min(1, 'Filename is required')
  .max(180, 'Filename is too long')
  .refine(
    (filename) => isSafeStorageToken(filename) && !filename.includes('/'),
    'Filename contains invalid, unsafe, or disallowed SVG characters',
  );

export const safeObjectRelativePathSchema = z
  .string()
  .min(3, 'Object path is too short')
  .max(512, 'Object path is too long')
  .refine(
    (path) =>
      isSafeStorageToken(path) &&
      !path.startsWith('/') &&
      !path.endsWith('/') &&
      !path.includes('//') &&
      !path.startsWith('./') &&
      !path.includes('/./') &&
      !path.endsWith('/.'),
    'Object path contains invalid, unsafe, or disallowed SVG characters',
  );

export const signedUploadRequestSchema = z
  .object({
    bucket_id: storageBucketSchema,
    entity_type: z.enum(['school', 'student', 'staff', 'receipt', 'export']),
    entity_id: uuidSchema,
    filename: safeUploadFilenameSchema,
    mime_type: z.enum(ALLOWED_UPLOAD_MIME_TYPES),
    size_bytes: z.number().int().min(1).max(MAX_UPLOAD_SIZE_BYTES),
  })
  .superRefine((data, ctx) => {
    const policy = BUCKET_UPLOAD_POLICIES[data.bucket_id];
    if (!policy.allowedMimeTypes.includes(data.mime_type)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['mime_type'],
        message: `MIME type "${data.mime_type}" is not allowed for bucket "${data.bucket_id}"`,
      });
    }
    if (data.size_bytes > policy.maxSizeBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['size_bytes'],
        message: `File size exceeds the ${policy.maxSizeBytes / MB} MB limit for bucket "${data.bucket_id}"`,
      });
    }
  });

export type SignedUploadRequestInput = z.infer<typeof signedUploadRequestSchema>;

export const signedDownloadRequestSchema = z
  .object({
    asset_id: uuidSchema.optional(),
    bucket_id: storageBucketSchema.optional(),
    object_path: safeObjectRelativePathSchema.optional(),
    expires_in_seconds: z.number().int().min(60).max(300).default(120),
  })
  .refine(
    (data) => Boolean(data.asset_id) || (Boolean(data.bucket_id) && Boolean(data.object_path)),
    {
      message: 'Provide either asset_id or both bucket_id and object_path',
    },
  );

export type SignedDownloadRequestInput = z.infer<typeof signedDownloadRequestSchema>;
