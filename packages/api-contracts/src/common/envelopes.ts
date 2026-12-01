import type { CanonicalErrorCode } from '@school360/shared';

export type { CanonicalErrorCode } from '@school360/shared';

export interface PaginationMeta {
  mode: 'cursor' | 'offset';
  limit: number;
  next_cursor: string | null;
  has_more: boolean;
  total_count?: number;
  page?: number;
  page_size?: number;
}

export interface ResponseMeta {
  request_id: string;
  timestamp: string;
  pagination?: PaginationMeta;
  sync?: {
    server_timestamp: string;
    include_deleted: boolean;
  };
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorDetail {
  field?: string;
  reason: string;
  code?: string;
}

export interface ApiError {
  success: false;
  error: {
    code: CanonicalErrorCode;
    message: string;
    details?: ApiErrorDetail[];
    request_id: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
