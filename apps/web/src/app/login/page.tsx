import { redirect } from 'next/navigation';
import { Award, Building2, ShieldCheck, Wallet } from 'lucide-react';
import { getServerSession } from '@/lib/dev-session';
import { isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in · MasterMade School360' };

const PLATFORM_PILLARS = [
  {
    icon: ShieldCheck,
    title: 'Strict Tenant Isolation',
    detail: 'Row-level PostgreSQL isolation and immutable audit trails aligned with Ghana Act 843.',
  },
  {
    icon: Award,
    title: 'Configurable Academics',
    detail: 'Daily attendance, school-defined grading bands, approval locks, and printable report cards.',
  },
  {
    icon: Wallet,
    title: 'Immutable Fee Ledger',
    detail: 'GHS invoicing, partial payments, idempotency protection, and verified official receipts.',
  },
  {
    icon: Building2,
    title: 'Multi-Campus Control',
    detail: 'Operate independent campuses, timetables, library, transport, and HR from one system.',
  },
] as const;

export default async function LoginPage() {
  const session = await getServerSession();
  if (session) {
    redirect(session.activeSchool ? '/dashboard' : '/platform');
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left architectural brand showcase */}
      <section
        className="relative hidden flex-col justify-between bg-navy-950 p-12 text-white lg:col-span-7 lg:flex xl:p-16"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-brand-600 font-mono text-base font-bold text-white">
              S360
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-white">MasterMade School360</p>
              <p className="font-mono text-[11px] text-slate-400">Enterprise School Operating System</p>
            </div>
          </div>
          <span className="font-mono text-xs text-slate-400">Ghana / International</span>
        </div>

        <div className="my-auto max-w-xl py-10">
          <p className="font-mono text-xs font-semibold tracking-wider text-brand-500 uppercase">
            Master Made Enterprise Ltd
          </p>
          <h1 className="mt-3 text-4xl leading-[1.12] font-bold tracking-tight text-white xl:text-5xl">
            One school.
            <br />
            One centralized system.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Run admissions, attendance, examinations, fee collection, and campus operations in a single
            multi-tenant workspace built for real institutional accountability.
          </p>

          <div className="mt-10 grid gap-x-8 gap-y-6 border-t border-slate-800 pt-8 sm:grid-cols-2">
            {PLATFORM_PILLARS.map((item) => (
              <div key={item.title} className="space-y-1.5">
                <div className="flex items-center gap-2 text-white">
                  <item.icon className="size-4 text-brand-500" aria-hidden />
                  <h2 className="text-sm font-semibold">{item.title}</h2>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <footer className="flex items-center justify-between border-t border-slate-800/80 pt-5 text-xs text-slate-500">
          <span>© Master Made Enterprise Ltd</span>
          <span className="font-mono">UTC / Africa/Accra</span>
        </footer>
      </section>

      {/* Right tactile sign-in workspace */}
      <section className="flex flex-col justify-between bg-surface p-6 sm:p-10 lg:col-span-5 lg:justify-center">
        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <div className="grid size-9 place-items-center rounded-xl bg-brand-600 font-mono text-xs font-bold text-white">
            S360
          </div>
          <span className="text-base font-bold text-navy-950">MasterMade School360</span>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="neu-raised p-8 sm:p-9">
            <div className="mb-6">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-brand-600 uppercase">
                Authorized Portal Access
              </p>
              <h2 className="mt-1 text-2xl font-bold text-navy-950">Sign in to School360</h2>
              <p className="mt-1 text-xs text-slate-600">
                Enter your work credentials to open your school or platform workspace.
              </p>
            </div>
            <LoginForm
              allowLocalDev={process.env.NODE_ENV !== 'production'}
              firebaseReady={isFirebaseAdminConfigured() && Boolean(process.env['NEXT_PUBLIC_FIREBASE_API_KEY'])}
            />
          </div>
        </div>

        <p className="mt-8 text-center text-[11px] text-slate-500 lg:hidden">
          © Master Made Enterprise Ltd
        </p>
      </section>
    </div>
  );
}
