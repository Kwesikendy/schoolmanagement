import 'server-only';
import { NextResponse } from 'next/server';
import type { PermissionKey } from '@school360/api-contracts/rbac';
import { getServerSession, hasAnyPerm, recordAudit, type ServerSessionContext } from './dev-session';

export function apiOk<T>(data: T, status = 200) {
  return NextResponse.json(
    {
      ok: true,
      data,
      meta: { timestamp: new Date().toISOString() },
    },
    { status },
  );
}

export function apiError(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
) {
  return NextResponse.json(
    {
      ok: false,
      error: { code, message, ...(details ? { details } : {}) },
      meta: { timestamp: new Date().toISOString() },
    },
    { status },
  );
}

export async function requireApiAuth(): Promise<
  { session: ServerSessionContext; response?: never } | { session?: never; response: NextResponse }
> {
  const session = await getServerSession();
  if (!session) {
    return { response: apiError(401, 'ERR_UNAUTHORIZED', 'Authentication is required.') };
  }
  return { session };
}

export function requireApiPerm(
  session: ServerSessionContext,
  required: readonly PermissionKey[],
): NextResponse | null {
  if (!hasAnyPerm(session, required)) {
    return apiError(403, 'ERR_FORBIDDEN', 'You do not have permission to perform this action.', {
      required_any: required,
    });
  }
  return null;
}

/**
 * Verifies that any client-supplied school_id (header, query param, or body)
 * matches the user's server-resolved active school. Rejects mismatches with
 * 403 ERR_TENANT_ACCESS_DENIED and writes an immutable audit event.
 */
export async function assertNoTenantTampering(
  session: ServerSessionContext,
  clientSuppliedSchoolId: string | null | undefined,
): Promise<NextResponse | null> {
  if (!clientSuppliedSchoolId) return null;
  const resolved = session.activeSchool?.schoolId ?? null;
  if (clientSuppliedSchoolId !== resolved) {
    await recordAudit({
      schoolId: resolved,
      actorId: session.userId,
      actorRole: session.activeSchool?.roleKey ?? session.platformRoleKey ?? 'unknown',
      category: 'tenant',
      action: 'security.tenant_tampering_attempt',
      resourceType: 'school',
      afterState: {
        attempted_school_id: clientSuppliedSchoolId,
        resolved_school_id: resolved,
      },
    });
    return apiError(
      403,
      'ERR_TENANT_ACCESS_DENIED',
      'Client-supplied school_id does not match your authorized school context.',
    );
  }
  return null;
}
