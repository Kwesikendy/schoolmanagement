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
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-navy-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-brand-600 text-lg font-bold">S</div>
          <span className="text-lg font-semibold">MasterMade School360</span>
        </div>
        <div>
          <h1 className="text-4xl leading-tight font-semibold">
            One school.
            <br />
            One centralized system.
          </h1>
          <p className="mt-4 max-w-md text-slate-300">
            Complete operational visibility across admissions, academics, finance and communication, with every
            school securely isolated.
          </p>
        </div>
        <p className="text-xs text-slate-500">© Master Made Enterprise Ltd</p>
      </section>
      <section className="grid place-items-center p-6">
        <div className="soft-card w-full max-w-md p-8">
          <h2 className="text-xl font-semibold text-navy-900">Welcome back</h2>
          <p className="mb-6 text-sm text-slate-500">Sign in to your school workspace.</p>
          <LoginForm
            allowLocalDev={process.env.NODE_ENV !== 'production'}
            firebaseReady={isFirebaseAdminConfigured() && Boolean(process.env['NEXT_PUBLIC_FIREBASE_API_KEY'])}
          />
        </div>
      </section>
    </div>
  );
}
