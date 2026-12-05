'use client';

import { useActionState, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { getFirebaseClientAuth } from '@/lib/firebase/client';
import { loginAction, type LoginState } from './actions';

const initial: LoginState = {};

const DEMO_ACCOUNTS = [
  { label: 'Platform Super Admin', email: 'superadmin@school360.test' },
  { label: 'Multi-School Proprietor', email: 'proprietor@school360.test' },
  { label: 'School Admin (Accra)', email: 'admin@accra.school360.test' },
  { label: 'Bursar (Accra)', email: 'bursar@accra.school360.test' },
  { label: 'Teacher (Accra)', email: 'teacher@accra.school360.test' },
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
  const [view, setView] = useState<'signin' | 'reset'>('signin');
  const [showPassword, setShowPassword] = useState(false);
  const [state, action, pending] = useActionState(loginAction, initial);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbInfo, setFbInfo] = useState<string | null>(null);
  const [fbPending, setFbPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  function fillDemo(email: string) {
    setMode('local');
    setView('signin');
    if (emailRef.current) emailRef.current.value = email;
    if (passRef.current) passRef.current.value = 'School360!Demo';
    emailRef.current?.focus();
  }

  async function handleFirebaseSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (mode !== 'firebase') return;
    e.preventDefault();
    setFbError(null);
    setFbInfo(null);
    const email = emailRef.current?.value.trim() ?? '';
    const password = passRef.current?.value ?? '';
    if (!email || !password) {
      setFbError('Enter both your email and password.');
      return;
    }
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setFbError('Firebase Auth is not initialized.');
      return;
    }
    setFbPending(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken(true);
      const res = await fetch('/api/v1/auth/firebase-session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setFbError(json.error?.message ?? 'Could not sign in.');
        return;
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setFbError('Invalid email or password.');
    } finally {
      setFbPending(false);
    }
  }

  async function handlePasswordReset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFbError(null);
    setFbInfo(null);
    const email = emailRef.current?.value.trim() ?? '';
    if (!email) {
      setFbError('Enter your email address.');
      return;
    }
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setFbError('Password recovery is unavailable.');
      return;
    }
    setFbPending(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setFbInfo(`Password reset instructions sent to ${email} if an account exists.`);
    } catch {
      setFbError('Unable to send reset email. Check the address and try again.');
    } finally {
      setFbPending(false);
    }
  }

  const isBusy = pending || fbPending;
  const errorMsg = mode === 'firebase' ? fbError : state.error;

  return (
    <div className="space-y-5">
      {firebaseReady && allowLocalDev && view === 'signin' && (
        <div className="neu-track w-full justify-between" role="tablist" aria-label="Sign in method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'firebase'}
            onClick={() => setMode('firebase')}
            className={`neu-tab flex-1 ${mode === 'firebase' ? 'neu-tab-active' : ''}`}
          >
            Firebase
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local'}
            onClick={() => setMode('local')}
            className={`neu-tab flex-1 ${mode === 'local' ? 'neu-tab-active' : ''}`}
          >
            Local Dev
          </button>
        </div>
      )}

      {view === 'reset' ? (
        <form onSubmit={handlePasswordReset} className="space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-navy-900">
              Email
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
          </div>
          {fbError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {fbError}
            </p>
          )}
          {fbInfo && (
            <p role="status" className="text-xs font-medium text-success">
              {fbInfo}
            </p>
          )}
          <button
            type="submit"
            disabled={isBusy}
            className="w-full rounded-xl bg-navy-950 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            {isBusy ? 'Sending...' : 'Send reset link'}
          </button>
          <button
            type="button"
            onClick={() => {
              setView('signin');
              setFbError(null);
              setFbInfo(null);
            }}
            className="w-full text-center text-xs font-medium text-slate-600 hover:text-navy-950"
          >
            Back to sign in
          </button>
        </form>
      ) : (
        <form
          action={mode === 'firebase' ? undefined : action}
          onSubmit={mode === 'firebase' ? handleFirebaseSubmit : undefined}
          className="space-y-4"
          noValidate
        >
          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-navy-900">
              Email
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
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="password" className="text-xs font-semibold text-navy-900">
                Password
              </label>
              {firebaseReady && mode === 'firebase' && (
                <button
                  type="button"
                  onClick={() => {
                    setView('reset');
                    setFbError(null);
                    setFbInfo(null);
                  }}
                  className="text-xs font-medium text-brand-600 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                ref={passRef}
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                className="field-input pr-10"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-navy-950"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {mode === 'local' && state.fieldErrors?.['password'] && (
              <p className="mt-1 text-xs text-danger">{state.fieldErrors['password']}</p>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-danger">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="w-full rounded-xl bg-navy-950 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            {isBusy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      )}

      {allowLocalDev && mode === 'local' && view === 'signin' && (
        <div className="border-t border-slate-300/70 pt-4">
          <p className="mb-2 text-xs font-semibold text-navy-900">Dev accounts</p>
          <div className="divide-y divide-slate-300/60">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email)}
                className="flex w-full items-center justify-between py-1.5 text-left text-xs text-navy-900 hover:text-brand-600"
              >
                <span>{acc.label}</span>
                <span className="font-mono text-[11px] text-slate-500">Fill</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
