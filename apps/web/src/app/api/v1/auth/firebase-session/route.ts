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
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[firebase-session] verifyIdToken failed:', msg);
    if (msg.includes('PEM') || msg.includes('private key') || msg.includes('credential') || msg.includes('Failed to parse')) {
      return apiError(
        500,
        'ERR_FIREBASE_CONFIG',
        'Server Firebase private key format error. Check FIREBASE_PRIVATE_KEY in your host environment variables.',
      );
    }
    return apiError(401, 'ERR_UNAUTHORIZED', `Invalid or expired Firebase ID token.`);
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
      `No School360 profile exists for ${email}. Ask your administrator to onboard your account.`,
    );
  }
  if (profile.account_status !== 'active') {
    return apiError(403, 'ERR_ACCOUNT_SUSPENDED', 'Account is suspended or deactivated.');
  }

  let sessionCookie: string;
  try {
    sessionCookie = await createFirebaseSessionCookie(parsed.data.idToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[firebase-session] createSessionCookie failed:', msg);
    return apiError(
      500,
      'ERR_FIREBASE_SESSION',
      'Could not mint server session cookie. Check Firebase Admin SDK service account credentials.',
    );
  }

  if (!profile.firebase_uid) {
    await pool.query('UPDATE public.profiles SET firebase_uid = $2, last_login_at = now() WHERE id = $1', [
      profile.id,
      decoded.uid,
    ]);
  } else {
    await pool.query('UPDATE public.profiles SET last_login_at = now() WHERE id = $1', [profile.id]);
  }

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
