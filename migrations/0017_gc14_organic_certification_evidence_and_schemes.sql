-- ============================================================================
-- Migration: 0017_gc14_organic_certification_evidence_and_schemes.sql
-- Work Unit: GC-14 (KrishiSetu Organic Certification, Farm Evidence &
--            Government Scheme Connectivity)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16 / Cloud SQL)
-- Purpose:
--   1. Additively extend in_app_notifications CHECK constraint with GC-14
--      certification, inspection, corrective-action, renewal, group & scheme events.
--   2. Additively extend marketplace_produce_listings with verified organic
--      claim label & certificate metadata (never allowing unverified certified claims).
--   3. Create 14 additive, UUIDv7, RLS-protected GC-14 tables reusing existing
--      GC-01..GC-07 farms, parcels, plots, crop cycles, activities, harvests & lots:
--        - certification_organisations (admin-verified directory, seeded with official portals only)
--        - certification_organisation_enquiries
--        - farmer_group_profiles
--        - farmer_group_memberships
--        - organic_certification_profiles
--        - certification_applications
--        - certification_application_status_history
--        - certification_farm_coverage
--        - organic_input_applications
--        - certification_documents (private authenticated vault backed by storage_object_blobs)
--        - certification_inspections
--        - certification_corrective_actions
--        - government_scheme_catalog (verified official Indian government schemes)
--        - farmer_scheme_applications
--   4. Create controlled SECURITY DEFINER helpers for cross-tenant group discovery,
--      directory/scheme administration, and verified certification authority actions.
--   5. Extend durable snapshot export & reconciliation whitelists for all 14 GC-14 tables.
-- ============================================================================

-- 1. ADDITIVELY EXTEND IN-APP NOTIFICATION TYPES FOR GC-14 EVENTS
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.in_app_notifications'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%notification_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.in_app_notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_type
  CHECK (notification_type IN (
    'NEW_ENQUIRY_RECEIVED',
    'FARMER_RESPONSE_RECEIVED',
    'ENQUIRY_DECLINED',
    'ENQUIRY_CANCELLED',
    'BUYER_MODERATION_NOTICE',
    'RFQ_CREATED',
    'RFQ_CANCELLED',
    'QUOTATION_RECEIVED',
    'QUOTATION_REVISED',
    'QUOTATION_COUNTEROFFER_RECEIVED',
    'QUOTATION_ACCEPTED',
    'QUOTATION_REJECTED',
    'QUOTATION_EXPIRED',
    'QUOTATION_WITHDRAWN',
    'ORDER_AWAITING_CONFIRMATION',
    'ORDER_CONFIRMED',
    'ORDER_REJECTED',
    'ORDER_STATUS_CHANGED',
    'ORDER_CANCELLATION_REQUESTED',
    'ORDER_CANCELLATION_DECIDED',
    'ORDER_DISPUTE_UPDATED',
    'PAYMENT_INITIATED',
    'PAYMENT_PENDING',
    'PAYMENT_SUCCESSFUL',
    'PAYMENT_FAILED',
    'PAYMENT_RECEIVED',
    'REFUND_INITIATED',
    'REFUND_COMPLETED',
    'REFUND_FAILED',
    'SETTLEMENT_APPROVED',
    'SETTLEMENT_PROCESSED',
    'SETTLEMENT_FAILED',
    'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED',
    'BANK_VERIFICATION_COMPLETED',
    'PAYOUT_INITIATED',
    'PAYOUT_SUCCESSFUL',
    'PAYOUT_FAILED',
    'SETTLEMENT_DISCREPANCY',
    'SHIPMENT_CREATED',
    'TRANSPORTER_ASSIGNED',
    'PICKUP_SCHEDULED',
    'PICKUP_CONFIRMED',
    'SHIPMENT_DISPATCHED',
    'SHIPMENT_DELAYED',
    'SHIPMENT_ARRIVED',
    'DELIVERY_AWAITING_CONFIRMATION',
    'DELIVERY_CONFIRMED',
    'PARTIAL_DELIVERY_RECORDED',
    'DELIVERY_FAILED',
    'DELIVERY_DISPUTE_UPDATED',
    'CERTIFICATION_DOC_MISSING',
    'CERTIFICATION_APPLICATION_SUBMITTED',
    'CERTIFICATION_INSPECTION_SCHEDULED',
    'CERTIFICATION_CORRECTIVE_ACTION_DUE',
    'CERTIFICATION_DECISION_UPDATED',
    'CERTIFICATION_EXPIRY_REMINDER',
    'CERTIFICATION_RENEWAL_REMINDER',
    'FARMER_GROUP_MEMBERSHIP_UPDATED',
    'GOVERNMENT_SCHEME_DEADLINE_ALERT'
  ));

