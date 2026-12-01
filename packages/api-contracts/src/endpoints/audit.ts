import type { AuditEventCategory, AuditSeverity } from '@school360/shared';

export interface AuditLogDto {
  id: string;
  school_id: string | null;
  actor_id: string | null;
  actor_email?: string | null;
  actor_role: string | null;
  event_category: AuditEventCategory;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  severity: AuditSeverity;
  request_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  created_at: string;
}
