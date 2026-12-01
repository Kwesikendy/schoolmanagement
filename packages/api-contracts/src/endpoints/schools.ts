import type {
  CurrencyCode,
  CurriculumFramework,
  SchoolStatus,
  SchoolType,
  TermSystem,
} from '@school360/shared';

export interface SchoolBrandingDto {
  logo_path: string | null;
  logo_signed_url?: string | null;
  primary_color: string | null;
  accent_color: string | null;
  motto: string | null;
}

export interface SchoolBrandingSummaryDto {
  id: string;
  name: string;
  short_name: string | null;
  slug: string;
  branding: SchoolBrandingDto;
}

export interface SchoolDto {
  id: string;
  code: string;
  name: string;
  short_name: string | null;
  slug: string;
  school_type: SchoolType;
  curriculum_framework: CurriculumFramework;
  term_system: TermSystem;
  ges_school_code: string | null;
  emis_code: string | null;
  dpc_registration_number: string | null;
  country_code: string;
  region: string;
  district: string | null;
  address_line: string | null;
  gps_digital_address: string | null;
  phone_e164: string | null;
  email: string | null;
  website: string | null;
  default_currency: CurrencyCode;
  timezone: string;
  locale: string;
  branding: SchoolBrandingDto;
  status: SchoolStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface UpdateSchoolRequestDto {
  name?: string;
  short_name?: string | null;
  school_type?: SchoolType;
  curriculum_framework?: CurriculumFramework;
  term_system?: TermSystem;
  ges_school_code?: string | null;
  emis_code?: string | null;
  dpc_registration_number?: string | null;
  country_code?: string;
  region?: string;
  district?: string | null;
  address_line?: string | null;
  gps_digital_address?: string | null;
  phone_e164?: string | null;
  email?: string | null;
  website?: string | null;
  default_currency?: CurrencyCode;
  timezone?: string;
  locale?: string;
  branding?: Partial<Omit<SchoolBrandingDto, 'logo_signed_url'>>;
  expected_updated_at?: string;
}
