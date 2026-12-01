'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getPool } from '@/lib/db';
import { hasAnyPerm, recordAudit, requireSession } from '@/lib/dev-session';

const updateBrandingSchema = z.object({
  motto: z.string().trim().max(200).optional(),
  brand_primary_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a valid hex color (e.g. #2554D8)'),
  brand_accent_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a valid hex color (e.g. #12805C)'),
});

export interface SchoolUpdateState {
  ok?: boolean;
  error?: string;
}

export async function updateSchoolBrandingAction(
  _prev: SchoolUpdateState,
  formData: FormData,
): Promise<SchoolUpdateState> {
  const session = await requireSession();
  if (!session.activeSchool) return { error: 'No active school workspace.' };
  if (!hasAnyPerm(session, ['school.settings.manage'])) {
    return { error: 'Forbidden: school.settings.manage permission is required.' };
  }

  const parsed = updateBrandingSchema.safeParse({
    motto: String(formData.get('motto') ?? ''),
    brand_primary_hex: String(formData.get('brand_primary_hex') ?? ''),
    brand_accent_hex: String(formData.get('brand_accent_hex') ?? ''),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid branding fields.' };
  }

  const pool = getPool();
  await pool.query(
    `UPDATE public.schools
        SET motto = $2, brand_primary_hex = $3, brand_accent_hex = $4
      WHERE id = $1 AND deleted_at IS NULL`,
    [
      session.activeSchool.schoolId,
      parsed.data.motto || null,
      parsed.data.brand_primary_hex,
      parsed.data.brand_accent_hex,
    ],
  );

  await recordAudit({
    schoolId: session.activeSchool.schoolId,
    actorId: session.userId,
    actorRole: session.activeSchool.roleKey,
    category: 'admin',
    action: 'school.branding_updated',
    resourceType: 'school',
    resourceId: session.activeSchool.schoolId,
    afterState: parsed.data,
  });

  revalidatePath('/', 'layout');
  return { ok: true };
}
