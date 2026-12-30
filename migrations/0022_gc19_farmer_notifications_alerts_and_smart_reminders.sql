-- ============================================================================
-- Migration: 0022_gc19_farmer_notifications_alerts_and_smart_reminders.sql
-- Work Unit: GC-19 (Farmer Notifications, Alerts & Smart Reminders)
-- @requires_postgis: false
-- Compatibility: Level A / Level C (PGLite WASM) & Level B / Level D (Native PostgreSQL 16-18 / Cloud SQL)
-- Purpose:
--   1. Additively extend public.in_app_notifications (reusing the existing table
--      without creating a duplicate notifications table) with GC-19 categories,
--      priorities, farm/plot/crop-cycle/reminder linkage, source event metadata,
--      archive state, and all GC-19 notification types & recipient roles.
--   2. Create 5 strictly necessary, UUID-keyed, RLS-protected GC-19 tables:
--        - user_notification_preferences
--        - notification_device_subscriptions
--        - reminder_schedules
--        - reminder_occurrences
--        - notification_delivery_attempts
--   3. Enforce ENABLE + FORCE ROW LEVEL SECURITY on all 5 new GC-19 tables,
--      appropriate indexes, foreign-key integrity, idempotency constraints,
--      and least-privilege grants to argon_app_user.
--   4. Extend migrator snapshot export & reconciliation whitelists with all
--      5 new GC-19 tables (123 total domain tables in acyclic FK order).
-- ============================================================================

-- 1. ADDITIVELY EXTEND EXISTING public.in_app_notifications (NO DUPLICATE TABLE)
ALTER TABLE public.in_app_notifications
  ADD COLUMN IF NOT EXISTS category VARCHAR(48) NOT NULL DEFAULT 'ACCOUNT_SUBSCRIPTION',
  ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN IF NOT EXISTS source_event_type VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS farm_id UUID NULL REFERENCES public.farms(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plot_id UUID NULL REFERENCES public.plots(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS crop_cycle_id UUID NULL REFERENCES public.crop_cycles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reminder_schedule_id UUID NULL,
  ADD COLUMN IF NOT EXISTS reminder_occurrence_id UUID NULL,
  ADD COLUMN IF NOT EXISTS action_url VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS dedup_key VARCHAR(160) NULL;

-- Drop legacy notification_type and recipient_role CHECK constraints safely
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
        pg_get_constraintdef(oid) LIKE '%notification_type%'
        OR pg_get_constraintdef(oid) LIKE '%recipient_role%'
        OR conname IN (
          'chk_in_app_notifications_category',
          'chk_in_app_notifications_priority'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE public.in_app_notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_recipient_role
  CHECK (recipient_role IN (
    'BUYER',
    'FARMER',
    'MODERATOR',
    'FPO_MANAGER',
    'TRANSPORTER',
    'PLATFORM_ADMIN',
    'WORKER'
  ));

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
    'ACCOUNT_SUBSCRIPTION'
  ));

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT chk_in_app_notifications_priority
  CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT'));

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
    'ACCOUNT_SECURITY_NOTICE'
  ));

-- Backfill accurate GC-19 categories on existing notifications
UPDATE public.in_app_notifications
SET category = CASE
  WHEN notification_type IN (
    'NEW_ENQUIRY_RECEIVED', 'FARMER_RESPONSE_RECEIVED', 'ENQUIRY_DECLINED', 'ENQUIRY_CANCELLED',
    'RFQ_CREATED', 'RFQ_CANCELLED', 'QUOTATION_RECEIVED', 'QUOTATION_REVISED',
    'QUOTATION_COUNTEROFFER_RECEIVED', 'QUOTATION_ACCEPTED', 'QUOTATION_REJECTED',
    'QUOTATION_EXPIRED', 'QUOTATION_WITHDRAWN', 'INPUT_BULK_RFQ_RECEIVED',
    'INPUT_BULK_QUOTATION_RECEIVED', 'AGRI_INPUT_BULK_RFQ_CREATED', 'AGRI_INPUT_BULK_QUOTATION_UPDATED'
  ) THEN 'MARKETPLACE_ENQUIRY_QUOTATION'
  WHEN notification_type IN (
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
  ) THEN 'ORDER_DISPATCH_DELIVERY'
  WHEN notification_type IN (
    'PAYMENT_INITIATED', 'PAYMENT_PENDING', 'PAYMENT_SUCCESSFUL', 'PAYMENT_FAILED',
    'PAYMENT_RECEIVED', 'REFUND_INITIATED', 'REFUND_COMPLETED', 'REFUND_FAILED',
    'SETTLEMENT_APPROVED', 'SETTLEMENT_PROCESSED', 'SETTLEMENT_FAILED',
    'PAYOUT_ACCOUNT_VERIFICATION_REQUIRED', 'BANK_VERIFICATION_COMPLETED',
    'PAYOUT_INITIATED', 'PAYOUT_SUCCESSFUL', 'PAYOUT_FAILED', 'SETTLEMENT_DISCREPANCY',
    'DISPUTE_REFUND_INITIATED', 'DISPUTE_REFUND_COMPLETED_OR_FAILED'
  ) THEN 'PAYMENT_REFUND_STATUS'
  WHEN notification_type LIKE 'FPO_%' OR notification_type = 'FARMER_GROUP_MEMBERSHIP_UPDATED'
    THEN 'FPO_GROUP_ANNOUNCEMENT'
  ELSE 'ACCOUNT_SUBSCRIPTION'
