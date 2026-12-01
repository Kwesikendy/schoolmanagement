import { redirect } from 'next/navigation';
import { Bell, CheckCircle2, CreditCard, ShieldAlert, XCircle } from 'lucide-react';
import { hasAnyPerm, requireSession } from '@/lib/dev-session';

export const dynamic = 'force-dynamic';

interface ProviderStatus {
  name: string;
  key: string;
  envVars: string[];
  configured: boolean;
  note: string;
}

function checkEnv(vars: string[]): boolean {
  return vars.length > 0 && vars.every((v) => Boolean(process.env[v]?.trim()));
}

export default async function IntegrationsSettingsPage() {
  const session = await requireSession();
  if (!session.activeSchool) redirect('/platform');
  if (!hasAnyPerm(session, ['integrations.view', 'integrations.manage'])) {
    return (
      <div className="soft-card max-w-lg p-6">
        <div className="flex items-center gap-2 text-danger">
          <ShieldAlert className="size-5" />
          <h1 className="text-lg font-semibold">403 · Forbidden</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">You do not have permission to view provider integrations.</p>
      </div>
    );
  }

  const paymentProviders: ProviderStatus[] = [
    {
      name: 'Paystack (Ghana / Cards & MoMo)',
      key: 'paystack',
      envVars: ['PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SECRET'],
      configured: checkEnv(['PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SECRET']),
      note: 'Server-side HMAC-SHA512 webhook verification.',
    },
    {
      name: 'MTN Mobile Money',
      key: 'mtn_momo',
      envVars: ['MTN_MOMO_SUBSCRIPTION_KEY', 'MTN_MOMO_API_USER', 'MTN_MOMO_API_KEY'],
      configured: checkEnv(['MTN_MOMO_SUBSCRIPTION_KEY', 'MTN_MOMO_API_USER', 'MTN_MOMO_API_KEY']),
      note: 'Collection API with server-side status check.',
    },
    {
      name: 'Telecel Cash',
      key: 'telecel_cash',
      envVars: ['TELECEL_CASH_API_KEY', 'TELECEL_CASH_MERCHANT_ID'],
      configured: checkEnv(['TELECEL_CASH_API_KEY', 'TELECEL_CASH_MERCHANT_ID']),
      note: 'Ghana mobile money provider abstraction.',
    },
    {
      name: 'AT Money (AirtelTigo)',
      key: 'at_money',
      envVars: ['AT_MONEY_API_KEY', 'AT_MONEY_MERCHANT_ID'],
      configured: checkEnv(['AT_MONEY_API_KEY', 'AT_MONEY_MERCHANT_ID']),
      note: 'Ghana mobile money provider abstraction.',
    },
    {
      name: 'Manual / Bank Transfer Recording',
      key: 'manual',
      envVars: [],
      configured: true,
      note: 'Requires explicit server-side Bursar verification & receipting.',
    },
  ];

  const notificationProviders: ProviderStatus[] = [
    {
      name: `Firebase Web SDK (${process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] || 'unconfigured'})`,
      key: 'firebase_web',
      envVars: ['NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID'],
      configured: checkEnv(['NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_PROJECT_ID']),
      note: 'Client Firebase Auth & Storage project binding.',
    },
    {
      name: 'Firebase Admin SDK (Server Session & Signed URLs)',
      key: 'firebase_admin',
      envVars: ['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'],
      configured:
        Boolean(process.env['FIREBASE_AUTH_EMULATOR_HOST']?.trim()) ||
        checkEnv(['FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']),
      note: 'Verifies Firebase ID tokens, mints HttpOnly session cookies, and signs private Storage URLs.',
    },
    {
      name: 'Email (Resend)',
      key: 'resend',
      envVars: ['RESEND_API_KEY'],
      configured: checkEnv(['RESEND_API_KEY']),
      note: 'Transactional receipts, invitations & password resets.',
    },
    {
      name: 'SMS (Hubtel Ghana)',
      key: 'hubtel_sms',
      envVars: ['HUBTEL_CLIENT_ID', 'HUBTEL_CLIENT_SECRET'],
      configured: checkEnv(['HUBTEL_CLIENT_ID', 'HUBTEL_CLIENT_SECRET']),
      note: 'Ghana parent attendance & fee alerts.',
    },
    {
      name: 'SMS (Arkesel Ghana)',
      key: 'arkesel_sms',
      envVars: ['ARKESEL_API_KEY'],
      configured: checkEnv(['ARKESEL_API_KEY']),
      note: 'Fallback Ghana SMS gateway.',
    },
    {
      name: 'WhatsApp (Meta Cloud API)',
      key: 'meta_whatsapp',
      envVars: ['META_WHATSAPP_TOKEN', 'META_WHATSAPP_PHONE_NUMBER_ID'],
      configured: checkEnv(['META_WHATSAPP_TOKEN', 'META_WHATSAPP_PHONE_NUMBER_ID']),
      note: 'Official Meta Business API templates.',
    },
    {
      name: 'In-App Notifications (PostgreSQL)',
      key: 'db_in_app',
      envVars: [],
      configured: true,
      note: 'Persisted in tenant-isolated PostgreSQL table.',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Integrations</h1>
        <p className="text-sm text-slate-500">
          Live server-side credential status. Unconfigured providers fail explicitly (<code>ERR_PROVIDER_NOT_CONFIGURED</code>) and never fabricate successful transactions or deliveries.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {[
          { title: 'Payment Providers', icon: CreditCard, list: paymentProviders },
          { title: 'Notification Providers', icon: Bell, list: notificationProviders },
        ].map((group) => (
          <section key={group.title} className="soft-card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold text-navy-900">
              <group.icon className="size-4 text-brand-600" /> {group.title}
            </h2>
            <ul className="space-y-2.5">
              {group.list.map((p) => (
                <li key={p.key} className="soft-inset flex items-start justify-between gap-3 p-3.5">
                  <div>
                    <p className="text-sm font-medium text-navy-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.note}</p>
                    {p.envVars.length > 0 && !p.configured && (
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        Needs: {p.envVars.join(', ')}
                      </p>
                    )}
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      p.configured ? 'bg-emerald-100 text-success' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {p.configured ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
                    {p.configured ? 'Ready' : 'Not configured'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
