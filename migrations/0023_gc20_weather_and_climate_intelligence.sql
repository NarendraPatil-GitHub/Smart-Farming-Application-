-- ============================================================================
-- Migration: 0023_gc20_weather_and_climate_intelligence.sql
-- Work Unit: GC-20 (Weather & Climate Intelligence Platform)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16-18 / Cloud SQL)
-- Purpose:
--   1. Additively extend public.in_app_notifications (reusing GC-19's table)
--      and public.reminder_schedules with the WEATHER_CLIMATE_ALERT category
--      and 5 GC-20 weather alert notification types.
--   2. Create 4 strictly necessary, UUID-PK, ENABLE+FORCE RLS GC-20 tables:
--        - weather_location_preferences
--        - weather_forecast_snapshots
--        - weather_alert_events
--        - weather_provider_status
--   3. Enforce foreign-key integrity, location/timestamp lookup indexes,
--      data retention timestamps, and least-privilege grants to argon_app_user.
--   4. Extend migrator snapshot export & reconciliation whitelists to 127
--      domain tables in acyclic FK order (preserving GC-05.3 backup coverage).
-- ============================================================================

-- 1. ADDITIVELY EXTEND GC-19 in_app_notifications & reminder_schedules FOR WEATHER ALERTS
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.in_app_notifications'::regclass
      AND contype = 'c'
      AND (
        conname IN ('chk_in_app_notifications_category', 'chk_in_app_notifications_type')
        OR pg_get_constraintdef(oid) LIKE '%notification_type%'
        OR pg_get_constraintdef(oid) LIKE '%category%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.in_app_notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_category
  CHECK (category IN (
    'CROP_CYCLE_REMINDER',
    'FARMING_ACTIVITY_REMINDER',
    'IRRIGATION_REMINDER',
    'FERTILISER_NUTRIENT_REMINDER',
    'PEST_DISEASE_INSPECTION_REMINDER',
    'HARVEST_READINESS_REMINDER',
    'MARKETPLACE_ENQUIRY_QUOTATION',
    'ORDER_DISPATCH_DELIVERY',
    'PAYMENT_REFUND_STATUS',
    'FPO_GROUP_ANNOUNCEMENT',
    'ACCOUNT_SUBSCRIPTION',
    'WEATHER_CLIMATE_ALERT'
  ));

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_type
  CHECK (notification_type IN (
    -- GC-08..GC-18 existing notification types (preserved verbatim)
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
    'GOVERNMENT_SCHEME_DEADLINE_ALERT',
    'INPUT_SELLER_VERIFICATION_UPDATED',
    'INPUT_PRODUCT_REVIEW_UPDATED',
    'INPUT_ORDER_PLACED',
    'INPUT_ORDER_CONFIRMED',
    'INPUT_BULK_RFQ_RECEIVED',
    'INPUT_BULK_QUOTATION_RECEIVED',
    'INPUT_COMPLAINT_UPDATED',
    'AGRI_INPUT_SELLER_VERIFICATION_UPDATED',
    'AGRI_INPUT_PRODUCT_REVIEW_UPDATED',
    'AGRI_INPUT_ORDER_PLACED',
    'AGRI_INPUT_ORDER_STATUS_UPDATED',
    'AGRI_INPUT_BULK_RFQ_CREATED',
    'AGRI_INPUT_BULK_QUOTATION_UPDATED',
    'AGRI_INPUT_COMPLAINT_UPDATED',
    'FPO_REGISTRATION_UPDATED',
    'FPO_MEMBERSHIP_INVITED',
    'FPO_CONSENT_UPDATED',
    'FPO_PROCUREMENT_DISTRIBUTION_UPDATED',
    'FPO_COLLECTION_SCHEDULED',
    'FPO_PRODUCE_AGGREGATED',
    'FPO_COLLECTIVE_LISTING_PUBLISHED',
    'FPO_FINANCIAL_STATEMENT_PUBLISHED',
    'FPO_GOVERNANCE_APPROVAL_UPDATED',
    'SUBSCRIPTION_TRIAL_STARTED',
    'SUBSCRIPTION_TRIAL_EXPIRY_APPROACHING',
    'SUBSCRIPTION_TRIAL_EXPIRED',
    'SUBSCRIPTION_ACTIVATED',
    'SUBSCRIPTION_PAYMENT_PENDING',
    'SUBSCRIPTION_PAYMENT_SUCCESSFUL',
    'SUBSCRIPTION_PAYMENT_FAILED',
    'SUBSCRIPTION_RENEWAL_APPROACHING',
    'SUBSCRIPTION_RENEWAL_COMPLETED',
    'SUBSCRIPTION_CANCELLED',
    'SUBSCRIPTION_SUSPENDED',
    'SUBSCRIPTION_PLAN_CHANGED',
    'SUBSCRIPTION_USAGE_APPROACHING_LIMIT',
    'SUBSCRIPTION_USAGE_LIMIT_REACHED',
    'DISPUTE_SUBMITTED',
    'DISPUTE_FARMER_RESPONSE_REQUIRED',
    'DISPUTE_FARMER_RESPONSE_RECEIVED',
    'DISPUTE_BUYER_RESPONSE_REQUIRED',
    'DISPUTE_EVIDENCE_REQUESTED',
    'DISPUTE_ESCALATED',
    'DISPUTE_RESOLUTION_PROPOSED',
    'DISPUTE_RESOLUTION_DECIDED',
    'RETURN_REQUEST_DECIDED',
    'RETURN_PICKUP_SCHEDULED',
    'DISPUTE_REFUND_INITIATED',
    'DISPUTE_REFUND_COMPLETED_OR_FAILED',
    'DISPUTE_CLOSED',
    -- GC-19 Farmer Notifications, Alerts & Smart Reminders types
    'CROP_CYCLE_CREATED',
    'CROP_CYCLE_STATUS_CHANGED',
    'FARM_ACTIVITY_RECORDED',
    'IRRIGATION_ACTIVITY_RECORDED',
    'FERTILISER_ACTIVITY_RECORDED',
    'PEST_INSPECTION_ACTIVITY_RECORDED',
    'HARVEST_RECORDED',
    'REMINDER_DUE',
    'REMINDER_OVERDUE',
    'REMINDER_SNOOZED',
    'IRRIGATION_REMINDER_DUE',
    'FERTILISER_REMINDER_DUE',
    'PEST_INSPECTION_REMINDER_DUE',
    'HARVEST_READINESS_REMINDER_DUE',
    'FPO_GROUP_ANNOUNCEMENT_POSTED',
    'QUOTA_WARNING_ALERT',
    'ACCOUNT_SECURITY_NOTICE',
    -- GC-20 Weather & Climate Alert types
    'WEATHER_HEAVY_RAIN_ALERT',
    'WEATHER_HEAT_ALERT',
    'WEATHER_COLD_ALERT',
    'WEATHER_STRONG_WIND_ALERT',
    'WEATHER_SEVERE_STORM_ALERT'
  ));

-- Update GC-19 category inference trigger to recognize GC-20 WEATHER_* notifications
CREATE OR REPLACE FUNCTION public.app_gc19_infer_in_app_notification_category()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.category IS NULL OR NEW.category = 'ACCOUNT_SUBSCRIPTION' THEN
    IF NEW.notification_type LIKE 'WEATHER_%' THEN
      NEW.category := 'WEATHER_CLIMATE_ALERT';
    ELSIF NEW.notification_type IN ('CROP_CYCLE_CREATED', 'CROP_CYCLE_STATUS_CHANGED') THEN
      NEW.category := 'CROP_CYCLE_REMINDER';
    ELSIF NEW.notification_type IN ('IRRIGATION_ACTIVITY_RECORDED', 'IRRIGATION_REMINDER_DUE') THEN
      NEW.category := 'IRRIGATION_REMINDER';
    ELSIF NEW.notification_type IN ('FERTILISER_ACTIVITY_RECORDED', 'FERTILISER_REMINDER_DUE') THEN
      NEW.category := 'FERTILISER_NUTRIENT_REMINDER';
    ELSIF NEW.notification_type IN ('PEST_INSPECTION_ACTIVITY_RECORDED', 'PEST_INSPECTION_REMINDER_DUE') THEN
      NEW.category := 'PEST_DISEASE_INSPECTION_REMINDER';
    ELSIF NEW.notification_type IN ('HARVEST_RECORDED', 'HARVEST_READINESS_REMINDER_DUE') THEN
      NEW.category := 'HARVEST_READINESS_REMINDER';
    ELSIF NEW.notification_type IN ('FARM_ACTIVITY_RECORDED', 'REMINDER_DUE', 'REMINDER_OVERDUE', 'REMINDER_SNOOZED') THEN
      NEW.category := 'FARMING_ACTIVITY_REMINDER';
    ELSIF NEW.notification_type IN (
      'NEW_ENQUIRY_RECEIVED', 'FARMER_RESPONSE_RECEIVED', 'ENQUIRY_DECLINED', 'ENQUIRY_CANCELLED',
      'RFQ_CREATED', 'RFQ_CANCELLED', 'QUOTATION_RECEIVED', 'QUOTATION_REVISED',
      'QUOTATION_COUNTEROFFER_RECEIVED', 'QUOTATION_ACCEPTED', 'QUOTATION_REJECTED',
      'QUOTATION_EXPIRED', 'QUOTATION_WITHDRAWN', 'INPUT_BULK_RFQ_RECEIVED',
      'INPUT_BULK_QUOTATION_RECEIVED', 'AGRI_INPUT_BULK_RFQ_CREATED', 'AGRI_INPUT_BULK_QUOTATION_UPDATED'
    ) THEN
      NEW.category := 'MARKETPLACE_ENQUIRY_QUOTATION';
    ELSIF NEW.notification_type IN (
      'PAYMENT_INITIATED', 'PAYMENT_PENDING', 'PAYMENT_SUCCESSFUL', 'PAYMENT_FAILED',
      'PAYMENT_RECEIVED', 'REFUND_INITIATED', 'REFUND_COMPLETED', 'REFUND_FAILED',
      'SETTLEMENT_APPROVED', 'SETTLEMENT_PROCESSED', 'SETTLEMENT_FAILED',
      'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED', 'BANK_VERIFICATION_COMPLETED',
      'PAYOUT_INITIATED', 'PAYOUT_SUCCESSFUL', 'PAYOUT_FAILED', 'SETTLEMENT_DISCREPANCY',
      'DISPUTE_REFUND_INITIATED', 'DISPUTE_REFUND_COMPLETED_OR_FAILED'
    ) THEN
      NEW.category := 'PAYMENT_REFUND_STATUS';
    ELSIF NEW.notification_type IN (
      'ORDER_AWAITING_CONFIRMATION', 'ORDER_CONFIRMED', 'ORDER_REJECTED', 'ORDER_STATUS_CHANGED',
      'ORDER_CANCELLATION_REQUESTED', 'ORDER_CANCELLATION_DECIDED', 'ORDER_DISPUTE_UPDATED',
      'SHIPMENT_CREATED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED', 'PICKUP_CONFIRMED',
      'SHIPMENT_DISPATCHED', 'SHIPMENT_DELAYED', 'SHIPMENT_ARRIVED', 'DELIVERY_AWAITING_CONFIRMATION',
      'DELIVERY_CONFIRMED', 'PARTIAL_DELIVERY_RECORDED', 'DELIVERY_FAILED', 'DELIVERY_DISPUTE_UPDATED',
      'INPUT_ORDER_PLACED', 'INPUT_ORDER_CONFIRMED', 'AGRI_INPUT_ORDER_PLACED',
      'AGRI_INPUT_ORDER_STATUS_UPDATED', 'RETURN_REQUEST_DECIDED', 'RETURN_PICKUP_SCHEDULED',
      'DISPUTE_SUBMITTED', 'DISPUTE_FARMER_RESPONSE_REQUIRED', 'DISPUTE_FARMER_RESPONSE_RECEIVED',
      'DISPUTE_BUYER_RESPONSE_REQUIRED', 'DISPUTE_EVIDENCE_REQUESTED', 'DISPUTE_ESCALATED',
      'DISPUTE_RESOLUTION_PROPOSED', 'DISPUTE_RESOLUTION_DECIDED', 'DISPUTE_CLOSED'
    ) THEN
      NEW.category := 'ORDER_DISPATCH_DELIVERY';
    ELSIF NEW.notification_type LIKE 'FPO_%' OR NEW.notification_type = 'FARMER_GROUP_MEMBERSHIP_UPDATED' THEN
      NEW.category := 'FPO_GROUP_ANNOUNCEMENT';
    ELSE
      NEW.category := 'ACCOUNT_SUBSCRIPTION';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Extend reminder_schedules category CHECK constraint so weather-linked reminders are valid
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.reminder_schedules'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.reminder_schedules DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.reminder_schedules
  ADD CONSTRAINT chk_reminder_schedules_category
  CHECK (category IN (
    'CROP_CYCLE_REMINDER',
    'FARMING_ACTIVITY_REMINDER',
    'IRRIGATION_REMINDER',
    'FERTILISER_NUTRIENT_REMINDER',
    'PEST_DISEASE_INSPECTION_REMINDER',
    'HARVEST_READINESS_REMINDER',
    'MARKETPLACE_ENQUIRY_QUOTATION',
    'ORDER_DISPATCH_DELIVERY',
    'PAYMENT_REFUND_STATUS',
    'FPO_GROUP_ANNOUNCEMENT',
    'ACCOUNT_SUBSCRIPTION',
    'WEATHER_CLIMATE_ALERT'
  ));

-- 2. WEATHER LOCATION PREFERENCES (Default Farm/Plot & Manual Location Fallback)
CREATE TABLE IF NOT EXISTS public.weather_location_preferences (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  default_farm_id UUID NULL REFERENCES public.farms(id) ON DELETE SET NULL,
  default_plot_id UUID NULL REFERENCES public.plots(id) ON DELETE SET NULL,
  manual_location_name VARCHAR(160) NULL,
  manual_latitude NUMERIC(9, 6) NULL
    CHECK (manual_latitude IS NULL OR (manual_latitude >= -90 AND manual_latitude <= 90)),
  manual_longitude NUMERIC(9, 6) NULL
    CHECK (manual_longitude IS NULL OR (manual_longitude >= -180 AND manual_longitude <= 180)),
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_temp_unit VARCHAR(8) NOT NULL DEFAULT 'C'
    CHECK (preferred_temp_unit IN ('C', 'F')),
  preferred_wind_unit VARCHAR(8) NOT NULL DEFAULT 'KMH'
    CHECK (preferred_wind_unit IN ('KMH', 'MS')),
  weather_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_weather_location_pref_tenant_user UNIQUE (tenant_id, user_id),
  CONSTRAINT chk_weather_manual_coords_pair CHECK (
    (manual_latitude IS NULL AND manual_longitude IS NULL)
    OR (manual_latitude IS NOT NULL AND manual_longitude IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_weather_location_pref_tenant_user
  ON public.weather_location_preferences (tenant_id, user_id);

-- 3. WEATHER FORECAST SNAPSHOTS (PostgreSQL-Backed Weather Cache, Zero Redis)
CREATE TABLE IF NOT EXISTS public.weather_forecast_snapshots (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE SET NULL,
  plot_id UUID NULL REFERENCES public.plots(id) ON DELETE SET NULL,
  location_key VARCHAR(96) NOT NULL,
  snapshot_type VARCHAR(24) NOT NULL
    CHECK (snapshot_type IN ('FORECAST_BUNDLE', 'HISTORICAL_DAILY')),
  provider_id VARCHAR(48) NOT NULL,
  provider_attribution TEXT NOT NULL,
  latitude NUMERIC(9, 6) NOT NULL
    CHECK (latitude >= -90 AND latitude <= 90),
  longitude NUMERIC(9, 6) NOT NULL
    CHECK (longitude >= -180 AND longitude <= 180),
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  data_source_type VARCHAR(24) NOT NULL DEFAULT 'MODEL_FORECAST'
    CHECK (data_source_type IN ('OBSERVATION', 'MODEL_FORECAST', 'SATELLITE_HISTORICAL')),
  data_quality_status VARCHAR(24) NOT NULL DEFAULT 'VERIFIED'
    CHECK (data_quality_status IN ('VERIFIED', 'DEGRADED', 'STALE')),
  forecast_issued_at TIMESTAMPTZ NULL,
  observed_at TIMESTAMPTZ NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  http_last_modified VARCHAR(64) NULL,
  units_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  normalized_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  retention_expires_at TIMESTAMPTZ NOT NULL DEFAULT (clock_timestamp() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_weather_snapshot_tenant_loc_type_provider
    UNIQUE (tenant_id, location_key, snapshot_type, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_weather_snapshots_tenant_loc_expires
  ON public.weather_forecast_snapshots (tenant_id, location_key, snapshot_type, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_weather_snapshots_tenant_farm_plot
  ON public.weather_forecast_snapshots (tenant_id, farm_id, plot_id, retrieved_at DESC);

CREATE INDEX IF NOT EXISTS idx_weather_snapshots_retention
  ON public.weather_forecast_snapshots (retention_expires_at);

-- 4. WEATHER ALERT EVENTS (Deduplicated Verified / Forecast-Threshold Alerts)
CREATE TABLE IF NOT EXISTS public.weather_alert_events (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE SET NULL,
  plot_id UUID NULL REFERENCES public.plots(id) ON DELETE SET NULL,
  location_key VARCHAR(96) NOT NULL,
  alert_type VARCHAR(40) NOT NULL
    CHECK (alert_type IN (
      'HEAVY_RAINFALL',
      'HEATWAVE',
      'COLD_WAVE',
      'STRONG_WIND',
      'THUNDERSTORM',
      'FLOOD_WARNING'
    )),
  severity VARCHAR(16) NOT NULL
    CHECK (severity IN ('ADVISORY', 'WATCH', 'WARNING', 'EXTREME')),
  source_kind VARCHAR(32) NOT NULL
    CHECK (source_kind IN ('AUTHORITATIVE_GOV_ALERT', 'FORECAST_THRESHOLD_ADVISORY')),
  source_name VARCHAR(120) NOT NULL,
  provider_id VARCHAR(48) NOT NULL,
  dedup_key VARCHAR(180) NOT NULL,
  title_en VARCHAR(200) NOT NULL,
  title_hi VARCHAR(200) NOT NULL,
  title_mr VARCHAR(200) NOT NULL,
  summary_en TEXT NOT NULL,
  summary_hi TEXT NOT NULL,
  summary_mr TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  metrics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  notification_dispatched BOOLEAN NOT NULL DEFAULT FALSE,
  notification_id UUID NULL REFERENCES public.in_app_notifications(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_weather_alert_tenant_dedup UNIQUE (tenant_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_weather_alerts_tenant_loc_valid
  ON public.weather_alert_events (tenant_id, location_key, valid_until DESC);

CREATE INDEX IF NOT EXISTS idx_weather_alerts_tenant_farm_valid
  ON public.weather_alert_events (tenant_id, farm_id, valid_until DESC);

-- 5. WEATHER PROVIDER STATUS (Tenant-Scoped Provider Health, Freshness & Rate-Limit Tracking)
CREATE TABLE IF NOT EXISTS public.weather_provider_status (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  provider_id VARCHAR(48) NOT NULL,
  provider_name VARCHAR(120) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'HEALTHY'
    CHECK (status IN ('HEALTHY', 'DEGRADED', 'RATE_LIMITED', 'UNAVAILABLE')),
  last_success_at TIMESTAMPTZ NULL,
  last_failure_at TIMESTAMPTZ NULL,
  last_error_code VARCHAR(64) NULL,
  last_error_summary VARCHAR(255) NULL,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  rate_limit_reset_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_weather_provider_status_tenant_provider UNIQUE (tenant_id, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_weather_provider_status_tenant
  ON public.weather_provider_status (tenant_id, provider_id);

-- 6. ENABLE + FORCE ROW-LEVEL SECURITY ON ALL 4 NEW GC-20 TABLES
ALTER TABLE public.weather_location_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_location_preferences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_weather_location_preferences_isolation ON public.weather_location_preferences;
CREATE POLICY rls_weather_location_preferences_isolation ON public.weather_location_preferences
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.weather_forecast_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_forecast_snapshots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_weather_forecast_snapshots_isolation ON public.weather_forecast_snapshots;
CREATE POLICY rls_weather_forecast_snapshots_isolation ON public.weather_forecast_snapshots
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.weather_alert_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_alert_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_weather_alert_events_isolation ON public.weather_alert_events;
CREATE POLICY rls_weather_alert_events_isolation ON public.weather_alert_events
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.weather_provider_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_provider_status FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_weather_provider_status_isolation ON public.weather_provider_status;
CREATE POLICY rls_weather_provider_status_isolation ON public.weather_provider_status
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- 7. LEAST-PRIVILEGE GRANTS TO argon_app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.weather_location_preferences,
  public.weather_forecast_snapshots,
  public.weather_alert_events,
  public.weather_provider_status
TO argon_app_user;

-- 8. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS TO 127 DOMAIN TABLES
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
    'fpo_organisation_documents', 'fpo_membership_history',
    'fpo_member_asset_associations', 'fpo_collection_centres',
    'fpo_collection_schedules', 'fpo_produce_aggregations',
    'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations',
    'fpo_governance_approvals',
    'subscription_plans', 'subscription_plan_versions', 'subscription_promotions',
    'tenant_subscriptions', 'subscription_invoices', 'subscription_payments',
    'subscription_payment_webhook_events', 'subscription_entitlements',
    'subscription_usage_counters', 'subscription_events', 'subscription_trial_history',
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions',
    'user_notification_preferences', 'notification_device_subscriptions',
    'reminder_schedules', 'reminder_occurrences', 'notification_delivery_attempts',
    'weather_location_preferences', 'weather_forecast_snapshots',
    'weather_alert_events', 'weather_provider_status',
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
    'fpo_organisation_documents', 'fpo_membership_history',
    'fpo_member_asset_associations', 'fpo_collection_centres',
    'fpo_collection_schedules', 'fpo_produce_aggregations',
    'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations',
    'fpo_governance_approvals',
    'subscription_plans', 'subscription_plan_versions', 'subscription_promotions',
    'tenant_subscriptions', 'subscription_invoices', 'subscription_payments',
    'subscription_payment_webhook_events', 'subscription_entitlements',
    'subscription_usage_counters', 'subscription_events', 'subscription_trial_history',
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions',
    'user_notification_preferences', 'notification_device_subscriptions',
    'reminder_schedules', 'reminder_occurrences', 'notification_delivery_attempts',
    'weather_location_preferences', 'weather_forecast_snapshots',
    'weather_alert_events', 'weather_provider_status',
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
    'marketplace_delivery_exceptions', 'marketplace_transport_charges',
    'marketplace_disputes', 'marketplace_dispute_messages', 'marketplace_dispute_evidence',
    'marketplace_dispute_events', 'marketplace_return_requests', 'marketplace_return_items',
    'marketplace_return_events', 'marketplace_dispute_resolutions'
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
  ELSIF p_table_name IN (
    'farmer_group_profiles', 'fpo_organisation_documents', 'fpo_collection_centres', 'fpo_collection_schedules'
  ) THEN
    v_tenant_id := p_row_json->>'owner_tenant_id';
  ELSIF p_table_name IN (
    'farmer_group_memberships', 'fpo_membership_history', 'fpo_member_asset_associations',
    'fpo_produce_aggregations', 'fpo_inventory_movements', 'fpo_collective_listing_allocations',
    'fpo_input_procurement_distributions', 'fpo_member_financial_allocations'
  ) THEN
    v_tenant_id := COALESCE(p_row_json->>'group_owner_tenant_id', p_row_json->>'member_tenant_id');
  ELSIF p_table_name = 'fpo_governance_approvals' THEN
    v_tenant_id := p_row_json->>'group_owner_tenant_id';
  ELSIF p_table_name IN (
    'marketplace_provider_settlement_reports',
    'certification_organisations',
    'government_scheme_catalog',
    'agri_input_categories',
    'agri_input_compliance_rules',
    'subscription_plans',
    'subscription_plan_versions',
    'subscription_promotions',
    'subscription_payment_webhook_events'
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