END
WHERE category = 'ACCOUNT_SUBSCRIPTION';

-- Auto-infer accurate GC-19 category for inserts from existing GC-08..GC-18 services
-- that omit the new category column (which defaults to ACCOUNT_SUBSCRIPTION).
CREATE OR REPLACE FUNCTION public.app_gc19_infer_in_app_notification_category()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.category IS NULL OR NEW.category = 'ACCOUNT_SUBSCRIPTION' THEN
    IF NEW.notification_type IN ('CROP_CYCLE_CREATED', 'CROP_CYCLE_STATUS_CHANGED') THEN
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

DROP TRIGGER IF EXISTS trg_in_app_notifications_infer_category ON public.in_app_notifications;
CREATE TRIGGER trg_in_app_notifications_infer_category
  BEFORE INSERT ON public.in_app_notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.app_gc19_infer_in_app_notification_category();

CREATE UNIQUE INDEX IF NOT EXISTS uq_in_app_notifications_dedup_key
  ON public.in_app_notifications (recipient_tenant_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_cat_prio
  ON public.in_app_notifications (recipient_tenant_id, recipient_user_id, category, priority, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_reminder_ref
  ON public.in_app_notifications (recipient_tenant_id, reminder_schedule_id)
  WHERE reminder_schedule_id IS NOT NULL;

-- 2. USER NOTIFICATION PREFERENCES (Per Tenant + User)
CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_locale VARCHAR(8) NOT NULL DEFAULT 'en'
    CHECK (preferred_locale IN ('en', 'hi', 'mr')),
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  pwa_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  pwa_permission_state VARCHAR(24) NOT NULL DEFAULT 'DEFAULT'
    CHECK (pwa_permission_state IN ('DEFAULT', 'GRANTED', 'DENIED', 'UNSUPPORTED')),
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start VARCHAR(5) NULL
    CHECK (quiet_hours_start IS NULL OR quiet_hours_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_end VARCHAR(5) NULL
    CHECK (quiet_hours_end IS NULL OR quiet_hours_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  category_preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_user_notification_preferences_tenant_user UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_notification_preferences_tenant_user
  ON public.user_notification_preferences (tenant_id, user_id);

-- 3. NOTIFICATION DEVICE SUBSCRIPTIONS (Browser PWA Web Push Endpoints)
CREATE TABLE IF NOT EXISTS public.notification_device_subscriptions (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL,
  endpoint_url TEXT NOT NULL,
  endpoint_hash VARCHAR(64) NOT NULL,
  p256dh_key TEXT NOT NULL,
  auth_secret TEXT NOT NULL,
  user_agent_summary VARCHAR(160) NULL,
  device_label VARCHAR(80) NULL,
  permission_state VARCHAR(24) NOT NULL DEFAULT 'GRANTED'
    CHECK (permission_state IN ('GRANTED', 'DENIED', 'REVOKED')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_notification_device_sub_tenant_user_hash UNIQUE (tenant_id, user_id, endpoint_hash)
);

CREATE INDEX IF NOT EXISTS idx_notification_device_sub_active
  ON public.notification_device_subscriptions (tenant_id, user_id, is_active, updated_at DESC);

-- 4. REMINDER SCHEDULES (Farmer-Configured Reminders & Recurrence Rules)
CREATE TABLE IF NOT EXISTS public.reminder_schedules (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  recipient_user_id UUID NOT NULL,
  created_by_user_id UUID NOT NULL,
  client_mutation_id VARCHAR(120) NULL,
  title VARCHAR(160) NOT NULL,
  notes TEXT NULL,
  category VARCHAR(48) NOT NULL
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
      'ACCOUNT_SUBSCRIPTION'
    )),
  priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL'
    CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  farm_id UUID NULL REFERENCES public.farms(id) ON DELETE SET NULL,
  plot_id UUID NULL REFERENCES public.plots(id) ON DELETE SET NULL,
  crop_cycle_id UUID NULL REFERENCES public.crop_cycles(id) ON DELETE SET NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  recurrence_type VARCHAR(24) NOT NULL DEFAULT 'NONE'
    CHECK (recurrence_type IN ('NONE', 'DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'CUSTOM_DAYS')),
  recurrence_interval INTEGER NOT NULL DEFAULT 1
    CHECK (recurrence_interval >= 1 AND recurrence_interval <= 365),
  recurrence_end_at TIMESTAMPTZ NULL,
  next_due_at TIMESTAMPTZ NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PAUSED', 'COMPLETED', 'DELETED')),
  deleted_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reminder_schedules_client_mutation
  ON public.reminder_schedules (tenant_id, recipient_user_id, client_mutation_id)
  WHERE client_mutation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reminder_schedules_recipient_status_due
  ON public.reminder_schedules (tenant_id, recipient_user_id, status, next_due_at ASC);

CREATE INDEX IF NOT EXISTS idx_reminder_schedules_farm_plot_cycle
  ON public.reminder_schedules (tenant_id, farm_id, plot_id, crop_cycle_id);

-- 5. REMINDER OCCURRENCES (Individual Scheduled / Overdue / Snoozed / Completed Runs)
CREATE TABLE IF NOT EXISTS public.reminder_occurrences (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  reminder_schedule_id UUID NOT NULL REFERENCES public.reminder_schedules(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL,
  occurrence_index INTEGER NOT NULL DEFAULT 1 CHECK (occurrence_index >= 1),
  due_at TIMESTAMPTZ NOT NULL,
  snoozed_until TIMESTAMPTZ NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'NOTIFIED', 'SNOOZED', 'COMPLETED', 'DISMISSED', 'OVERDUE')),
  completed_at TIMESTAMPTZ NULL,
  completed_by_user_id UUID NULL,
  completion_idempotency_key VARCHAR(120) NULL,
  notification_id UUID NULL REFERENCES public.in_app_notifications(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_reminder_occurrence_schedule_index UNIQUE (reminder_schedule_id, occurrence_index)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reminder_occurrences_completion_idem
  ON public.reminder_occurrences (tenant_id, recipient_user_id, completion_idempotency_key)
  WHERE completion_idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reminder_occurrences_recipient_due
  ON public.reminder_occurrences (tenant_id, recipient_user_id, status, due_at ASC);

-- 6. NOTIFICATION DELIVERY ATTEMPTS (Auditable Multi-Channel Delivery Log)
CREATE TABLE IF NOT EXISTS public.notification_delivery_attempts (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  notification_id UUID NOT NULL REFERENCES public.in_app_notifications(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL,
  channel VARCHAR(24) NOT NULL
    CHECK (channel IN ('IN_APP', 'PWA_PUSH', 'EMAIL', 'SMS')),
  provider_name VARCHAR(64) NOT NULL,
  delivery_status VARCHAR(24) NOT NULL
    CHECK (delivery_status IN (
      'DELIVERED',
      'QUEUED',
      'SKIPPED_DISABLED',
      'SKIPPED_NO_CONSENT',
      'SKIPPED_QUIET_HOURS',
      'FAILED'
    )),
  idempotency_key VARCHAR(160) NOT NULL,
  device_subscription_id UUID NULL REFERENCES public.notification_device_subscriptions(id) ON DELETE SET NULL,
  error_code VARCHAR(64) NULL,
  error_summary VARCHAR(255) NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT uq_notification_delivery_attempt_idem UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_attempts_notif
  ON public.notification_delivery_attempts (tenant_id, notification_id, attempted_at DESC);

-- 7. ENABLE + FORCE ROW-LEVEL SECURITY ON ALL 5 NEW GC-19 TABLES
ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notification_preferences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_user_notification_preferences_isolation ON public.user_notification_preferences;
CREATE POLICY rls_user_notification_preferences_isolation ON public.user_notification_preferences
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.notification_device_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_device_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_notification_device_subscriptions_isolation ON public.notification_device_subscriptions;
CREATE POLICY rls_notification_device_subscriptions_isolation ON public.notification_device_subscriptions
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.reminder_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_schedules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_reminder_schedules_isolation ON public.reminder_schedules;
CREATE POLICY rls_reminder_schedules_isolation ON public.reminder_schedules
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.reminder_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_occurrences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_reminder_occurrences_isolation ON public.reminder_occurrences;
CREATE POLICY rls_reminder_occurrences_isolation ON public.reminder_occurrences
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.notification_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_attempts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_notification_delivery_attempts_isolation ON public.notification_delivery_attempts;
CREATE POLICY rls_notification_delivery_attempts_isolation ON public.notification_delivery_attempts
  FOR ALL
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

-- 8. LEAST-PRIVILEGE GRANTS TO APPLICATION ROLE (argon_app_user)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_notification_preferences,
  public.notification_device_subscriptions,
  public.reminder_schedules,
  public.reminder_occurrences
TO argon_app_user;

-- Delivery attempts are append-only audit records (no UPDATE/DELETE by app role)
GRANT SELECT, INSERT ON
  public.notification_delivery_attempts
TO argon_app_user;

-- 9. EXTEND MIGRATOR SNAPSHOT EXPORT & RECONCILIATION WHITELISTS WITH ALL 5 GC-19 TABLES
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
