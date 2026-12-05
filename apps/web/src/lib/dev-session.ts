import 'server-only';
import { cache } from 'react';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PermissionKey, RoleKey } from '@school360/api-contracts/rbac';
import { getPool } from './db';
import { isFirebaseAdminConfigured, verifyFirebaseSessionCookie } from './firebase/admin';

const FB_SESSION_COOKIE = 'mm_fb_session';
const SESSION_COOKIE = 'mm_dev_session';
const SCHOOL_COOKIE = 'mm_active_school_id';
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function getSigningSecret(): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Temporary dev session is disabled in production.');
  }
  return process.env['APP_ENCRYPTION_KEY'] || 'school360-local-dev-session-secret-not-for-prod';
}

function sign(payload: string): string {
  return createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
}

function encodeToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp }), 'utf8').toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function decodeToken(token: string): { uid: string; exp: number } | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { uid: parsed.uid, exp: parsed.exp };
  } catch {
    return null;
  }
}

export async function createDevSession(userId: string, schoolId?: string | null): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, encodeToken(userId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  if (schoolId) {
    store.set(SCHOOL_COOKIE, schoolId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    });
  } else {
    store.delete(SCHOOL_COOKIE);
  }
}

export async function setActiveSchoolCookie(schoolId: string): Promise<void> {
  const store = await cookies();
  store.set(SCHOOL_COOKIE, schoolId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearDevSession(): Promise<void> {
  const store = await cookies();
  store.delete(FB_SESSION_COOKIE);
  store.delete(SESSION_COOKIE);
  store.delete(SCHOOL_COOKIE);
}

export interface SchoolMembershipSummary {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  brandPrimaryHex: string;
  roleKey: RoleKey;
  roleName: string;
  isDefault: boolean;
}

export interface ServerSessionContext {
  userId: string;
  email: string;
  fullName: string;
  platformRoleKey: RoleKey | null;
  platformRoleName: string | null;
  activeSchool: SchoolMembershipSummary | null;
  memberships: SchoolMembershipSummary[];
  permissions: PermissionKey[];
}

/**
 * Request-memoized server session resolver.
 * Uses a SINGLE consolidated SQL query (instead of 4 sequential round-trips)
 * and React `cache()` so layout + page share one execution per request.
 */
export const getServerSession = cache(async (): Promise<ServerSessionContext | null> => {
  const store = await cookies();
  const pool = getPool();

  let lookupBy: 'id' | 'firebase' = 'id';
  let lookupUid: string | null = null;
  let lookupEmail = '';

  const fbCookie = store.get(FB_SESSION_COOKIE)?.value;
  if (fbCookie && isFirebaseAdminConfigured()) {
    try {
      const decodedFb = await verifyFirebaseSessionCookie(fbCookie);
      lookupBy = 'firebase';
      lookupUid = decodedFb.uid;
      lookupEmail = (decodedFb.email ?? '').toLowerCase();
    } catch {
      lookupUid = null;
    }
  }

  if (!lookupUid && process.env.NODE_ENV !== 'production') {
    const raw = store.get(SESSION_COOKIE)?.value;
    const decoded = raw ? decodeToken(raw) : null;
    if (decoded?.uid) {
      lookupBy = 'id';
      lookupUid = decoded.uid;
    }
  }

  if (!lookupUid) return null;

  const requestedSchoolId = store.get(SCHOOL_COOKIE)?.value ?? null;

  // Single round-trip: resolve profile, platform role, all active school memberships, and permissions
  const res = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    account_status: string;
    platform_role_id: string | null;
    platform_role_key: RoleKey | null;
    platform_role_name: string | null;
    memberships_json: Array<{
      schoolId: string;
      schoolName: string;
      schoolCode: string;
      brandPrimaryHex: string;
      roleId: string;
      roleKey: RoleKey;
      roleName: string;
      isDefault: boolean;
    }>;
    permissions_by_role: Record<string, PermissionKey[]>;
  }>(
    `WITH target_profile AS (
       SELECT id, email, full_name, account_status
         FROM public.profiles
        WHERE deleted_at IS NULL
          AND (
            ($1 = 'id' AND id = NULLIF($2, '')::uuid)
            OR ($1 = 'firebase' AND (firebase_uid = $2 OR lower(email) = $3))
          )
        LIMIT 1
     ),
     plat AS (
       SELECT r.id AS role_id, r.key AS role_key, r.name AS role_name
         FROM public.platform_memberships pm
         JOIN public.roles r ON r.id = pm.role_id
         JOIN target_profile tp ON tp.id = pm.profile_id
        WHERE pm.status = 'active' AND pm.deleted_at IS NULL
        LIMIT 1
     ),
     mems AS (
       SELECT sm.school_id, s.name AS school_name, s.code AS school_code,
              COALESCE(s.brand_primary_hex, '#1d4ed8') AS brand_primary_hex,
              r.id AS role_id, r.key AS role_key, r.name AS role_name, sm.is_default
         FROM public.school_memberships sm
         JOIN public.schools s ON s.id = sm.school_id
         JOIN public.roles r ON r.id = sm.role_id
         JOIN target_profile tp ON tp.id = sm.profile_id
        WHERE sm.status = 'active' AND sm.deleted_at IS NULL AND s.deleted_at IS NULL
        ORDER BY sm.is_default DESC, s.name ASC
     ),
     all_role_ids AS (
       SELECT role_id FROM plat
       UNION
       SELECT role_id FROM mems
     ),
     role_perms AS (
       SELECT rp.role_id::text AS role_id, array_agg(p.key ORDER BY p.key) AS perms
         FROM public.role_permissions rp
         JOIN public.permissions p ON p.id = rp.permission_id
         JOIN all_role_ids ar ON ar.role_id = rp.role_id
        GROUP BY rp.role_id
     )
     SELECT tp.id, tp.email, tp.full_name, tp.account_status,
            (SELECT role_id::text FROM plat) AS platform_role_id,
            (SELECT role_key FROM plat) AS platform_role_key,
            (SELECT role_name FROM plat) AS platform_role_name,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object(
                'schoolId', m.school_id,
                'schoolName', m.school_name,
                'schoolCode', m.school_code,
                'brandPrimaryHex', m.brand_primary_hex,
                'roleId', m.role_id::text,
                'roleKey', m.role_key,
                'roleName', m.role_name,
                'isDefault', m.is_default
              )) FROM mems m),
              '[]'::jsonb
            ) AS memberships_json,
            COALESCE(
              (SELECT jsonb_object_agg(role_id, perms) FROM role_perms),
              '{}'::jsonb
            ) AS permissions_by_role
       FROM target_profile tp`,
    [lookupBy, lookupUid, lookupEmail],
  );

  const row = res.rows[0];
  if (!row || row.account_status !== 'active') return null;

  const memberships: SchoolMembershipSummary[] = row.memberships_json.map((m) => ({
    schoolId: m.schoolId,
    schoolName: m.schoolName,
    schoolCode: m.schoolCode,
    brandPrimaryHex: m.brandPrimaryHex,
    roleKey: m.roleKey,
    roleName: m.roleName,
    isDefault: m.isDefault,
  }));

  const activeMemRaw =
    row.memberships_json.find((m) => m.schoolId === requestedSchoolId) ?? row.memberships_json[0] ?? null;

  const activeSchool: SchoolMembershipSummary | null = activeMemRaw
    ? {
        schoolId: activeMemRaw.schoolId,
        schoolName: activeMemRaw.schoolName,
        schoolCode: activeMemRaw.schoolCode,
        brandPrimaryHex: activeMemRaw.brandPrimaryHex,
        roleKey: activeMemRaw.roleKey,
        roleName: activeMemRaw.roleName,
        isDefault: activeMemRaw.isDefault,
      }
    : null;

  const permSet = new Set<PermissionKey>();
  if (row.platform_role_id) {
    for (const p of row.permissions_by_role[row.platform_role_id] ?? []) permSet.add(p);
  }
  if (activeMemRaw?.roleId) {
    for (const p of row.permissions_by_role[activeMemRaw.roleId] ?? []) permSet.add(p);
  }

  return {
    userId: row.id,
    email: row.email,
    fullName: row.full_name,
    platformRoleKey: row.platform_role_key,
    platformRoleName: row.platform_role_name,
    activeSchool,
    memberships,
    permissions: Array.from(permSet).sort(),
  };
});

export async function requireSession(): Promise<ServerSessionContext> {
  const session = await getServerSession();
  if (!session) redirect('/login');
  return session;
}

export function hasAnyPerm(ctx: ServerSessionContext, required: readonly PermissionKey[]): boolean {
  if (required.length === 0) return true;
  const set = new Set<string>(ctx.permissions);
  return required.some((p) => set.has(p));
}

export async function recordAudit(input: {
  schoolId?: string | null;
  actorId: string;
  actorRole: string;
  category: 'auth' | 'rbac' | 'tenant' | 'admin' | 'payment' | 'notification' | 'storage' | 'privacy';
  action: string;
  resourceType?: string;
  resourceId?: string | null;
  afterState?: Record<string, unknown>;
}): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO public.audit_logs
       (school_id, actor_id, actor_role, event_category, action, resource_type, resource_id, severity, after_state)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'info', $8::jsonb)`,
    [
      input.schoolId ?? null,
      input.actorId,
      input.actorRole,
      input.category,
      input.action,
      input.resourceType ?? null,
      input.resourceId ?? null,
      input.afterState ? JSON.stringify(input.afterState) : null,
    ],
  );
}
