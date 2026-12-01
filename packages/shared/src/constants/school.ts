export const CURRICULUM_FRAMEWORKS = [
  'NACCA_GES',
  'WAEC_WASSCE',
  'CAMBRIDGE',
  'IB',
  'CUSTOM',
] as const;
export type CurriculumFramework = (typeof CURRICULUM_FRAMEWORKS)[number];

export const CURRICULUM_FRAMEWORK_LABELS: Record<CurriculumFramework, string> = {
  NACCA_GES: 'NaCCA / Ghana Education Service (GES)',
  WAEC_WASSCE: 'WAEC / WASSCE',
  CAMBRIDGE: 'Cambridge International',
  IB: 'International Baccalaureate (IB)',
  CUSTOM: 'Custom Curriculum',
};

export const SCHOOL_TYPES = [
  'PRESCHOOL',
  'BASIC',
  'SHS',
  'TVET',
  'COMBINED',
  'INTERNATIONAL',
] as const;
export type SchoolType = (typeof SCHOOL_TYPES)[number];

export const SCHOOL_TYPE_LABELS: Record<SchoolType, string> = {
  PRESCHOOL: 'Pre-School / KG',
  BASIC: 'Basic School (Primary & JHS)',
  SHS: 'Senior High School (SHS)',
  TVET: 'Technical & Vocational (TVET)',
  COMBINED: 'Combined (Pre-School to SHS)',
  INTERNATIONAL: 'International School',
};

export const TERM_SYSTEMS = ['TRIMESTER', 'SEMESTER', 'QUARTER'] as const;
export type TermSystem = (typeof TERM_SYSTEMS)[number];

export const TERM_SYSTEM_LABELS: Record<TermSystem, string> = {
  TRIMESTER: '3 Terms per Academic Year',
  SEMESTER: '2 Semesters per Academic Year',
  QUARTER: '4 Quarters per Academic Year',
};

export const SCHOOL_STATUSES = ['trial', 'active', 'suspended', 'archived'] as const;
export type SchoolStatus = (typeof SCHOOL_STATUSES)[number];

export const CAMPUS_STATUSES = ['active', 'inactive'] as const;
export type CampusStatus = (typeof CAMPUS_STATUSES)[number];

export const CLASS_STATUSES = ['active', 'inactive', 'archived'] as const;
export type ClassStatus = (typeof CLASS_STATUSES)[number];

export const ACADEMIC_CYCLE_STATUSES = ['planned', 'active', 'closed'] as const;
export type AcademicCycleStatus = (typeof ACADEMIC_CYCLE_STATUSES)[number];

export const ACCOUNT_STATUSES = ['active', 'suspended', 'deactivated'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const MEMBERSHIP_STATUSES = ['invited', 'active', 'suspended', 'deactivated'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const BOARDING_STATUSES = ['day', 'boarding'] as const;
export type BoardingStatus = (typeof BOARDING_STATUSES)[number];

export const STUDENT_ENROLLMENT_STATUSES = [
  'applicant',
  'active',
  'graduated',
  'transferred',
  'withdrawn',
  'suspended',
] as const;
export type StudentEnrollmentStatus = (typeof STUDENT_ENROLLMENT_STATUSES)[number];

export const STAFF_EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'contract',
  'national_service',
] as const;
export type StaffEmploymentType = (typeof STAFF_EMPLOYMENT_TYPES)[number];

export const STAFF_STATUSES = ['active', 'on_leave', 'suspended', 'terminated'] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const GENDER_OPTIONS = ['male', 'female', 'other', 'prefer_not_to_say'] as const;
export type GenderOption = (typeof GENDER_OPTIONS)[number];

export const GUARDIAN_RELATIONSHIPS = ['mother', 'father', 'guardian', 'sponsor'] as const;
export type GuardianRelationship = (typeof GUARDIAN_RELATIONSHIPS)[number];

export const STORAGE_BUCKETS = [
  'school-branding',
  'student-documents',
  'staff-documents',
  'finance-receipts',
  'exports-reports',
] as const;
export type StorageBucketId = (typeof STORAGE_BUCKETS)[number];

export const PAYMENT_PROVIDERS = [
  'paystack',
  'mtn_momo',
  'telecel_cash',
  'at_money',
  'bank_transfer',
  'manual',
] as const;
export type PaymentProviderKey = (typeof PAYMENT_PROVIDERS)[number];

export const NOTIFICATION_CHANNELS = ['email', 'sms', 'whatsapp', 'push', 'in_app'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_PROVIDER_KEYS = [
  'resend',
  'smtp',
  'hubtel_sms',
  'arkesel_sms',
  'meta_whatsapp',
  'fcm_push',
  'db_in_app',
] as const;
export type NotificationProviderKey = (typeof NOTIFICATION_PROVIDER_KEYS)[number];

export const AUDIT_EVENT_CATEGORIES = [
  'auth',
  'rbac',
  'tenant',
  'admin',
  'payment',
  'notification',
  'storage',
  'privacy',
] as const;
export type AuditEventCategory = (typeof AUDIT_EVENT_CATEGORIES)[number];

export const AUDIT_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

export const CLIENT_PLATFORMS = ['web', 'flutter_android', 'flutter_ios'] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];

export const ACTIVE_SCHOOL_COOKIE_NAME = 'mm_active_school_id' as const;
export const ACTIVE_SCHOOL_HEADER_NAME = 'x-active-school-id' as const;
export const REQUEST_ID_HEADER_NAME = 'x-request-id' as const;
export const IDEMPOTENCY_KEY_HEADER_NAME = 'idempotency-key' as const;
export const CLIENT_PLATFORM_HEADER_NAME = 'x-client-platform' as const;
export const CLIENT_VERSION_HEADER_NAME = 'x-client-version' as const;
