/**
 * TEMPORARY, DEV-ONLY: creates demo login accounts and sample directory records
 * in the local database so dashboards can be previewed before Supabase Auth (M3).
 * Refuses to run when NODE_ENV=production. Idempotent.
 *
 * Usage: pnpm db:seed-dev-users
 */
import pg from 'pg';
import { hashPassword } from '../apps/web/src/lib/dev-password.ts';

if (process.env['NODE_ENV'] === 'production') {
  throw new Error('Refusing to seed demo users in production.');
}

export const DEMO_PASSWORD = 'School360!Demo';

const accounts: ReadonlyArray<
  | { email: string; name: string; platform: string }
  | { email: string; name: string; schools: ReadonlyArray<{ name: string; role: string; isDefault?: boolean }> }
> = [
  { email: 'superadmin@school360.test', name: 'Ama Boateng (Platform Super Admin)', platform: 'platform_super_admin' },
  {
    email: 'proprietor@school360.test',
    name: 'Nana Kwesi Osei (Multi-School Proprietor)',
    schools: [
      { name: 'Accra Ridge Academy', role: 'school_owner', isDefault: true },
      { name: 'Kumasi Royal International School', role: 'school_owner', isDefault: false },
    ],
  },
  {
    email: 'admin@accra.school360.test',
    name: 'Kofi Mensah (School Admin)',
    schools: [{ name: 'Accra Ridge Academy', role: 'school_admin', isDefault: true }],
  },
  {
    email: 'principal@accra.school360.test',
    name: 'Efua Owusu (Principal)',
    schools: [{ name: 'Accra Ridge Academy', role: 'principal_head', isDefault: true }],
  },
  {
    email: 'bursar@accra.school360.test',
    name: 'Yaw Darko (Bursar)',
    schools: [{ name: 'Accra Ridge Academy', role: 'bursar_accountant', isDefault: true }],
  },
  {
    email: 'teacher@accra.school360.test',
    name: 'Abena Asare (Teacher)',
    schools: [{ name: 'Accra Ridge Academy', role: 'teacher', isDefault: true }],
  },
  {
    email: 'admin@kumasi.school360.test',
    name: 'Kwame Addo (School Admin)',
    schools: [{ name: 'Kumasi Royal International School', role: 'school_admin', isDefault: true }],
  },
];

