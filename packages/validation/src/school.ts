import { z } from 'zod';
import {
  ACADEMIC_CYCLE_STATUSES,
  CAMPUS_STATUSES,
  CLASS_STATUSES,
  CURRICULUM_FRAMEWORKS,
  GHANA_REGIONS,
  SCHOOL_TYPES,
  TERM_SYSTEMS,
} from '@school360/shared';
import {
  currencyCodeSchema,
  emailSchema,
  ghanaPostGpsSchema,
  hexColorSchema,
  isoDateSchema,
  isoTimestampSchema,
  optionalGhanaPhoneSchema,
  optionalNullablePattern,
  uuidSchema,
} from './common';
import { safeObjectRelativePathSchema } from './storage';

export const schoolBrandingSchema = z.object({
  logo_path: optionalNullablePattern(safeObjectRelativePathSchema),
  primary_color: optionalNullablePattern(hexColorSchema),
  accent_color: optionalNullablePattern(hexColorSchema),
  motto: z.string().trim().max(160).nullish(),
});

export type SchoolBrandingInput = z.infer<typeof schoolBrandingSchema>;

const ghanaRegionSet = new Set<string>(GHANA_REGIONS);

export const schoolUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    short_name: z.string().trim().min(2).max(40).nullish(),
    school_type: z.enum(SCHOOL_TYPES).optional(),
    curriculum_framework: z.enum(CURRICULUM_FRAMEWORKS).optional(),
    term_system: z.enum(TERM_SYSTEMS).optional(),
    ges_school_code: z.string().trim().max(40).nullish(),
    emis_code: z.string().trim().max(40).nullish(),
    dpc_registration_number: z.string().trim().max(60).nullish(),
    country_code: z.string().trim().length(2).toUpperCase().optional(),
    region: z.string().trim().min(2).max(80).optional(),
    district: z.string().trim().max(100).nullish(),
    address_line: z.string().trim().max(240).nullish(),
    gps_digital_address: optionalNullablePattern(ghanaPostGpsSchema),
    phone_e164: optionalGhanaPhoneSchema,
    email: optionalNullablePattern(emailSchema),
    website: optionalNullablePattern(z.string().trim().url('Website must be a valid URL').max(255)),
    default_currency: currencyCodeSchema.optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
    locale: z.string().trim().min(2).max(16).optional(),
    branding: schoolBrandingSchema.optional(),
    expected_updated_at: isoTimestampSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const effectiveCountry = data.country_code ?? 'GH';
    if (effectiveCountry === 'GH' && data.region !== undefined && !ghanaRegionSet.has(data.region)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['region'],
        message: 'Region must be one of the 16 official Ghana regions',
      });
    }
  });

export const schoolSettingsSchema = schoolUpdateSchema;
export type SchoolUpdateInput = z.infer<typeof schoolUpdateSchema>;

export const createPlatformSchoolSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,20}$/, 'Code must be 3 to 20 uppercase alphanumeric/hyphen characters'),
    name: z.string().trim().min(2).max(160),
    short_name: z.string().trim().min(2).max(40).nullish(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{3,60}$/, 'Slug must be 3 to 60 lowercase alphanumeric/hyphen characters'),
    school_type: z.enum(SCHOOL_TYPES),
    curriculum_framework: z.enum(CURRICULUM_FRAMEWORKS),
    term_system: z.enum(TERM_SYSTEMS),
    country_code: z.string().trim().length(2).toUpperCase().default('GH'),
    region: z.string().trim().min(2).max(80),
    default_currency: currencyCodeSchema.default('GHS'),
    owner_email: emailSchema,
    owner_full_name: z.string().trim().min(2).max(120),
  })
  .superRefine((data, ctx) => {
    if (data.country_code === 'GH' && !ghanaRegionSet.has(data.region)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['region'],
        message: 'Region must be one of the 16 official Ghana regions',
      });
    }
  });

export type CreatePlatformSchoolInput = z.infer<typeof createPlatformSchoolSchema>;

