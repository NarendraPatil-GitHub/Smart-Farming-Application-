-- ============================================================================
-- Migration 0018: GC-15 Agricultural Inputs Marketplace
-- Separate marketplace from Farmer Produce Marketplace (GC-07/GC-08) while
-- reusing GC-09 orders, GC-10 payments/commissions/settlements/refunds,
-- GC-11 logistics/shipments/delivery-exceptions, GC-14 farmer groups &
-- organic input applications, durable blob storage, and domain audit events.
-- ============================================================================

-- 1. ADDITIVE EXTENSIONS TO EXISTING UNIFIED COMMERCE & ORGANIC EVIDENCE TABLES
-- (Zero duplicate order/payment/logistics/organic tables)

ALTER TABLE public.marketplace_orders
  ADD COLUMN IF NOT EXISTS marketplace_domain VARCHAR(24) NOT NULL DEFAULT 'PRODUCE',
  ADD COLUMN IF NOT EXISTS input_seller_profile_id UUID NULL,
  ADD COLUMN IF NOT EXISTS input_order_type VARCHAR(24) NULL,
  ADD COLUMN IF NOT EXISTS farmer_group_id UUID NULL,
  ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(64) NULL;

ALTER TABLE public.marketplace_orders
  DROP CONSTRAINT IF EXISTS chk_marketplace_orders_domain,
  DROP CONSTRAINT IF EXISTS chk_marketplace_orders_input_order_type;

ALTER TABLE public.marketplace_orders
  ADD CONSTRAINT chk_marketplace_orders_domain
    CHECK (marketplace_domain IN ('PRODUCE', 'AGRI_INPUTS')),
  ADD CONSTRAINT chk_marketplace_orders_input_order_type
    CHECK (input_order_type IS NULL OR input_order_type IN ('DIRECT_CART', 'FPO_BULK_RFQ'));

