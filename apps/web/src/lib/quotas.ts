import 'server-only';
import { getPool } from './db';

export interface SchoolQuotaUsage {
  planName: string;
  planCode: string;
  subscriptionStatus: string;
  studentsUsed: number;
  maxStudents: number | null;
  campusesUsed: number;
  maxCampuses: number | null;
  studentLimitReached: boolean;
  campusLimitReached: boolean;
}

export async function getSchoolQuotaUsage(schoolId: string): Promise<SchoolQuotaUsage> {
  const res = await getPool().query<{
    plan_name: string | null;
    plan_code: string | null;
    sub_status: string | null;
    max_students: number | null;
    max_campuses: number | null;
    students_used: string;
    campuses_used: string;
  }>(
    `SELECT sp.name AS plan_name, sp.code AS plan_code, ss.status AS sub_status,
            sp.max_students, sp.max_campuses,
            (SELECT count(*) FROM public.students st WHERE st.school_id = $1 AND st.deleted_at IS NULL) AS students_used,
            (SELECT count(*) FROM public.campuses c WHERE c.school_id = $1 AND c.deleted_at IS NULL) AS campuses_used
       FROM public.schools s
       LEFT JOIN public.school_subscriptions ss ON ss.school_id = s.id AND ss.deleted_at IS NULL
       LEFT JOIN public.subscription_plans sp ON sp.id = ss.plan_id
      WHERE s.id = $1 AND s.deleted_at IS NULL
      LIMIT 1`,
    [schoolId],
  );
  const row = res.rows[0];
  const studentsUsed = Number(row?.students_used ?? 0);
  const campusesUsed = Number(row?.campuses_used ?? 0);
  const maxStudents = row?.max_students ?? null;
  const maxCampuses = row?.max_campuses ?? null;

  return {
    planName: row?.plan_name ?? 'No Active Plan',
    planCode: row?.plan_code ?? 'NONE',
    subscriptionStatus: row?.sub_status ?? 'none',
    studentsUsed,
    maxStudents,
    campusesUsed,
    maxCampuses,
    studentLimitReached: maxStudents !== null && studentsUsed >= maxStudents,
    campusLimitReached: maxCampuses !== null && campusesUsed >= maxCampuses,
  };
}