-- 2. TABLE 1: CERTIFICATION ORGANISATIONS (SHARED VERIFIED DIRECTORY)
CREATE TABLE IF NOT EXISTS public.certification_organisations (
  id UUID PRIMARY KEY,
  organisation_code VARCHAR(48) NOT NULL UNIQUE,
  organisation_name VARCHAR(200) NOT NULL,
  organisation_type VARCHAR(40) NOT NULL
    CHECK (organisation_type IN (
      'PGS_REGIONAL_COUNCIL',
      'NPOP_CERTIFICATION_BODY',
      'FPO_FACILITATOR',
      'CERTIFICATION_SERVICE_PROVIDER',
      'STATE_AGRICULTURE_OFFICE',
      'STATUTORY_AUTHORITY_PORTAL'
    )),
  supported_schemes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  accreditation_reference VARCHAR(120) NULL,
  accreditation_status_note TEXT NOT NULL,
  states_served_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  districts_served_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  crops_supported_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  services_offered_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  official_website_url TEXT NULL CHECK (
    official_website_url IS NULL
    OR official_website_url ~* '^https://[a-z0-9.-]+(/.*)?$'
  ),
  contact_phone VARCHAR(32) NULL,
  contact_email VARCHAR(160) NULL,
  office_address TEXT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  source_attribution TEXT NOT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  verification_notes TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_orgs_type_status
  ON public.certification_organisations (organisation_type, verification_status, is_active);

-- 3. TABLE 2: FARMER GROUP / FPO PROFILES (DISCOVERABLE CLUSTERS)
CREATE TABLE IF NOT EXISTS public.farmer_group_profiles (
  id UUID PRIMARY KEY,
  group_code VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  group_name VARCHAR(200) NOT NULL,
  group_type VARCHAR(32) NOT NULL
    CHECK (group_type IN ('PGS_LOCAL_GROUP', 'FPO', 'ORGANIC_CLUSTER', 'COOPERATIVE')),
  owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  leader_user_id UUID NOT NULL,
  leader_display_name VARCHAR(160) NOT NULL,
  state_name VARCHAR(100) NOT NULL,
  district_name VARCHAR(100) NOT NULL,
  taluka_name VARCHAR(100) NULL,
  village_name VARCHAR(120) NULL,
  supported_schemes_json JSONB NOT NULL DEFAULT '["PGS_INDIA"]'::jsonb,
  crops_focus_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_member_count INTEGER NOT NULL DEFAULT 5 CHECK (target_member_count >= 1 AND target_member_count <= 10000),
  description TEXT NULL,
  external_registration_status VARCHAR(40) NOT NULL DEFAULT 'NOT_EXTERNALLY_VERIFIED'
    CHECK (external_registration_status IN (
      'NOT_EXTERNALLY_VERIFIED',
      'EXTERNAL_REGISTRATION_SUBMITTED',
      'EXTERNALLY_REGISTERED_VERIFIED'
    )),
  external_registration_number VARCHAR(120) NULL,
  external_authority_name VARCHAR(180) NULL,
  group_status VARCHAR(24) NOT NULL DEFAULT 'FORMING'
    CHECK (group_status IN ('FORMING', 'ACTIVE', 'SUSPENDED', 'CLOSED')),
  accepting_members BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_farmer_groups_geo_status
  ON public.farmer_group_profiles (state_name, district_name, group_status, accepting_members);
CREATE INDEX IF NOT EXISTS idx_farmer_groups_owner_tenant
  ON public.farmer_group_profiles (owner_tenant_id, created_at DESC);

-- 4. TABLE 3: FARMER GROUP MEMBERSHIPS
CREATE TABLE IF NOT EXISTS public.farmer_group_memberships (
  id UUID PRIMARY KEY,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  group_owner_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  member_user_id UUID NOT NULL,
  member_display_name VARCHAR(160) NOT NULL,
  member_phone_e164 VARCHAR(32) NULL,
  member_role VARCHAR(32) NOT NULL DEFAULT 'FARMER'
    CHECK (member_role IN ('FARMER', 'FARMER_GROUP_LEADER', 'FPO_ADMINISTRATOR', 'CERTIFICATION_COORDINATOR')),
  membership_status VARCHAR(24) NOT NULL DEFAULT 'REQUESTED'
    CHECK (membership_status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED', 'WITHDRAWN')),
  linked_farm_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_plot_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  member_certification_status VARCHAR(36) NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (member_certification_status IN (
      'NOT_STARTED',
      'ELIGIBILITY_REVIEW',
      'GROUP_FORMATION',
      'APPLICATION_DRAFT',
      'APPLICATION_SUBMITTED',
      'UNDER_REVIEW',
      'INSPECTION_PENDING',
      'INSPECTION_COMPLETED',
      'CORRECTIVE_ACTION_PENDING',
      'APPROVED',
      'CERTIFIED',
      'REJECTED',
      'SUSPENDED',
      'EXPIRED',
      'RENEWAL_PENDING'
    )),
  request_note TEXT NULL,
  decision_note TEXT NULL,
  decided_by_user_id UUID NULL,
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_farmer_group_member_tenant UNIQUE (farmer_group_id, member_tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_farmer_group_members_group
  ON public.farmer_group_memberships (farmer_group_id, membership_status);
CREATE INDEX IF NOT EXISTS idx_farmer_group_members_tenant
  ON public.farmer_group_memberships (member_tenant_id, membership_status);

-- 5. TABLE 4: ORGANIC CERTIFICATION PROFILES (CONVERSION HISTORY & FARM READINESS)
CREATE TABLE IF NOT EXISTS public.organic_certification_profiles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  selected_pathway VARCHAR(24) NOT NULL DEFAULT 'UNDECIDED'
    CHECK (selected_pathway IN ('UNDECIDED', 'PGS_INDIA', 'NPOP')),
  application_mode VARCHAR(24) NOT NULL DEFAULT 'INDIVIDUAL'
    CHECK (application_mode IN ('INDIVIDUAL', 'GROUP_FPO')),
  conversion_start_date DATE NULL,
  conversion_period_months INTEGER NOT NULL DEFAULT 36 CHECK (conversion_period_months >= 0 AND conversion_period_months <= 120),
  previous_land_use_declaration TEXT NULL,
  previous_chemical_input_usage TEXT NULL,
  historical_farming_practices TEXT NULL,
  previous_crop_history TEXT NULL,
  water_source_and_buffer_notes TEXT NULL,
  organic_practices_declared BOOLEAN NOT NULL DEFAULT FALSE,
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  voice_confirmed_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_organic_profile_tenant_farm UNIQUE (tenant_id, farm_id)
);

CREATE INDEX IF NOT EXISTS idx_organic_profiles_tenant
  ON public.organic_certification_profiles (tenant_id, updated_at DESC);

-- 6. TABLE 5: CERTIFICATION APPLICATIONS (15-STATE LIFECYCLE)
CREATE TABLE IF NOT EXISTS public.certification_applications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  application_reference VARCHAR(48) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  client_application_id VARCHAR(120) NOT NULL,
  certification_scheme VARCHAR(24) NOT NULL CHECK (certification_scheme IN ('PGS_INDIA', 'NPOP')),
  application_mode VARCHAR(24) NOT NULL CHECK (application_mode IN ('INDIVIDUAL', 'GROUP_FPO')),
  farmer_group_id UUID NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  organisation_id UUID NULL REFERENCES public.certification_organisations(id) ON DELETE RESTRICT,
  applicant_display_name VARCHAR(180) NOT NULL,
  application_status VARCHAR(36) NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (application_status IN (
      'NOT_STARTED',
      'ELIGIBILITY_REVIEW',
      'GROUP_FORMATION',
      'APPLICATION_DRAFT',
      'APPLICATION_SUBMITTED',
      'UNDER_REVIEW',
      'INSPECTION_PENDING',
      'INSPECTION_COMPLETED',
      'CORRECTIVE_ACTION_PENDING',
      'APPROVED',
      'CERTIFIED',
      'REJECTED',
      'SUSPENDED',
      'EXPIRED',
      'RENEWAL_PENDING'
    )),
  external_submission_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  external_submission_reference VARCHAR(140) NULL,
  external_portal_name VARCHAR(180) NULL,
  external_submitted_at TIMESTAMPTZ NULL,
  organic_system_plan_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  document_checklist_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status_notes TEXT NULL,
  certificate_number VARCHAR(120) NULL,
  certificate_scope_crops_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  certificate_issued_at DATE NULL,
  certificate_valid_from DATE NULL,
  certificate_valid_until DATE NULL,
  issuing_authority_name VARCHAR(200) NULL,
  certificate_verified_by_user_id UUID NULL,
  certificate_verified_by_role VARCHAR(36) NULL,
  certificate_verified_at TIMESTAMPTZ NULL,
  certificate_verification_notes TEXT NULL,
  suspension_or_revocation_reason TEXT NULL,
  renewal_reminder_sent_at TIMESTAMPTZ NULL,
  expiry_reminder_sent_at TIMESTAMPTZ NULL,
  created_by_user_id UUID NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_cert_app_tenant_client_id UNIQUE (tenant_id, client_application_id)
);

CREATE INDEX IF NOT EXISTS idx_cert_apps_tenant_status
  ON public.certification_applications (tenant_id, application_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cert_apps_group
  ON public.certification_applications (farmer_group_id, application_status);
CREATE INDEX IF NOT EXISTS idx_cert_apps_validity
  ON public.certification_applications (application_status, certificate_valid_until);

-- 7. TABLE 6: CERTIFICATION APPLICATION STATUS HISTORY (IMMUTABLE AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS public.certification_application_status_history (
  id UUID PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  from_status VARCHAR(36) NULL,
  to_status VARCHAR(36) NOT NULL,
  actor_user_id UUID NOT NULL,
  actor_role VARCHAR(36) NOT NULL,
  actor_display_name VARCHAR(160) NOT NULL,
  reason_note TEXT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_app_history_app
  ON public.certification_application_status_history (application_id, created_at ASC);

-- 8. TABLE 7: CERTIFICATION FARM / PARCEL / PLOT / CROP COVERAGE (REUSES GC-01..GC-03)
CREATE TABLE IF NOT EXISTS public.certification_farm_coverage (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  certification_application_id UUID NOT NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  land_parcel_id UUID NULL REFERENCES public.land_parcels(id) ON DELETE RESTRICT,
  plot_id UUID NULL REFERENCES public.plots(id) ON DELETE RESTRICT,
  crop_cycle_id UUID NULL REFERENCES public.crop_cycles(id) ON DELETE RESTRICT,
  covered_crop_name VARCHAR(120) NOT NULL,
  covered_area_hectares NUMERIC(10, 4) NOT NULL CHECK (covered_area_hectares > 0),
  conversion_stage VARCHAR(32) NOT NULL DEFAULT 'YEAR_1_CONVERSION'
    CHECK (conversion_stage IN (
      'CONVENTIONAL',
      'YEAR_1_CONVERSION',
      'YEAR_2_CONVERSION',
      'YEAR_3_CONVERSION',
      'ORGANIC_READY',
      'CERTIFIED_ORGANIC'
    )),
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_coverage_app
  ON public.certification_farm_coverage (certification_application_id, farm_id);
CREATE INDEX IF NOT EXISTS idx_cert_coverage_tenant_farm
  ON public.certification_farm_coverage (tenant_id, farm_id, land_parcel_id);

-- 9. TABLE 8: CERTIFICATION DOCUMENTS (PRIVATE AUTHENTICATED VAULT)
CREATE TABLE IF NOT EXISTS public.certification_documents (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  certification_application_id UUID NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  farmer_group_id UUID NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  document_category VARCHAR(40) NOT NULL
    CHECK (document_category IN (
      'LAND_RECORD',
      'FARMER_IDENTITY_CONSENTED',
      'ORGANIC_SYSTEM_PLAN',
      'INPUT_PURCHASE_BILL',
      'INSPECTION_REPORT',
      'CORRECTIVE_ACTION_EVIDENCE',
      'APPLICATION_RECEIPT',
      'ORGANIC_CERTIFICATE',
      'RENEWAL_DOCUMENT',
      'OTHER'
    )),
  document_title VARCHAR(200) NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  previous_document_id UUID NULL REFERENCES public.certification_documents(id) ON DELETE RESTRICT,
  is_latest_version BOOLEAN NOT NULL DEFAULT TRUE,
  storage_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  storage_object_key TEXT NOT NULL,
  scoped_object_key TEXT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  sha256_checksum VARCHAR(64) NOT NULL,
  document_expiry_date DATE NULL,
  is_sensitive_identity BOOLEAN NOT NULL DEFAULT FALSE,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  consent_recorded_at TIMESTAMPTZ NULL,
  notes TEXT NULL,
  uploaded_by_user_id UUID NOT NULL,
  uploaded_by_display_name VARCHAR(160) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_docs_tenant_app
  ON public.certification_documents (tenant_id, certification_application_id, document_category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cert_docs_expiry
  ON public.certification_documents (tenant_id, document_expiry_date)
  WHERE document_expiry_date IS NOT NULL AND is_latest_version = TRUE;

-- 10. TABLE 9: ORGANIC AGRICULTURAL INPUT APPLICATIONS REGISTER
CREATE TABLE IF NOT EXISTS public.organic_input_applications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NOT NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  land_parcel_id UUID NULL REFERENCES public.land_parcels(id) ON DELETE RESTRICT,
  plot_id UUID NULL REFERENCES public.plots(id) ON DELETE RESTRICT,
  crop_cycle_id UUID NULL REFERENCES public.crop_cycles(id) ON DELETE RESTRICT,
  client_input_id VARCHAR(120) NOT NULL,
  input_category VARCHAR(36) NOT NULL
    CHECK (input_category IN (
      'SEED',
      'MANURE_COMPOST',
      'BIOFERTILISER',
      'FERTILISER',
      'PEST_DISEASE_MANAGEMENT',
      'SOIL_AMENDMENT',
      'OTHER'
    )),
  product_name VARCHAR(200) NOT NULL,
  manufacturer_name VARCHAR(180) NULL,
  batch_number VARCHAR(100) NULL,
  application_date DATE NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(32) NOT NULL CHECK (unit IN ('KG', 'GRAM', 'LITRE', 'MILLILITRE', 'QUINTAL', 'TONNE', 'BAG', 'PACKET', 'UNIT', 'OTHER')),
  application_method VARCHAR(120) NOT NULL,
  is_organic_compliant_declared BOOLEAN NOT NULL DEFAULT TRUE,
  receipt_document_id UUID NULL REFERENCES public.certification_documents(id) ON DELETE RESTRICT,
  notes TEXT NULL,
  voice_assisted_entry BOOLEAN NOT NULL DEFAULT FALSE,
  voice_confirmed_by_farmer BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_organic_input_tenant_client_id UNIQUE (tenant_id, client_input_id)
);

CREATE INDEX IF NOT EXISTS idx_organic_inputs_tenant_farm_date
  ON public.organic_input_applications (tenant_id, farm_id, application_date DESC);

-- 11. TABLE 10: CERTIFICATION ORGANISATION ENQUIRIES & REFERRALS
CREATE TABLE IF NOT EXISTS public.certification_organisation_enquiries (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  organisation_id UUID NOT NULL REFERENCES public.certification_organisations(id) ON DELETE RESTRICT,
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  certification_application_id UUID NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  referral_reference VARCHAR(48) NOT NULL UNIQUE,
  farmer_user_id UUID NOT NULL,
  farmer_display_name VARCHAR(160) NOT NULL,
  farmer_phone_e164 VARCHAR(32) NULL,
  preferred_scheme VARCHAR(24) NOT NULL CHECK (preferred_scheme IN ('PGS_INDIA', 'NPOP', 'UNDECIDED')),
  enquiry_message TEXT NOT NULL,
  enquiry_status VARCHAR(24) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (enquiry_status IN ('SUBMITTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'CLOSED')),
  response_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_org_enquiries_tenant
  ON public.certification_organisation_enquiries (tenant_id, created_at DESC);

-- 12. TABLE 11: CERTIFICATION INSPECTIONS (PGS PEER & NPOP EXTERNAL)
CREATE TABLE IF NOT EXISTS public.certification_inspections (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  certification_application_id UUID NOT NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  farmer_group_id UUID NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  inspection_type VARCHAR(36) NOT NULL
    CHECK (inspection_type IN (
      'PGS_PEER_INSPECTION',
      'NPOP_EXTERNAL_INSPECTION',
      'PRE_INSPECTION_SELF_AUDIT',
      'SURVEILLANCE_INSPECTION'
    )),
  scheduled_date DATE NOT NULL,
  completed_at TIMESTAMPTZ NULL,
  inspector_name VARCHAR(160) NOT NULL,
  inspector_organisation VARCHAR(200) NULL,
  inspector_role VARCHAR(100) NULL,
  inspection_status VARCHAR(24) NOT NULL DEFAULT 'SCHEDULED'
    CHECK (inspection_status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  findings_summary TEXT NULL,
  non_conformities_count INTEGER NOT NULL DEFAULT 0 CHECK (non_conformities_count >= 0),
  report_document_id UUID NULL REFERENCES public.certification_documents(id) ON DELETE RESTRICT,
  recorded_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_inspections_app
  ON public.certification_inspections (certification_application_id, scheduled_date DESC);

-- 13. TABLE 12: CERTIFICATION CORRECTIVE ACTIONS
CREATE TABLE IF NOT EXISTS public.certification_corrective_actions (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  certification_application_id UUID NOT NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  inspection_id UUID NULL REFERENCES public.certification_inspections(id) ON DELETE RESTRICT,
  action_title VARCHAR(200) NOT NULL,
  non_conformity_details TEXT NOT NULL,
  due_date DATE NOT NULL,
  action_status VARCHAR(24) NOT NULL DEFAULT 'OPEN'
    CHECK (action_status IN ('OPEN', 'EVIDENCE_SUBMITTED', 'VERIFIED_CLOSED', 'OVERDUE')),
  farmer_response TEXT NULL,
  evidence_document_id UUID NULL REFERENCES public.certification_documents(id) ON DELETE RESTRICT,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  verification_notes TEXT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_cert_corrective_app
  ON public.certification_corrective_actions (certification_application_id, action_status, due_date ASC);

-- 14. TABLE 13: GOVERNMENT SCHEME CATALOG (VERIFIED OFFICIAL SCHEMES ONLY)
CREATE TABLE IF NOT EXISTS public.government_scheme_catalog (
  id UUID PRIMARY KEY,
  scheme_code VARCHAR(48) NOT NULL UNIQUE,
  scheme_name VARCHAR(220) NOT NULL,
  scheme_name_hi VARCHAR(260) NULL,
  scheme_name_mr VARCHAR(260) NULL,
  issuing_authority VARCHAR(220) NOT NULL,
  geography_scope VARCHAR(32) NOT NULL
    CHECK (geography_scope IN ('CENTRAL_ALL_INDIA', 'STATE_SPECIFIC', 'REGIONAL_NORTH_EAST')),
  states_applicable_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  supported_certification_schemes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  eligibility_summary TEXT NOT NULL,
  eligibility_summary_hi TEXT NULL,
  eligibility_summary_mr TEXT NULL,
  benefits_overview TEXT NOT NULL,
  benefits_overview_hi TEXT NULL,
  benefits_overview_mr TEXT NULL,
  required_documents_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  application_period_note TEXT NOT NULL,
  official_portal_url TEXT NOT NULL CHECK (official_portal_url ~* '^https://[a-z0-9.-]+(/.*)?$'),
  verification_status VARCHAR(32) NOT NULL DEFAULT 'VERIFIED'
    CHECK (verification_status IN ('VERIFIED', 'PENDING_VERIFICATION', 'ARCHIVED')),
  verified_source_attribution TEXT NOT NULL,
  last_verified_date DATE NOT NULL,
  disclaimer_text TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- 15. TABLE 14: FARMER SCHEME APPLICATIONS / SAVED SCHEMES
CREATE TABLE IF NOT EXISTS public.farmer_scheme_applications (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  scheme_id UUID NOT NULL REFERENCES public.government_scheme_catalog(id) ON DELETE RESTRICT,
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'SAVED'
    CHECK (status IN ('SAVED', 'ASSISTANCE_REQUESTED', 'PREPARING_DOCS', 'EXTERNAL_APPLIED', 'CLOSED')),
  assistance_request_notes TEXT NULL,
  external_application_reference VARCHAR(140) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_farmer_scheme_tenant_scheme UNIQUE (tenant_id, scheme_id)
);

CREATE INDEX IF NOT EXISTS idx_farmer_scheme_apps_tenant
  ON public.farmer_scheme_applications (tenant_id, status, updated_at DESC);

-- 16. ADDITIVELY EXTEND MARKETPLACE PRODUCE LISTINGS WITH VERIFIED ORGANIC CLAIMS (GC-07 INTEGRATION)
ALTER TABLE public.marketplace_produce_listings
  ADD COLUMN IF NOT EXISTS organic_claim_label VARCHAR(40) NOT NULL DEFAULT 'CONVENTIONAL',
  ADD COLUMN IF NOT EXISTS certification_application_id UUID NULL REFERENCES public.certification_applications(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS verified_certificate_number VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS verified_certification_scheme VARCHAR(32) NULL,
  ADD COLUMN IF NOT EXISTS verified_certification_authority VARCHAR(200) NULL,
  ADD COLUMN IF NOT EXISTS verified_certificate_valid_until DATE NULL,
  ADD COLUMN IF NOT EXISTS organic_claim_note TEXT NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_produce_listings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%organic_claim_label%'
  LOOP
    EXECUTE format('ALTER TABLE public.marketplace_produce_listings DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.marketplace_produce_listings
  ADD CONSTRAINT chk_marketplace_listings_organic_claim_label
  CHECK (organic_claim_label IN (
    'CONVENTIONAL',
    'ORGANIC_PRACTICES_DECLARED',
    'IN_CONVERSION',
    'PGS_CERTIFIED',
    'NPOP_CERTIFIED'
  ));

CREATE INDEX IF NOT EXISTS idx_marketplace_listings_organic_claim
  ON public.marketplace_produce_listings (organic_claim_label, certification_application_id)
  WHERE deleted_at IS NULL;

-- 17. STRICT MULTI-TENANT RLS ON ALL 14 ADDITIVE GC-14 TABLES (NO FORCE ROW LEVEL SECURITY)
ALTER TABLE public.certification_organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_organisation_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_group_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_group_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organic_certification_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_application_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_farm_coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organic_input_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certification_corrective_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_scheme_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_scheme_applications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.certification_organisations NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_organisation_enquiries NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_group_profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_group_memberships NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organic_certification_profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_applications NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_application_status_history NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_farm_coverage NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.organic_input_applications NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_documents NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_inspections NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.certification_corrective_actions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.government_scheme_catalog NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_scheme_applications NO FORCE ROW LEVEL SECURITY;

-- Shared verified read-only directory policies (writes go through verified admin SECURITY DEFINER routines)
DROP POLICY IF EXISTS rls_cert_orgs_read_verified ON public.certification_organisations;
CREATE POLICY rls_cert_orgs_read_verified
  ON public.certification_organisations
  FOR SELECT
  USING (verification_status = 'VERIFIED' AND is_active = TRUE);

DROP POLICY IF EXISTS rls_gov_schemes_read_verified ON public.government_scheme_catalog;
CREATE POLICY rls_gov_schemes_read_verified
  ON public.government_scheme_catalog
  FOR SELECT
  USING (verification_status = 'VERIFIED' AND is_active = TRUE);

-- Farmer group profiles: owner can manage; any authenticated tenant can discover active/forming groups
DROP POLICY IF EXISTS rls_farmer_groups_select ON public.farmer_group_profiles;
CREATE POLICY rls_farmer_groups_select
  ON public.farmer_group_profiles
  FOR SELECT
  USING (
    owner_tenant_id = public.app_current_tenant_id()
    OR group_status IN ('FORMING', 'ACTIVE')
  );

DROP POLICY IF EXISTS rls_farmer_groups_write ON public.farmer_group_profiles;
CREATE POLICY rls_farmer_groups_write
  ON public.farmer_group_profiles
  FOR ALL
  USING (owner_tenant_id = public.app_current_tenant_id())
  WITH CHECK (owner_tenant_id = public.app_current_tenant_id());

-- Farmer group memberships: visible to member tenant OR group owner tenant
DROP POLICY IF EXISTS rls_farmer_group_memberships_isolation ON public.farmer_group_memberships;
CREATE POLICY rls_farmer_group_memberships_isolation
  ON public.farmer_group_memberships
  FOR ALL
  USING (
    member_tenant_id = public.app_current_tenant_id()
    OR group_owner_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    member_tenant_id = public.app_current_tenant_id()
    OR group_owner_tenant_id = public.app_current_tenant_id()
  );

-- Tenant-strict policies for all farm/farmer certification, evidence, inputs, documents, inspections & schemes
DROP POLICY IF EXISTS rls_cert_org_enquiries_isolation ON public.certification_organisation_enquiries;
CREATE POLICY rls_cert_org_enquiries_isolation
  ON public.certification_organisation_enquiries
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_organic_profiles_isolation ON public.organic_certification_profiles;
CREATE POLICY rls_organic_profiles_isolation
  ON public.organic_certification_profiles
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_apps_isolation ON public.certification_applications;
CREATE POLICY rls_cert_apps_isolation
  ON public.certification_applications
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_app_history_isolation ON public.certification_application_status_history;
CREATE POLICY rls_cert_app_history_isolation
  ON public.certification_application_status_history
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_coverage_isolation ON public.certification_farm_coverage;
CREATE POLICY rls_cert_coverage_isolation
  ON public.certification_farm_coverage
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_organic_inputs_isolation ON public.organic_input_applications;
CREATE POLICY rls_organic_inputs_isolation
  ON public.organic_input_applications
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_docs_isolation ON public.certification_documents;
CREATE POLICY rls_cert_docs_isolation
  ON public.certification_documents
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_inspections_isolation ON public.certification_inspections;
CREATE POLICY rls_cert_inspections_isolation
  ON public.certification_inspections
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_cert_corrective_isolation ON public.certification_corrective_actions;
CREATE POLICY rls_cert_corrective_isolation
  ON public.certification_corrective_actions
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

DROP POLICY IF EXISTS rls_farmer_scheme_apps_isolation ON public.farmer_scheme_applications;
CREATE POLICY rls_farmer_scheme_apps_isolation
  ON public.farmer_scheme_applications
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- Grants for argon_app_user (NO DELETE on audit/document/application ledgers to preserve evidence integrity)
GRANT SELECT ON
  public.certification_organisations,
  public.government_scheme_catalog
TO argon_app_user;

GRANT SELECT, INSERT, UPDATE ON
  public.certification_organisation_enquiries,
  public.farmer_group_profiles,
  public.farmer_group_memberships,
  public.organic_certification_profiles,
  public.certification_applications,
  public.certification_application_status_history,
  public.certification_farm_coverage,
  public.organic_input_applications,
  public.certification_documents,
  public.certification_inspections,
  public.certification_corrective_actions,
  public.farmer_scheme_applications
TO argon_app_user;

GRANT DELETE ON
  public.certification_farm_coverage
TO argon_app_user;

-- 18. CONTROLLED SECURITY DEFINER ROUTINES FOR VERIFIED ADMIN / COORDINATOR GOVERNANCE
CREATE OR REPLACE FUNCTION public.app_gc14_admin_list_organisations()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(o) ORDER BY o.verification_status ASC, o.organisation_name ASC), '[]'::jsonb)
  FROM public.certification_organisations o;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_list_organisations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_list_organisations() TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_upsert_organisation(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.certification_organisations;
BEGIN
  INSERT INTO public.certification_organisations
  SELECT * FROM jsonb_populate_record(NULL::public.certification_organisations, p_row_json)
  ON CONFLICT (id) DO UPDATE SET
    organisation_name = EXCLUDED.organisation_name,
    organisation_type = EXCLUDED.organisation_type,
    supported_schemes_json = EXCLUDED.supported_schemes_json,
    accreditation_reference = EXCLUDED.accreditation_reference,
    accreditation_status_note = EXCLUDED.accreditation_status_note,
    states_served_json = EXCLUDED.states_served_json,
    districts_served_json = EXCLUDED.districts_served_json,
    crops_supported_json = EXCLUDED.crops_supported_json,
    services_offered_json = EXCLUDED.services_offered_json,
    official_website_url = EXCLUDED.official_website_url,
    contact_phone = EXCLUDED.contact_phone,
    contact_email = EXCLUDED.contact_email,
    office_address = EXCLUDED.office_address,
    verification_status = EXCLUDED.verification_status,
    source_attribution = EXCLUDED.source_attribution,
    verified_by_user_id = EXCLUDED.verified_by_user_id,
    verified_at = EXCLUDED.verified_at,
    verification_notes = EXCLUDED.verification_notes,
    is_active = EXCLUDED.is_active,
    updated_at = clock_timestamp()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_upsert_organisation(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_upsert_organisation(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_list_applications(
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  FROM (
    SELECT * FROM public.certification_applications
    WHERE (p_status IS NULL OR p_status = 'ALL' OR application_status = p_status)
    ORDER BY updated_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500)
  ) t;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_list_applications(VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_list_applications(VARCHAR, INTEGER) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_get_application(
  p_application_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT to_jsonb(a)
  FROM public.certification_applications a
  WHERE a.id = p_application_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_get_application(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_get_application(UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_update_application(
  p_application_id UUID,
  p_new_status VARCHAR,
  p_status_notes TEXT,
  p_certificate_number VARCHAR,
  p_certificate_scope_crops_json JSONB,
  p_certificate_issued_at DATE,
  p_certificate_valid_from DATE,
  p_certificate_valid_until DATE,
  p_issuing_authority_name VARCHAR,
  p_verified_by_user_id UUID,
  p_verified_by_role VARCHAR,
  p_verification_notes TEXT,
  p_suspension_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.certification_applications;
BEGIN
  UPDATE public.certification_applications
  SET application_status = p_new_status,
      status_notes = COALESCE(p_status_notes, status_notes),
      certificate_number = COALESCE(p_certificate_number, certificate_number),
      certificate_scope_crops_json = COALESCE(p_certificate_scope_crops_json, certificate_scope_crops_json),
      certificate_issued_at = COALESCE(p_certificate_issued_at, certificate_issued_at),
      certificate_valid_from = COALESCE(p_certificate_valid_from, certificate_valid_from),
      certificate_valid_until = COALESCE(p_certificate_valid_until, certificate_valid_until),
      issuing_authority_name = COALESCE(p_issuing_authority_name, issuing_authority_name),
      certificate_verified_by_user_id = CASE WHEN p_new_status IN ('APPROVED', 'CERTIFIED') THEN p_verified_by_user_id ELSE certificate_verified_by_user_id END,
      certificate_verified_by_role = CASE WHEN p_new_status IN ('APPROVED', 'CERTIFIED') THEN p_verified_by_role ELSE certificate_verified_by_role END,
      certificate_verified_at = CASE WHEN p_new_status IN ('APPROVED', 'CERTIFIED') THEN clock_timestamp() ELSE certificate_verified_at END,
      certificate_verification_notes = COALESCE(p_verification_notes, certificate_verification_notes),
      suspension_or_revocation_reason = CASE WHEN p_new_status IN ('SUSPENDED', 'REJECTED', 'EXPIRED') THEN COALESCE(p_suspension_reason, suspension_or_revocation_reason) ELSE suspension_or_revocation_reason END,
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_application_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- If certificate is suspended, expired, or rejected, automatically revoke active certified claims on open listings
  -- while preserving historical order records completely intact.
  IF p_new_status IN ('SUSPENDED', 'EXPIRED', 'REJECTED') THEN
    UPDATE public.marketplace_produce_listings
    SET organic_claim_label = 'ORGANIC_PRACTICES_DECLARED',
        quality_declaration_type = 'FARMER_SELF_DECLARED',
        organic_claim_note = format(
          'Certified claim automatically suspended because linked certificate status changed to %s.',
          p_new_status
        ),
        updated_at = clock_timestamp()
    WHERE certification_application_id = p_application_id
      AND organic_claim_label IN ('PGS_CERTIFIED', 'NPOP_CERTIFIED')
      AND listing_status IN ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'PAUSED');
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_update_application(
  UUID, VARCHAR, TEXT, VARCHAR, JSONB, DATE, DATE, DATE, VARCHAR, UUID, VARCHAR, TEXT, TEXT
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_update_application(
  UUID, VARCHAR, TEXT, VARCHAR, JSONB, DATE, DATE, DATE, VARCHAR, UUID, VARCHAR, TEXT, TEXT
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_insert_status_history(
  p_id UUID,
  p_application_id UUID,
  p_tenant_id UUID,
  p_from_status VARCHAR,
  p_to_status VARCHAR,
  p_actor_user_id UUID,
  p_actor_role VARCHAR,
  p_actor_display_name VARCHAR,
  p_reason_note TEXT,
  p_metadata_json JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.certification_application_status_history (
    id, application_id, tenant_id, from_status, to_status,
    actor_user_id, actor_role, actor_display_name, reason_note, metadata_json
  ) VALUES (
    p_id, p_application_id, p_tenant_id, p_from_status, p_to_status,
    p_actor_user_id, p_actor_role, p_actor_display_name, p_reason_note,
    COALESCE(p_metadata_json, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_insert_status_history(
  UUID, UUID, UUID, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, TEXT, JSONB
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_insert_status_history(
  UUID, UUID, UUID, VARCHAR, VARCHAR, UUID, VARCHAR, VARCHAR, TEXT, JSONB
) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_get_listing_organic_claims(
  p_listing_ids UUID[]
)
RETURNS TABLE (
  listing_id UUID,
  organic_claim_label VARCHAR,
  certification_application_id UUID,
  verified_certificate_number VARCHAR,
  verified_certification_scheme VARCHAR,
  verified_certification_authority VARCHAR,
  verified_certificate_valid_until DATE,
  organic_claim_note TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    l.id AS listing_id,
    CASE
      WHEN l.organic_claim_label IN ('PGS_CERTIFIED', 'NPOP_CERTIFIED')
        AND (
          l.verified_certificate_valid_until IS NULL
          OR l.verified_certificate_valid_until < CURRENT_DATE
          OR EXISTS (
            SELECT 1 FROM public.certification_applications ca
            WHERE ca.id = l.certification_application_id
              AND ca.application_status NOT IN ('CERTIFIED', 'RENEWAL_PENDING')
          )
        )
      THEN 'ORGANIC_PRACTICES_DECLARED'::VARCHAR
      ELSE l.organic_claim_label
    END AS organic_claim_label,
    l.certification_application_id,
    l.verified_certificate_number,
    l.verified_certification_scheme,
    l.verified_certification_authority,
    l.verified_certificate_valid_until,
    l.organic_claim_note
  FROM public.marketplace_produce_listings l
  WHERE l.id = ANY(p_listing_ids)
    AND l.deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_get_listing_organic_claims(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_get_listing_organic_claims(UUID[]) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_upsert_scheme(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.government_scheme_catalog;
BEGIN
  INSERT INTO public.government_scheme_catalog
  SELECT * FROM jsonb_populate_record(NULL::public.government_scheme_catalog, p_row_json)
  ON CONFLICT (id) DO UPDATE SET
    scheme_name = EXCLUDED.scheme_name,
    scheme_name_hi = EXCLUDED.scheme_name_hi,
    scheme_name_mr = EXCLUDED.scheme_name_mr,
    issuing_authority = EXCLUDED.issuing_authority,
    geography_scope = EXCLUDED.geography_scope,
    states_applicable_json = EXCLUDED.states_applicable_json,
    supported_certification_schemes_json = EXCLUDED.supported_certification_schemes_json,
    eligibility_summary = EXCLUDED.eligibility_summary,
    eligibility_summary_hi = EXCLUDED.eligibility_summary_hi,
    eligibility_summary_mr = EXCLUDED.eligibility_summary_mr,
    benefits_overview = EXCLUDED.benefits_overview,
    benefits_overview_hi = EXCLUDED.benefits_overview_hi,
    benefits_overview_mr = EXCLUDED.benefits_overview_mr,
    required_documents_json = EXCLUDED.required_documents_json,
    application_period_note = EXCLUDED.application_period_note,
    official_portal_url = EXCLUDED.official_portal_url,
    verification_status = EXCLUDED.verification_status,
    verified_source_attribution = EXCLUDED.verified_source_attribution,
    last_verified_date = EXCLUDED.last_verified_date,
    disclaimer_text = EXCLUDED.disclaimer_text,
    is_active = EXCLUDED.is_active,
    updated_at = clock_timestamp()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_upsert_scheme(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_upsert_scheme(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc14_admin_update_corrective_action(
  p_action_id UUID,
  p_action_status VARCHAR,
  p_verified_by_user_id UUID,
  p_verification_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.certification_corrective_actions;
BEGIN
  UPDATE public.certification_corrective_actions
  SET action_status = COALESCE(p_action_status, action_status),
      verified_by_user_id = CASE WHEN p_action_status = 'VERIFIED_CLOSED' THEN p_verified_by_user_id ELSE verified_by_user_id END,
      verified_at = CASE WHEN p_action_status = 'VERIFIED_CLOSED' THEN clock_timestamp() ELSE verified_at END,
      verification_notes = COALESCE(p_verification_notes, verification_notes),
      updated_at = clock_timestamp()
  WHERE id = p_action_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc14_admin_update_corrective_action(UUID, VARCHAR, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc14_admin_update_corrective_action(UUID, VARCHAR, UUID, TEXT) TO argon_app_user;

-- 19. IDEMPOTENT SEED OF VERIFIED OFFICIAL STATUTORY PORTALS & SCHEMES (ZERO FABRICATED DATA)
INSERT INTO public.certification_organisations (
  id, organisation_code, organisation_name, organisation_type,
  supported_schemes_json, accreditation_reference, accreditation_status_note,
  states_served_json, districts_served_json, crops_supported_json, services_offered_json,
  official_website_url, contact_phone, contact_email, office_address,
  verification_status, source_attribution, verified_at, verification_notes, is_active
) VALUES
(
  '01950000-0014-7000-8000-000000000001'::UUID,
  'ORG-NCONF-PGS-INDIA',
  'National Centre for Organic and Natural Farming (NCONF) — PGS-India Portal',
  'STATUTORY_AUTHORITY_PORTAL',
  '["PGS_INDIA"]'::jsonb,
  NULL,
  'Official Government of India statutory portal for PGS-India. Verify active Regional Councils and local group registration directly on the official portal.',
  '["ALL_INDIA"]'::jsonb,
  '[]'::jsonb,
  '["All Food Crops","Horticulture","Spices","Pulses","Oilseeds"]'::jsonb,
  '["PGS-India Official Guidelines","Regional Council Directory","Local Group Registration Portal","PGS Certificate Verification"]'::jsonb,
  'https://pgsindia-ncof.gov.in',
  NULL,
  NULL,
  'Ministry of Agriculture & Farmers Welfare, Government of India',
  'VERIFIED',
  'Official Government of India Portal (pgsindia-ncof.gov.in)',
  clock_timestamp(),
  'Official statutory portal verified; no third-party branch phone numbers fabricated.',
  TRUE
),
(
  '01950000-0014-7000-8000-000000000002'::UUID,
  'ORG-APEDA-NPOP',
  'APEDA — National Programme for Organic Production (NPOP)',
  'STATUTORY_AUTHORITY_PORTAL',
  '["NPOP"]'::jsonb,
  NULL,
  'Official Government of India authority administering NPOP accreditation. Verify the live list of APEDA-accredited Certification Bodies (CBs) and TraceNet directly on apeda.gov.in.',
  '["ALL_INDIA"]'::jsonb,
  '[]'::jsonb,
  '["All Agricultural Produce","Spices","Tea & Coffee","Cotton","Fruits & Vegetables","Grains"]'::jsonb,
  '["NPOP Standards & Accreditation","Accredited Certification Bodies Directory","TraceNet Export Traceability"]'::jsonb,
  'https://apeda.gov.in',
  NULL,
  NULL,
  'Agricultural and Processed Food Products Export Development Authority, Ministry of Commerce & Industry, Government of India',
  'VERIFIED',
  'Official Government of India Portal (apeda.gov.in)',
  clock_timestamp(),
  'Official statutory authority portal verified; check live accredited CB list on apeda.gov.in.',
  TRUE
),
(
  '01950000-0014-7000-8000-000000000003'::UUID,
  'ORG-MH-KRISHI-ORGANIC',
  'Department of Agriculture, Government of Maharashtra — Organic Farming Portal',
  'STATE_AGRICULTURE_OFFICE',
  '["PGS_INDIA","NPOP"]'::jsonb,
  NULL,
  'Official Maharashtra State Agriculture Department portal for Dr. Panjabrao Deshmukh Jaivik Sheti Mission and district agriculture office guidance.',
  '["Maharashtra"]'::jsonb,
  '["Pune","Nashik","Nagpur","Satara","Sangli","Kolhapur","Aurangabad","Amravati","Akola","Buldhana","Washim","Yavatmal","Wardha"]'::jsonb,
  '["Grapes","Onion","Pomegranate","Soybean","Turmeric","Cotton","Millets","Vegetables","Pulses"]'::jsonb,
  '["State Organic Mission Guidance","Farmer Cluster Facilitation","District Agriculture Office Referral"]'::jsonb,
  'https://krishi.maharashtra.gov.in',
  NULL,
  NULL,
  'Commissioner of Agriculture, Maharashtra State',
  'VERIFIED',
  'Official Government of Maharashtra Portal (krishi.maharashtra.gov.in)',
  clock_timestamp(),
  'Official Maharashtra State Agriculture portal verified.',
  TRUE
),
(
  '01950000-0014-7000-8000-000000000004'::UUID,
  'ORG-JAIVIK-KHETI',
  'Jaivik Kheti — National Organic Farming Portal (DA&FW)',
  'STATUTORY_AUTHORITY_PORTAL',
  '["PGS_INDIA"]'::jsonb,
  NULL,
  'Official organic farmer & buyer discovery portal supported by the Department of Agriculture & Farmers Welfare, Government of India.',
  '["ALL_INDIA"]'::jsonb,
  '[]'::jsonb,
  '["Grains","Pulses","Spices","Fruits","Vegetables","Oilseeds"]'::jsonb,
  '["PGS Farmer Registration Information","Organic Knowledge Resources","State Nodal Contacts"]'::jsonb,
  'https://jaivikkheti.in',
  NULL,
  NULL,
  'Department of Agriculture & Farmers Welfare, Government of India',
  'VERIFIED',
  'Official Government of India Initiative (jaivikkheti.in)',
  clock_timestamp(),
  'Official Government of India portal verified.',
  TRUE
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.government_scheme_catalog (
  id, scheme_code, scheme_name, scheme_name_hi, scheme_name_mr,
  issuing_authority, geography_scope, states_applicable_json, supported_certification_schemes_json,
  eligibility_summary, eligibility_summary_hi, eligibility_summary_mr,
  benefits_overview, benefits_overview_hi, benefits_overview_mr,
  required_documents_json, application_period_note, official_portal_url,
  verification_status, verified_source_attribution, last_verified_date, disclaimer_text, is_active
) VALUES
(
  '01950000-0014-7100-8000-000000000001'::UUID,
  'SCHEME-PKVY',
  'Paramparagat Krishi Vikas Yojana (PKVY)',
  'परम्परागत कृषि विकास योजना (PKVY)',
  'परंपरागत कृषी विकास योजना (PKVY)',
  'Department of Agriculture & Farmers Welfare, Ministry of Agriculture & Farmers Welfare, Government of India',
  'CENTRAL_ALL_INDIA',
  '["ALL_INDIA"]'::jsonb,
  '["PGS_INDIA"]'::jsonb,
  'Farmers organised in clusters (typically 20 ha or per current state guidelines) adopting organic farming under PGS-India through State Agriculture Departments or Regional Councils.',
  'राज्य कृषि विभाग या क्षेत्रीय परिषदों के माध्यम से PGS-India के अंतर्गत समूह (क्लस्टर) में जैविक खेती अपनाने वाले किसान।',
  'राज्य कृषी विभाग किंवा प्रादेशिक परिषदांमार्फत PGS-India अंतर्गत गटात (क्लस्टर) सेंद्रिय शेती करणाऱ्या शेतकऱ्यांसाठी.',
  'Cluster-based support for organic conversion, PGS-India certification facilitation, organic inputs, training, and residue/quality capacity building as per active government guidelines.',
  'सरकारी दिशानिर्देशों के अनुसार जैविक रूपांतरण, PGS-India प्रमाणन सुविधा, जैविक आदान और प्रशिक्षण हेतु क्लस्टर आधारित सहायता।',
  'शासन मार्गदर्शक सूचनांनुसार सेंद्रिय रूपांतरण, PGS-India प्रमाणन सहाय्य, सेंद्रिय निविष्ठा व प्रशिक्षणासाठी गट-आधारित मदत.',
  '["Land holding record (7/12, Khatauni, or state land record)","Farmer group / cluster membership consent","Bank account details for official DBT portal (submitted only on government portal)","Farm organic conversion records"]'::jsonb,
  'Applications are opened via State Agriculture Departments and PGS-India Regional Councils. Verify current state schedule on the official portal.',
  'https://pgsindia-ncof.gov.in',
  'VERIFIED',
  'Official Government of India PGS-India / DA&FW Portal (pgsindia-ncof.gov.in)',
  CURRENT_DATE,
  'KrishiSetu provides discovery and document preparation support only. Eligibility, subsidy rates, and approvals are determined solely by the relevant government authority.',
  TRUE
),
(
  '01950000-0014-7100-8000-000000000002'::UUID,
  'SCHEME-MOVCDNER',
  'Mission Organic Value Chain Development for North Eastern Region (MOVCDNER)',
  'उत्तर पूर्वी क्षेत्र हेतु मिशन ऑर्गेनिक वैल्यू चेन डेवलपमेंट (MOVCDNER)',
  'ईशान्य भारतासाठी सेंद्रिय मूल्यसाखळी विकास अभियान (MOVCDNER)',
  'Department of Agriculture & Farmers Welfare, Government of India',
  'REGIONAL_NORTH_EAST',
  '["Arunachal Pradesh","Assam","Manipur","Meghalaya","Mizoram","Nagaland","Sikkim","Tripura"]'::jsonb,
  '["NPOP","PGS_INDIA"]'::jsonb,
  'Farmers and Farmer Producer Companies (FPCs/FPOs) in the eight North Eastern states participating in state-notified organic commodity clusters.',
  'आठ उत्तर पूर्वी राज्यों के किसान और किसान उत्पादक संगठन (FPO/FPC) जो राज्य-अधिसूचित जैविक क्लस्टर में शामिल हैं।',
  'आठ ईशान्य राज्यांतील शेतकरी आणि राज्य-अधिसूचित सेंद्रिय क्लस्टरमध्ये सहभागी शेतकरी उत्पादक कंपन्या (FPO/FPC).',
  'End-to-end value chain support covering FPC formation, third-party organic certification facilitation, organic inputs, post-harvest collection, and market linkage per official guidelines.',
  'FPO गठन, तृतीय-पक्ष जैविक प्रमाणन सुविधा, जैविक आदान और बाज़ार जुड़ाव के लिए समग्र मूल्य श्रृंखला सहायता।',
  'FPO स्थापना, तृतीय-पक्ष सेंद्रिय प्रमाणन सहाय्य, सेंद्रिय निविष्ठा आणि बाजारपेठ जोडणीसाठी मूल्यसाखळी सहाय्य.',
  '["State land / cultivation proof","FPC / FPO cluster enrolment","Organic System Plan & farm diary","Documents notified by State Lead Agency"]'::jsonb,
  'Check active cluster enrolment notices with your State Lead Agency and the official DA&FW portal.',
  'https://agriwelfare.gov.in',
  'VERIFIED',
  'Official Department of Agriculture & Farmers Welfare Portal (agriwelfare.gov.in)',
  CURRENT_DATE,
  'KrishiSetu provides discovery and document preparation support only. Eligibility, financial assistance, and approvals are determined solely by the relevant government authority.',
  TRUE
),
(
  '01950000-0014-7100-8000-000000000003'::UUID,
  'SCHEME-MH-PDJSM',
  'Dr. Panjabrao Deshmukh Jaivik Sheti Mission (Maharashtra Organic Farming Mission)',
  'डॉ. पंजाबराव देशमुख जैविक खेती मिशन (महाराष्ट्र)',
  'डॉ. पंजाबराव देशमुख जैविक शेती मिशन (महाराष्ट्र शासन)',
  'Department of Agriculture, Government of Maharashtra',
  'STATE_SPECIFIC',
  '["Maharashtra"]'::jsonb,
  '["PGS_INDIA","NPOP"]'::jsonb,
  'Farmers and farmer groups in Maharashtra participating in state-notified organic farming clusters through Taluka / District Agriculture Offices.',
  'महाराष्ट्र के किसान और किसान समूह जो तालुका / जिला कृषि कार्यालय के माध्यम से अधिसूचित जैविक खेती क्लस्टर में शामिल हैं।',
  'तालुका / जिल्हा कृषी कार्यालयामार्फत अधिसूचित सेंद्रिय शेती गटांमध्ये सहभागी होणारे महाराष्ट्रातील शेतकरी व शेतकरी गट.',
  'Support for organic farmer group formation, PGS-India / organic certification facilitation, bio-input training, and organic market readiness subject to active Maharashtra State Government GRs.',
  'महाराष्ट्र शासन के वर्तमान आदेशों के अनुसार किसान समूह गठन, जैविक प्रमाणन सुविधा और प्रशिक्षण सहायता।',
  'महाराष्ट्र शासनाच्या प्रचलित शासन निर्णयानुसार शेतकरी गट स्थापना, सेंद्रिय प्रमाणन सहाय्य व प्रशिक्षण मदत.',
  '["7/12 extract (Satbara) and 8-A land record","Farmer group registration / resolution","Crop and organic conversion record","Documents required by Taluka Agriculture Officer"]'::jsonb,
  'Verify active district coverage and application dates on the Maharashtra Agriculture Department portal or at your Taluka Agriculture Office.',
  'https://krishi.maharashtra.gov.in',
  'VERIFIED',
  'Official Government of Maharashtra Agriculture Portal (krishi.maharashtra.gov.in)',
  CURRENT_DATE,
  'KrishiSetu provides discovery and document preparation support only. Subsidy eligibility and approvals are solely under the Government of Maharashtra.',
  TRUE
),
(
  '01950000-0014-7100-8000-000000000004'::UUID,
  'SCHEME-NPOP-APEDA',
  'National Programme for Organic Production (NPOP) — APEDA Certification Pathway',
  'राष्ट्रीय जैविक उत्पादन कार्यक्रम (NPOP) — APEDA प्रमाणन मार्ग',
  'राष्ट्रीय सेंद्रिय उत्पादन कार्यक्रम (NPOP) — APEDA प्रमाणन मार्ग',
  'APEDA, Ministry of Commerce & Industry, Government of India',
  'CENTRAL_ALL_INDIA',
  '["ALL_INDIA"]'::jsonb,
  '["NPOP"]'::jsonb,
  'Individual farmers, grower groups (ICS), FPOs, and processors seeking third-party accredited organic certification for domestic premium or export markets.',
  'घरेलू प्रीमियम या निर्यात बाज़ारों के लिए तृतीय-पक्ष मान्यता प्राप्त जैविक प्रमाणन चाहने वाले व्यक्तिगत किसान, उत्पादक समूह और FPO।',
  'देशांतर्गत प्रीमियम किंवा निर्यात बाजारपेठेसाठी तृतीय-पक्ष मान्यताप्राप्त सेंद्रिय प्रमाणन मिळवू इच्छिणारे वैयक्तिक शेतकरी, उत्पादक गट व FPO.',
  'Accredited third-party organic certification framework recognised for organic exports (India Organic logo) through APEDA-accredited Certification Bodies and TraceNet.',
  'APEDA-मान्यता प्राप्त प्रमाणन निकायों और TraceNet के माध्यम से निर्यात व घरेलू बाज़ार हेतु मान्यता प्राप्त तृतीय-पक्ष जैविक प्रमाणन।',
  'APEDA-मान्यताप्राप्त प्रमाणन संस्था आणि TraceNet द्वारे निर्यात व देशांतर्गत बाजारपेठेसाठी मान्यताप्राप्त तृतीय-पक्ष सेंद्रिय प्रमाणन.',
  '["Land records and farm/plot map","Organic System Plan (OSP) and 3-year conversion history","Complete organic input & harvest records","ICS manual (for grower groups/FPOs)"]'::jsonb,
  'Open year-round through APEDA-accredited Certification Bodies listed on apeda.gov.in.',
  'https://apeda.gov.in',
  'VERIFIED',
  'Official APEDA Government Portal (apeda.gov.in)',
  CURRENT_DATE,
  'KrishiSetu is a documentation and readiness platform only. NPOP certificates are issued exclusively by APEDA-accredited Certification Bodies.',
  TRUE
)
ON CONFLICT (id) DO NOTHING;

-- 20. EXTEND DURABLE SNAPSHOT / BACKUP EXPORT & RECONCILIATION WHITELISTS FOR ALL 14 GC-14 TABLES
CREATE OR REPLACE FUNCTION public.app_migrator_export_table_rows(p_table_name VARCHAR)
RETURNS TABLE (row_json JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_table_name NOT IN (
    'tenants', 'tenant_entitlements', 'user_identities', 'user_accounts',
    'tenant_memberships', 'auth_sessions', 'farms', 'farm_management_assignments',
    'land_parcels', 'land_relationships', 'plots', 'crop_cycles',
    'farm_activities', 'farm_activity_photos', 'harvest_records',
    'harvest_record_photos', 'produce_lots', 'produce_lot_photos',
    'marketplace_produce_listings', 'marketplace_listing_media',
    'buyer_profiles', 'buyer_saved_listings', 'marketplace_enquiries',
    'marketplace_enquiry_responses', 'in_app_notifications',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_commission_policies', 'marketplace_farmer_payout_accounts',
    'marketplace_payment_transactions', 'marketplace_payment_events',
    'marketplace_payment_reconciliation', 'marketplace_commission_entries',
    'marketplace_farmer_payables', 'marketplace_settlement_batches',
    'marketplace_settlement_items', 'marketplace_settlement_events',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'certification_organisations', 'farmer_group_profiles', 'farmer_group_memberships',
    'organic_certification_profiles', 'certification_applications',
    'certification_application_status_history', 'certification_farm_coverage',
    'certification_documents', 'organic_input_applications',
    'certification_organisation_enquiries', 'certification_inspections',
    'certification_corrective_actions', 'government_scheme_catalog',
    'farmer_scheme_applications',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator export: %', p_table_name;
  END IF;

  RETURN QUERY EXECUTE format('SELECT to_jsonb(t) FROM public.%I t', p_table_name);
END;
$$;

REVOKE ALL ON FUNCTION public.app_migrator_export_table_rows(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_migrator_export_table_rows(VARCHAR) TO argon_migrator;

CREATE OR REPLACE FUNCTION public.app_migrator_reconcile_table_row(
  p_table_name VARCHAR,
  p_row_json JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id TEXT;
  v_inserted INTEGER := 0;
BEGIN
  IF p_table_name NOT IN (
    'tenants', 'tenant_entitlements', 'user_identities', 'user_accounts',
    'tenant_memberships', 'auth_sessions', 'farms', 'farm_management_assignments',
    'land_parcels', 'land_relationships', 'plots', 'crop_cycles',
    'farm_activities', 'farm_activity_photos', 'harvest_records',
    'harvest_record_photos', 'produce_lots', 'produce_lot_photos',
    'marketplace_produce_listings', 'marketplace_listing_media',
    'buyer_profiles', 'buyer_saved_listings', 'marketplace_enquiries',
    'marketplace_enquiry_responses', 'in_app_notifications',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_commission_policies', 'marketplace_farmer_payout_accounts',
    'marketplace_payment_transactions', 'marketplace_payment_events',
    'marketplace_payment_reconciliation', 'marketplace_commission_entries',
    'marketplace_farmer_payables', 'marketplace_settlement_batches',
    'marketplace_settlement_items', 'marketplace_settlement_events',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_provider_settlement_reports',
    'marketplace_reconciliation_exceptions', 'marketplace_payout_account_verification_events',
    'marketplace_payout_execution_attempts', 'marketplace_provider_fee_records',
    'transporter_profiles', 'transporter_vehicles', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'certification_organisations', 'farmer_group_profiles', 'farmer_group_memberships',
    'organic_certification_profiles', 'certification_applications',
    'certification_application_status_history', 'certification_farm_coverage',
    'certification_documents', 'organic_input_applications',
    'certification_organisation_enquiries', 'certification_inspections',
    'certification_corrective_actions', 'government_scheme_catalog',
    'farmer_scheme_applications',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
  ELSIF p_table_name IN (
    'marketplace_enquiries',
    'marketplace_enquiry_responses',
    'marketplace_rfqs',
    'marketplace_quotations',
    'marketplace_quotation_versions',
    'marketplace_negotiation_events',
    'marketplace_orders',
    'marketplace_order_line_items',
    'produce_inventory_reservations',
    'marketplace_order_cancellation_requests',
    'marketplace_order_history',
    'marketplace_payment_transactions',
    'marketplace_payment_events',
    'marketplace_payment_reconciliation',
    'marketplace_commission_entries',
    'marketplace_farmer_payables',
    'marketplace_refund_requests',
    'marketplace_refund_transactions',
    'marketplace_payment_webhook_events',
    'marketplace_reconciliation_exceptions',
    'marketplace_provider_fee_records',
    'marketplace_shipments',
    'marketplace_shipment_assignments',
    'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations',
    'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media',
    'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions',
    'marketplace_transport_charges'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id', p_row_json->>'transporter_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_settlement_batches',
    'marketplace_settlement_items',
    'marketplace_settlement_events',
    'marketplace_payout_execution_attempts'
  ) THEN
    v_tenant_id := p_row_json->>'farmer_tenant_id';
  ELSIF p_table_name = 'in_app_notifications' THEN
    v_tenant_id := p_row_json->>'recipient_tenant_id';
  ELSIF p_table_name = 'marketplace_commission_policies' THEN
    v_tenant_id := COALESCE(p_row_json->>'scope_farmer_tenant_id', p_row_json->>'scope_buyer_tenant_id');
  ELSIF p_table_name = 'farmer_group_profiles' THEN
    v_tenant_id := p_row_json->>'owner_tenant_id';
  ELSIF p_table_name = 'farmer_group_memberships' THEN
    v_tenant_id := COALESCE(p_row_json->>'member_tenant_id', p_row_json->>'group_owner_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_provider_settlement_reports',
    'certification_organisations',
    'government_scheme_catalog'
  ) THEN
    v_tenant_id := NULL;
  ELSE
    v_tenant_id := p_row_json->>'tenant_id';
  END IF;

  IF v_tenant_id IS NOT NULL AND v_tenant_id <> '' THEN
    PERFORM set_config('app.current_tenant_id', v_tenant_id, true);
  END IF;

  EXECUTE format(
    'INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT DO NOTHING',
    p_table_name,
    p_table_name
  ) USING p_row_json;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.app_migrator_reconcile_table_row(VARCHAR, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_migrator_reconcile_table_row(VARCHAR, JSONB) TO argon_migrator;
