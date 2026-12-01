import type {
  CurrencyCode,
  CurriculumFramework,
  SchoolStatus,
  SchoolType,
  TermSystem,
} from '@school360/shared';

export interface PlatformSchoolSummaryDto {
  id: string;
  code: string;
  name: string;
  slug: string;
  school_type: SchoolType;
  region: string;
  status: SchoolStatus;
  students_count: number;
  staff_count: number;
  created_at: string;
}

export interface CreatePlatformSchoolRequestDto {
  code: string;
  name: string;
  short_name?: string | null;
  slug: string;
  school_type: SchoolType;
  curriculum_framework: CurriculumFramework;
  term_system: TermSystem;
  country_code?: string;
  region: string;
  default_currency?: CurrencyCode;
  owner_email: string;
  owner_full_name: string;
}

export interface UpdatePlatformSchoolStatusRequestDto {
  status: SchoolStatus;
  reason?: string;
}
