import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const BASE_URL = process.env['TEST_BASE_URL'] ?? 'http://localhost:3000';
const DEMO_PASSWORD = 'School360!Demo';

function extractCookies(res: Response): string {
  const raw = res.headers.getSetCookie?.() ?? [];
  return raw.map((c) => c.split(';')[0]).join('; ');
}

async function loginAs(email: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  expect(res.status).toBe(200);
  return extractCookies(res);
}

describe('Security: Server-Side RBAC, Tenant Tampering & Secret Hygiene', () => {
  it('blocks school admin from platform-only endpoints (403)', async () => {
    const cookie = await loginAs('admin@accra.school360.test');
    const res = await fetch(`${BASE_URL}/api/v1/platform/schools`, { headers: { cookie } });
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('ERR_FORBIDDEN');
  });

  it('blocks teacher from creating students (403 ERR_FORBIDDEN)', async () => {
    const cookie = await loginAs('teacher@accra.school360.test');
    const res = await fetch(`${BASE_URL}/api/v1/students`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        admission_number: 'UNAUTH-001',
        first_name: 'Blocked',
        last_name: 'Student',
        gender: 'male',
        date_of_birth: '2012-05-05',
      }),
    });
    expect(res.status).toBe(403);
    const json = (await res.json()) as { error: { code: string } };
    expect(json.error.code).toBe('ERR_FORBIDDEN');
  });

  it('rejects tampered client school_id across query, header, body, and switch-school with 403 and logs audit event', async () => {
    const accraCookie = await loginAs('admin@accra.school360.test');
    const kumasiCookie = await loginAs('admin@kumasi.school360.test');

    const kumasiMe = (await (await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { cookie: kumasiCookie } })).json()) as {
      data: { activeSchool: { schoolId: string } };
    };
    const kumasiSchoolId = kumasiMe.data.activeSchool.schoolId;

    // 1. Tampered query param
    const qRes = await fetch(`${BASE_URL}/api/v1/students?school_id=${kumasiSchoolId}`, {
      headers: { cookie: accraCookie },
    });
    expect(qRes.status).toBe(403);
    expect(((await qRes.json()) as { error: { code: string } }).error.code).toBe('ERR_TENANT_ACCESS_DENIED');

    // 2. Tampered header
    const hRes = await fetch(`${BASE_URL}/api/v1/students`, {
      headers: { cookie: accraCookie, 'x-active-school-id': kumasiSchoolId },
    });
    expect(hRes.status).toBe(403);

    // 3. Tampered POST body
    const bRes = await fetch(`${BASE_URL}/api/v1/students`, {
      method: 'POST',
      headers: { cookie: accraCookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        school_id: kumasiSchoolId,
        admission_number: 'TAMPER-001',
        first_name: 'Cross',
        last_name: 'Tenant',
        gender: 'female',
        date_of_birth: '2012-05-05',
      }),
    });
    expect(bRes.status).toBe(403);

    // 4. Unauthorized school switch
    const sRes = await fetch(`${BASE_URL}/api/v1/auth/switch-school`, {
      method: 'POST',
      headers: { cookie: accraCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ target_school_id: kumasiSchoolId }),
    });
    expect(sRes.status).toBe(403);

    // 5. Verify tampering attempt was recorded in audit_logs
    const auditRes = await fetch(`${BASE_URL}/api/v1/audit-logs`, {
      headers: { cookie: accraCookie },
    });
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as { data: { items: Array<{ action: string }> } };
    expect(auditJson.data.items.some((e) => e.action === 'security.tenant_tampering_attempt')).toBe(true);
  });

  it('never references server-only secrets inside client components', () => {
    const webSrc = path.resolve(process.cwd(), 'apps', 'web', 'src');
    const stack = [webSrc];
    const forbidden = ['SUPABASE_SERVICE_ROLE_KEY', 'APP_ENCRYPTION_KEY', 'PAYSTACK_SECRET_KEY', 'DATABASE_URL'];
    while (stack.length > 0) {
      const dir = stack.pop()!;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          const content = fs.readFileSync(full, 'utf8');
          if (content.startsWith("'use client'") || content.startsWith('"use client"')) {
            for (const secret of forbidden) {
              expect(content.includes(secret), `${full} references server-only secret ${secret}`).toBe(false);
            }
          }
        }
      }
    }
  });
});
