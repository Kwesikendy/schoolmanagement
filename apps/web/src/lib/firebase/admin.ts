import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

const globalForFirebase = globalThis as unknown as { __school360FirebaseApp?: App };

function normalizePrivateKey(raw: string | undefined): string {
  if (!raw) return '';
  let key = raw.trim();
  // Strip accidental surrounding quotes when pasted from .env or JSON
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1);
  }
  // Convert literal \n sequences and Windows CRLF into standard LF newlines
  return key.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
}

export function isFirebaseAdminConfigured(): boolean {
  if (process.env['FIREBASE_AUTH_EMULATOR_HOST']?.trim()) {
    return Boolean(process.env['FIREBASE_PROJECT_ID']?.trim() || process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID']?.trim());
  }
  return Boolean(
    process.env['FIREBASE_PROJECT_ID']?.trim() &&
      process.env['FIREBASE_CLIENT_EMAIL']?.trim() &&
      process.env['FIREBASE_PRIVATE_KEY']?.trim(),
  );
}

export function getFirebaseAdminApp(): App {
  if (!isFirebaseAdminConfigured()) {
    throw new Error(
      'Firebase Admin SDK is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.',
    );
  }
  if (globalForFirebase.__school360FirebaseApp) {
    return globalForFirebase.__school360FirebaseApp;
  }
  const existing = getApps()[0];
  if (existing) {
    globalForFirebase.__school360FirebaseApp = existing;
    return existing;
  }

  const projectId = (process.env['FIREBASE_PROJECT_ID'] || process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] || '').trim();
  const storageBucket = (
    process.env['NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET'] || `${projectId}.firebasestorage.app`
  ).trim();

  if (process.env['FIREBASE_AUTH_EMULATOR_HOST']?.trim()) {
    globalForFirebase.__school360FirebaseApp = initializeApp({ projectId, storageBucket });
  } else {
    const privateKey = normalizePrivateKey(process.env['FIREBASE_PRIVATE_KEY']);
    const clientEmail = (process.env['FIREBASE_CLIENT_EMAIL'] ?? '').trim().replace(/^["']|["']$/g, '');
    globalForFirebase.__school360FirebaseApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      storageBucket,
    });
  }
  return globalForFirebase.__school360FirebaseApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  return getAuth(getFirebaseAdminApp()).verifyIdToken(idToken, false);
}

export async function createFirebaseSessionCookie(idToken: string, expiresInMs = 1000 * 60 * 60 * 12): Promise<string> {
  return getAuth(getFirebaseAdminApp()).createSessionCookie(idToken, { expiresIn: expiresInMs });
}

export async function verifyFirebaseSessionCookie(sessionCookie: string): Promise<DecodedIdToken> {
  return getAuth(getFirebaseAdminApp()).verifySessionCookie(sessionCookie, false);
}

/**
 * Provisions or retrieves a Firebase Auth user by email (server-side Admin SDK).
 * Returns the Firebase UID when Admin SDK is configured, or null in offline dev mode.
 */
export async function ensureFirebaseAuthUser(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<string | null> {
  if (!isFirebaseAdminConfigured()) return null;
  const auth = getAuth(getFirebaseAdminApp());
  try {
    const existing = await auth.getUserByEmail(input.email);
    return existing.uid;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code && code !== 'auth/user-not-found') throw err;
    const created = await auth.createUser({
      email: input.email,
      password: input.password,
      displayName: input.displayName,
      emailVerified: true,
    });
    return created.uid;
  }
}

/**
 * Generates a short-lived signed download URL for a tenant-scoped object in
 * Firebase Storage. Enforces that `objectPath` starts with `schools/<schoolId>/`.
 */
export async function getTenantSignedDownloadUrl(
  schoolId: string,
  objectPath: string,
  expiresInMinutes = 10,
): Promise<string> {
  const normalized = objectPath.replace(/^\/+/, '');
  const expectedPrefix = `schools/${schoolId}/`;
  if (!normalized.startsWith(expectedPrefix) || normalized.includes('..')) {
    throw new Error('Forbidden: Storage path escapes tenant boundary.');
  }
  const bucket = getStorage(getFirebaseAdminApp()).bucket();
  const [url] = await bucket.file(normalized).getSignedUrl({
    action: 'read',
    expires: Date.now() + expiresInMinutes * 60 * 1000,
  });
  return url;
}
