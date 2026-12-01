import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PermissionKey, RoleKey } from '@school360/api-contracts/rbac';
import { getPool } from './db';
import { isFirebaseAdminConfigured, verifyFirebaseSessionCookie } from './firebase/admin';

const FB_SESSION_COOKIE = 'mm_fb_session';
const SESSION_COOKIE = 'mm_dev_session';
const SCHOOL_COOKIE = 'mm_active_school_id';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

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
    secure: false,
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

export async function getServerSession(): Promise<ServerSessionContext | null> {
  const store = await cookies();
  const pool = getPool();
  let resolvedProfileId: string | null = null;

  // 1. Primary: Firebase Admin session cookie (production + live Firebase + emulator)
  const fbCookie = store.get(FB_SESSION_COOKIE)?.value;
  if (fbCookie && isFirebaseAdminConfigured()) {
    try {
      const decodedFb = await verifyFirebaseSessionCookie(fbCookie);
      const fbUser = await pool.query<{ id: string }>(
        `SELECT id FROM public.profiles
          WHERE (firebase_uid = $1 OR lower(email) = $2) AND deleted_at IS NULL
          LIMIT 1`,
        [decodedFb.uid, (decodedFb.email ?? '').toLowerCase()],
      );
      resolvedProfileId = fbUser.rows[0]?.id ?? null;
    } catch {
      resolvedProfileId = null;
    }
  }

  // 2. Local dev fallback (strictly disabled in production)
  if (!resolvedProfileId && process.env.NODE_ENV !== 'production') {
    const raw = store.get(SESSION_COOKIE)?.value;
    const decoded = raw ? decodeToken(raw) : null;
    resolvedProfileId = decoded?.uid ?? null;
  }

  if (!resolvedProfileId) return null;

  const profileRes = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    account_status: string;
  }>(
    `SELECT id, email, full_name, account_status
       FROM public.profiles
      WHERE id = $1 AND deleted_at IS NULL`,
    [resolvedProfileId],
  );
  const profile = profileRes.rows[0];
  if (!profile || profile.account_status !== 'active') return null;

  const [platRes, memRes] = await Promise.all([
    pool.query<{ role_id: string; key: RoleKey; name: string }>(
      `SELECT r.id AS role_id, r.key, r.name
         FROM public.platform_memberships pm
         JOIN public.roles r ON r.id = pm.role_id
        WHERE pm.profile_id = $1 AND pm.status = 'active' AND pm.deleted_at IS NULL
        LIMIT 1`,
      [profile.id],
    ),
    pool.query<{
      school_id: string;
      school_name: string;
      school_code: string;
      brand_primary_hex: string;
      role_id: string;
      role_key: RoleKey;
      role_name: string;
      is_default: boolean;
    }>(
      `SELECT sm.school_id, s.name AS school_name, s.code AS school_code,
              COALESCE(s.brand_primary_hex, '#2554d8') AS brand_primary_hex,
              r.id AS role_id, r.key AS role_key, r.name AS role_name, sm.is_default
         FROM public.school_memberships sm
         JOIN public.schools s ON s.id = sm.school_id
         JOIN public.roles r ON r.id = sm.role_id
        WHERE sm.profile_id = $1
          AND sm.status = 'active'
          AND sm.deleted_at IS NULL
          AND s.deleted_at IS NULL
        ORDER BY sm.is_default DESC, s.name ASC`,
      [profile.id],
    ),
  ]);

  const memberships: SchoolMembershipSummary[] = memRes.rows.map((r) => ({
    schoolId: r.school_id,
    schoolName: r.school_name,
    schoolCode: r.school_code,
    brandPrimaryHex: r.brand_primary_hex,
    roleKey: r.role_key,
    roleName: r.role_name,
    isDefault: r.is_default,
  }));

  const requestedSchoolId = store.get(SCHOOL_COOKIE)?.value;
  // Server-side tenant resolution: only honor requestedSchoolId if user holds an active membership in it.
  const activeSchool =
    memberships.find((m) => m.schoolId === requestedSchoolId) ?? memberships[0] ?? null;

  const roleIds: string[] = [];
  if (platRes.rows[0]?.role_id) roleIds.push(platRes.rows[0].role_id);
  const activeMemRow = memRes.rows.find((r) => r.school_id === activeSchool?.schoolId);
  if (activeMemRow?.role_id) roleIds.push(activeMemRow.role_id);

  let permissions: PermissionKey[] = [];
  if (roleIds.length > 0) {
    const permRes = await pool.query<{ key: PermissionKey }>(
      `SELECT DISTINCT p.key
         FROM public.role_permissions rp
         JOIN public.permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ANY($1::uuid[])
        ORDER BY p.key`,
      [roleIds],
    );
    permissions = permRes.rows.map((r) => r.key);
  }

  return {
    userId: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    platformRoleKey: platRes.rows[0]?.key ?? null,
    platformRoleName: platRes.rows[0]?.name ?? null,
    activeSchool,
    memberships,
    permissions,
  };
}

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
