import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/dev-session';
import { isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in · MasterMade School360' };

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) {
    redirect(session.activeSchool ? '/dashboard' : '/platform');
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-surface px-6 py-8">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-lg bg-navy-950 font-mono text-xs font-bold text-white">
            S
          </div>
          <span className="text-sm font-bold tracking-tight text-navy-950">MasterMade School360</span>
        </div>
      </header>

      <main className="mx-auto my-12 w-full max-w-[400px]">
        <div className="neu-raised p-8">
          <h1 className="text-2xl font-bold text-navy-950">Sign in</h1>
          <p className="mt-1 mb-6 text-sm text-slate-600">
            Enter your school or administrator account credentials.
          </p>
          <LoginForm
            allowLocalDev={process.env.NODE_ENV !== 'production'}
            firebaseReady={isFirebaseAdminConfigured() && Boolean(process.env['NEXT_PUBLIC_FIREBASE_API_KEY'])}
          />
        </div>
        <p className="mt-5 text-center text-xs text-slate-500">
          Invitation-only access. Contact your school administrator for an account.
        </p>
      </main>

      <footer className="mx-auto flex w-full max-w-5xl items-center justify-between text-xs text-slate-500">
        <span>Master Made Enterprise Ltd</span>
        <span>School360</span>
      </footer>
    </div>
  );
}
