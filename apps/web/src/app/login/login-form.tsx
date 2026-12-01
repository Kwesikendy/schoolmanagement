'use client';

import { useActionState, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { LogIn } from 'lucide-react';
import { getFirebaseClientAuth } from '@/lib/firebase/client';
import { loginAction, type LoginState } from './actions';

const initial: LoginState = {};

const DEMO_ACCOUNTS = [
  { label: 'Platform Super Admin', email: 'superadmin@school360.test', scope: 'Master Made Platform' },
  { label: 'Multi-School Proprietor', email: 'proprietor@school360.test', scope: 'Accra + Kumasi' },
  { label: 'School Admin (Accra)', email: 'admin@accra.school360.test', scope: 'Accra Ridge Academy' },
  { label: 'Principal (Accra)', email: 'principal@accra.school360.test', scope: 'Accra Ridge Academy' },
  { label: 'Bursar (Accra)', email: 'bursar@accra.school360.test', scope: 'Accra Ridge Academy' },
  { label: 'Teacher (Accra)', email: 'teacher@accra.school360.test', scope: 'Accra Ridge Academy' },
  { label: 'School Admin (Kumasi)', email: 'admin@kumasi.school360.test', scope: 'Kumasi Royal Int.' },
] as const;

export function LoginForm({
  allowLocalDev = false,
  firebaseReady = false,
}: {
  allowLocalDev?: boolean;
  firebaseReady?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'firebase' | 'local'>(firebaseReady ? 'firebase' : 'local');
  const [state, action, pending] = useActionState(loginAction, initial);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbPending, setFbPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  function fillDemo(email: string) {
    setMode('local');
    if (emailRef.current) emailRef.current.value = email;
    if (passRef.current) passRef.current.value = 'School360!Demo';
    emailRef.current?.focus();
  }

  async function handleFirebaseSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (mode !== 'firebase') return;
    e.preventDefault();
    setFbError(null);
    const email = emailRef.current?.value.trim() ?? '';
    const password = passRef.current?.value ?? '';
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setFbError('Firebase Web SDK is not initialized.');
      return;
    }
    setFbPending(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/v1/auth/firebase-session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setFbError(json.error?.message ?? 'Failed to establish server session.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setFbError('Invalid Firebase email or password.');
    } finally {
      setFbPending(false);
    }
  }

  const isBusy = pending || fbPending;
  const errorMsg = mode === 'firebase' ? fbError : state.error;

  return (
    <div className="space-y-5">
      {firebaseReady && allowLocalDev && (
        <div className="neu-track w-full justify-between" role="tablist" aria-label="Sign in method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'firebase'}
            onClick={() => setMode('firebase')}
            className={`neu-tab flex-1 ${mode === 'firebase' ? 'neu-tab-active' : ''}`}
          >
            Firebase Auth
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local'}
            onClick={() => setMode('local')}
            className={`neu-tab flex-1 ${mode === 'local' ? 'neu-tab-active' : ''}`}
          >
            Local Dev Accounts
          </button>
        </div>
      )}

      <form
        action={mode === 'firebase' ? undefined : action}
        onSubmit={mode === 'firebase' ? handleFirebaseSubmit : undefined}
        className="space-y-4"
        noValidate
      >
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-navy-900">
            Work Email
          </label>
          <input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="name@school.edu.gh"
            className="field-input"
          />
          {mode === 'local' && state.fieldErrors?.['email'] && (
            <p className="mt-1 text-xs text-danger">{state.fieldErrors['email']}</p>
          )}
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-navy-900">
            Password
          </label>
          <input
            ref={passRef}
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="field-input"
          />
          {mode === 'local' && state.fieldErrors?.['password'] && (
            <p className="mt-1 text-xs text-danger">{state.fieldErrors['password']}</p>
          )}
        </div>
        {errorMsg && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-danger">
            {errorMsg}
          </p>
        )}
        <button
          type="submit"
          disabled={isBusy}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-950 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
        >
          <LogIn className="size-4" />
          {isBusy ? 'Signing in...' : mode === 'firebase' ? 'Sign in with Firebase' : 'Sign in (Local Dev)'}
        </button>
        <p className="text-center text-xs text-slate-600">
          Accounts are provisioned by invitation only. Contact your school administrator.
        </p>
      </form>

      {allowLocalDev && mode === 'local' && (
        <div className="border-t border-slate-300/70 pt-4">
          <p className="mb-2 text-xs font-semibold text-navy-900">Quick-fill local dev roles</p>
          <div className="divide-y divide-slate-300/60">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email)}
                className="flex w-full items-center justify-between py-2 text-left text-xs transition hover:text-brand-600"
              >
                <span className="font-medium text-navy-900">{acc.label}</span>
                <span className="text-[11px] text-slate-500">{acc.scope}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Dev password: <code className="font-mono text-navy-900">School360!Demo</code>
          </p>
        </div>
      )}
    </div>
  );
}
