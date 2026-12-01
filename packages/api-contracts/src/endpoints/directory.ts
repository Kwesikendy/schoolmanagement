import type {
  BoardingStatus,
  GenderOption,
  StaffEmploymentType,
  StaffStatus,
  StudentEnrollmentStatus,
} from '@school360/shared';

export interface StudentDto {
  id: string;
  school_id: string;
  campus_id: string | null;
  profile_id: string | null;
  current_class_id: string | null;
  admission_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  gender: GenderOption;
  date_of_birth: string;
  nationality: string;
  region: string | null;
  district: string | null;
  gps_digital_address: string | null;
  nhis_number_masked: string | null;
  ghana_card_masked: string | null;
  bece_index_number: string | null;
  wassce_index_number: string | null;
  admission_date: string | null;
  boarding_status: BoardingStatus;
  enrollment_status: StudentEnrollmentStatus;
  guardian_consent_at: string | null;
  guardian_consent_by: string | null;
  anonymized_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateStudentRequestDto {
  campus_id?: string | null;
  current_class_id?: string | null;
  admission_number: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  gender: GenderOption;
  date_of_birth: string;
  nationality?: string;
  region?: string | null;
  district?: string | null;
  gps_digital_address?: string | null;
  nhis_number?: string | null;
  ghana_card_number?: string | null;
  bece_index_number?: string | null;
  wassce_index_number?: string | null;
  admission_date?: string | null;
  boarding_status?: BoardingStatus;
  enrollment_status?: StudentEnrollmentStatus;
  guardian_consent_granted?: boolean;
}

export type UpdateStudentRequestDto = Partial<CreateStudentRequestDto>;

export interface StaffDto {
  id: string;
  school_id: string;
  campus_id: string | null;
  profile_id: string | null;
  department_id: string | null;
  staff_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  gender: GenderOption;
  date_of_birth: string | null;
  phone_e164: string | null;
  email: string | null;
  region: string | null;
  district: string | null;
  gps_digital_address: string | null;
  ghana_card_masked: string | null;
  ssnit_number_masked: string | null;
  tin_number_masked: string | null;
  ges_staff_id: string | null;
  ntc_license_number: string | null;
  employment_type: StaffEmploymentType;
  designation: string;
  hire_date: string | null;
  status: StaffStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateStaffRequestDto {
  campus_id?: string | null;
  department_id?: string | null;
  staff_number: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  gender: GenderOption;
  date_of_birth?: string | null;
  phone_e164?: string | null;
  email?: string | null;
  region?: string | null;
  district?: string | null;
  gps_digital_address?: string | null;
  ghana_card_number?: string | null;
  ssnit_number?: string | null;
  tin_number?: string | null;
  ges_staff_id?: string | null;
  ntc_license_number?: string | null;
  employment_type?: StaffEmploymentType;
  designation: string;
  hire_date?: string | null;
  status?: StaffStatus;
}

export type UpdateStaffRequestDto = Partial<CreateStaffRequestDto>;
