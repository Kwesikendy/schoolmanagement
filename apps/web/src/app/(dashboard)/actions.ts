'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { clearDevSession, getServerSession, recordAudit, setActiveSchoolCookie } from '@/lib/dev-session';

export async function logoutAction(): Promise<void> {
  const session = await getServerSession();
  if (session) {
    await recordAudit({
      schoolId: session.activeSchool?.schoolId ?? null,
      actorId: session.userId,
      actorRole: session.activeSchool?.roleKey ?? session.platformRoleKey ?? 'unknown',
      category: 'auth',
      action: 'auth.logout',
      resourceType: 'profile',
      resourceId: session.userId,
    });
  }
  await clearDevSession();
  redirect('/login');
}

export async function switchSchoolAction(formData: FormData): Promise<void> {
  const session = await getServerSession();
  if (!session) redirect('/login');

  const targetSchoolId = String(formData.get('school_id') ?? '');
  const match = session.memberships.find((m) => m.schoolId === targetSchoolId);
  if (!match) {
    await recordAudit({
      schoolId: session.activeSchool?.schoolId ?? null,
      actorId: session.userId,
      actorRole: session.activeSchool?.roleKey ?? session.platformRoleKey ?? 'unknown',
      category: 'tenant',
      action: 'security.tenant_tampering_attempt',
      resourceType: 'school',
      afterState: { attempted_school_id: targetSchoolId },
    });
    throw new Error('Forbidden: You do not have active membership in the requested school.');
  }

  await setActiveSchoolCookie(match.schoolId);
  await recordAudit({
    schoolId: match.schoolId,
    actorId: session.userId,
    actorRole: match.roleKey,
    category: 'tenant',
    action: 'tenant.school_switched',
    resourceType: 'school',
    resourceId: match.schoolId,
    afterState: { school_name: match.schoolName },
  });
  revalidatePath('/', 'layout');
  redirect('/dashboard');
}
