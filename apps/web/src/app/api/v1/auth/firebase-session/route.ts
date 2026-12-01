import { cookies } from 'next/headers';
import { z } from 'zod';
import { apiError, apiOk } from '@/lib/api-helpers';
import { getPool } from '@/lib/db';
import { recordAudit } from '@/lib/dev-session';
import {
  createFirebaseSessionCookie,
  isFirebaseAdminConfigured,
  verifyFirebaseIdToken,
} from '@/lib/firebase/admin';

const bodySchema = z.object({
  idToken: z.string().min(20),
});

export async function POST(request: Request) {
  if (!isFirebaseAdminConfigured()) {
    return apiError(
      503,
      'ERR_PROVIDER_NOT_CONFIGURED',
      'Firebase Admin SDK is not configured on the server.',
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'ERR_VALIDATION', 'Invalid JSON body.');
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, 'ERR_VALIDATION', 'Valid Firebase idToken is required.');
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(parsed.data.idToken);
  } catch {
    return apiError(401, 'ERR_UNAUTHORIZED', 'Invalid or expired Firebase ID token.');
  }

  const email = decoded.email?.trim().toLowerCase();
  if (!email) {
    return apiError(400, 'ERR_VALIDATION', 'Firebase account must have a verified email address.');
  }

  const pool = getPool();
  const profileRes = await pool.query<{ id: string; account_status: string; firebase_uid: string | null }>(
    `SELECT id, account_status, firebase_uid
       FROM public.profiles
      WHERE (firebase_uid = $1 OR lower(email) = $2) AND deleted_at IS NULL
      LIMIT 1`,
    [decoded.uid, email],
  );
  const profile = profileRes.rows[0];
  if (!profile) {
    return apiError(
      403,
      'ERR_FORBIDDEN',
      'No invited School360 profile exists for this Firebase account. Contact your school administrator.',
    );
  }
  if (profile.account_status !== 'active') {
    return apiError(403, 'ERR_ACCOUNT_SUSPENDED', 'Account is suspended or deactivated.');
  }

  if (!profile.firebase_uid) {
    await pool.query('UPDATE public.profiles SET firebase_uid = $2, last_login_at = now() WHERE id = $1', [
      profile.id,
      decoded.uid,
    ]);
  } else {
    await pool.query('UPDATE public.profiles SET last_login_at = now() WHERE id = $1', [profile.id]);
  }

  const sessionCookie = await createFirebaseSessionCookie(parsed.data.idToken);
  const store = await cookies();
  store.set('mm_fb_session', sessionCookie, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });

  await recordAudit({
    actorId: profile.id,
    actorRole: 'firebase_auth',
    category: 'auth',
    action: 'auth.firebase_login_succeeded',
    resourceType: 'profile',
    resourceId: profile.id,
  });

  return apiOk({ userId: profile.id, email });
}
