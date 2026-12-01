import type { AcademicTermDto, AcademicYearDto } from './academics';
import type { AuditLogDto } from './audit';
import type { SchoolDto } from './schools';

export interface DashboardSummaryDto {
  school: Pick<
    SchoolDto,
    | 'id'
    | 'name'
    | 'short_name'
    | 'school_type'
    | 'curriculum_framework'
    | 'default_currency'
    | 'status'
  >;
  counts: {
    students: number;
    staff: number;
    campuses: number;
    classes: number;
    departments: number;
    pending_invitations: number;
    unread_notifications: number;
  };
  active_academic_year: AcademicYearDto | null;
  active_academic_term: AcademicTermDto | null;
  providers_ready: {
    payment_ready: number;
    payment_total: number;
    notification_ready: number;
    notification_total: number;
  };
  recent_audit_logs: AuditLogDto[];
}
