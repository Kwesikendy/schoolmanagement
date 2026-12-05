/**
 * Bootstraps Master Made Enterprise Ltd platform organization, default subscription
 * plans, and the initial Platform Super Admin profile linked to a Firebase Auth email.
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." ADMIN_EMAIL="you@example.com" ADMIN_NAME="Your Name" pnpm db:bootstrap-admin
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
dotenv.config({ path: path.join(root, 'apps', 'web', '.env.local'), override: false, quiet: true });
dotenv.config({ path: path.join(root, '.env.local'), override: false, quiet: true });

const url = process.env['DATABASE_URL'];
const adminEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
const adminName = process.env['ADMIN_NAME']?.trim() || 'Platform Super Administrator';

if (!url || !adminEmail) {
  console.error('Usage: DATABASE_URL="postgresql://..." ADMIN_EMAIL="you@domain.com" pnpm db:bootstrap-admin');
  process.exit(1);
}

const isRemote = !url.includes('localhost') && !url.includes('127.0.0.1');
const pool = new pg.Pool({
  connectionString: url,
  ...(isRemote ? { ssl: { rejectUnauthorized: false } } : {}),
});

const client = await pool.connect();
try {
  await client.query('BEGIN');

  await client.query(`
    INSERT INTO public.platform_organizations (code, name, legal_name, country_code, privacy_officer_email, default_currency)
    SELECT 'MASTERMADE', 'MasterMade School360', 'Master Made Enterprise Ltd', 'GH', 'privacy@mastermade.edu.gh', 'GHS'
    WHERE NOT EXISTS (SELECT 1 FROM public.platform_organizations WHERE code = 'MASTERMADE' AND deleted_at IS NULL)
  `);

  const plans = [
    ['STARTER_TERMLY', 'Starter School Plan (Termly)', 'termly', 1200, 'GHS', 300, 1],
    ['GROWTH_TERMLY', 'Growth Multi-Campus Plan (Termly)', 'termly', 2800, 'GHS', 1200, 3],
    ['ENTERPRISE_ANNUAL', 'Enterprise International Plan (Annual)', 'annual', 9500, 'GHS', null, null],
  ];
  for (const p of plans) {
    await client.query(
      `INSERT INTO public.subscription_plans (code, name, billing_cycle, base_price, currency, max_students, max_campuses)
       SELECT $1::varchar, $2::text, $3::varchar, $4::numeric, $5::char(3), $6::integer, $7::integer
       WHERE NOT EXISTS (SELECT 1 FROM public.subscription_plans WHERE code = $1::varchar AND deleted_at IS NULL)`,
      p,
    );
  }

  const u = await client.query<{ id: string }>(
    `INSERT INTO auth.users (email, email_confirmed_at)
     VALUES ($1, now())
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
     RETURNING id`,
    [adminEmail],
  );
  const userId = u.rows[0]!.id;

  await client.query(
    `INSERT INTO public.profiles (id, email, full_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name`,
    [userId, adminEmail, adminName],
  );

  await client.query(
    `INSERT INTO public.platform_memberships (profile_id, role_id)
     SELECT $1, r.id FROM public.roles r WHERE r.key = 'platform_super_admin' AND r.scope = 'platform'
     AND NOT EXISTS (SELECT 1 FROM public.platform_memberships m WHERE m.profile_id = $1 AND m.deleted_at IS NULL)`,
    [userId],
  );

  await client.query('COMMIT');
  console.log(`[bootstrap-admin] Platform Super Admin ready for ${adminEmail}. Create this same email in Firebase Auth and sign in.`);
} catch (err) {
  await client.query('ROLLBACK').catch(() => undefined);
  throw err;
} finally {
  client.release();
  await pool.end();
}
