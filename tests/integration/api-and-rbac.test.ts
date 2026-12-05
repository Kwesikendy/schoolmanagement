import { describe, expect, it } from 'vitest';

const BASE_URL = process.env['TEST_BASE_URL'] ?? 'http://localhost:3000';
const DEMO_PASSWORD = 'School360!Demo';

function extractCookies(res: Response): string {
  const raw = res.headers.getSetCookie?.() ?? [];
  return raw.map((c) => c.split(';')[0]).join('; ');
}

async function loginAs(email: string): Promise<{ cookie: string; body: Record<string, unknown> }> {
  const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as Record<string, unknown>;
  const cookie = extractCookies(res);
  expect(cookie).toContain('mm_dev_session=');
  return { cookie, body };
}

describe('Integration: API v1 Auth, Tenant Resolution & Multi-School Switching', () => {
  it('GET /api/v1/health reports connected database', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; data: { database: string } };
    expect(json.ok).toBe(true);
    expect(json.data.database).toBe('connected');
  });

  it('rejects unauthenticated requests with 401', async () => {
    for (const path of ['/api/v1/auth/me', '/api/v1/students', '/api/v1/audit-logs', '/api/v1/platform/schools']) {
      const res = await fetch(`${BASE_URL}${path}`);
      expect(res.status, `${path} should require auth`).toBe(401);
    }
  });

  it('authenticates Accra School Admin, resolves tenant context, and returns only Accra students', async () => {
    const { cookie } = await loginAs('admin@accra.school360.test');

    const meRes = await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { cookie } });
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as {
      ok: boolean;
      data: { activeSchool: { schoolId: string; schoolName: string }; permissions: string[] };
    };
    expect(me.data.activeSchool.schoolName).toContain('Accra');
    expect(me.data.permissions).toContain('students.view');

    const stuRes = await fetch(`${BASE_URL}/api/v1/students`, { headers: { cookie } });
    expect(stuRes.status).toBe(200);
    const stu = (await stuRes.json()) as {
      data: { schoolId: string; items: Array<{ school_id: string }> };
    };
    expect(stu.data.items.length).toBeGreaterThan(0);
    expect(stu.data.items.every((s) => s.school_id === me.data.activeSchool.schoolId)).toBe(true);
  });

  it('allows multi-school proprietor to switch between authorized schools', async () => {
    const { cookie } = await loginAs('proprietor@school360.test');

    const meRes = await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { cookie } });
    const me = (await meRes.json()) as {
      data: {
        activeSchool: { schoolId: string };
        memberships: Array<{ schoolId: string; schoolName: string }>;
      };
    };
    expect(me.data.memberships.length).toBeGreaterThanOrEqual(2);
    const otherSchool = me.data.memberships.find((m) => m.schoolId !== me.data.activeSchool.schoolId)!;

    const swRes = await fetch(`${BASE_URL}/api/v1/auth/switch-school`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ target_school_id: otherSchool.schoolId }),
    });
    expect(swRes.status).toBe(200);
    const updatedCookie = `${cookie}; ${extractCookies(swRes)}`;

    const stuRes = await fetch(`${BASE_URL}/api/v1/students`, {
      headers: { cookie: updatedCookie },
    });
    expect(stuRes.status).toBe(200);
    const stu = (await stuRes.json()) as { data: { schoolId: string; items: Array<{ school_id: string }> } };
    expect(stu.data.schoolId).toBe(otherSchool.schoolId);
    expect(stu.data.items.every((s) => s.school_id === otherSchool.schoolId)).toBe(true);
  });

  it('allows Platform Super Admin to list registered schools', async () => {
    const { cookie } = await loginAs('superadmin@school360.test');
    const res = await fetch(`${BASE_URL}/api/v1/platform/schools`, { headers: { cookie } });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: { items: Array<{ name: string }> } };
    expect(json.data.items.length).toBeGreaterThanOrEqual(2);
  });

  it('onboards a new school, isolates its admin, and supports suspend/reactivate (Phase 2)', async () => {
    const { cookie: superCookie } = await loginAs('superadmin@school360.test');
    const suffix = String(Date.now()).slice(-6);
    const code = `CAPE-${suffix}`;
    const adminEmail = `admin.cape.${suffix}@school360.test`;

    const createRes = await fetch(`${BASE_URL}/api/v1/platform/schools`, {
      method: 'POST',
      headers: { cookie: superCookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        code,
        name: `Cape Coast Test Academy ${suffix}`,
        school_type: 'BASIC',
        curriculum_framework: 'NACCA_GES',
        term_system: 'TRIMESTER',
        region: 'Central',
        plan_code: 'STARTER_TERMLY',
        admin_full_name: 'Esi Mensah',
        admin_email: adminEmail,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: string; code: string } };
    expect(created.data.code).toBe(code);

    // Newly onboarded admin logs in and sees 0 students (strictly isolated from Accra/Kumasi)
    const { cookie: newAdminCookie } = await loginAs(adminEmail);
    const stuRes = await fetch(`${BASE_URL}/api/v1/students`, { headers: { cookie: newAdminCookie } });
    expect(stuRes.status).toBe(200);
    const stu = (await stuRes.json()) as { data: { schoolId: string; items: unknown[] } };
    expect(stu.data.schoolId).toBe(created.data.id);
    expect(stu.data.items.length).toBe(0);

    // Platform Super Admin suspends & reactivates the school
    const suspRes = await fetch(`${BASE_URL}/api/v1/platform/schools/${created.data.id}`, {
      method: 'PATCH',
      headers: { cookie: superCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    });
    expect(suspRes.status).toBe(200);
    expect(((await suspRes.json()) as { data: { status: string } }).data.status).toBe('suspended');

    const reactRes = await fetch(`${BASE_URL}/api/v1/platform/schools/${created.data.id}`, {
      method: 'PATCH',
      headers: { cookie: superCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'active' }),
    });
    expect(reactRes.status).toBe(200);
    expect(((await reactRes.json()) as { data: { status: string } }).data.status).toBe('active');
  });

  it('rejects forged Firebase ID tokens on /api/v1/auth/firebase-session (401 when Admin SDK active, 503 otherwise)', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/firebase-session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: 'fake-token-12345678901234567890' }),
    });
    expect([401, 503]).toContain(res.status);
    const json = (await res.json()) as { error: { code: string } };
    expect(['ERR_UNAUTHORIZED', 'ERR_PROVIDER_NOT_CONFIGURED']).toContain(json.error.code);
  });

  it('streams tenant-isolated CSV report exports with RBAC enforcement (Phase 7)', async () => {
    const { cookie: adminCookie } = await loginAs('admin@accra.school360.test');
    const csvRes = await fetch(`${BASE_URL}/api/v1/reports/export?type=students`, {
      headers: { cookie: adminCookie },
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const body = await csvRes.text();
    expect(body).toContain('admission_number,first_name');
    expect(body).toContain('ARA-2026');
    expect(body).not.toContain('KRIS-2026');

    // Teacher cannot export financial data
    const { cookie: teacherCookie } = await loginAs('teacher@accra.school360.test');
    const denied = await fetch(`${BASE_URL}/api/v1/reports/export?type=finance`, {
      headers: { cookie: teacherCookie },
    });
    expect(denied.status).toBe(403);
  });
});
