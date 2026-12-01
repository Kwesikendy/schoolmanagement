import { z } from 'zod';
import { emailSchema, passwordStrengthSchema, uuidSchema } from './common';

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
  next: z.string().max(512).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: passwordStrengthSchema,
    confirm_password: z.string(),
  })
  .refine((data) => data.password === data.confirm_password, {
    path: ['confirm_password'],
    message: 'Passwords do not match',
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const switchSchoolSchema = z.object({
  target_school_id: uuidSchema,
});

export type SwitchSchoolInput = z.infer<typeof switchSchoolSchema>;
