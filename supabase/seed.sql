-- supabase/seed.sql
-- Idempotent local/staging demo seed for MasterMade School360.
-- DO NOT run in production.

DO $$
DECLARE
  v_platform_org_id uuid;
  v_plan_basic_id uuid;
  v_plan_enterprise_id uuid;
  v_accra_school_id uuid;
  v_accra_main_campus_id uuid;
  v_accra_legon_campus_id uuid;
  v_accra_year_id uuid;
  v_accra_dept_primary_id uuid;
  v_accra_dept_sci_id uuid;
  v_kumasi_school_id uuid;
  v_kumasi_main_campus_id uuid;
  v_kumasi_year_id uuid;
  v_kumasi_dept_stem_id uuid;
BEGIN
  -- 1. Platform Organization: Master Made Enterprise Ltd
  INSERT INTO public.platform_organizations (
    code, name, legal_name, country_code, dpc_registration_number, privacy_officer_email, default_currency
  )
  VALUES (
    'MASTER_MADE',
    'Master Made Enterprise',
    'Master Made Enterprise Ltd',
    'GH',
    'DPC-GH-PROC-2026-001',
    'privacy@mastermade.edu.gh',
    'GHS'
  )
  ON CONFLICT (code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_platform_org_id
  FROM public.platform_organizations
  WHERE code = 'MASTER_MADE' AND deleted_at IS NULL
  LIMIT 1;

  -- 2. Subscription Plans
  INSERT INTO public.subscription_plans (
    code, name, billing_cycle, base_price, currency, max_students, max_campuses, features, is_active
  )
  VALUES
    (
      'STARTER_TERMLY',
      'Starter School Plan (Termly)',
      'termly',
      1500.00,
      'GHS',
      400,
      1,
      '{"attendance": true, "results": true, "sms_addon": true}'::jsonb,
      true
    ),
    (
      'GROWTH_TERMLY',
      'Growth Multi-Campus Plan (Termly)',
      'termly',
      3800.00,
      'GHS',
      1500,
      5,
      '{"attendance": true, "results": true, "finance": true, "portals": true}'::jsonb,
      true
    ),
    (
      'ENTERPRISE_ANNUAL',
      'Enterprise International Plan (Annual)',
      'annual',
      18000.00,
      'GHS',
      NULL,
      NULL,
      '{"attendance": true, "results": true, "finance": true, "portals": true, "custom_domain": true}'::jsonb,
      true
    )
  ON CONFLICT (code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_plan_basic_id
  FROM public.subscription_plans
  WHERE code = 'GROWTH_TERMLY' AND deleted_at IS NULL
  LIMIT 1;

  SELECT id INTO v_plan_enterprise_id
  FROM public.subscription_plans
  WHERE code = 'ENTERPRISE_ANNUAL' AND deleted_at IS NULL
  LIMIT 1;

  -- 3. School A: Accra Ridge Academy (Combined, NaCCA/GES, Trimester)
  INSERT INTO public.schools (
    platform_org_id, code, name, short_name, slug,
    school_type, curriculum_framework, term_system,
    ges_school_code, emis_code, dpc_registration_number,
    country_code, region, district, address_line, gps_digital_address,
    phone_e164, email, website, default_currency, timezone, locale,
    brand_primary_hex, brand_accent_hex, motto, branding, status, data_residency_region
  )
  VALUES (
    v_platform_org_id,
    'ACCRA-RIDGE',
    'Accra Ridge Academy',
    'Accra Ridge',
    'accra-ridge-academy',
    'COMBINED',
    'NACCA_GES',
    'TRIMESTER',
    'GES-GA-1042',
    'EMIS-GA-88310',
    'DPC-GH-CTRL-1042',
    'GH',
    'Greater Accra',
    'Accra Metropolitan',
    '14 Independence Avenue, North Ridge, Accra',
    'GA-045-2319',
    '+233302551001',
    'info@accraridge.edu.gh',
    'https://accraridge.edu.gh',
    'GHS',
    'Africa/Accra',
    'en-GH',
    '#0F4C81',
    '#D97706',
    'Excellence Through Discipline',
    '{"logo_path": null, "primary_color": "#0F4C81", "accent_color": "#D97706", "motto": "Excellence Through Discipline"}'::jsonb,
    'active',
    'af-south-1'
  )
  ON CONFLICT (code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_accra_school_id
  FROM public.schools
  WHERE code = 'ACCRA-RIDGE' AND deleted_at IS NULL
  LIMIT 1;

  -- Subscription for Accra Ridge Academy
  IF NOT EXISTS (
    SELECT 1 FROM public.school_subscriptions
    WHERE school_id = v_accra_school_id AND deleted_at IS NULL
  ) THEN
    INSERT INTO public.school_subscriptions (school_id, plan_id, status, starts_at, ends_at)
    VALUES (v_accra_school_id, v_plan_basic_id, 'active', '2025-09-01T00:00:00Z', '2026-08-31T23:59:59Z');
  END IF;

  -- Campuses for Accra Ridge Academy
  INSERT INTO public.campuses (
    school_id, code, name, is_main, region, district, address_line, gps_digital_address, phone_e164, email, status
  )
  VALUES
    (
      v_accra_school_id, 'MAIN', 'North Ridge Main Campus', true,
      'Greater Accra', 'Accra Metropolitan', '14 Independence Avenue, North Ridge',
      'GA-045-2319', '+233302551001', 'ridge@accraridge.edu.gh', 'active'
    ),
    (
      v_accra_school_id, 'LEGON', 'East Legon Annex', false,
      'Greater Accra', 'Ayawaso West', '28 Lagos Avenue, East Legon',
      'GA-312-9044', '+233302551002', 'legon@accraridge.edu.gh', 'active'
    )
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_accra_main_campus_id
  FROM public.campuses
  WHERE school_id = v_accra_school_id AND code = 'MAIN' AND deleted_at IS NULL
  LIMIT 1;

  SELECT id INTO v_accra_legon_campus_id
  FROM public.campuses
  WHERE school_id = v_accra_school_id AND code = 'LEGON' AND deleted_at IS NULL
  LIMIT 1;

  -- Academic Year & Terms for Accra Ridge Academy
  INSERT INTO public.academic_years (school_id, name, start_date, end_date, is_current, status)
  VALUES (v_accra_school_id, '2025/2026', '2025-09-08', '2026-07-31', true, 'active')
  ON CONFLICT (school_id, name) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_accra_year_id
  FROM public.academic_years
  WHERE school_id = v_accra_school_id AND name = '2025/2026' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.academic_terms (
    school_id, academic_year_id, name, sequence_no, start_date, end_date, is_current, status
  )
  VALUES
    (v_accra_school_id, v_accra_year_id, 'Term 1', 1, '2025-09-08', '2025-12-18', false, 'closed'),
    (v_accra_school_id, v_accra_year_id, 'Term 2', 2, '2026-01-12', '2026-04-02', true, 'active'),
    (v_accra_school_id, v_accra_year_id, 'Term 3', 3, '2026-04-27', '2026-07-31', false, 'planned')
  ON CONFLICT (school_id, academic_year_id, sequence_no) WHERE deleted_at IS NULL DO NOTHING;

  -- Departments & Classes for Accra Ridge Academy
  INSERT INTO public.departments (school_id, campus_id, code, name, status)
  VALUES
    (v_accra_school_id, v_accra_main_campus_id, 'PRIMARY', 'Primary Studies', 'active'),
    (v_accra_school_id, v_accra_main_campus_id, 'SCI', 'Sciences & Mathematics', 'active'),
    (v_accra_school_id, v_accra_legon_campus_id, 'HUM', 'Humanities & Languages', 'active')
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_accra_dept_primary_id
  FROM public.departments
  WHERE school_id = v_accra_school_id AND code = 'PRIMARY' AND deleted_at IS NULL
  LIMIT 1;

  SELECT id INTO v_accra_dept_sci_id
  FROM public.departments
  WHERE school_id = v_accra_school_id AND code = 'SCI' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.classes (
    school_id, campus_id, academic_year_id, department_id, code, name, grade_level, stream, capacity, status
  )
  VALUES
    (v_accra_school_id, v_accra_main_campus_id, v_accra_year_id, v_accra_dept_primary_id, 'BS4A', 'Basic 4A', 'Basic 4', NULL, 35, 'active'),
    (v_accra_school_id, v_accra_main_campus_id, v_accra_year_id, v_accra_dept_sci_id, 'JHS2A', 'JHS 2A', 'JHS 2', NULL, 40, 'active'),
    (v_accra_school_id, v_accra_legon_campus_id, v_accra_year_id, v_accra_dept_sci_id, 'SHS1S', 'SHS 1 Science A', 'SHS 1', 'General Science', 40, 'active')
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;

  -- 4. School B: Kumasi Royal International School (International, Cambridge, Trimester)
  INSERT INTO public.schools (
    platform_org_id, code, name, short_name, slug,
    school_type, curriculum_framework, term_system,
    ges_school_code, emis_code, dpc_registration_number,
    country_code, region, district, address_line, gps_digital_address,
    phone_e164, email, website, default_currency, timezone, locale,
    brand_primary_hex, brand_accent_hex, motto, branding, status, data_residency_region
  )
  VALUES (
    v_platform_org_id,
    'KUMASI-ROYAL',
    'Kumasi Royal International School',
    'Kumasi Royal',
    'kumasi-royal-international',
    'INTERNATIONAL',
    'CAMBRIDGE',
    'TRIMESTER',
    'GES-AS-2089',
    'EMIS-AS-44120',
    'DPC-GH-CTRL-2089',
    'GH',
    'Ashanti',
    'Kumasi Metropolitan',
    '7 Danyame Link, Nhyiaeso, Kumasi',
    'AK-039-5021',
    '+233322098100',
    'admissions@kumasiroyal.edu.gh',
    'https://kumasiroyal.edu.gh',
    'GHS',
    'Africa/Accra',
    'en-GH',
    '#1E3A5F',
    '#059669',
    'Knowledge, Character, Global Citizenship',
    '{"logo_path": null, "primary_color": "#1E3A5F", "accent_color": "#059669", "motto": "Knowledge, Character, Global Citizenship"}'::jsonb,
    'active',
    'af-south-1'
  )
  ON CONFLICT (code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_kumasi_school_id
  FROM public.schools
  WHERE code = 'KUMASI-ROYAL' AND deleted_at IS NULL
  LIMIT 1;

  IF NOT EXISTS (
    SELECT 1 FROM public.school_subscriptions
    WHERE school_id = v_kumasi_school_id AND deleted_at IS NULL
  ) THEN
    INSERT INTO public.school_subscriptions (school_id, plan_id, status, starts_at, ends_at)
    VALUES (v_kumasi_school_id, v_plan_enterprise_id, 'active', '2025-09-01T00:00:00Z', '2026-08-31T23:59:59Z');
  END IF;

  INSERT INTO public.campuses (
    school_id, code, name, is_main, region, district, address_line, gps_digital_address, phone_e164, email, status
  )
  VALUES (
    v_kumasi_school_id, 'MAIN', 'Nhyiaeso Main Campus', true,
    'Ashanti', 'Kumasi Metropolitan', '7 Danyame Link, Nhyiaeso, Kumasi',
    'AK-039-5021', '+233322098100', 'campus@kumasiroyal.edu.gh', 'active'
  )
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_kumasi_main_campus_id
  FROM public.campuses
  WHERE school_id = v_kumasi_school_id AND code = 'MAIN' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.academic_years (school_id, name, start_date, end_date, is_current, status)
  VALUES (v_kumasi_school_id, '2025/2026', '2025-09-01', '2026-07-15', true, 'active')
  ON CONFLICT (school_id, name) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_kumasi_year_id
  FROM public.academic_years
  WHERE school_id = v_kumasi_school_id AND name = '2025/2026' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.academic_terms (
    school_id, academic_year_id, name, sequence_no, start_date, end_date, is_current, status
  )
  VALUES
    (v_kumasi_school_id, v_kumasi_year_id, 'Michaelmas Term', 1, '2025-09-01', '2025-12-12', false, 'closed'),
    (v_kumasi_school_id, v_kumasi_year_id, 'Lent Term', 2, '2026-01-08', '2026-03-27', true, 'active'),
    (v_kumasi_school_id, v_kumasi_year_id, 'Trinity Term', 3, '2026-04-20', '2026-07-15', false, 'planned')
  ON CONFLICT (school_id, academic_year_id, sequence_no) WHERE deleted_at IS NULL DO NOTHING;

  INSERT INTO public.departments (school_id, campus_id, code, name, status)
  VALUES
    (v_kumasi_school_id, v_kumasi_main_campus_id, 'STEM', 'STEM & Computing', 'active'),
    (v_kumasi_school_id, v_kumasi_main_campus_id, 'ARTS', 'Arts & Humanities', 'active')
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;

  SELECT id INTO v_kumasi_dept_stem_id
  FROM public.departments
  WHERE school_id = v_kumasi_school_id AND code = 'STEM' AND deleted_at IS NULL
  LIMIT 1;

  INSERT INTO public.classes (
    school_id, campus_id, academic_year_id, department_id, code, name, grade_level, stream, capacity, status
  )
  VALUES
    (v_kumasi_school_id, v_kumasi_main_campus_id, v_kumasi_year_id, v_kumasi_dept_stem_id, 'Y5A', 'Year 5 Alpha', 'Year 5', 'Cambridge Primary', 28, 'active'),
    (v_kumasi_school_id, v_kumasi_main_campus_id, v_kumasi_year_id, v_kumasi_dept_stem_id, 'Y8B', 'Year 8 Beta', 'Year 8', 'Cambridge Lower Secondary', 30, 'active')
  ON CONFLICT (school_id, code) WHERE deleted_at IS NULL DO NOTHING;
END $$;
