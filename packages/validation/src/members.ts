import { z } from 'zod';
import { uuidSchema } from './common';

export const updateMembershipRoleSchema = z.object({
  role_id: uuidSchema,
  campus_ids: z.array(uuidSchema).max(50).nullish(),
});

export type UpdateMembershipRoleInput = z.infer<typeof updateMembershipRoleSchema>;

export const updateMembershipStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'deactivated']),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.status === 'suspended' || data.status === 'deactivated') &&
      (!data.reason || data.reason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'Reason (min 3 characters) is required when suspending or deactivating',
      });
    }
  });

export type UpdateMembershipStatusInput = z.infer<typeof updateMembershipStatusSchema>;
