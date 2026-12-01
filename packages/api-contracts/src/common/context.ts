import type { AccountStatus, MembershipStatus, SchoolStatus } from '@school360/shared';
import type { PermissionKey } from '../rbac/permissions';
import type { PlatformRoleKey, RoleKey, SchoolRoleKey } from '../rbac/roles';

export interface TenantContext {
  userId: string;
  email: string;
  fullName: string | null;
  accountStatus: AccountStatus;
  schoolId: string | null;
  schoolName: string | null;
  schoolSlug: string | null;
  campusIds: string[];
  roleKey: SchoolRoleKey | null;
  platformRoleKey: PlatformRoleKey | null;
  permissions: PermissionKey[];
  membershipStatus: MembershipStatus | null;
  isPlatformUser: boolean;
}

export interface ActiveSchoolMembershipSummary {
  membership_id: string;
  school_id: string;
  school_name: string;
  school_short_name: string | null;
  school_slug: string;
  school_status: SchoolStatus;
  role_key: SchoolRoleKey;
  role_name: string;
  campus_ids: string[];
  is_default: boolean;
  status: MembershipStatus;
}

export interface AuthSessionSummary {
  user_id: string;
  email: string;
  full_name: string | null;
  account_status: AccountStatus;
  active_school_id: string | null;
  active_role_key: RoleKey | null;
  platform_role_key: PlatformRoleKey | null;
  permissions: PermissionKey[];
  memberships: ActiveSchoolMembershipSummary[];
  redirect_path: string;
}
