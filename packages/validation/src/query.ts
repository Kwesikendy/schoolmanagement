import { z } from 'zod';
import { AUDIT_EVENT_CATEGORIES, AUDIT_SEVERITIES } from '@school360/shared';
import { isoTimestampSchema, uuidSchema } from './common';

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Enter at least 2 characters').max(100),
  types: z.array(z.enum(['student', 'staff', 'class', 'campus', 'member', 'audit_log'])).optional(),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export type SearchQueryInput = z.infer<typeof searchQuerySchema>;

export const cursorPaginationSchema = z.object({
  cursor: z.string().trim().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  page_size: z.coerce.number().int().min(1).max(100).optional(),
});

export const paginationSchema = cursorPaginationSchema;
export type CursorPaginationInput = z.infer<typeof cursorPaginationSchema>;

export const deltaSyncSchema = cursorPaginationSchema.extend({
  updated_since: isoTimestampSchema.optional(),
  include_deleted: z.coerce.boolean().default(false),
});

export type DeltaSyncInput = z.infer<typeof deltaSyncSchema>;

export const auditLogFilterSchema = cursorPaginationSchema.extend({
  event_category: z.enum(AUDIT_EVENT_CATEGORIES).optional(),
  action: z.string().trim().max(100).optional(),
  actor_id: uuidSchema.optional(),
  resource_type: z.string().trim().max(64).optional(),
  severity: z.enum(AUDIT_SEVERITIES).optional(),
  from: isoTimestampSchema.optional(),
  to: isoTimestampSchema.optional(),
});

export type AuditLogFilterInput = z.infer<typeof auditLogFilterSchema>;
