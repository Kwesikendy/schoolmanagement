import type { MembershipStatus } from '@school360/shared';
import type { PermissionKey } from '../rbac/permissions';
import type { RoleKey, SchoolRoleKey } from '../rbac/roles';

export interface SchoolMembershipDto {
  id: string;
  school_id: string;
  profile_id: string;
  full_name: string;
  email: string;
  phone_e164: string | null;
  role_id: string;
  role_key: SchoolRoleKey;
  role_name: string;
  campus_ids: string[];
  is_default: boolean;
  status: MembershipStatus;
  activated_at: string | null;
  suspended_at: string | null;
  suspension_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateMembershipStatusRequestDto {
  status: 'active' | 'suspended' | 'deactivated';
  reason?: string;
}

export interface UpdateMembershipRoleRequestDto {
  role_id: string;
  campus_ids?: string[] | null;
}

export interface RoleWithPermissionsDto {
  id: string;
  scope: 'platform' | 'school';
  key: RoleKey;
  name: string;
  description: string;
  is_system: boolean;
  permissions: PermissionKey[];
}
