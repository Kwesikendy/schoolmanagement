import type { AuthSessionSummary } from '../common/context';
import type { PermissionKey } from '../rbac/permissions';
import type { SchoolRoleKey } from '../rbac/roles';
import type { SchoolBrandingSummaryDto } from './schools';

export interface AuthMeResponseDto extends AuthSessionSummary {
  active_school: SchoolBrandingSummaryDto | null;
}

export interface SwitchSchoolRequestDto {
  target_school_id: string;
}

export interface SwitchSchoolResponseDto {
  active_school_id: string;
  role_key: SchoolRoleKey;
  permissions: PermissionKey[];
  redirect_path: string;
}

export interface LogoutResponseDto {
  logged_out: true;
}

export interface ForgotPasswordRequestDto {
  email: string;
}

export interface ResetPasswordRequestDto {
  password: string;
  confirm_password: string;
}

export interface AcceptedMessageDto {
  message: string;
}