const c = new pg.Client({
  host: process.env['EMBEDDED_PG_HOST'] ?? '127.0.0.1',
  port: Number(process.env['EMBEDDED_PG_PORT'] ?? 54322),
  user: 'postgres',
  password: process.env['EMBEDDED_PG_PASSWORD'] ?? 'postgres',
  database: 'postgres',
});
await c.connect();
try {
  await c.query('BEGIN');
  for (const a of accounts) {
    const pw = hashPassword(DEMO_PASSWORD);
    const u = await c.query<{ id: string }>(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at)
       VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET encrypted_password = EXCLUDED.encrypted_password
       RETURNING id`,
      [a.email, pw],
    );
    const id = u.rows[0]!.id;
    await c.query(
      `INSERT INTO public.profiles (id, email, full_name) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name`,
      [id, a.email, a.name],
    );
    if ('platform' in a) {
      await c.query(
        `INSERT INTO public.platform_memberships (profile_id, role_id)
         SELECT $1, r.id FROM public.roles r WHERE r.key = $2 AND r.scope = 'platform'
         AND NOT EXISTS (SELECT 1 FROM public.platform_memberships m WHERE m.profile_id = $1 AND m.deleted_at IS NULL)`,
        [id, a.platform],
      );
    } else {
      for (const s of a.schools) {
        await c.query(
          `INSERT INTO public.school_memberships (school_id, profile_id, role_id, status, is_default, activated_at)
           SELECT sch.id, $1, r.id, 'active', $4, now()
             FROM public.schools sch, public.roles r
            WHERE sch.name = $2 AND r.key = $3 AND r.scope = 'school' AND r.school_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM public.school_memberships m
                               WHERE m.profile_id = $1 AND m.school_id = sch.id AND m.deleted_at IS NULL)`,
          [id, s.name, s.role, Boolean(s.isDefault)],
        );
      }
    }
  }

  // Seed sample staff & students per school (idempotent on school_id + number)
  const schoolRows = await c.query<{ id: string; name: string }>('SELECT id, name FROM public.schools WHERE deleted_at IS NULL');
  for (const sch of schoolRows.rows) {
    const campusRes = await c.query<{ id: string }>(
      'SELECT id FROM public.campuses WHERE school_id = $1 ORDER BY is_main DESC LIMIT 1',
      [sch.id],
    );
    const deptRes = await c.query<{ id: string }>(
      'SELECT id FROM public.departments WHERE school_id = $1 LIMIT 1',
      [sch.id],
    );
    const classRes = await c.query<{ id: string }>(
      'SELECT id FROM public.classes WHERE school_id = $1 ORDER BY name LIMIT 2',
      [sch.id],
    );
    const campusId = campusRes.rows[0]?.id ?? null;
    const deptId = deptRes.rows[0]?.id ?? null;
    const class1 = classRes.rows[0]?.id ?? null;
    const class2 = classRes.rows[1]?.id ?? class1;
    const isAccra = sch.name.includes('Accra');

    const staffList = isAccra
      ? [
          ['ARA-STF-001', 'Efua', 'Owusu', 'female', '+233244100201', 'efua.owusu@accra.edu.gh', 'Principal', 'full_time'],
          ['ARA-STF-002', 'Abena', 'Asare', 'female', '+233244100202', 'abena.asare@accra.edu.gh', 'Senior Science Teacher', 'full_time'],
          ['ARA-STF-003', 'Yaw', 'Darko', 'male', '+233244100203', 'yaw.darko@accra.edu.gh', 'School Bursar', 'full_time'],
        ]
      : [
          ['KRIS-STF-001', 'Kwame', 'Addo', 'male', '+233204200101', 'kwame.addo@kris.edu.gh', 'Head of Operations', 'full_time'],
          ['KRIS-STF-002', 'Akosua', 'Mensah', 'female', '+233204200102', 'akosua.mensah@kris.edu.gh', 'STEM Lead', 'full_time'],
        ];

    for (const st of staffList) {
      await c.query(
        `INSERT INTO public.staff (school_id, campus_id, department_id, staff_number, first_name, last_name, gender, phone_e164, email, designation, employment_type, status)
         SELECT $1::uuid, $2::uuid, $3::uuid, $4::varchar, $5::varchar, $6::varchar, $7::varchar, $8::varchar, $9::text, $10::varchar, $11::varchar, 'active'
          WHERE NOT EXISTS (SELECT 1 FROM public.staff WHERE school_id = $1::uuid AND staff_number = $4::varchar AND deleted_at IS NULL)`,
        [sch.id, campusId, deptId, ...st],
      );
    }

    const studentList = isAccra
      ? [
          ['ARA-2026-001', 'Kwabena', 'Agyemang', 'male', '2013-04-12', 'Greater Accra', 'day', class1],
          ['ARA-2026-002', 'Adwoa', 'Tetteh', 'female', '2012-09-25', 'Greater Accra', 'day', class1],
          ['ARA-2026-003', 'Kofi', 'Annan-Appiah', 'male', '2011-01-18', 'Eastern', 'boarding', class2],
          ['ARA-2026-004', 'Yaa', 'Boadu', 'female', '2012-06-03', 'Greater Accra', 'day', class2],
        ]
      : [
          ['KRIS-2026-001', 'Osei', 'Tutu-Bonsu', 'male', '2010-11-08', 'Ashanti', 'boarding', class1],
          ['KRIS-2026-002', 'Afia', 'Sarpong', 'female', '2011-03-19', 'Ashanti', 'day', class1],
          ['KRIS-2026-003', 'Kojo', 'Frimpong', 'male', '2010-07-29', 'Ashanti', 'boarding', class2],
        ];

    for (const s of studentList) {
      await c.query(
        `INSERT INTO public.students (school_id, campus_id, current_class_id, admission_number, first_name, last_name, gender, date_of_birth, region, boarding_status, enrollment_status)
         SELECT $1::uuid, $2::uuid, $10::uuid, $3::varchar, $4::varchar, $5::varchar, $6::varchar, $7::date, $8::varchar, $9::varchar, 'active'
          WHERE NOT EXISTS (SELECT 1 FROM public.students WHERE school_id = $1::uuid AND admission_number = $3::varchar AND deleted_at IS NULL)`,
        [sch.id, campusId, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]],
      );
    }
  }

  await c.query('COMMIT');
  console.log(`[seed-dev-users] ${accounts.length} demo accounts + sample directory seeded. Password: ${DEMO_PASSWORD}`);
} catch (e) {
  await c.query('ROLLBACK');
  throw e;
} finally {
  await c.end();
}
