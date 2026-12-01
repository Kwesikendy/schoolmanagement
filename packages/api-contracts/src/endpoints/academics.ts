import type { AcademicCycleStatus, CampusStatus, ClassStatus } from '@school360/shared';

export interface CampusDto {
  id: string;
  school_id: string;
  code: string;
  name: string;
  is_main: boolean;
  region: string | null;
  district: string | null;
  address_line: string | null;
  gps_digital_address: string | null;
  phone_e164: string | null;
  email: string | null;
  status: CampusStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateCampusRequestDto {
  code: string;
  name: string;
  is_main?: boolean;
  region?: string | null;
  district?: string | null;
  address_line?: string | null;
  gps_digital_address?: string | null;
  phone_e164?: string | null;
  email?: string | null;
  status?: CampusStatus;
}

export type UpdateCampusRequestDto = Partial<CreateCampusRequestDto>;

export interface AcademicYearDto {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  status: AcademicCycleStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateAcademicYearRequestDto {
  name: string;
  start_date: string;
  end_date: string;
  is_current?: boolean;
  status?: AcademicCycleStatus;
}

export type UpdateAcademicYearRequestDto = Partial<CreateAcademicYearRequestDto>;

export interface AcademicTermDto {
  id: string;
  school_id: string;
  academic_year_id: string;
  name: string;
  sequence_no: number;
  start_date: string;
  end_date: string;
  is_current: boolean;
  status: AcademicCycleStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateAcademicTermRequestDto {
  academic_year_id: string;
  name: string;
  sequence_no: number;
  start_date: string;
  end_date: string;
  is_current?: boolean;
  status?: AcademicCycleStatus;
}

export type UpdateAcademicTermRequestDto = Partial<CreateAcademicTermRequestDto>;

export interface ActivateAcademicCycleResponseDto {
  id: string;
  is_current: true;
  status: 'active';
}

export interface DepartmentDto {
  id: string;
  school_id: string;
  campus_id: string | null;
  code: string;
  name: string;
  head_staff_id: string | null;
  status: CampusStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateDepartmentRequestDto {
  campus_id?: string | null;
  code: string;
  name: string;
  head_staff_id?: string | null;
  status?: CampusStatus;
}

export type UpdateDepartmentRequestDto = Partial<CreateDepartmentRequestDto>;

export interface SchoolClassDto {
  id: string;
  school_id: string;
  campus_id: string | null;
  academic_year_id: string | null;
  department_id: string | null;
  code: string;
  name: string;
  grade_level: string;
  stream: string | null;
  capacity: number | null;
  class_teacher_staff_id: string | null;
  status: ClassStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateClassRequestDto {
  campus_id?: string | null;
  academic_year_id?: string | null;
  department_id?: string | null;
  code: string;
  name: string;
  grade_level: string;
  stream?: string | null;
  capacity?: number | null;
  class_teacher_staff_id?: string | null;
  status?: CampusStatus;
}

export type UpdateClassRequestDto = Partial<Omit<CreateClassRequestDto, 'status'>> & {
  status?: ClassStatus;
};
