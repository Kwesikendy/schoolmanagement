import { z } from 'zod';
import {
  BOARDING_STATUSES,
  GENDER_OPTIONS,
  STAFF_EMPLOYMENT_TYPES,
  STAFF_STATUSES,
  STUDENT_ENROLLMENT_STATUSES,
} from '@school360/shared';
import {
  emailSchema,
  ghanaCardSchema,
  ghanaPostGpsSchema,
  isoDateSchema,
  nhisNumberSchema,
  optionalGhanaPhoneSchema,
  optionalNullablePattern,
  ssnitNumberSchema,
  tinNumberSchema,
  uuidSchema,
} from './common';

const studentBaseSchema = z.object({
  campus_id: uuidSchema.nullish(),
  current_class_id: uuidSchema.nullish(),
  admission_number: z.string().trim().min(2).max(40),
  first_name: z.string().trim().min(1).max(80),
  middle_name: z.string().trim().max(80).nullish(),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(GENDER_OPTIONS),
  date_of_birth: isoDateSchema,
  nationality: z.string().trim().length(2).toUpperCase().default('GH'),
  region: z.string().trim().max(80).nullish(),
  district: z.string().trim().max(100).nullish(),
  gps_digital_address: optionalNullablePattern(ghanaPostGpsSchema),
  nhis_number: optionalNullablePattern(nhisNumberSchema),
  ghana_card_number: optionalNullablePattern(ghanaCardSchema),
  bece_index_number: optionalNullablePattern(
    z.string().trim().regex(/^\d{10,12}$/, 'BECE index number must be 10 to 12 digits'),
  ),
  wassce_index_number: optionalNullablePattern(
    z.string().trim().regex(/^\d{10,12}$/, 'WASSCE index number must be 10 to 12 digits'),
  ),
  admission_date: isoDateSchema.nullish(),
  boarding_status: z.enum(BOARDING_STATUSES).default('day'),
  enrollment_status: z.enum(STUDENT_ENROLLMENT_STATUSES).default('active'),
  guardian_consent_granted: z.boolean().optional(),
});

export const createStudentSchema = studentBaseSchema;
export const studentSchema = studentBaseSchema;
export const updateStudentSchema = studentBaseSchema.partial();

export type StudentInput = z.infer<typeof createStudentSchema>;

const staffBaseSchema = z.object({
  campus_id: uuidSchema.nullish(),
  department_id: uuidSchema.nullish(),
  staff_number: z.string().trim().min(2).max(40),
  first_name: z.string().trim().min(1).max(80),
  middle_name: z.string().trim().max(80).nullish(),
  last_name: z.string().trim().min(1).max(80),
  gender: z.enum(GENDER_OPTIONS),
  date_of_birth: isoDateSchema.nullish(),
  phone_e164: optionalGhanaPhoneSchema,
  email: optionalNullablePattern(emailSchema),
  region: z.string().trim().max(80).nullish(),
  district: z.string().trim().max(100).nullish(),
  gps_digital_address: optionalNullablePattern(ghanaPostGpsSchema),
  ghana_card_number: optionalNullablePattern(ghanaCardSchema),
  ssnit_number: optionalNullablePattern(ssnitNumberSchema),
  tin_number: optionalNullablePattern(tinNumberSchema),
  ges_staff_id: z.string().trim().max(40).nullish(),
  ntc_license_number: z.string().trim().max(40).nullish(),
  employment_type: z.enum(STAFF_EMPLOYMENT_TYPES).default('full_time'),
  designation: z.string().trim().min(2).max(100),
  hire_date: isoDateSchema.nullish(),
  status: z.enum(STAFF_STATUSES).default('active'),
});

export const createStaffSchema = staffBaseSchema;
export const staffSchema = staffBaseSchema;
export const updateStaffSchema = staffBaseSchema.partial();

export type StaffInput = z.infer<typeof createStaffSchema>;