export const campusBaseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,24}$/, 'Campus code must be 2 to 24 alphanumeric/underscore/hyphen chars'),
  name: z.string().trim().min(2).max(120),
  is_main: z.boolean().default(false),
  region: z.string().trim().max(80).nullish(),
  district: z.string().trim().max(100).nullish(),
  address_line: z.string().trim().max(240).nullish(),
  gps_digital_address: optionalNullablePattern(ghanaPostGpsSchema),
  phone_e164: optionalGhanaPhoneSchema,
  email: optionalNullablePattern(emailSchema),
  status: z.enum(CAMPUS_STATUSES).default('active'),
});

export const createCampusSchema = campusBaseSchema;
export const campusSchema = campusBaseSchema;
export const updateCampusSchema = campusBaseSchema.partial();

export type CampusInput = z.infer<typeof createCampusSchema>;

export const academicYearBaseSchema = z.object({
  name: z.string().trim().min(4).max(40),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  is_current: z.boolean().default(false),
  status: z.enum(ACADEMIC_CYCLE_STATUSES).default('planned'),
});

export const createAcademicYearSchema = academicYearBaseSchema.refine(
  (data) => data.end_date > data.start_date,
  {
    path: ['end_date'],
    message: 'End date must be after start date',
  },
);
export const academicYearSchema = createAcademicYearSchema;
export const updateAcademicYearSchema = academicYearBaseSchema.partial().refine(
  (data) => {
    if (data.start_date && data.end_date) {
      return data.end_date > data.start_date;
    }
    return true;
  },
  {
    path: ['end_date'],
    message: 'End date must be after start date',
  },
);

export type AcademicYearInput = z.infer<typeof createAcademicYearSchema>;

export const academicTermBaseSchema = z.object({
  academic_year_id: uuidSchema,
  name: z.string().trim().min(2).max(60),
  sequence_no: z.coerce.number().int().min(1).max(6),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  is_current: z.boolean().default(false),
  status: z.enum(ACADEMIC_CYCLE_STATUSES).default('planned'),
});

export const createAcademicTermSchema = academicTermBaseSchema.refine(
  (data) => data.end_date > data.start_date,
  {
    path: ['end_date'],
    message: 'End date must be after start date',
  },
);
export const academicTermSchema = createAcademicTermSchema;
export const updateAcademicTermSchema = academicTermBaseSchema.partial().refine(
  (data) => {
    if (data.start_date && data.end_date) {
      return data.end_date > data.start_date;
    }
    return true;
  },
  {
    path: ['end_date'],
    message: 'End date must be after start date',
  },
);

export type AcademicTermInput = z.infer<typeof createAcademicTermSchema>;

export const departmentBaseSchema = z.object({
  campus_id: uuidSchema.nullish(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,24}$/, 'Department code must be 2 to 24 uppercase chars'),
  name: z.string().trim().min(2).max(100),
  head_staff_id: uuidSchema.nullish(),
  status: z.enum(CAMPUS_STATUSES).default('active'),
});

export const createDepartmentSchema = departmentBaseSchema;
export const departmentSchema = departmentBaseSchema;
export const updateDepartmentSchema = departmentBaseSchema.partial();

export type DepartmentInput = z.infer<typeof createDepartmentSchema>;

export const classBaseSchema = z.object({
  campus_id: uuidSchema.nullish(),
  academic_year_id: uuidSchema.nullish(),
  department_id: uuidSchema.nullish(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,24}$/, 'Class code must be 2 to 24 uppercase chars'),
  name: z.string().trim().min(1).max(80),
  grade_level: z.string().trim().min(1).max(40),
  stream: z.string().trim().max(60).nullish(),
  capacity: z.coerce.number().int().min(1).max(500).nullish(),
  class_teacher_staff_id: uuidSchema.nullish(),
  status: z.enum(CAMPUS_STATUSES).default('active'),
});

export const createClassSchema = classBaseSchema;
export const classSchema = classBaseSchema;
export const updateClassSchema = classBaseSchema.partial().extend({
  status: z.enum(CLASS_STATUSES).optional(),
});

export type ClassInput = z.infer<typeof createClassSchema>;
