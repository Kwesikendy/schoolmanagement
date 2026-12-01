import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

const globalForFirebase = globalThis as unknown as { __school360FirebaseApp?: App };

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
      'Firebase Admin SDK is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY (or FIREBASE_AUTH_EMULATOR_HOST for local emulator).',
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

  const projectId = process.env['FIREBASE_PROJECT_ID'] || process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'];
  const storageBucket = process.env['NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET'] || `${projectId}.firebasestorage.app`;

  if (process.env['FIREBASE_AUTH_EMULATOR_HOST']?.trim()) {
    globalForFirebase.__school360FirebaseApp = initializeApp({ projectId, storageBucket });
  } else {
    const privateKey = (process.env['FIREBASE_PRIVATE_KEY'] ?? '').replace(/\\n/g, '\n');
    globalForFirebase.__school360FirebaseApp = initializeApp({
      credential: cert({
        projectId: projectId!,
        clientEmail: process.env['FIREBASE_CLIENT_EMAIL']!,
        privateKey,
      }),
      storageBucket,
    });
  }
  return globalForFirebase.__school360FirebaseApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  return getAuth(getFirebaseAdminApp()).verifyIdToken(idToken, true);
}

export async function createFirebaseSessionCookie(idToken: string, expiresInMs = 1000 * 60 * 60 * 12): Promise<string> {
  return getAuth(getFirebaseAdminApp()).createSessionCookie(idToken, { expiresIn: expiresInMs });
}

export async function verifyFirebaseSessionCookie(sessionCookie: string): Promise<DecodedIdToken> {
  return getAuth(getFirebaseAdminApp()).verifySessionCookie(sessionCookie, true);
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
