import type { StorageBucketId } from '@school360/shared';

export type StorageEntityType = 'school' | 'student' | 'staff' | 'receipt' | 'export';

export interface SignedUploadRequestDto {
  bucket_id: StorageBucketId;
  entity_type: StorageEntityType;
  entity_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
}

export interface SignedUploadResponseDto {
  asset_id: string;
  bucket_id: StorageBucketId;
  object_path: string;
  upload_url: string;
  token?: string;
  expires_in_seconds: number;
}

export interface SignedDownloadRequestDto {
  asset_id?: string;
  bucket_id?: StorageBucketId;
  object_path?: string;
  expires_in_seconds?: number;
}

export interface SignedDownloadResponseDto {
  bucket_id: StorageBucketId;
  object_path: string;
  download_url: string;
  expires_in_seconds: number;
}
