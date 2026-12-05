'use client';

import { useActionState, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { ArrowRight, Eye, EyeOff, HelpCircle, KeyRound, LogIn } from 'lucide-react';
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
  const [view, setView] = useState<'signin' | 'reset'>('signin');
  const [showPassword, setShowPassword] = useState(false);
  const [showAccessHelp, setShowAccessHelp] = useState(false);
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
      setFbError('Enter both your work email and password.');
      return;
    }
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setFbError('Firebase Web SDK is not initialized.');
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
        setFbError(json.error?.message ?? 'Failed to establish server session.');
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
      setFbError('Enter your account email address first.');
      return;
    }
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setFbError('Password recovery requires Firebase Auth to be configured.');
      return;
    }
    setFbPending(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setFbInfo(`If an account exists for ${email}, a password reset email has been sent.`);
    } catch {
      setFbError('Unable to send reset email right now. Verify the address and try again.');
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
            Firebase Auth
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
              Account Email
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
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-danger">
              {fbError}
            </p>
          )}
          {fbInfo && (
            <p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-success">
              {fbInfo}
            </p>
          )}
          <button
            type="submit"
            disabled={isBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-950 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            <KeyRound className="size-4" />
            {isBusy ? 'Sending reset link...' : 'Send Reset Link'}
          </button>
          <button
            type="button"
            onClick={() => {
              setView('signin');
              setFbError(null);
              setFbInfo(null);
            }}
            className="w-full text-center text-xs font-semibold text-brand-600 hover:underline"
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
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-navy-950"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {mode === 'local' && state.fieldErrors?.['password'] && (
              <p className="mt-1 text-xs text-danger">{state.fieldErrors['password']}</p>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-danger">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-950 py-3 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            <LogIn className="size-4" />
            {isBusy ? 'Verifying session...' : 'Sign in to Workspace'}
            <ArrowRight className="size-4" />
          </button>
        </form>
      )}

      <div className="border-t border-slate-300/70 pt-4">
        <button
          type="button"
          onClick={() => setShowAccessHelp((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-semibold text-navy-900 hover:text-brand-600"
        >
          <span className="flex items-center gap-1.5">
            <HelpCircle className="size-3.5 text-brand-600" />
            Need a school or staff account?
          </span>
          <span className="font-mono text-[11px] text-slate-500">{showAccessHelp ? 'Hide' : 'Details'}</span>
        </button>

        {showAccessHelp && (
          <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
            <p>
              To protect student and financial records, public self-registration is disabled.
            </p>
            <p>
              <strong className="text-navy-950">School Staff &amp; Parents:</strong> Request an invitation from your
              school administrator under <em>Team &amp; Roles</em>.
            </p>
            <p>
              <strong className="text-navy-950">New Institution:</strong> Contact Master Made Enterprise Ltd to
              onboard your school workspace.
            </p>
          </div>
        )}
      </div>

      {allowLocalDev && mode === 'local' && view === 'signin' && (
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
