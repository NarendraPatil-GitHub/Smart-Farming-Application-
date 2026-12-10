import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgPolicy,
  uuid,
  varchar,
  integer,
  numeric,
  boolean,
  timestamp,
  text,
  jsonb,
  date,
  bigint,
  char,
  customType,
  primaryKey,
  unique,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

const geometryMultiPolygon4326 = customType<{ data: unknown; driverData: unknown }>({
  dataType() {
    return 'geometry(MultiPolygon, 4326)';
  },
});

const geometryPolygon4326 = customType<{ data: unknown; driverData: unknown }>({
  dataType() {
    return 'geometry(Polygon, 4326)';
  },
});

export const schemaMigrations = pgTable('schema_migrations', {
  version: varchar('version', { length: 64 }).primaryKey(),
  filename: varchar('filename', { length: 255 }).notNull(),
  checksumSha256: char('checksum_sha256', { length: 64 }).notNull(),
  executionEngine: varchar('execution_engine', { length: 32 }).notNull(),
  appliedBy: varchar('applied_by', { length: 128 }).notNull(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey(),
    tenantCode: varchar('tenant_code', { length: 24 }).notNull(),
    deploymentTier: varchar('deployment_tier', { length: 32 }).default('SAAS_SHARED').notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    primaryLocale: varchar('primary_locale', { length: 8 }).default('en').notNull(),
    status: varchar('status', { length: 24 }).default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tenantsTenantCodeKey: unique('tenants_tenant_code_key').on(table.tenantCode),
    rlsTenantsIsolation: pgPolicy('rls_tenants_isolation', {
      for: 'all',
      to: 'public',
      using: sql`id = public.app_current_tenant_id()`,
      withCheck: sql`id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const tenantEntitlements = pgTable(
  'tenant_entitlements',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    planCode: varchar('plan_code', { length: 32 }).default('FREE_FARMER_STARTER').notNull(),
    maxFarms: integer('max_farms').default(10).notNull(),
    maxPlots: integer('max_plots').default(100).notNull(),
    maxLandAreaHectares: numeric('max_land_area_hectares', { precision: 12, scale: 4 }).default('500.0000').notNull(),
    maxActiveUsers: integer('max_active_users').default(25).notNull(),
    voiceInputEnabled: boolean('voice_input_enabled').default(true).notNull(),
    organicCertEnabled: boolean('organic_cert_enabled').default(false).notNull(),
    standaloneEstateEnabled: boolean('standalone_estate_enabled').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tenantEntitlementsTenantIdKey: unique('tenant_entitlements_tenant_id_key').on(table.tenantId),
    rlsTenantEntitlementsIsolation: pgPolicy('rls_tenant_entitlements_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const userIdentities = pgTable(
  'user_identities',
  {
    id: uuid('id').primaryKey(),
    phoneE164: varchar('phone_e164', { length: 16 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    preferredLocale: varchar('preferred_locale', { length: 8 }).default('en').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userIdentitiesPhoneE164Key: unique('user_identities_phone_e164_key').on(table.phoneE164),
    userIdentitiesPublicDisplayIdKey: unique('user_identities_public_display_id_key').on(table.publicDisplayId),
  })
);

export const userAccounts = pgTable(
  'user_accounts',
  {
    id: uuid('id').notNull(),
    tenantId: uuid('tenant_id').notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    accountLifecycleStatus: varchar('account_lifecycle_status', { length: 24 }).default('ACTIVE').notNull(),
    phoneE164: varchar('phone_e164', { length: 16 }),
    displayName: varchar('display_name', { length: 160 }).notNull(),
    preferredLocale: varchar('preferred_locale', { length: 8 }).default('en').notNull(),
    primaryRole: varchar('primary_role', { length: 32 }).notNull(),
    pinAuthEnabled: boolean('pin_auth_enabled').default(false).notNull(),
    biometricAuthEnabled: boolean('biometric_auth_enabled').default(false).notNull(),
    dpdpConsentVersion: varchar('dpdp_consent_version', { length: 24 }).default('DPDP-2026-V1').notNull(),
    dpdpConsentedAt: timestamp('dpdp_consented_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.id, table.tenantId] }),
    uqUserAccountsTenantId: unique('uq_user_accounts_tenant_id').on(table.id, table.tenantId),
    uqUserAccountsTenantPublicDisplayId: unique('uq_user_accounts_tenant_public_display_id').on(
      table.publicDisplayId,
      table.tenantId
    ),
    rlsUserAccountsIsolation: pgPolicy('rls_user_accounts_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id').notNull(),
    membershipRole: varchar('membership_role', { length: 32 }).notNull(),
    canManageFarms: boolean('can_manage_farms').default(false).notNull(),
    canManageParcels: boolean('can_manage_parcels').default(false).notNull(),
    canManagePlots: boolean('can_manage_plots').default(false).notNull(),
    canViewFinancials: boolean('can_view_financials').default(false).notNull(),
    status: varchar('status', { length: 24 }).default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqTenantMembershipsTenantUser: unique('uq_tenant_memberships_tenant_user').on(table.tenantId, table.userId),
    rlsTenantMembershipsIsolation: pgPolicy('rls_tenant_memberships_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').primaryKey(),
    tokenHashSha256: char('token_hash_sha256', { length: 64 }).notNull(),
    phoneE164: varchar('phone_e164', { length: 16 }).notNull(),
    activeTenantId: uuid('active_tenant_id').notNull(),
    activeUserId: uuid('active_user_id').notNull(),
    clientDeviceFingerprint: varchar('client_device_fingerprint', { length: 128 }).notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: varchar('revoked_reason', { length: 64 }),
  },
  (table) => ({
    authSessionsTokenHashSha256Key: unique('auth_sessions_token_hash_sha256_key').on(table.tokenHashSha256),
  })
);

export const farms = pgTable(
  'farms',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmCode: varchar('farm_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    displayAlias: varchar('display_alias', { length: 160 }).notNull(),
    primaryOwnerUserId: uuid('primary_owner_user_id'),
    primaryOperatorUserId: uuid('primary_operator_user_id').notNull(),
    stateCode: varchar('state_code', { length: 8 }).notNull(),
    districtName: varchar('district_name', { length: 120 }).notNull(),
    talukaName: varchar('taluka_name', { length: 120 }).notNull(),
    villageName: varchar('village_name', { length: 120 }).notNull(),
    centerLatitude: numeric('center_latitude', { precision: 10, scale: 7 }),
    centerLongitude: numeric('center_longitude', { precision: 10, scale: 7 }),
    boundaryGeojson: jsonb('boundary_geojson'),
    declaredAreaHectares: numeric('declared_area_hectares', { precision: 12, scale: 4 }).notNull(),
    computedAreaHectares: numeric('computed_area_hectares', { precision: 12, scale: 4 }),
    farmStatus: varchar('farm_status', { length: 24 }).default('ACTIVE').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    geom: geometryMultiPolygon4326('geom'),
  },
  (table) => ({
    farmsPublicDisplayIdKey: unique('farms_public_display_id_key').on(table.publicDisplayId),
    uqFarmsTenantCode: unique('uq_farms_tenant_code').on(table.farmCode, table.tenantId),
    uqFarmsTenantId: unique('uq_farms_tenant_id').on(table.id, table.tenantId),
    rlsFarmsIsolation: pgPolicy('rls_farms_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const farmManagementAssignments = pgTable(
  'farm_management_assignments',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    assignedUserId: uuid('assigned_user_id').notNull(),
    assignmentRole: varchar('assignment_role', { length: 32 }).notNull(),
    canAccessOperationalData: boolean('can_access_operational_data').default(true).notNull(),
    canAccessFinancialData: boolean('can_access_financial_data').default(false).notNull(),
    canModifyParcelsAndPlots: boolean('can_modify_parcels_and_plots').default(false).notNull(),
    validFrom: date('valid_from').defaultNow().notNull(),
    validTo: date('valid_to'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    status: varchar('status', { length: 24 }).default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    canRecordActivities: boolean('can_record_activities').default(true).notNull(),
    assignedByUserId: uuid('assigned_by_user_id'),
    relationshipLabel: varchar('relationship_label', { length: 64 }),
  },
  (table) => ({
    uqFarmAssignmentsTenantId: unique('uq_farm_assignments_tenant_id').on(table.id, table.tenantId),
    rlsFarmAssignmentsIsolation: pgPolicy('rls_farm_assignments_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const landParcels = pgTable(
  'land_parcels',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    parcelCode: varchar('parcel_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    displayAlias: varchar('display_alias', { length: 160 }).notNull(),
    stateCode: varchar('state_code', { length: 8 }).notNull(),
    districtName: varchar('district_name', { length: 120 }).notNull(),
    talukaName: varchar('taluka_name', { length: 120 }).notNull(),
    villageName: varchar('village_name', { length: 120 }).notNull(),
    surveyGatNumber: varchar('survey_gat_number', { length: 64 }).notNull(),
    lifecycleStatus: varchar('lifecycle_status', { length: 24 }).default('DRAFT').notNull(),
    registryVerificationLevel: varchar('registry_verification_level', { length: 48 }).default('USER_DECLARED_ONLY').notNull(),
    operationalControlUserId: uuid('operational_control_user_id').notNull(),
    declaredAreaHectares: numeric('declared_area_hectares', { precision: 12, scale: 4 }).notNull(),
    computedAreaHectares: numeric('computed_area_hectares', { precision: 12, scale: 4 }).notNull(),
    areaDiscrepancyPct: numeric('area_discrepancy_pct', { precision: 6, scale: 2 }).default('0.00').notNull(),
    areaDiscrepancyAcknowledged: boolean('area_discrepancy_acknowledged').default(false).notNull(),
    areaValidationStatus: varchar('area_validation_status', { length: 32 }).default('VALID').notNull(),
    boundaryGeojson: jsonb('boundary_geojson').notNull(),
    bboxMinLon: numeric('bbox_min_lon', { precision: 10, scale: 7 }).notNull(),
    bboxMinLat: numeric('bbox_min_lat', { precision: 10, scale: 7 }).notNull(),
    bboxMaxLon: numeric('bbox_max_lon', { precision: 10, scale: 7 }).notNull(),
    bboxMaxLat: numeric('bbox_max_lat', { precision: 10, scale: 7 }).notNull(),
    marketplaceEligible: boolean('marketplace_eligible').default(false).notNull(),
    certificationEligible: boolean('certification_eligible').default(false).notNull(),
    standaloneEstateEligible: boolean('standalone_estate_eligible').default(false).notNull(),
    disputeReason: text('dispute_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    geom: geometryMultiPolygon4326('geom'),
  },
  (table) => ({
    landParcelsPublicDisplayIdKey: unique('land_parcels_public_display_id_key').on(table.publicDisplayId),
    uqLandParcelsTenantCode: unique('uq_land_parcels_tenant_code').on(table.parcelCode, table.tenantId),
    uqLandParcelsTenantId: unique('uq_land_parcels_tenant_id').on(table.id, table.tenantId),
    rlsLandParcelsIsolation: pgPolicy('rls_land_parcels_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const landRelationships = pgTable(
  'land_relationships',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    holderUserId: uuid('holder_user_id'),
    holderDisplayName: varchar('holder_display_name', { length: 160 }).notNull(),
    relationshipType: varchar('relationship_type', { length: 32 }).notNull(),
    ownershipSharePct: numeric('ownership_share_pct', { precision: 5, scale: 2 }).default('100.00').notNull(),
    grantsOperationalAccess: boolean('grants_operational_access').default(false).notNull(),
    grantsFinancialAccess: boolean('grants_financial_access').default(false).notNull(),
    verificationStatus: varchar('verification_status', { length: 24 }).default('PENDING_DOCS').notNull(),
    validFrom: date('valid_from').defaultNow().notNull(),
    validTo: date('valid_to'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqLandRelationshipsTenantId: unique('uq_land_relationships_tenant_id').on(table.id, table.tenantId),
    rlsLandRelationshipsIsolation: pgPolicy('rls_land_relationships_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const plots = pgTable(
  'plots',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotCode: varchar('plot_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    displayAlias: varchar('display_alias', { length: 160 }).notNull(),
    plotStatus: varchar('plot_status', { length: 24 }).default('ACTIVE').notNull(),
    soilType: varchar('soil_type', { length: 64 }).default('BLACK_COTTON_REGUR').notNull(),
    irrigationSource: varchar('irrigation_source', { length: 64 }).default('DRIP_IRRIGATION').notNull(),
    slopeCategory: varchar('slope_category', { length: 32 }).default('FLAT_0_TO_2_PCT').notNull(),
    declaredAreaHectares: numeric('declared_area_hectares', { precision: 12, scale: 4 }).notNull(),
    computedAreaHectares: numeric('computed_area_hectares', { precision: 12, scale: 4 }).notNull(),
    areaDiscrepancyPct: numeric('area_discrepancy_pct', { precision: 6, scale: 2 }).default('0.00').notNull(),
    areaDiscrepancyAcknowledged: boolean('area_discrepancy_acknowledged').default(false).notNull(),
    areaValidationStatus: varchar('area_validation_status', { length: 32 }).default('VALID').notNull(),
    boundaryGeojson: jsonb('boundary_geojson').notNull(),
    bboxMinLon: numeric('bbox_min_lon', { precision: 10, scale: 7 }).notNull(),
    bboxMinLat: numeric('bbox_min_lat', { precision: 10, scale: 7 }).notNull(),
    bboxMaxLon: numeric('bbox_max_lon', { precision: 10, scale: 7 }).notNull(),
    bboxMaxLat: numeric('bbox_max_lat', { precision: 10, scale: 7 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    geom: geometryPolygon4326('geom'),
  },
  (table) => ({
    plotsPublicDisplayIdKey: unique('plots_public_display_id_key').on(table.publicDisplayId),
    uqPlotsTenantCode: unique('uq_plots_tenant_code').on(table.plotCode, table.tenantId),
    uqPlotsTenantId: unique('uq_plots_tenant_id').on(table.id, table.tenantId),
    rlsPlotsIsolation: pgPolicy('rls_plots_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const cropCycles = pgTable(
  'crop_cycles',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    cropCycleCode: varchar('crop_cycle_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    cropCategory: varchar('crop_category', { length: 48 }).default('VEGETABLES_HORTICULTURE').notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    season: varchar('season', { length: 32 }).notNull(),
    lifecycleStatus: varchar('lifecycle_status', { length: 24 }).default('ACTIVE').notNull(),
    sowingDate: date('sowing_date').notNull(),
    expectedHarvestDate: date('expected_harvest_date'),
    actualHarvestDate: date('actual_harvest_date'),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    cropCyclesPublicDisplayIdKey: unique('crop_cycles_public_display_id_key').on(table.publicDisplayId),
    uqCropCyclesTenantCode: unique('uq_crop_cycles_tenant_code').on(table.cropCycleCode, table.tenantId),
    uqCropCyclesTenantId: unique('uq_crop_cycles_tenant_id').on(table.id, table.tenantId),
    rlsCropCyclesIsolation: pgPolicy('rls_crop_cycles_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const farmActivities = pgTable(
  'farm_activities',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id'),
    plotId: uuid('plot_id'),
    cropCycleId: uuid('crop_cycle_id'),
    activityScope: varchar('activity_scope', { length: 24 }).default('PLOT_SPECIFIC').notNull(),
    clientActivityId: varchar('client_activity_id', { length: 96 }).notNull(),
    activityType: varchar('activity_type', { length: 48 }).notNull(),
    activityAt: timestamp('activity_at', { withTimezone: true }).defaultNow().notNull(),
    activityDate: date('activity_date').defaultNow().notNull(),
    descriptionNotes: text('description_notes'),
    quantity: numeric('quantity', { precision: 12, scale: 3 }),
    unit: varchar('unit', { length: 32 }),
    productMaterialName: varchar('product_material_name', { length: 160 }),
    applicationDosage: varchar('application_dosage', { length: 120 }),
    applicationMethod: varchar('application_method', { length: 64 }),
    irrigationMethod: varchar('irrigation_method', { length: 48 }),
    pestOrDiseaseName: varchar('pest_or_disease_name', { length: 160 }),
    materialSubtype: varchar('material_subtype', { length: 64 }),
    labourCount: integer('labour_count'),
    durationHours: numeric('duration_hours', { precision: 8, scale: 2 }),
    costInr: numeric('cost_inr', { precision: 12, scale: 2 }),
    syncStatus: varchar('sync_status', { length: 24 }).default('SYNCHRONIZED').notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    uqFarmActivitiesClientIdempotency: unique('uq_farm_activities_client_idempotency').on(
      table.clientActivityId,
      table.tenantId
    ),
    uqFarmActivitiesTenantId: unique('uq_farm_activities_tenant_id').on(table.id, table.tenantId),
    rlsFarmActivitiesIsolation: pgPolicy('rls_farm_activities_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const farmActivityPhotos = pgTable(
  'farm_activity_photos',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmActivityId: uuid('farm_activity_id').notNull(),
    storageObjectKey: varchar('storage_object_key', { length: 255 }).notNull(),
    scopedObjectKey: varchar('scoped_object_key', { length: 320 }).notNull(),
    fileName: varchar('file_name', { length: 160 }).notNull(),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
    caption: varchar('caption', { length: 255 }),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqFarmActivityPhotosTenantId: unique('uq_farm_activity_photos_tenant_id').on(table.id, table.tenantId),
    rlsFarmActivityPhotosIsolation: pgPolicy('rls_farm_activity_photos_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const harvestRecords = pgTable(
  'harvest_records',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    cropCycleId: uuid('crop_cycle_id').notNull(),
    harvestCode: varchar('harvest_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientHarvestId: varchar('client_harvest_id', { length: 96 }).notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    harvestDate: date('harvest_date').notNull(),
    harvestType: varchar('harvest_type', { length: 32 }).default('MAIN_HARVEST').notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    allocatedBaseMilli: bigint('allocated_base_milli', { mode: 'number' }).default(0).notNull(),
    estimatedQualityGrade: varchar('estimated_quality_grade', { length: 24 }).default('NOT_GRADED').notNull(),
    qualityDeclarationType: varchar('quality_declaration_type', { length: 32 }).default('FARMER_SELF_DECLARED').notNull(),
    harvestingMethod: varchar('harvesting_method', { length: 48 }),
    labourCount: integer('labour_count'),
    harvestCostInr: numeric('harvest_cost_inr', { precision: 12, scale: 2 }),
    harvestNotes: text('harvest_notes').default('').notNull(),
    additionalNotes: text('additional_notes'),
    linkedFarmActivityId: uuid('linked_farm_activity_id'),
    syncStatus: varchar('sync_status', { length: 24 }).default('SYNCHRONIZED').notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    harvestRecordsPublicDisplayIdKey: unique('harvest_records_public_display_id_key').on(table.publicDisplayId),
    uqHarvestRecordsClientIdempotency: unique('uq_harvest_records_client_idempotency').on(
      table.clientHarvestId,
      table.tenantId
    ),
    uqHarvestRecordsTenantCode: unique('uq_harvest_records_tenant_code').on(table.harvestCode, table.tenantId),
    uqHarvestRecordsTenantId: unique('uq_harvest_records_tenant_id').on(table.id, table.tenantId),
    rlsHarvestRecordsIsolation: pgPolicy('rls_harvest_records_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const harvestRecordPhotos = pgTable(
  'harvest_record_photos',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    harvestId: uuid('harvest_id').notNull(),
    storageObjectKey: varchar('storage_object_key', { length: 255 }).notNull(),
    scopedObjectKey: varchar('scoped_object_key', { length: 320 }).notNull(),
    fileName: varchar('file_name', { length: 160 }).notNull(),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
    caption: varchar('caption', { length: 255 }),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqHarvestRecordPhotosTenantId: unique('uq_harvest_record_photos_tenant_id').on(table.id, table.tenantId),
    rlsHarvestRecordPhotosIsolation: pgPolicy('rls_harvest_record_photos_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const produceLots = pgTable(
  'produce_lots',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    cropCycleId: uuid('crop_cycle_id').notNull(),
    harvestId: uuid('harvest_id').notNull(),
    lotCode: varchar('lot_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientLotId: varchar('client_lot_id', { length: 96 }).notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    harvestDate: date('harvest_date').notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    separationBasis: varchar('separation_basis', { length: 32 }).default('QUALITY').notNull(),
    qualityGrade: varchar('quality_grade', { length: 24 }).default('NOT_GRADED').notNull(),
    qualityDeclarationType: varchar('quality_declaration_type', { length: 32 }).default('FARMER_SELF_DECLARED').notNull(),
    qualityNotes: text('quality_notes'),
    visualQualityObservations: varchar('visual_quality_observations', { length: 255 }),
    cropSpecificQualityAttributes: jsonb('crop_specific_quality_attributes').default({}).notNull(),
    lotStatus: varchar('lot_status', { length: 24 }).default('HARVESTED').notNull(),
    storageType: varchar('storage_type', { length: 32 }),
    storageLocationName: varchar('storage_location_name', { length: 160 }),
    storageDate: date('storage_date'),
    packagingType: varchar('packaging_type', { length: 64 }),
    bagOrCrateCount: integer('bag_or_crate_count'),
    storageNotes: text('storage_notes'),
    intendedDestination: varchar('intended_destination', { length: 160 }),
    farmerNotes: text('farmer_notes'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    uqProduceLotsClientIdempotency: unique('uq_produce_lots_client_idempotency').on(table.clientLotId, table.tenantId),
    uqProduceLotsTenantCode: unique('uq_produce_lots_tenant_code').on(table.lotCode, table.tenantId),
    uqProduceLotsTenantId: unique('uq_produce_lots_tenant_id').on(table.id, table.tenantId),
    rlsProduceLotsIsolation: pgPolicy('rls_produce_lots_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const produceLotPhotos = pgTable(
  'produce_lot_photos',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    storageObjectKey: varchar('storage_object_key', { length: 255 }).notNull(),
    scopedObjectKey: varchar('scoped_object_key', { length: 320 }).notNull(),
    fileName: varchar('file_name', { length: 160 }).notNull(),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
    caption: varchar('caption', { length: 255 }),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqProduceLotPhotosTenantId: unique('uq_produce_lot_photos_tenant_id').on(table.id, table.tenantId),
    rlsProduceLotPhotosIsolation: pgPolicy('rls_produce_lot_photos_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const storageObjectBlobs = pgTable('storage_object_blobs', {
  scopedObjectKey: varchar('scoped_object_key', { length: 320 }).primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  bucketName: varchar('bucket_name', { length: 128 }).notNull(),
  bucketPurpose: varchar('bucket_purpose', { length: 48 }).notNull(),
  objectKey: varchar('object_key', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 64 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
  etag: varchar('etag', { length: 64 }).notNull(),
  wormComplianceLocked: boolean('worm_compliance_locked').default(false).notNull(),
  wormRetainUntilEpochMs: bigint('worm_retain_until_epoch_ms', { mode: 'number' }),
  customMetadata: jsonb('custom_metadata').default({}).notNull(),
  binaryContent: bytea('binary_content'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const systemBackupManifests = pgTable('system_backup_manifests', {
  id: uuid('id').primaryKey(),
  backupCode: varchar('backup_code', { length: 64 }).notNull(),
  sourceEngine: varchar('source_engine', { length: 32 }).notNull(),
  backupArchivePath: varchar('backup_archive_path', { length: 320 }).notNull(),
  encryptionAlgorithm: varchar('encryption_algorithm', { length: 32 }).default('AES-256-GCM').notNull(),
  archiveSizeBytes: bigint('archive_size_bytes', { mode: 'number' }).notNull(),
  unencryptedPayloadSha256: char('unencrypted_payload_sha256', { length: 64 }).notNull(),
  encryptedArchiveSha256: char('encrypted_archive_sha256', { length: 64 }).notNull(),
  totalRelationalRows: integer('total_relational_rows').notNull(),
  totalObjectBlobs: integer('total_object_blobs').notNull(),
  retentionDays: integer('retention_days').default(30).notNull(),
  restoreVerified: boolean('restore_verified').default(false).notNull(),
  restoreVerifiedAt: timestamp('restore_verified_at', { withTimezone: true }),
  restoreTargetSchema: varchar('restore_target_schema', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const domainAuditEvents = pgTable(
  'domain_audit_events',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    actionType: varchar('action_type', { length: 64 }).notNull(),
    summaryText: varchar('summary_text', { length: 255 }).notNull(),
    payloadJson: jsonb('payload_json').default({}).notNull(),
    eventSha256: char('event_sha256', { length: 64 }).notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
  },
  () => ({
    rlsDomainAuditEventsIsolation: pgPolicy('rls_domain_audit_events_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const externalBackupArchives = pgTable('external_backup_archives', {
  backupCode: varchar('backup_code', { length: 96 }).primaryKey(),
  archiveKind: varchar('archive_kind', { length: 32 }).notNull(),
  provider: varchar('provider', { length: 64 }).notNull(),
  bucketName: varchar('bucket_name', { length: 128 }).notNull(),
  region: varchar('region', { length: 32 }).notNull(),
  objectName: varchar('object_name', { length: 255 }).notNull(),
  storageClass: varchar('storage_class', { length: 32 }).default('STANDARD').notNull(),
  encryptionAlgorithm: varchar('encryption_algorithm', { length: 32 }).default('AES-256-GCM').notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
  md5Base64: varchar('md5_base64', { length: 48 }).notNull(),
  remoteChecksumVerified: boolean('remote_checksum_verified').default(true).notNull(),
  gcsObjectUploaded: boolean('gcs_object_uploaded').default(false).notNull(),
  gcsGenerationId: varchar('gcs_generation_id', { length: 64 }),
  retentionDays: integer('retention_days').default(30).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  serviceAccountEmail: varchar('service_account_email', { length: 160 }).notNull(),
  manifestMetadata: jsonb('manifest_metadata').default({}).notNull(),
  encryptedPayloadText: text('encrypted_payload_text').notNull(),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).defaultNow().notNull(),
});

export const scheduledBackupExecutions = pgTable('scheduled_backup_executions', {
  scheduleSlotKey: varchar('schedule_slot_key', { length: 96 }).primaryKey(),
  executionId: varchar('execution_id', { length: 96 }).notNull(),
  triggerSource: varchar('trigger_source', { length: 64 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  attemptCount: integer('attempt_count').default(1).notNull(),
  dbBackupCode: varchar('db_backup_code', { length: 96 }),
  mediaBackupCode: varchar('media_backup_code', { length: 96 }),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  errorMessage: text('error_message'),
  executionSummary: jsonb('execution_summary').default({}).notNull(),
});

export const backupFailureAlerts = pgTable('backup_failure_alerts', {
  alertId: varchar('alert_id', { length: 96 }).primaryKey(),
  scheduleSlotKey: varchar('schedule_slot_key', { length: 96 }).notNull(),
  triggerSource: varchar('trigger_source', { length: 64 }).notNull(),
  alertSeverity: varchar('alert_severity', { length: 24 }).default('CRITICAL').notNull(),
  errorCode: varchar('error_code', { length: 64 }).notNull(),
  errorMessage: text('error_message').notNull(),
  attemptCount: integer('attempt_count').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