-- Allow produce-specific traceability columns to be NULL for AGRI_INPUTS orders
-- while keeping all existing PRODUCE orders & FKs intact.
ALTER TABLE public.marketplace_orders
  ALTER COLUMN quotation_id DROP NOT NULL,
  ALTER COLUMN quotation_version_id DROP NOT NULL,
  ALTER COLUMN rfq_id DROP NOT NULL,
  ALTER COLUMN listing_id DROP NOT NULL,
  ALTER COLUMN listing_public_display_id DROP NOT NULL,
  ALTER COLUMN produce_lot_id DROP NOT NULL,
  ALTER COLUMN produce_lot_public_display_id DROP NOT NULL,
  ALTER COLUMN harvest_id DROP NOT NULL,
  ALTER COLUMN harvest_public_display_id DROP NOT NULL,
  ALTER COLUMN crop_cycle_id DROP NOT NULL,
  ALTER COLUMN plot_id DROP NOT NULL,
  ALTER COLUMN plot_public_display_id DROP NOT NULL,
  ALTER COLUMN land_parcel_id DROP NOT NULL,
  ALTER COLUMN farm_id DROP NOT NULL,
  ALTER COLUMN farm_public_display_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_domain_buyer
  ON public.marketplace_orders (marketplace_domain, buyer_tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_domain_seller
  ON public.marketplace_orders (marketplace_domain, farmer_tenant_id, created_at DESC);

ALTER TABLE public.marketplace_order_line_items
  ALTER COLUMN listing_id DROP NOT NULL,
  ALTER COLUMN produce_lot_id DROP NOT NULL;

ALTER TABLE public.marketplace_order_line_items
  ADD COLUMN IF NOT EXISTS input_product_id UUID NULL,
  ADD COLUMN IF NOT EXISTS batch_number VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS tax_rate_bps INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_amount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS delivery_charge_inr NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS pack_size_label VARCHAR(80) NULL;

ALTER TABLE public.organic_input_applications
  ADD COLUMN IF NOT EXISTS source_order_id UUID NULL,
  ADD COLUMN IF NOT EXISTS source_order_line_item_id UUID NULL,
  ADD COLUMN IF NOT EXISTS input_product_id UUID NULL,
  ADD COLUMN IF NOT EXISTS seller_profile_id UUID NULL,
  ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS farmer_confirmed_application BOOLEAN NOT NULL DEFAULT TRUE;

-- Update in_app_notifications CHECK constraint to include GC-15 notification types
ALTER TABLE public.in_app_notifications
  DROP CONSTRAINT IF EXISTS chk_in_app_notifications_type,
  DROP CONSTRAINT IF EXISTS chk_in_app_notifications_type_gc14,
  DROP CONSTRAINT IF EXISTS chk_in_app_notifications_type_gc15,
  DROP CONSTRAINT IF EXISTS in_app_notifications_notification_type_check;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_type CHECK (
    notification_type IN (
      'NEW_ENQUIRY_RECEIVED', 'FARMER_RESPONSE_RECEIVED', 'ENQUIRY_DECLINED',
      'ENQUIRY_CANCELLED', 'BUYER_MODERATION_NOTICE', 'RFQ_CREATED', 'RFQ_CANCELLED',
      'QUOTATION_RECEIVED', 'QUOTATION_REVISED', 'QUOTATION_COUNTEROFFER_RECEIVED',
      'QUOTATION_ACCEPTED', 'QUOTATION_REJECTED', 'QUOTATION_EXPIRED', 'QUOTATION_WITHDRAWN',
      'ORDER_AWAITING_CONFIRMATION', 'ORDER_CONFIRMED', 'ORDER_REJECTED',
      'ORDER_STATUS_CHANGED', 'ORDER_CANCELLATION_REQUESTED', 'ORDER_CANCELLATION_DECIDED',
      'ORDER_DISPUTE_UPDATED', 'PAYMENT_INITIATED', 'PAYMENT_PENDING', 'PAYMENT_SUCCESSFUL',
      'PAYMENT_FAILED', 'PAYMENT_RECEIVED', 'REFUND_INITIATED', 'REFUND_COMPLETED',
      'REFUND_FAILED', 'SETTLEMENT_APPROVED', 'SETTLEMENT_PROCESSED', 'SETTLEMENT_FAILED',
      'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED', 'BANK_VERIFICATION_COMPLETED',
      'PAYOUT_INITIATED', 'PAYOUT_SUCCESSFUL', 'PAYOUT_FAILED', 'SETTLEMENT_DISCREPANCY',
      'SHIPMENT_CREATED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'PICKUP_CONFIRMED',
      'SHIPMENT_DISPATCHED', 'SHIPMENT_DELAYED', 'SHIPMENT_ARRIVED',
      'DELIVERY_AWAITING_CONFIRMATION', 'DELIVERY_CONFIRMED', 'PARTIAL_DELIVERY_RECORDED',
      'DELIVERY_FAILED', 'DELIVERY_DISPUTE_UPDATED',
      'CERTIFICATION_DOC_MISSING', 'CERTIFICATION_APPLICATION_SUBMITTED',
      'CERTIFICATION_INSPECTION_SCHEDULED', 'CERTIFICATION_CORRECTIVE_ACTION_DUE',
      'CERTIFICATION_DECISION_UPDATED', 'CERTIFICATION_EXPIRY_REMINDER',
      'CERTIFICATION_RENEWAL_REMINDER', 'FARMER_GROUP_MEMBERSHIP_UPDATED',
      'GOVERNMENT_SCHEME_DEADLINE_ALERT',
      'INPUT_SELLER_VERIFICATION_UPDATED', 'INPUT_PRODUCT_REVIEW_UPDATED',
      'INPUT_ORDER_PLACED', 'INPUT_ORDER_CONFIRMED', 'INPUT_BULK_RFQ_RECEIVED',
      'INPUT_BULK_QUOTATION_RECEIVED', 'INPUT_COMPLAINT_UPDATED'
    )
  );

-- 2. CONFIGURABLE AGRICULTURAL INPUT CATEGORIES (Shared Admin-Managed Reference)
CREATE TABLE IF NOT EXISTS public.agri_input_categories (
  id UUID PRIMARY KEY,
  category_code VARCHAR(48) NOT NULL UNIQUE,
  category_name VARCHAR(160) NOT NULL,
  category_name_hi VARCHAR(160) NOT NULL,
  category_name_mr VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  subcategories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mandatory_attributes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_seller_licence_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_product_doc_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_batch_number BOOLEAN NOT NULL DEFAULT TRUE,
  requires_mfg_expiry_dates BOOLEAN NOT NULL DEFAULT TRUE,
  default_gst_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (default_gst_rate_bps >= 0 AND default_gst_rate_bps <= 2800),
  organic_scheme_review_required BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 10,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_agri_input_categories_active_order
  ON public.agri_input_categories (is_active, display_order ASC);

-- 3. CONFIGURABLE CATEGORY + STATE COMPLIANCE RULES
CREATE TABLE IF NOT EXISTS public.agri_input_compliance_rules (
  id UUID PRIMARY KEY,
  rule_code VARCHAR(64) NOT NULL UNIQUE,
  category_id UUID NOT NULL REFERENCES public.agri_input_categories(id) ON DELETE RESTRICT,
  state_code VARCHAR(24) NOT NULL DEFAULT 'ALL_INDIA',
  rule_title VARCHAR(200) NOT NULL,
  required_licence_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_product_doc_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mandatory_attributes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  enforce_expiry_check BOOLEAN NOT NULL DEFAULT TRUE,
  statutory_reference_note TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_user_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_agri_input_compliance_rules_cat_state
  ON public.agri_input_compliance_rules (category_id, state_code, is_active);

-- 4. AGRICULTURAL INPUT SELLER PROFILES (Tenant-isolated, Admin-verified)
CREATE TABLE IF NOT EXISTS public.agri_input_seller_profiles (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  owner_user_id UUID NOT NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  seller_type VARCHAR(40) NOT NULL
    CHECK (seller_type IN (
      'MANUFACTURER',
      'AUTHORISED_DEALER_DISTRIBUTOR',
      'AGRI_INPUT_RETAILER',
      'FPO_COOPERATIVE',
      'ELIGIBLE_FARMER_PRODUCER'
    )),
  business_name VARCHAR(180) NOT NULL,
  legal_entity_name VARCHAR(200) NULL,
  contact_person_name VARCHAR(160) NOT NULL,
  contact_phone_e164 VARCHAR(32) NOT NULL,
  contact_email VARCHAR(160) NULL,
  gstin VARCHAR(20) NULL,
  business_address TEXT NOT NULL,
  district VARCHAR(120) NOT NULL,
  state_code VARCHAR(24) NOT NULL,
  pincode VARCHAR(12) NULL,
  operating_states_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (verification_status IN (
      'DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'EXPIRED'
    )),
  verification_notes TEXT NULL,
  rejection_or_suspension_reason TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  submitted_at TIMESTAMPTZ NULL,
  expires_at DATE NULL,
  farmer_group_id UUID NULL REFERENCES public.farmer_group_profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_agri_input_seller_tenant_business UNIQUE (tenant_id, business_name)
);

CREATE INDEX IF NOT EXISTS idx_agri_input_sellers_tenant_status
  ON public.agri_input_seller_profiles (tenant_id, verification_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agri_input_sellers_status_state
  ON public.agri_input_seller_profiles (verification_status, state_code, is_active);

-- 5. SELLER LICENCES & STATUTORY REGISTRATIONS
CREATE TABLE IF NOT EXISTS public.agri_input_seller_licences (
  id UUID PRIMARY KEY,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  licence_type VARCHAR(48) NOT NULL
    CHECK (licence_type IN (
      'FERTILISER_LICENCE',
      'SEED_LICENCE',
      'INSECTICIDE_PESTICIDE_LICENCE',
      'BIOINPUT_REGISTRATION',
      'FPO_COOPERATIVE_REGISTRATION',
      'DEALER_AUTHORISATION_LETTER',
      'MANUFACTURING_LICENCE',
      'LAB_QUALITY_CERTIFICATE',
      'OTHER_STATUTORY_LICENCE'
    )),
  licence_number VARCHAR(120) NOT NULL,
  issuing_authority VARCHAR(200) NOT NULL,
  applicable_state_code VARCHAR(24) NOT NULL DEFAULT 'ALL_INDIA',
  valid_from DATE NOT NULL,
  valid_until DATE NOT NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED', 'SUSPENDED')),
  verification_notes TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chk_agri_input_licence_dates CHECK (valid_until >= valid_from)
);

CREATE INDEX IF NOT EXISTS idx_agri_input_licences_seller_status
  ON public.agri_input_seller_licences (seller_profile_id, licence_type, verification_status, valid_until);

-- 6. PRIVATE AUTHENTICATED SUPPORTING DOCUMENTS (Durable storage_object_blobs, ZERO public URLs)
CREATE TABLE IF NOT EXISTS public.agri_input_documents (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  entity_type VARCHAR(32) NOT NULL
    CHECK (entity_type IN ('SELLER_PROFILE', 'SELLER_LICENCE', 'PRODUCT', 'COMPLAINT')),
  entity_id UUID NOT NULL,
  document_type VARCHAR(40) NOT NULL
    CHECK (document_type IN (
      'LICENCE_COPY',
      'DEALER_AUTHORISATION',
      'LAB_TEST_REPORT',
      'PRODUCT_SPEC_SHEET',
      'PACKAGING_LABEL',
      'GST_CERTIFICATE',
      'FPO_REGISTRATION',
      'COMPLAINT_EVIDENCE',
      'PRODUCT_PHOTO',
      'OTHER'
    )),
  document_title VARCHAR(200) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(96) NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256_checksum VARCHAR(64) NOT NULL,
  storage_object_key VARCHAR(255) NOT NULL,
  storage_blob_id UUID NULL,
  uploaded_by_user_id UUID NOT NULL,
  verification_status VARCHAR(24) NOT NULL DEFAULT 'UPLOADED'
    CHECK (verification_status IN ('UPLOADED', 'VERIFIED', 'REJECTED')),
  verification_notes TEXT NULL,
  verified_by_user_id UUID NULL,
  verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_agri_input_docs_entity
  ON public.agri_input_documents (entity_type, entity_id, document_type);

CREATE INDEX IF NOT EXISTS idx_agri_input_docs_tenant
  ON public.agri_input_documents (tenant_id, created_at DESC);

-- 7. AGRICULTURAL INPUT PRODUCTS CATALOGUE (Category-aware, independent scheme eligibility)
CREATE TABLE IF NOT EXISTS public.agri_input_products (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.agri_input_categories(id) ON DELETE RESTRICT,
  subcategory_name VARCHAR(120) NULL,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  sku_code VARCHAR(64) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  product_name_hi VARCHAR(200) NULL,
  product_name_mr VARCHAR(200) NULL,
  brand_name VARCHAR(160) NOT NULL,
  manufacturer_name VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  specifications_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  composition_text TEXT NOT NULL,
  pack_size_value NUMERIC(12, 3) NOT NULL CHECK (pack_size_value > 0),
  pack_size_unit VARCHAR(32) NOT NULL
    CHECK (pack_size_unit IN ('KG', 'GRAM', 'LITRE', 'MILLILITRE', 'PIECE_UNIT', 'QUINTAL', 'METRIC_TONNE')),
  pack_size_label VARCHAR(80) NOT NULL,
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise > 0),
  gst_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 2800),
  delivery_charge_per_pack_paise BIGINT NOT NULL DEFAULT 0 CHECK (delivery_charge_per_pack_paise >= 0),
  min_order_quantity INTEGER NOT NULL DEFAULT 1 CHECK (min_order_quantity >= 1),
  max_order_quantity INTEGER NULL CHECK (max_order_quantity IS NULL OR max_order_quantity >= 1),
  available_stock_units INTEGER NOT NULL DEFAULT 0 CHECK (available_stock_units >= 0),
  reserved_stock_units INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock_units >= 0),
  batch_number VARCHAR(100) NULL,
  manufacturing_date DATE NULL,
  expiry_date DATE NULL,
  storage_instructions TEXT NULL,
  handling_precautions TEXT NULL,
  usage_instructions TEXT NULL,
  safety_warnings TEXT NULL,
  applicable_states_json JSONB NOT NULL DEFAULT '["ALL_INDIA"]'::jsonb,
  linked_licence_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  listing_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
    CHECK (listing_status IN (
      'DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'PAUSED', 'OUT_OF_STOCK',
      'WITHDRAWN', 'ARCHIVED', 'REJECTED', 'SUSPENDED'
    )),
  review_notes TEXT NULL,
  reviewed_by_user_id UUID NULL,
  reviewed_at TIMESTAMPTZ NULL,
  seller_claims_organic_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  pgs_india_eligibility_status VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN_UNDER_REVIEW'
    CHECK (pgs_india_eligibility_status IN (
      'UNKNOWN_UNDER_REVIEW', 'PERMITTED_VERIFIED', 'RESTRICTED_VERIFIED', 'NOT_PERMITTED_VERIFIED'
    )),
  npop_eligibility_status VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN_UNDER_REVIEW'
    CHECK (npop_eligibility_status IN (
      'UNKNOWN_UNDER_REVIEW', 'PERMITTED_VERIFIED', 'RESTRICTED_VERIFIED', 'NOT_PERMITTED_VERIFIED'
    )),
  organic_eligibility_source VARCHAR(240) NULL,
  organic_eligibility_notes TEXT NULL,
  organic_eligibility_verified_by_user_id UUID NULL,
  organic_eligibility_verified_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT uq_agri_input_product_seller_sku UNIQUE (seller_profile_id, sku_code),
  CONSTRAINT chk_agri_input_product_expiry CHECK (expiry_date IS NULL OR manufacturing_date IS NULL OR expiry_date >= manufacturing_date)
);

CREATE INDEX IF NOT EXISTS idx_agri_input_products_status_cat
  ON public.agri_input_products (listing_status, category_id, unit_price_paise ASC);

CREATE INDEX IF NOT EXISTS idx_agri_input_products_seller_status
  ON public.agri_input_products (seller_profile_id, listing_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agri_input_products_tenant
  ON public.agri_input_products (tenant_id, created_at DESC);

-- 8. FARMER / FPO CART ITEMS (Tenant-isolated)
CREATE TABLE IF NOT EXISTS public.agri_input_cart_items (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  product_id UUID NOT NULL REFERENCES public.agri_input_products(id) ON DELETE RESTRICT,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  quantity_packs INTEGER NOT NULL CHECK (quantity_packs > 0),
  notes VARCHAR(240) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_agri_input_cart_user_product UNIQUE (tenant_id, user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_agri_input_cart_tenant_user
  ON public.agri_input_cart_items (tenant_id, user_id, updated_at DESC);

-- 9. FPO / FARMER GROUP BULK PROCUREMENT RFQs (Converts to unified marketplace_orders)
CREATE TABLE IF NOT EXISTS public.agri_input_bulk_rfqs (
  id UUID PRIMARY KEY,
  rfq_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  farmer_group_id UUID NOT NULL REFERENCES public.farmer_group_profiles(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  requested_by_user_id UUID NOT NULL,
  authorized_by_user_id UUID NOT NULL,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  seller_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.agri_input_products(id) ON DELETE RESTRICT,
  total_requested_packs INTEGER NOT NULL CHECK (total_requested_packs > 0),
  member_aggregations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_unit_price_paise BIGINT NULL CHECK (target_unit_price_paise IS NULL OR target_unit_price_paise > 0),
  delivery_location_label VARCHAR(240) NOT NULL,
  expected_delivery_date DATE NULL,
  rfq_status VARCHAR(24) NOT NULL DEFAULT 'OPEN'
    CHECK (rfq_status IN ('DRAFT', 'OPEN', 'QUOTED', 'NEGOTIATING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'EXPIRED')),
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_agri_input_bulk_rfqs_buyer
  ON public.agri_input_bulk_rfqs (buyer_tenant_id, farmer_group_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agri_input_bulk_rfqs_seller
  ON public.agri_input_bulk_rfqs (seller_tenant_id, rfq_status, created_at DESC);

-- 10. FPO BULK QUOTATIONS & NEGOTIATION
CREATE TABLE IF NOT EXISTS public.agri_input_bulk_quotations (
  id UUID PRIMARY KEY,
  quotation_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  bulk_rfq_id UUID NOT NULL REFERENCES public.agri_input_bulk_rfqs(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  seller_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.agri_input_products(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  offered_packs INTEGER NOT NULL CHECK (offered_packs > 0),
  offered_unit_price_paise BIGINT NOT NULL CHECK (offered_unit_price_paise > 0),
  gst_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 2800),
  delivery_charge_paise BIGINT NOT NULL DEFAULT 0 CHECK (delivery_charge_paise >= 0),
  total_payable_paise BIGINT NOT NULL CHECK (total_payable_paise > 0),
  valid_until TIMESTAMPTZ NOT NULL,
  quotation_status VARCHAR(24) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (quotation_status IN ('SUBMITTED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN')),
  counter_unit_price_paise BIGINT NULL CHECK (counter_unit_price_paise IS NULL OR counter_unit_price_paise > 0),
  counter_notes TEXT NULL,
  seller_notes TEXT NULL,
  converted_order_id UUID NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_agri_input_bulk_quotations_rfq
  ON public.agri_input_bulk_quotations (bulk_rfq_id, version_number DESC);

-- 11. SUPPLIER QUALITY & PRODUCT COMPLAINTS (Linked to order, batch, invoice, GC-11 exceptions)
CREATE TABLE IF NOT EXISTS public.agri_input_product_complaints (
  id UUID PRIMARY KEY,
  complaint_reference VARCHAR(40) NOT NULL UNIQUE,
  public_display_id VARCHAR(64) NOT NULL UNIQUE,
  order_id UUID NOT NULL REFERENCES public.marketplace_orders(id) ON DELETE RESTRICT,
  order_line_item_id UUID NULL,
  product_id UUID NOT NULL REFERENCES public.agri_input_products(id) ON DELETE RESTRICT,
  seller_profile_id UUID NOT NULL REFERENCES public.agri_input_seller_profiles(id) ON DELETE RESTRICT,
  buyer_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  seller_tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  reported_by_user_id UUID NOT NULL,
  complaint_category VARCHAR(40) NOT NULL
    CHECK (complaint_category IN (
      'DAMAGED_PACKAGING',
      'WRONG_PRODUCT',
      'INCORRECT_QUANTITY',
      'EXPIRED_PRODUCT',
      'SUSPECTED_COUNTERFEIT',
      'QUALITY_ISSUE',
      'MISSING_DOCUMENTATION'
    )),
  batch_number VARCHAR(100) NULL,
  invoice_number VARCHAR(64) NULL,
  description TEXT NOT NULL,
  evidence_document_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  delivery_exception_id UUID NULL REFERENCES public.marketplace_delivery_exceptions(id) ON DELETE SET NULL,
  investigation_status VARCHAR(32) NOT NULL DEFAULT 'REPORTED'
    CHECK (investigation_status IN (
      'REPORTED',
      'UNDER_INVESTIGATION',
      'SUPPLIER_RESPONSE_REQUESTED',
      'VERIFIED_DEFECT',
      'RESOLVED_REFUNDED',
      'RESOLVED_REPLACED',
      'DISMISSED',
      'ESCALATED_REGULATORY'
    )),
  supplier_response_notes TEXT NULL,
  admin_investigation_notes TEXT NULL,
  confirmed_counterfeit_by_authority BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by_user_id UUID NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_agri_input_complaints_order
  ON public.agri_input_product_complaints (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agri_input_complaints_seller_status
  ON public.agri_input_product_complaints (seller_profile_id, investigation_status, created_at DESC);

-- 12. ROW LEVEL SECURITY POLICIES (Strict multi-tenant isolation)
ALTER TABLE public.agri_input_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_categories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_categories_read ON public.agri_input_categories;
CREATE POLICY rls_agri_input_categories_read
  ON public.agri_input_categories
  FOR SELECT
  USING (TRUE);
DROP POLICY IF EXISTS rls_agri_input_categories_migrator_write ON public.agri_input_categories;
CREATE POLICY rls_agri_input_categories_migrator_write
  ON public.agri_input_categories
  FOR ALL
  TO argon_migrator
  USING (TRUE)
  WITH CHECK (TRUE);

ALTER TABLE public.agri_input_compliance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_compliance_rules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_compliance_rules_read ON public.agri_input_compliance_rules;
CREATE POLICY rls_agri_input_compliance_rules_read
  ON public.agri_input_compliance_rules
  FOR SELECT
  USING (TRUE);
DROP POLICY IF EXISTS rls_agri_input_compliance_rules_migrator_write ON public.agri_input_compliance_rules;
CREATE POLICY rls_agri_input_compliance_rules_migrator_write
  ON public.agri_input_compliance_rules
  FOR ALL
  TO argon_migrator
  USING (TRUE)
  WITH CHECK (TRUE);

ALTER TABLE public.agri_input_seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_seller_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_sellers_isolation ON public.agri_input_seller_profiles;
CREATE POLICY rls_agri_input_sellers_isolation
  ON public.agri_input_seller_profiles
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.agri_input_seller_licences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_seller_licences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_licences_isolation ON public.agri_input_seller_licences;
CREATE POLICY rls_agri_input_licences_isolation
  ON public.agri_input_seller_licences
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.agri_input_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_docs_isolation ON public.agri_input_documents;
CREATE POLICY rls_agri_input_docs_isolation
  ON public.agri_input_documents
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.agri_input_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_products_isolation ON public.agri_input_products;
CREATE POLICY rls_agri_input_products_isolation
  ON public.agri_input_products
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.agri_input_cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_cart_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_cart_isolation ON public.agri_input_cart_items;
CREATE POLICY rls_agri_input_cart_isolation
  ON public.agri_input_cart_items
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.agri_input_bulk_rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_bulk_rfqs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_bulk_rfqs_isolation ON public.agri_input_bulk_rfqs;
CREATE POLICY rls_agri_input_bulk_rfqs_isolation
  ON public.agri_input_bulk_rfqs
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.agri_input_bulk_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_bulk_quotations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_bulk_quotations_isolation ON public.agri_input_bulk_quotations;
CREATE POLICY rls_agri_input_bulk_quotations_isolation
  ON public.agri_input_bulk_quotations
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  );

ALTER TABLE public.agri_input_product_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agri_input_product_complaints FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_agri_input_complaints_isolation ON public.agri_input_product_complaints;
CREATE POLICY rls_agri_input_complaints_isolation
  ON public.agri_input_product_complaints
  FOR ALL
  USING (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  )
  WITH CHECK (
    buyer_tenant_id = public.app_current_tenant_id()
    OR seller_tenant_id = public.app_current_tenant_id()
  );

-- Grants for argon_app_user
GRANT SELECT ON
  public.agri_input_categories,
  public.agri_input_compliance_rules
TO argon_app_user;

GRANT SELECT, INSERT, UPDATE ON
  public.agri_input_seller_profiles,
  public.agri_input_seller_licences,
  public.agri_input_documents,
  public.agri_input_products,
  public.agri_input_cart_items,
  public.agri_input_bulk_rfqs,
  public.agri_input_bulk_quotations,
  public.agri_input_product_complaints
TO argon_app_user;

GRANT DELETE ON public.agri_input_cart_items TO argon_app_user;

-- 13. CONTROLLED SECURITY DEFINER ROUTINES (Discovery, Atomic Concurrency Stock, Admin Governance)

-- 13A. Farmer/FPO Discovery of PUBLISHED products from active VERIFIED sellers (enforces live expiry check)
CREATE OR REPLACE FUNCTION public.app_gc15_discover_products(
  p_category_code VARCHAR DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_state_code VARCHAR DEFAULT NULL,
  p_seller_type VARCHAR DEFAULT NULL,
  p_pgs_status VARCHAR DEFAULT NULL,
  p_npop_status VARCHAR DEFAULT NULL,
  p_min_price_paise BIGINT DEFAULT NULL,
  p_max_price_paise BIGINT DEFAULT NULL,
  p_in_stock_only BOOLEAN DEFAULT FALSE,
  p_limit INTEGER DEFAULT 50
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'product', to_jsonb(p),
      'category', to_jsonb(c),
      'seller', jsonb_build_object(
        'id', s.id,
        'tenant_id', s.tenant_id,
        'owner_user_id', s.owner_user_id,
        'public_display_id', s.public_display_id,
        'seller_type', s.seller_type,
        'business_name', s.business_name,
        'district', s.district,
        'state_code', s.state_code,
        'operating_states_json', s.operating_states_json,
        'verification_status', s.verification_status,
        'verified_at', s.verified_at,
        'gstin_present', (s.gstin IS NOT NULL AND length(trim(s.gstin)) > 0)
      ),
      'verifiedLicences', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', l.id,
          'licence_type', l.licence_type,
          'licence_number', l.licence_number,
          'issuing_authority', l.issuing_authority,
          'applicable_state_code', l.applicable_state_code,
          'valid_from', l.valid_from,
          'valid_until', l.valid_until,
          'verification_status', l.verification_status
        ))
        FROM public.agri_input_seller_licences l
        WHERE l.seller_profile_id = s.id
          AND l.verification_status = 'VERIFIED'
          AND l.valid_until >= CURRENT_DATE
      ), '[]'::jsonb)
    ) AS row_data
    FROM public.agri_input_products p
    INNER JOIN public.agri_input_categories c ON c.id = p.category_id AND c.is_active = TRUE
    INNER JOIN public.agri_input_seller_profiles s ON s.id = p.seller_profile_id
    WHERE p.listing_status = 'PUBLISHED'
      AND s.verification_status = 'VERIFIED'
      AND s.is_active = TRUE
      AND (s.expires_at IS NULL OR s.expires_at >= CURRENT_DATE)
      AND (p.expiry_date IS NULL OR p.expiry_date >= CURRENT_DATE)
      -- Exclude products if any required seller licence for the category is missing or expired
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(c.required_seller_licence_types_json) AS req_lic(lic_type)
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.agri_input_seller_licences sl
          WHERE sl.seller_profile_id = s.id
            AND sl.licence_type = req_lic.lic_type
            AND sl.verification_status = 'VERIFIED'
            AND sl.valid_until >= CURRENT_DATE
        )
      )
      AND (p_category_code IS NULL OR p_category_code = '' OR c.category_code = p_category_code)
      AND (p_seller_type IS NULL OR p_seller_type = '' OR s.seller_type = p_seller_type)
      AND (p_pgs_status IS NULL OR p_pgs_status = '' OR p.pgs_india_eligibility_status = p_pgs_status)
      AND (p_npop_status IS NULL OR p_npop_status = '' OR p.npop_eligibility_status = p_npop_status)
      AND (p_min_price_paise IS NULL OR p.unit_price_paise >= p_min_price_paise)
      AND (p_max_price_paise IS NULL OR p.unit_price_paise <= p_max_price_paise)
      AND (NOT COALESCE(p_in_stock_only, FALSE) OR p.available_stock_units > 0)
      AND (
        p_state_code IS NULL OR p_state_code = '' OR p_state_code = 'ALL_INDIA'
        OR p.applicable_states_json ? 'ALL_INDIA'
        OR p.applicable_states_json ? p_state_code
        OR s.state_code = p_state_code
      )
      AND (
        p_search IS NULL OR trim(p_search) = ''
        OR p.product_name ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(p.product_name_hi, '') ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(p.product_name_mr, '') ILIKE '%' || trim(p_search) || '%'
        OR p.brand_name ILIKE '%' || trim(p_search) || '%'
        OR p.manufacturer_name ILIKE '%' || trim(p_search) || '%'
        OR p.composition_text ILIKE '%' || trim(p_search) || '%'
        OR s.business_name ILIKE '%' || trim(p_search) || '%'
        OR c.category_name ILIKE '%' || trim(p_search) || '%'
      )
    ORDER BY p.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100)
  ) sub;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_discover_products(VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BIGINT, BIGINT, BOOLEAN, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_discover_products(VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, VARCHAR, BIGINT, BIGINT, BOOLEAN, INTEGER) TO argon_app_user;

-- 13B. Lookup single product + seller + category + compliance docs for detail/checkout/cart
CREATE OR REPLACE FUNCTION public.app_gc15_get_product_detail(
  p_product_id UUID,
  p_include_unpublished BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'product', to_jsonb(p),
    'category', to_jsonb(c),
    'seller', to_jsonb(s),
    'licences', COALESCE((
      SELECT jsonb_agg(to_jsonb(l) ORDER BY l.valid_until DESC)
      FROM public.agri_input_seller_licences l
      WHERE l.seller_profile_id = s.id
    ), '[]'::jsonb),
    'productDocuments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', d.id,
        'document_type', d.document_type,
        'document_title', d.document_title,
        'mime_type', d.mime_type,
        'byte_size', d.byte_size,
        'verification_status', d.verification_status,
        'created_at', d.created_at
      ) ORDER BY d.created_at DESC)
      FROM public.agri_input_documents d
      WHERE d.entity_type = 'PRODUCT' AND d.entity_id = p.id
    ), '[]'::jsonb)
  )
  FROM public.agri_input_products p
  INNER JOIN public.agri_input_categories c ON c.id = p.category_id
  INNER JOIN public.agri_input_seller_profiles s ON s.id = p.seller_profile_id
  WHERE p.id = p_product_id
    AND (
      p_include_unpublished = TRUE
      OR (p.listing_status = 'PUBLISHED' AND s.verification_status = 'VERIFIED' AND s.is_active = TRUE)
    )
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_get_product_detail(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_get_product_detail(UUID, BOOLEAN) TO argon_app_user;

-- 13C. Atomic Concurrency-Safe Stock Reservation (FOR UPDATE + single-row conditional debit)
CREATE OR REPLACE FUNCTION public.app_gc15_reserve_product_stock(
  p_product_id UUID,
  p_quantity_packs INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod public.agri_input_products;
  v_seller public.agri_input_seller_profiles;
  v_cat public.agri_input_categories;
  v_missing_licence VARCHAR;
BEGIN
  IF p_quantity_packs IS NULL OR p_quantity_packs <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_INVALID_QUANTITY');
  END IF;

  SELECT * INTO v_prod
  FROM public.agri_input_products
  WHERE id = p_product_id
  FOR UPDATE;

  IF v_prod.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_PRODUCT_NOT_FOUND');
  END IF;

  IF v_prod.listing_status <> 'PUBLISHED' THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_PRODUCT_NOT_PUBLISHED', 'status', v_prod.listing_status);
  END IF;

  IF v_prod.expiry_date IS NOT NULL AND v_prod.expiry_date < CURRENT_DATE THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_PRODUCT_EXPIRED');
  END IF;

  SELECT * INTO v_seller
  FROM public.agri_input_seller_profiles
  WHERE id = v_prod.seller_profile_id;

  IF v_seller.id IS NULL OR v_seller.verification_status <> 'VERIFIED' OR v_seller.is_active = FALSE
     OR (v_seller.expires_at IS NOT NULL AND v_seller.expires_at < CURRENT_DATE) THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_SELLER_NOT_VERIFIED_OR_EXPIRED');
  END IF;

  SELECT * INTO v_cat
  FROM public.agri_input_categories
  WHERE id = v_prod.category_id;

  SELECT req_lic.lic_type INTO v_missing_licence
  FROM jsonb_array_elements_text(v_cat.required_seller_licence_types_json) AS req_lic(lic_type)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.agri_input_seller_licences sl
    WHERE sl.seller_profile_id = v_seller.id
      AND sl.licence_type = req_lic.lic_type
      AND sl.verification_status = 'VERIFIED'
      AND sl.valid_until >= CURRENT_DATE
  )
  LIMIT 1;

  IF v_missing_licence IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_SELLER_LICENCE_EXPIRED_OR_MISSING', 'missingLicence', v_missing_licence);
  END IF;

  IF p_quantity_packs < v_prod.min_order_quantity THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_BELOW_MOQ', 'minOrderQuantity', v_prod.min_order_quantity);
  END IF;

  IF v_prod.max_order_quantity IS NOT NULL AND p_quantity_packs > v_prod.max_order_quantity THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_ABOVE_MAX_QTY', 'maxOrderQuantity', v_prod.max_order_quantity);
  END IF;

  IF v_prod.available_stock_units < p_quantity_packs THEN
    RETURN jsonb_build_object(
      'ok', false,
      'errorCode', 'ERR_INSUFFICIENT_STOCK',
      'availableStockUnits', v_prod.available_stock_units
    );
  END IF;

  UPDATE public.agri_input_products
  SET available_stock_units = available_stock_units - p_quantity_packs,
      reserved_stock_units = reserved_stock_units + p_quantity_packs,
      listing_status = CASE
        WHEN (available_stock_units - p_quantity_packs) = 0 THEN 'OUT_OF_STOCK'
        ELSE listing_status
      END,
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_product_id
    AND available_stock_units >= p_quantity_packs
  RETURNING * INTO v_prod;

  IF v_prod.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'errorCode', 'ERR_INSUFFICIENT_STOCK');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'product', to_jsonb(v_prod),
    'seller', to_jsonb(v_seller),
    'category', to_jsonb(v_cat)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_reserve_product_stock(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_reserve_product_stock(UUID, INTEGER) TO argon_app_user;

-- 13D. Atomic Stock Release on Cancellation/Rejection
CREATE OR REPLACE FUNCTION public.app_gc15_release_product_stock(
  p_product_id UUID,
  p_quantity_packs INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prod public.agri_input_products;
BEGIN
  IF p_quantity_packs IS NULL OR p_quantity_packs <= 0 THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  UPDATE public.agri_input_products
  SET available_stock_units = available_stock_units + p_quantity_packs,
      reserved_stock_units = GREATEST(0, reserved_stock_units - p_quantity_packs),
      listing_status = CASE
        WHEN listing_status = 'OUT_OF_STOCK' AND (available_stock_units + p_quantity_packs) > 0 THEN 'PUBLISHED'
        ELSE listing_status
      END,
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_product_id
  RETURNING * INTO v_prod;

  RETURN jsonb_build_object('ok', v_prod.id IS NOT NULL, 'product', to_jsonb(v_prod));
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_release_product_stock(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_release_product_stock(UUID, INTEGER) TO argon_app_user;

-- 13E. Admin Governance Routines (Categories, Compliance Rules, Sellers, Licences, Products, Organic Eligibility, Complaints, Documents)
CREATE OR REPLACE FUNCTION public.app_gc15_admin_upsert_category(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_categories;
BEGIN
  INSERT INTO public.agri_input_categories
  SELECT * FROM jsonb_populate_record(NULL::public.agri_input_categories, p_row_json)
  ON CONFLICT (id) DO UPDATE SET
    category_name = EXCLUDED.category_name,
    category_name_hi = EXCLUDED.category_name_hi,
    category_name_mr = EXCLUDED.category_name_mr,
    description = EXCLUDED.description,
    subcategories_json = EXCLUDED.subcategories_json,
    mandatory_attributes_json = EXCLUDED.mandatory_attributes_json,
    required_seller_licence_types_json = EXCLUDED.required_seller_licence_types_json,
    required_product_doc_types_json = EXCLUDED.required_product_doc_types_json,
    requires_batch_number = EXCLUDED.requires_batch_number,
    requires_mfg_expiry_dates = EXCLUDED.requires_mfg_expiry_dates,
    default_gst_rate_bps = EXCLUDED.default_gst_rate_bps,
    organic_scheme_review_required = EXCLUDED.organic_scheme_review_required,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active,
    updated_at = clock_timestamp()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_upsert_category(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_upsert_category(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_upsert_compliance_rule(
  p_row_json JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_compliance_rules;
BEGIN
  INSERT INTO public.agri_input_compliance_rules
  SELECT * FROM jsonb_populate_record(NULL::public.agri_input_compliance_rules, p_row_json)
  ON CONFLICT (id) DO UPDATE SET
    category_id = EXCLUDED.category_id,
    state_code = EXCLUDED.state_code,
    rule_title = EXCLUDED.rule_title,
    required_licence_types_json = EXCLUDED.required_licence_types_json,
    required_product_doc_types_json = EXCLUDED.required_product_doc_types_json,
    mandatory_attributes_json = EXCLUDED.mandatory_attributes_json,
    enforce_expiry_check = EXCLUDED.enforce_expiry_check,
    statutory_reference_note = EXCLUDED.statutory_reference_note,
    is_active = EXCLUDED.is_active,
    updated_at = clock_timestamp()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_upsert_compliance_rule(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_upsert_compliance_rule(JSONB) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_list_sellers(
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'seller', to_jsonb(s),
      'licences', COALESCE((
        SELECT jsonb_agg(to_jsonb(l) ORDER BY l.valid_until DESC)
        FROM public.agri_input_seller_licences l
        WHERE l.seller_profile_id = s.id
      ), '[]'::jsonb),
      'documents', COALESCE((
        SELECT jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC)
        FROM public.agri_input_documents d
        WHERE (d.entity_type = 'SELLER_PROFILE' AND d.entity_id = s.id)
           OR (d.entity_type = 'SELLER_LICENCE' AND d.entity_id IN (
             SELECT sl.id FROM public.agri_input_seller_licences sl WHERE sl.seller_profile_id = s.id
           ))
      ), '[]'::jsonb)
    ) AS row_data
    FROM public.agri_input_seller_profiles s
    WHERE (p_status IS NULL OR p_status = 'ALL' OR s.verification_status = p_status)
    ORDER BY s.updated_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300)
  ) sub;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_list_sellers(VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_list_sellers(VARCHAR, INTEGER) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_review_seller(
  p_seller_id UUID,
  p_new_status VARCHAR,
  p_notes TEXT,
  p_reason TEXT,
  p_expires_at DATE,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_seller_profiles;
BEGIN
  UPDATE public.agri_input_seller_profiles
  SET verification_status = p_new_status,
      verification_notes = COALESCE(p_notes, verification_notes),
      rejection_or_suspension_reason = CASE
        WHEN p_new_status IN ('REJECTED', 'SUSPENDED', 'EXPIRED') THEN COALESCE(p_reason, p_notes)
        ELSE rejection_or_suspension_reason
      END,
      verified_by_user_id = CASE WHEN p_new_status = 'VERIFIED' THEN p_admin_user_id ELSE verified_by_user_id END,
      verified_at = CASE WHEN p_new_status = 'VERIFIED' THEN clock_timestamp() ELSE verified_at END,
      expires_at = COALESCE(p_expires_at, expires_at),
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_seller_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- If seller is suspended, rejected, or expired, suspend active published listings immediately
  -- while preserving all historical orders intact.
  IF p_new_status IN ('SUSPENDED', 'REJECTED', 'EXPIRED') THEN
    UPDATE public.agri_input_products
    SET listing_status = 'SUSPENDED',
        review_notes = format('Automatically suspended because seller status changed to %s.', p_new_status),
        version = version + 1,
        updated_at = clock_timestamp()
    WHERE seller_profile_id = p_seller_id
      AND listing_status IN ('PUBLISHED', 'PENDING_REVIEW', 'PAUSED');
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_review_seller(UUID, VARCHAR, TEXT, TEXT, DATE, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_review_seller(UUID, VARCHAR, TEXT, TEXT, DATE, UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_review_licence(
  p_licence_id UUID,
  p_new_status VARCHAR,
  p_notes TEXT,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_seller_licences;
BEGIN
  UPDATE public.agri_input_seller_licences
  SET verification_status = p_new_status,
      verification_notes = COALESCE(p_notes, verification_notes),
      verified_by_user_id = p_admin_user_id,
      verified_at = clock_timestamp(),
      updated_at = clock_timestamp()
  WHERE id = p_licence_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_review_licence(UUID, VARCHAR, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_review_licence(UUID, VARCHAR, TEXT, UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_list_products(
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'product', to_jsonb(p),
      'category', to_jsonb(c),
      'seller', to_jsonb(s),
      'productDocuments', COALESCE((
        SELECT jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC)
        FROM public.agri_input_documents d
        WHERE d.entity_type = 'PRODUCT' AND d.entity_id = p.id
      ), '[]'::jsonb)
    ) AS row_data
    FROM public.agri_input_products p
    INNER JOIN public.agri_input_categories c ON c.id = p.category_id
    INNER JOIN public.agri_input_seller_profiles s ON s.id = p.seller_profile_id
    WHERE (p_status IS NULL OR p_status = 'ALL' OR p.listing_status = p_status)
    ORDER BY p.updated_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300)
  ) sub;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_list_products(VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_list_products(VARCHAR, INTEGER) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_review_product(
  p_product_id UUID,
  p_new_status VARCHAR,
  p_notes TEXT,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_products;
BEGIN
  UPDATE public.agri_input_products
  SET listing_status = p_new_status,
      review_notes = COALESCE(p_notes, review_notes),
      reviewed_by_user_id = p_admin_user_id,
      reviewed_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_product_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_review_product(UUID, VARCHAR, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_review_product(UUID, VARCHAR, TEXT, UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_review_organic_eligibility(
  p_product_id UUID,
  p_pgs_status VARCHAR,
  p_npop_status VARCHAR,
  p_source VARCHAR,
  p_notes TEXT,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_products;
BEGIN
  UPDATE public.agri_input_products
  SET pgs_india_eligibility_status = COALESCE(p_pgs_status, pgs_india_eligibility_status),
      npop_eligibility_status = COALESCE(p_npop_status, npop_eligibility_status),
      organic_eligibility_source = COALESCE(p_source, organic_eligibility_source),
      organic_eligibility_notes = COALESCE(p_notes, organic_eligibility_notes),
      organic_eligibility_verified_by_user_id = p_admin_user_id,
      organic_eligibility_verified_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_product_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_review_organic_eligibility(UUID, VARCHAR, VARCHAR, VARCHAR, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_review_organic_eligibility(UUID, VARCHAR, VARCHAR, VARCHAR, TEXT, UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_list_complaints(
  p_status VARCHAR DEFAULT NULL,
  p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_data), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'complaint', to_jsonb(c),
      'product_name', p.product_name,
      'seller_business_name', s.business_name
    ) AS row_data
    FROM public.agri_input_product_complaints c
    INNER JOIN public.agri_input_products p ON p.id = c.product_id
    INNER JOIN public.agri_input_seller_profiles s ON s.id = c.seller_profile_id
    WHERE (p_status IS NULL OR p_status = 'ALL' OR c.investigation_status = p_status)
    ORDER BY c.updated_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300)
  ) sub;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_list_complaints(VARCHAR, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_list_complaints(VARCHAR, INTEGER) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_update_complaint(
  p_complaint_id UUID,
  p_new_status VARCHAR,
  p_admin_notes TEXT,
  p_confirmed_counterfeit_by_authority BOOLEAN,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_product_complaints;
BEGIN
  UPDATE public.agri_input_product_complaints
  SET investigation_status = COALESCE(p_new_status, investigation_status),
      admin_investigation_notes = COALESCE(p_admin_notes, admin_investigation_notes),
      confirmed_counterfeit_by_authority = COALESCE(p_confirmed_counterfeit_by_authority, confirmed_counterfeit_by_authority),
      resolved_by_user_id = CASE
        WHEN p_new_status IN ('RESOLVED_REFUNDED', 'RESOLVED_REPLACED', 'DISMISSED', 'ESCALATED_REGULATORY') THEN p_admin_user_id
        ELSE resolved_by_user_id
      END,
      resolved_at = CASE
        WHEN p_new_status IN ('RESOLVED_REFUNDED', 'RESOLVED_REPLACED', 'DISMISSED', 'ESCALATED_REGULATORY') THEN clock_timestamp()
        ELSE resolved_at
      END,
      version = version + 1,
      updated_at = clock_timestamp()
  WHERE id = p_complaint_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_update_complaint(UUID, VARCHAR, TEXT, BOOLEAN, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_update_complaint(UUID, VARCHAR, TEXT, BOOLEAN, UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_get_document(
  p_document_id UUID
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT to_jsonb(d)
  FROM public.agri_input_documents d
  WHERE d.id = p_document_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_get_document(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_get_document(UUID) TO argon_app_user;

CREATE OR REPLACE FUNCTION public.app_gc15_admin_review_document(
  p_document_id UUID,
  p_status VARCHAR,
  p_notes TEXT,
  p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agri_input_documents;
BEGIN
  UPDATE public.agri_input_documents
  SET verification_status = p_status,
      verification_notes = COALESCE(p_notes, verification_notes),
      verified_by_user_id = p_admin_user_id,
      verified_at = clock_timestamp()
  WHERE id = p_document_id
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.app_gc15_admin_review_document(UUID, VARCHAR, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_gc15_admin_review_document(UUID, VARCHAR, TEXT, UUID) TO argon_app_user;

-- 14. IDEMPOTENT SEED OF THE 8 CONFIGURABLE AGRICULTURAL INPUT CATEGORIES (ZERO FAKE PRODUCTS OR SELLERS)
INSERT INTO public.agri_input_categories (
  id, category_code, category_name, category_name_hi, category_name_mr,
  description, subcategories_json, mandatory_attributes_json,
  required_seller_licence_types_json, required_product_doc_types_json,
  requires_batch_number, requires_mfg_expiry_dates, default_gst_rate_bps,
  organic_scheme_review_required, display_order, is_active
) VALUES
(
  '01950000-0015-7000-8000-000000000001'::UUID,
  'ORGANIC_MANURE_COMPOST',
  'Organic Manure & Compost',
  'जैविक खाद एवं कम्पोस्ट',
  'सेंद्रिय खत व कंपोस्ट',
  'Farmyard manure, enriched compost, neem cake, pressmud compost, and city/agri-residue organic manures.',
  '["Farmyard Manure (FYM)","Neem Cake","Enriched Compost","Phosphate Rich Organic Manure (PROM)","Castor Cake"]'::jsonb,
  '["organic_carbon_pct","moisture_pct","source_material"]'::jsonb,
  '[]'::jsonb,
  '["PRODUCT_SPEC_SHEET"]'::jsonb,
  TRUE, TRUE, 0, TRUE, 1, TRUE
),
(
  '01950000-0015-7000-8000-000000000002'::UUID,
  'VERMICOMPOST',
  'Vermicompost',
  'वर्मीकम्पोस्ट (केंचुआ खाद)',
  'गांडूळ खत (व्हर्मीकंपोस्ट)',
  'Earthworm-processed organic compost with declared moisture, organic carbon, and nutrient profile.',
  '["Standard Vermicompost","Enriched Vermicompost","Vermiwash"]'::jsonb,
  '["organic_carbon_pct","moisture_pct","earthworm_species_or_process"]'::jsonb,
  '[]'::jsonb,
  '["PRODUCT_SPEC_SHEET"]'::jsonb,
  TRUE, TRUE, 0, TRUE, 2, TRUE
),
(
  '01950000-0015-7000-8000-000000000003'::UUID,
  'SEEDS_PLANTING_MATERIAL',
  'Seeds & Planting Material',
  'बीज एवं रोपण सामग्री',
  'बियाणे व रोपवाटिका साहित्य',
  'Certified seeds, truthfully labelled seeds, heirloom/open-pollinated seeds, saplings, and tissue-culture planting material.',
  '["Certified Seeds","Truthfully Labelled Seeds","Open-Pollinated / Desi Seeds","Vegetable Seedlings","Fruit Saplings & Grafts"]'::jsonb,
  '["crop_species","variety_name","germination_pct","purity_pct","seed_treatment_status"]'::jsonb,
  '["SEED_LICENCE"]'::jsonb,
  '["PRODUCT_SPEC_SHEET","PACKAGING_LABEL"]'::jsonb,
  TRUE, TRUE, 0, TRUE, 3, TRUE
),
(
  '01950000-0015-7000-8000-000000000004'::UUID,
  'BIOFERTILISERS',
  'Biofertilisers',
  'जैव उर्वरक (बायोफर्टिलाइज़र)',
  'जिवाणू खते (बायोफर्टिलायझर्स)',
  'Rhizobium, Azotobacter, Azospirillum, PSB, KMB, and mycorrhizal microbial inoculants regulated under FCO.',
  '["Nitrogen-Fixing (Rhizobium / Azotobacter / Azospirillum)","Phosphate Solubilising Bacteria (PSB)","Potash Mobilising Bacteria (KMB)","Mycorrhiza (VAM)","NPK Consortia"]'::jsonb,
  '["microbial_strain","cfu_count_per_gram_or_ml","carrier_base"]'::jsonb,
  '["FERTILISER_LICENCE"]'::jsonb,
  '["PRODUCT_SPEC_SHEET","LAB_TEST_REPORT"]'::jsonb,
  TRUE, TRUE, 500, TRUE, 4, TRUE
),
(
  '01950000-0015-7000-8000-000000000005'::UUID,
  'FERTILISERS_SOIL_NUTRIENTS',
  'Fertilisers & Soil Nutrients',
  'उर्वरक एवं मृदा पोषक तत्व',
  'रासायनिक खते व मृदा पोषकद्रव्ये',
  'FCO-regulated fertilisers, micronutrients, water-soluble grades, and mineral soil nutrition inputs.',
  '["NPK Water-Soluble Fertilisers","Micronutrient Mixtures","Secondary Nutrients (Ca/Mg/S)","Specialty Soil Nutrients"]'::jsonb,
  '["npk_or_nutrient_grade","fco_schedule_grade","application_dosage"]'::jsonb,
  '["FERTILISER_LICENCE"]'::jsonb,
  '["PRODUCT_SPEC_SHEET","PACKAGING_LABEL"]'::jsonb,
  TRUE, TRUE, 500, TRUE, 5, TRUE
),
(
  '01950000-0015-7000-8000-000000000006'::UUID,
  'BIOPESTICIDES_BIOLOGICAL_CONTROL',
  'Biopesticides & Biological Pest Control',
  'जैव कीटनाशक एवं जैविक कीट नियंत्रण',
  'जैविक कीटकनाशके व जैविक कीड नियंत्रण',
  'Neem-based botanical formulations, Trichoderma, Pseudomonas, Beauveria, NPV, and pheromone traps.',
  '["Neem / Azadirachtin Formulations","Trichoderma / Bio-fungicides","Beauveria / Metarhizium / Bio-insecticides","Pheromone Traps & Lures","Sticky Traps"]'::jsonb,
  '["active_ingredient_or_strain","cibrc_or_registration_note","target_pests_or_diseases"]'::jsonb,
  '["INSECTICIDE_PESTICIDE_LICENCE"]'::jsonb,
  '["PRODUCT_SPEC_SHEET","PACKAGING_LABEL","LAB_TEST_REPORT"]'::jsonb,
  TRUE, TRUE, 1200, TRUE, 6, TRUE
),
(
  '01950000-0015-7000-8000-000000000007'::UUID,
  'SOIL_AMENDMENTS',
  'Soil Amendments',
  'मृदा सुधारक',
  'माती सुधारक (सॉईल अमेंडमेंट्स)',
  'Agricultural gypsum, lime, dolomite, biochar, humic substances, and soil conditioners for pH and structure.',
  '["Agricultural Gypsum","Agricultural Lime / Dolomite","Biochar","Humic & Fulvic Conditioners","Coco Peat & Growing Media"]'::jsonb,
  '["primary_mineral_or_composition","ph_effect_or_target_soil","application_rate"]'::jsonb,
  '[]'::jsonb,
  '["PRODUCT_SPEC_SHEET"]'::jsonb,
  TRUE, FALSE, 500, TRUE, 7, TRUE
),
(
  '01950000-0015-7000-8000-000000000008'::UUID,
  'OTHER_PERMITTED_INPUTS',
  'Other Permitted Agricultural Inputs',
  'अन्य अनुमत कृषि आदान',
  'इतर परवानगीकृत कृषी निविष्ठा',
  'Mulch films, shade nets, drip fittings, crop-protection nets, and other permitted agricultural supplies.',
  '["Mulching Sheets","Shade Nets & Insect Nets","Drip & Micro-Irrigation Accessories","Composting Cultures & Drums"]'::jsonb,
  '["material_specification","standard_or_grade"]'::jsonb,
  '[]'::jsonb,
  '["PRODUCT_SPEC_SHEET"]'::jsonb,
  FALSE, FALSE, 1200, FALSE, 8, TRUE
)
ON CONFLICT (category_code) DO NOTHING;

-- 15. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS WITH GC-15 TABLES
CREATE OR REPLACE FUNCTION public.app_migrator_export_table_rows(
  p_table_name VARCHAR
)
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
    'agri_input_categories', 'agri_input_compliance_rules',
    'agri_input_seller_profiles', 'agri_input_seller_licences',
    'agri_input_documents', 'agri_input_products',
    'agri_input_cart_items', 'agri_input_bulk_rfqs',
    'agri_input_bulk_quotations', 'agri_input_product_complaints',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator export: %', p_table_name;
  END IF;

  RETURN QUERY EXECUTE format('SELECT to_jsonb(t) AS row_json FROM public.%I t', p_table_name);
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
    'agri_input_categories', 'agri_input_compliance_rules',
    'agri_input_seller_profiles', 'agri_input_seller_licences',
    'agri_input_documents', 'agri_input_products',
    'agri_input_cart_items', 'agri_input_bulk_rfqs',
    'agri_input_bulk_quotations', 'agri_input_product_complaints',
    'domain_audit_events'
  ) THEN
    RAISE EXCEPTION 'Invalid table name for migrator reconciliation: %', p_table_name;
  END IF;

  IF p_table_name = 'tenants' THEN
    v_tenant_id := p_row_json->>'id';
  ELSIF p_table_name IN (
    'marketplace_enquiries', 'marketplace_enquiry_responses',
    'marketplace_rfqs', 'marketplace_quotations', 'marketplace_quotation_versions',
    'marketplace_negotiation_events', 'marketplace_orders', 'marketplace_order_line_items',
    'produce_inventory_reservations', 'marketplace_order_cancellation_requests',
    'marketplace_order_history', 'marketplace_payment_transactions',
    'marketplace_payment_events', 'marketplace_payment_reconciliation',
    'marketplace_commission_entries', 'marketplace_farmer_payables',
    'marketplace_refund_requests', 'marketplace_refund_transactions',
    'marketplace_payment_webhook_events', 'marketplace_reconciliation_exceptions',
    'marketplace_provider_fee_records', 'marketplace_shipments',
    'marketplace_shipment_assignments', 'marketplace_shipment_status_history',
    'marketplace_pickup_confirmations', 'marketplace_delivery_confirmations',
    'marketplace_shipment_proof_media', 'marketplace_order_quantity_reconciliations',
    'marketplace_delivery_exceptions', 'marketplace_transport_charges'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'farmer_tenant_id', p_row_json->>'buyer_tenant_id', p_row_json->>'transporter_tenant_id');
  ELSIF p_table_name IN (
    'agri_input_bulk_rfqs', 'agri_input_bulk_quotations', 'agri_input_product_complaints'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'buyer_tenant_id', p_row_json->>'seller_tenant_id');
  ELSIF p_table_name IN (
    'marketplace_settlement_batches', 'marketplace_settlement_items',
    'marketplace_settlement_events', 'marketplace_payout_execution_attempts'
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
    'government_scheme_catalog',
    'agri_input_categories',
    'agri_input_compliance_rules'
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
