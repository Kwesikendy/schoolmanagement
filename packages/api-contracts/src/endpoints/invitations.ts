import type { InvitationStatus } from '@school360/shared';
import type { SchoolRoleKey } from '../rbac/roles';

export interface InvitationDto {
  id: string;
  school_id: string;
  school_name?: string;
  campus_id: string | null;
  role_id: string;
  role_key: SchoolRoleKey;
  role_name: string;
  email: string;
  phone_e164: string | null;
  status: InvitationStatus;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  invited_by: string;
}

export interface CreateInvitationRequestDto {
  email: string;
  phone_e164?: string | null;
  role_id: string;
  campus_id?: string | null;
  expires_in_hours?: number;
}

export interface CreateInvitationResponseDto {
  invitation: InvitationDto;
  accept_path: string;
}

export interface VerifyInvitationResponseDto {
  valid: boolean;
  school_name: string;
  role_name: string;
  email_masked: string;
  expires_at: string;
  status: InvitationStatus;
}

export interface AcceptInvitationRequestDto {
  token: string;
  full_name?: string;
  password?: string;
  phone_e164?: string | null;
}

export interface AcceptInvitationResponseDto {
  school_id: string;
  membership_id: string;
  role_key: SchoolRoleKey;
  redirect_path: string;
}
