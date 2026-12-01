import { z } from 'zod';
import {
  emailSchema,
  optionalGhanaPhoneSchema,
  passwordStrengthSchema,
  uuidSchema,
} from './common';

export const createInvitationSchema = z.object({
  email: emailSchema,
  phone_e164: optionalGhanaPhoneSchema,
  role_id: uuidSchema,
  campus_id: uuidSchema.nullish(),
  expires_in_hours: z.coerce.number().int().min(1).max(336).default(72),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  password: passwordStrengthSchema.optional(),
  phone_e164: optionalGhanaPhoneSchema,
});

export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const revokeInvitationSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export type RevokeInvitationInput = z.infer<typeof revokeInvitationSchema>;
