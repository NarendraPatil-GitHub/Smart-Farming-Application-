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
  index,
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

export const marketplaceProduceListings = pgTable(
  'marketplace_produce_listings',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    cropCycleId: uuid('crop_cycle_id').notNull(),
    harvestId: uuid('harvest_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    listingCode: varchar('listing_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientListingId: varchar('client_listing_id', { length: 96 }).notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    harvestDate: date('harvest_date').notNull(),
    qualityGrade: varchar('quality_grade', { length: 24 }).default('NOT_GRADED').notNull(),
    qualityDeclarationType: varchar('quality_declaration_type', { length: 32 })
      .default('FARMER_SELF_DECLARED')
      .notNull(),
    qualityNotes: text('quality_notes'),
    displayTitle: varchar('display_title', { length: 180 }).notNull(),
    description: text('description'),
    listingLocale: varchar('listing_locale', { length: 8 }).default('en').notNull(),
    availableQuantity: numeric('available_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    reservedBaseMilli: bigint('reserved_base_milli', { mode: 'number' }).default(0).notNull(),
    confirmedBaseMilli: bigint('confirmed_base_milli', { mode: 'number' }).default(0).notNull(),
    fulfilledBaseMilli: bigint('fulfilled_base_milli', { mode: 'number' }).default(0).notNull(),
    minimumOrderQuantity: numeric('minimum_order_quantity', { precision: 14, scale: 3 }),
    minimumOrderUnit: varchar('minimum_order_unit', { length: 32 }),
    minimumOrderNormalizedBaseMilli: bigint('minimum_order_normalized_base_milli', { mode: 'number' }),
    expectedPriceInr: numeric('expected_price_inr', { precision: 12, scale: 2 }).notNull(),
    priceUnit: varchar('price_unit', { length: 32 }).notNull(),
    normalizedPricePerKgInr: numeric('normalized_price_per_kg_inr', { precision: 14, scale: 4 }),
    pricingMode: varchar('pricing_mode', { length: 24 }).default('NEGOTIABLE').notNull(),
    availableFromDate: date('available_from_date').notNull(),
    availableUntilDate: date('available_until_date'),
    pickupStateName: varchar('pickup_state_name', { length: 120 }),
    pickupDistrictName: varchar('pickup_district_name', { length: 120 }),
    pickupTalukaName: varchar('pickup_taluka_name', { length: 120 }),
    pickupVillageName: varchar('pickup_village_name', { length: 120 }),
    pickupLocationLabel: varchar('pickup_location_label', { length: 200 }).notNull(),
    deliveryOption: varchar('delivery_option', { length: 32 }).default('FARM_GATE_PICKUP').notNull(),
    contactPreference: varchar('contact_preference', { length: 32 })
      .default('PLATFORM_INQUIRY_ONLY')
      .notNull(),
    voiceAssistedEntry: boolean('voice_assisted_entry').default(false).notNull(),
    voiceConfirmedByFarmer: boolean('voice_confirmed_by_farmer').default(false).notNull(),
    numericConfirmationChecked: boolean('numeric_confirmation_checked').default(false).notNull(),
    listingStatus: varchar('listing_status', { length: 24 }).default('DRAFT').notNull(),
    submittedForReviewAt: timestamp('submitted_for_review_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    moderatedByUserId: uuid('moderated_by_user_id'),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    moderationDecision: varchar('moderation_decision', { length: 24 }),
    moderationNotes: text('moderation_notes'),
    statusReason: text('status_reason'),
    syncStatus: varchar('sync_status', { length: 24 }).default('SYNCHRONIZED').notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedByUserId: uuid('deleted_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    marketplaceListingsPublicDisplayIdKey: unique('marketplace_produce_listings_public_display_id_key').on(
      table.publicDisplayId
    ),
    uqMarketplaceListingsTenantId: unique('uq_marketplace_listings_tenant_id').on(
      table.tenantId,
      table.id
    ),
    uqMarketplaceListingsTenantCode: unique('uq_marketplace_listings_tenant_code').on(
      table.tenantId,
      table.listingCode
    ),
    uqMarketplaceListingsClientIdempotency: unique('uq_marketplace_listings_client_idempotency').on(
      table.tenantId,
      table.clientListingId
    ),
    idxMarketplaceListingsTenantStatusUpdated: index('idx_marketplace_listings_tenant_status_updated').on(
      table.tenantId,
      table.listingStatus,
      table.updatedAt
    ),
    idxMarketplaceListingsTenantLotActive: index('idx_marketplace_listings_tenant_lot_active').on(
      table.tenantId,
      table.produceLotId,
      table.listingStatus
    ),
    idxMarketplaceListingsTenantFarm: index('idx_marketplace_listings_tenant_farm').on(
      table.tenantId,
      table.farmId,
      table.updatedAt
    ),
    idxMarketplaceListingsPublishedDiscovery: index('idx_marketplace_listings_published_discovery').on(
      table.listingStatus,
      table.cropName,
      table.qualityGrade,
      table.pickupDistrictName,
      table.publishedAt
    ),
    rlsMarketplaceProduceListingsIsolation: pgPolicy('rls_marketplace_produce_listings_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceListingMedia = pgTable(
  'marketplace_listing_media',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    sourceType: varchar('source_type', { length: 24 }).default('LISTING_UPLOAD').notNull(),
    sourceMediaId: uuid('source_media_id'),
    storageObjectKey: varchar('storage_object_key', { length: 255 }).notNull(),
    scopedObjectKey: varchar('scoped_object_key', { length: 320 }).notNull(),
    fileName: varchar('file_name', { length: 160 }).notNull(),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: char('sha256_checksum', { length: 64 }).notNull(),
    caption: varchar('caption', { length: 255 }),
    displayOrder: integer('display_order').default(0).notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedByUserId: uuid('deleted_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqMarketplaceListingMediaTenantId: unique('uq_marketplace_listing_media_tenant_id').on(
      table.tenantId,
      table.id
    ),
    idxMarketplaceListingMediaTenantListing: index('idx_marketplace_listing_media_tenant_listing').on(
      table.tenantId,
      table.listingId,
      table.displayOrder,
      table.createdAt
    ),
    idxMarketplaceListingMediaScopedKey: index('idx_marketplace_listing_media_scoped_key').on(
      table.tenantId,
      table.scopedObjectKey
    ),
    rlsMarketplaceListingMediaIsolation: pgPolicy('rls_marketplace_listing_media_isolation', {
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

export const buyerProfiles = pgTable(
  'buyer_profiles',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id').notNull(),
    identityId: uuid('identity_id').notNull(),
    profileCode: varchar('profile_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    phoneE164: varchar('phone_e164', { length: 16 }).notNull(),
    email: varchar('email', { length: 160 }),
    buyerType: varchar('buyer_type', { length: 32 }).default('INDIVIDUAL').notNull(),
    businessName: varchar('business_name', { length: 180 }),
    gstinOrRegNumber: varchar('gstin_or_reg_number', { length: 64 }),
    verificationStatus: varchar('verification_status', { length: 24 }).default('UNVERIFIED').notNull(),
    verificationNotes: text('verification_notes'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    stateCode: varchar('state_code', { length: 8 }),
    stateName: varchar('state_name', { length: 120 }).notNull(),
    districtName: varchar('district_name', { length: 120 }).notNull(),
    talukaOrCity: varchar('taluka_or_city', { length: 120 }).notNull(),
    preferredLocale: varchar('preferred_locale', { length: 8 }).default('en').notNull(),
    preferredProduceCategories: jsonb('preferred_produce_categories').default([]).notNull(),
    preferredSourcingRegions: jsonb('preferred_sourcing_regions').default([]).notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    profileStatus: varchar('profile_status', { length: 24 }).default('ACTIVE').notNull(),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    deactivationReason: text('deactivation_reason'),
    moderationFlag: varchar('moderation_flag', { length: 32 }),
    moderatedByUserId: uuid('moderated_by_user_id'),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    buyerProfilesPublicDisplayIdKey: unique('buyer_profiles_public_display_id_key').on(table.publicDisplayId),
    uqBuyerProfilesTenantId: unique('uq_buyer_profiles_tenant_id').on(table.tenantId, table.id),
    uqBuyerProfilesTenantCode: unique('uq_buyer_profiles_tenant_code').on(table.tenantId, table.profileCode),
    idxBuyerProfilesTenantStatus: index('idx_buyer_profiles_tenant_status').on(
      table.tenantId,
      table.profileStatus,
      table.isDefault,
      table.createdAt
    ),
    idxBuyerProfilesIdentity: index('idx_buyer_profiles_identity').on(table.identityId, table.profileStatus),
    rlsBuyerProfilesIsolation: pgPolicy('rls_buyer_profiles_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const buyerSavedListings = pgTable(
  'buyer_saved_listings',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    listingPublicDisplayId: varchar('listing_public_display_id', { length: 64 }).notNull(),
    savedSnapshotTitle: varchar('saved_snapshot_title', { length: 180 }).notNull(),
    savedSnapshotCrop: varchar('saved_snapshot_crop', { length: 120 }).notNull(),
    notes: varchar('notes', { length: 255 }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqBuyerSavedListingsTenantId: unique('uq_buyer_saved_listings_tenant_id').on(table.tenantId, table.id),
    idxBuyerSavedListingsProfileCreated: index('idx_buyer_saved_listings_profile_created').on(
      table.tenantId,
      table.buyerProfileId,
      table.createdAt
    ),
    rlsBuyerSavedListingsIsolation: pgPolicy('rls_buyer_saved_listings_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceEnquiries = pgTable(
  'marketplace_enquiries',
  {
    id: uuid('id').primaryKey(),
    enquiryCode: varchar('enquiry_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientEnquiryId: varchar('client_enquiry_id', { length: 96 }).notNull(),
    listingId: uuid('listing_id').notNull(),
    listingPublicDisplayId: varchar('listing_public_display_id', { length: 64 }).notNull(),
    listingTitleSnapshot: varchar('listing_title_snapshot', { length: 180 }).notNull(),
    cropNameSnapshot: varchar('crop_name_snapshot', { length: 120 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    farmerFarmId: uuid('farmer_farm_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    requestedQuantity: numeric('requested_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    expectedPriceInr: numeric('expected_price_inr', { precision: 12, scale: 2 }),
    priceUnit: varchar('price_unit', { length: 32 }),
    requestQuotationOnly: boolean('request_quotation_only').default(false).notNull(),
    buyerMessage: text('buyer_message').notNull(),
    preferredContactMethod: varchar('preferred_contact_method', { length: 32 })
      .default('PLATFORM_INQUIRY_ONLY')
      .notNull(),
    buyerContactConsentGranted: boolean('buyer_contact_consent_granted').default(false).notNull(),
    farmerContactConsentGranted: boolean('farmer_contact_consent_granted').default(false).notNull(),
    enquiryStatus: varchar('enquiry_status', { length: 24 }).default('SUBMITTED').notNull(),
    viewedAt: timestamp('viewed_at', { withTimezone: true }),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    futureOrderId: uuid('future_order_id'),
    statusReason: text('status_reason'),
    moderationFlag: varchar('moderation_flag', { length: 32 }),
    moderatedByUserId: uuid('moderated_by_user_id'),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    marketplaceEnquiriesCodeKey: unique('marketplace_enquiries_enquiry_code_key').on(table.enquiryCode),
    marketplaceEnquiriesPublicDisplayIdKey: unique('marketplace_enquiries_public_display_id_key').on(
      table.publicDisplayId
    ),
    uqMarketplaceEnquiriesBuyerClient: unique('uq_marketplace_enquiries_buyer_client').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.clientEnquiryId
    ),
    idxMarketplaceEnquiriesBuyerCreated: index('idx_marketplace_enquiries_buyer_created').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.createdAt
    ),
    idxMarketplaceEnquiriesFarmerCreated: index('idx_marketplace_enquiries_farmer_created').on(
      table.farmerTenantId,
      table.enquiryStatus,
      table.createdAt
    ),
    idxMarketplaceEnquiriesListing: index('idx_marketplace_enquiries_listing').on(
      table.listingId,
      table.enquiryStatus,
      table.createdAt
    ),
    rlsMarketplaceEnquiriesIsolation: pgPolicy('rls_marketplace_enquiries_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceEnquiryResponses = pgTable(
  'marketplace_enquiry_responses',
  {
    id: uuid('id').primaryKey(),
    enquiryId: uuid('enquiry_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    responderRole: varchar('responder_role', { length: 24 }).notNull(),
    responderUserId: uuid('responder_user_id').notNull(),
    responderDisplayName: varchar('responder_display_name', { length: 160 }).notNull(),
    responseType: varchar('response_type', { length: 32 }).notNull(),
    quotedPriceInr: numeric('quoted_price_inr', { precision: 12, scale: 2 }),
    quotedPriceUnit: varchar('quoted_price_unit', { length: 32 }),
    availableQuantityNote: varchar('available_quantity_note', { length: 160 }),
    message: text('message').notNull(),
    shareContactConsent: boolean('share_contact_consent').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxMarketplaceEnquiryResponsesEnquiry: index('idx_marketplace_enquiry_responses_enquiry').on(
      table.enquiryId,
      table.createdAt
    ),
    rlsMarketplaceEnquiryResponsesIsolation: pgPolicy('rls_marketplace_enquiry_responses_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const inAppNotifications = pgTable(
  'in_app_notifications',
  {
    id: uuid('id').primaryKey(),
    recipientTenantId: uuid('recipient_tenant_id').notNull(),
    recipientUserId: uuid('recipient_user_id').notNull(),
    recipientRole: varchar('recipient_role', { length: 24 }).notNull(),
    notificationType: varchar('notification_type', { length: 48 }).notNull(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    titleKey: varchar('title_key', { length: 96 }).notNull(),
    bodyKey: varchar('body_key', { length: 96 }).notNull(),
    localizedTitleJson: jsonb('localized_title_json').default({}).notNull(),
    localizedBodyJson: jsonb('localized_body_json').default({}).notNull(),
    previewText: varchar('preview_text', { length: 255 }).notNull(),
    channelDispatchStatusJson: jsonb('channel_dispatch_status_json').default({}).notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxInAppNotificationsRecipient: index('idx_in_app_notifications_recipient').on(
      table.recipientTenantId,
      table.recipientUserId,
      table.isRead,
      table.createdAt
    ),
    rlsInAppNotificationsIsolation: pgPolicy('rls_in_app_notifications_isolation', {
      for: 'all',
      to: 'public',
      using: sql`recipient_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`recipient_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceRfqs = pgTable(
  'marketplace_rfqs',
  {
    id: uuid('id').primaryKey(),
    rfqCode: varchar('rfq_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientRfqId: varchar('client_rfq_id', { length: 96 }).notNull(),
    listingId: uuid('listing_id').notNull(),
    listingPublicDisplayId: varchar('listing_public_display_id', { length: 64 }).notNull(),
    enquiryId: uuid('enquiry_id'),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    cropCycleId: uuid('crop_cycle_id').notNull(),
    harvestId: uuid('harvest_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    listingTitleSnapshot: varchar('listing_title_snapshot', { length: 180 }).notNull(),
    cropNameSnapshot: varchar('crop_name_snapshot', { length: 120 }).notNull(),
    varietySeedNameSnapshot: varchar('variety_seed_name_snapshot', { length: 120 }),
    requiredQuantity: numeric('required_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    targetPriceInr: numeric('target_price_inr', { precision: 12, scale: 2 }),
    targetPriceUnit: varchar('target_price_unit', { length: 32 }),
    preferredFulfilmentDate: date('preferred_fulfilment_date'),
    deliveryPreference: varchar('delivery_preference', { length: 32 }).default('FARM_GATE_PICKUP').notNull(),
    deliveryLocationLabel: varchar('delivery_location_label', { length: 240 }),
    qualityRequirements: text('quality_requirements'),
    additionalSpecifications: text('additional_specifications'),
    buyerMessage: text('buyer_message').notNull(),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    voiceAssistedEntry: boolean('voice_assisted_entry').default(false).notNull(),
    voiceConfirmedByActor: boolean('voice_confirmed_by_actor').default(false).notNull(),
    rfqStatus: varchar('rfq_status', { length: 24 }).default('OPEN').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    archivedByBuyer: boolean('archived_by_buyer').default(false).notNull(),
    archivedByFarmer: boolean('archived_by_farmer').default(false).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    marketplaceRfqsCodeKey: unique('marketplace_rfqs_rfq_code_key').on(table.rfqCode),
    marketplaceRfqsPublicDisplayIdKey: unique('marketplace_rfqs_public_display_id_key').on(table.publicDisplayId),
    uqMarketplaceRfqsBuyerClient: unique('uq_marketplace_rfqs_buyer_client').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.clientRfqId
    ),
    idxMarketplaceRfqsBuyerStatusCreated: index('idx_marketplace_rfqs_buyer_status_created').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.rfqStatus,
      table.createdAt
    ),
    idxMarketplaceRfqsFarmerStatusCreated: index('idx_marketplace_rfqs_farmer_status_created').on(
      table.farmerTenantId,
      table.rfqStatus,
      table.createdAt
    ),
    idxMarketplaceRfqsListing: index('idx_marketplace_rfqs_listing').on(
      table.listingId,
      table.rfqStatus,
      table.createdAt
    ),
    rlsMarketplaceRfqsIsolation: pgPolicy('rls_marketplace_rfqs_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceQuotations = pgTable(
  'marketplace_quotations',
  {
    id: uuid('id').primaryKey(),
    quotationCode: varchar('quotation_code', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientQuotationId: varchar('client_quotation_id', { length: 96 }).notNull(),
    rfqId: uuid('rfq_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    farmerFarmId: uuid('farmer_farm_id').notNull(),
    farmerUserId: uuid('farmer_user_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    currentVersionNumber: integer('current_version_number').default(1).notNull(),
    currentVersionId: uuid('current_version_id'),
    offeredQuantity: numeric('offered_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    unitPriceInr: numeric('unit_price_inr', { precision: 12, scale: 2 }).notNull(),
    priceBasis: varchar('price_basis', { length: 32 }).notNull(),
    subtotalInr: numeric('subtotal_inr', { precision: 14, scale: 2 }).notNull(),
    deliveryChargesInr: numeric('delivery_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesInr: numeric('tax_or_other_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesLabel: varchar('tax_or_other_charges_label', { length: 160 }),
    totalValueInr: numeric('total_value_inr', { precision: 14, scale: 2 }).notNull(),
    qualityGrade: varchar('quality_grade', { length: 24 }).default('NOT_GRADED').notNull(),
    qualityNotes: text('quality_notes'),
    deliveryTerms: varchar('delivery_terms', { length: 32 }).default('FARM_GATE_PICKUP').notNull(),
    deliveryLocationLabel: varchar('delivery_location_label', { length: 240 }),
    expectedFulfilmentDate: date('expected_fulfilment_date'),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    farmerRemarks: text('farmer_remarks'),
    quotationStatus: varchar('quotation_status', { length: 24 }).default('DRAFT').notNull(),
    lastProposedByRole: varchar('last_proposed_by_role', { length: 16 }).default('FARMER').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedByUserId: uuid('accepted_by_user_id'),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    statusReason: text('status_reason'),
    archivedByBuyer: boolean('archived_by_buyer').default(false).notNull(),
    archivedByFarmer: boolean('archived_by_farmer').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    marketplaceQuotationsCodeKey: unique('marketplace_quotations_quotation_code_key').on(table.quotationCode),
    marketplaceQuotationsPublicDisplayIdKey: unique('marketplace_quotations_public_display_id_key').on(
      table.publicDisplayId
    ),
    uqMarketplaceQuotationsFarmerClient: unique('uq_marketplace_quotations_farmer_client').on(
      table.farmerTenantId,
      table.rfqId,
      table.clientQuotationId
    ),
    idxMarketplaceQuotationsRfq: index('idx_marketplace_quotations_rfq').on(table.rfqId, table.updatedAt),
    idxMarketplaceQuotationsFarmerStatus: index('idx_marketplace_quotations_farmer_status').on(
      table.farmerTenantId,
      table.quotationStatus,
      table.updatedAt
    ),
    idxMarketplaceQuotationsBuyerStatus: index('idx_marketplace_quotations_buyer_status').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.quotationStatus,
      table.updatedAt
    ),
    rlsMarketplaceQuotationsIsolation: pgPolicy('rls_marketplace_quotations_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceQuotationVersions = pgTable(
  'marketplace_quotation_versions',
  {
    id: uuid('id').primaryKey(),
    quotationId: uuid('quotation_id').notNull(),
    rfqId: uuid('rfq_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    proposedByRole: varchar('proposed_by_role', { length: 16 }).notNull(),
    proposedByUserId: uuid('proposed_by_user_id').notNull(),
    proposedByDisplayName: varchar('proposed_by_display_name', { length: 160 }).notNull(),
    offeredQuantity: numeric('offered_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    unitPriceInr: numeric('unit_price_inr', { precision: 12, scale: 2 }).notNull(),
    priceBasis: varchar('price_basis', { length: 32 }).notNull(),
    subtotalInr: numeric('subtotal_inr', { precision: 14, scale: 2 }).notNull(),
    deliveryChargesInr: numeric('delivery_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesInr: numeric('tax_or_other_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesLabel: varchar('tax_or_other_charges_label', { length: 160 }),
    totalValueInr: numeric('total_value_inr', { precision: 14, scale: 2 }).notNull(),
    qualityGrade: varchar('quality_grade', { length: 24 }).default('NOT_GRADED').notNull(),
    qualityNotes: text('quality_notes'),
    deliveryTerms: varchar('delivery_terms', { length: 32 }).notNull(),
    deliveryLocationLabel: varchar('delivery_location_label', { length: 240 }),
    expectedFulfilmentDate: date('expected_fulfilment_date'),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    remarks: text('remarks'),
    voiceAssistedEntry: boolean('voice_assisted_entry').default(false).notNull(),
    voiceConfirmedByActor: boolean('voice_confirmed_by_actor').default(false).notNull(),
    previousTermsJson: jsonb('previous_terms_json'),
    proposedTermsJson: jsonb('proposed_terms_json').notNull(),
    versionStatus: varchar('version_status', { length: 24 }).default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqMarketplaceQuotationVersionsNum: unique('uq_marketplace_quotation_versions_num').on(
      table.quotationId,
      table.versionNumber
    ),
    idxMarketplaceQuotationVersionsQtn: index('idx_marketplace_quotation_versions_qtn').on(
      table.quotationId,
      table.versionNumber
    ),
    rlsMarketplaceQuotationVersionsIsolation: pgPolicy('rls_marketplace_quotation_versions_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceNegotiationEvents = pgTable(
  'marketplace_negotiation_events',
  {
    id: uuid('id').primaryKey(),
    rfqId: uuid('rfq_id').notNull(),
    quotationId: uuid('quotation_id'),
    quotationVersionId: uuid('quotation_version_id'),
    versionNumber: integer('version_number'),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    eventType: varchar('event_type', { length: 32 }).notNull(),
    responseStatus: varchar('response_status', { length: 24 }).notNull(),
    previousTermsJson: jsonb('previous_terms_json'),
    proposedTermsJson: jsonb('proposed_terms_json'),
    commentText: text('comment_text'),
    voiceAssistedEntry: boolean('voice_assisted_entry').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxMarketplaceNegotiationEventsRfq: index('idx_marketplace_negotiation_events_rfq').on(
      table.rfqId,
      table.createdAt
    ),
    idxMarketplaceNegotiationEventsQtn: index('idx_marketplace_negotiation_events_qtn').on(
      table.quotationId,
      table.createdAt
    ),
    rlsMarketplaceNegotiationEventsIsolation: pgPolicy('rls_marketplace_negotiation_events_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceOrders = pgTable(
  'marketplace_orders',
  {
    id: uuid('id').primaryKey(),
    orderReference: varchar('order_reference', { length: 32 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientAcceptanceId: varchar('client_acceptance_id', { length: 96 }).notNull(),
    quotationId: uuid('quotation_id').notNull(),
    quotationVersionId: uuid('quotation_version_id').notNull(),
    rfqId: uuid('rfq_id').notNull(),
    enquiryId: uuid('enquiry_id'),
    listingId: uuid('listing_id').notNull(),
    listingPublicDisplayId: varchar('listing_public_display_id', { length: 64 }).notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    produceLotPublicDisplayId: varchar('produce_lot_public_display_id', { length: 64 }).notNull(),
    harvestId: uuid('harvest_id').notNull(),
    harvestPublicDisplayId: varchar('harvest_public_display_id', { length: 64 }).notNull(),
    cropCycleId: uuid('crop_cycle_id').notNull(),
    plotId: uuid('plot_id').notNull(),
    plotPublicDisplayId: varchar('plot_public_display_id', { length: 64 }).notNull(),
    landParcelId: uuid('land_parcel_id').notNull(),
    farmId: uuid('farm_id').notNull(),
    farmPublicDisplayId: varchar('farm_public_display_id', { length: 64 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    farmerUserId: uuid('farmer_user_id').notNull(),
    farmerDisplayName: varchar('farmer_display_name', { length: 160 }).notNull(),
    farmDisplayAlias: varchar('farm_display_alias', { length: 160 }).notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    buyerPublicDisplayId: varchar('buyer_public_display_id', { length: 64 }).notNull(),
    buyerDisplayName: varchar('buyer_display_name', { length: 160 }).notNull(),
    buyerBusinessName: varchar('buyer_business_name', { length: 180 }),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    qualityGrade: varchar('quality_grade', { length: 24 }).notNull(),
    qualityNotes: text('quality_notes'),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    agreedUnitPriceInr: numeric('agreed_unit_price_inr', { precision: 12, scale: 2 }).notNull(),
    priceBasis: varchar('price_basis', { length: 32 }).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    subtotalInr: numeric('subtotal_inr', { precision: 14, scale: 2 }).notNull(),
    deliveryChargesInr: numeric('delivery_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesInr: numeric('tax_or_other_charges_inr', { precision: 12, scale: 2 }).default('0.00').notNull(),
    taxOrOtherChargesLabel: varchar('tax_or_other_charges_label', { length: 160 }),
    totalOrderValueInr: numeric('total_order_value_inr', { precision: 14, scale: 2 }).notNull(),
    deliveryTerms: varchar('delivery_terms', { length: 32 }).notNull(),
    pickupLocationLabel: varchar('pickup_location_label', { length: 200 }).notNull(),
    deliveryLocationLabel: varchar('delivery_location_label', { length: 240 }),
    expectedFulfilmentDate: date('expected_fulfilment_date'),
    commercialRemarks: text('commercial_remarks'),
    commercialSnapshotJson: jsonb('commercial_snapshot_json').notNull(),
    orderStatus: varchar('order_status', { length: 32 }).default('PENDING_FARMER_CONFIRMATION').notNull(),
    buyerAcceptedAt: timestamp('buyer_accepted_at', { withTimezone: true }).defaultNow().notNull(),
    farmerConfirmedAt: timestamp('farmer_confirmed_at', { withTimezone: true }),
    processingStartedAt: timestamp('processing_started_at', { withTimezone: true }),
    readyForPickupAt: timestamp('ready_for_pickup_at', { withTimezone: true }),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    disputedAt: timestamp('disputed_at', { withTimezone: true }),
    statusReason: text('status_reason'),
    archivedByBuyer: boolean('archived_by_buyer').default(false).notNull(),
    archivedByFarmer: boolean('archived_by_farmer').default(false).notNull(),
    financialStatus: varchar('financial_status', { length: 32 }).default('ORDER_CONFIRMED').notNull(),
    totalOrderPaise: bigint('total_order_paise', { mode: 'number' }).default(0).notNull(),
    paidAmountPaise: bigint('paid_amount_paise', { mode: 'number' }).default(0).notNull(),
    refundedAmountPaise: bigint('refunded_amount_paise', { mode: 'number' }).default(0).notNull(),
    commissionAmountPaise: bigint('commission_amount_paise', { mode: 'number' }).default(0).notNull(),
    farmerNetPayablePaise: bigint('farmer_net_payable_paise', { mode: 'number' }).default(0).notNull(),
    settledAmountPaise: bigint('settled_amount_paise', { mode: 'number' }).default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    marketplaceOrdersReferenceKey: unique('marketplace_orders_order_reference_key').on(table.orderReference),
    marketplaceOrdersPublicDisplayIdKey: unique('marketplace_orders_public_display_id_key').on(table.publicDisplayId),
    marketplaceOrdersQuotationIdKey: unique('marketplace_orders_quotation_id_key').on(table.quotationId),
    uqMarketplaceOrdersBuyerClientAcceptance: unique('uq_marketplace_orders_buyer_client_acceptance').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.clientAcceptanceId
    ),
    idxMarketplaceOrdersBuyerStatusCreated: index('idx_marketplace_orders_buyer_status_created').on(
      table.buyerTenantId,
      table.buyerProfileId,
      table.orderStatus,
      table.createdAt
    ),
    idxMarketplaceOrdersFarmerStatusCreated: index('idx_marketplace_orders_farmer_status_created').on(
      table.farmerTenantId,
      table.orderStatus,
      table.createdAt
    ),
    idxMarketplaceOrdersLotStatus: index('idx_marketplace_orders_lot_status').on(
      table.produceLotId,
      table.orderStatus
    ),
    idxMarketplaceOrdersReference: index('idx_marketplace_orders_reference').on(table.orderReference),
    rlsMarketplaceOrdersIsolation: pgPolicy('rls_marketplace_orders_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceOrderLineItems = pgTable(
  'marketplace_order_line_items',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    lineNumber: integer('line_number').default(1).notNull(),
    listingId: uuid('listing_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    qualityGrade: varchar('quality_grade', { length: 24 }).notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    normalizedBaseMilli: bigint('normalized_base_milli', { mode: 'number' }).notNull(),
    unitPriceInr: numeric('unit_price_inr', { precision: 12, scale: 2 }).notNull(),
    priceBasis: varchar('price_basis', { length: 32 }).notNull(),
    lineSubtotalInr: numeric('line_subtotal_inr', { precision: 14, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqMarketplaceOrderLineNumber: unique('uq_marketplace_order_line_number').on(table.orderId, table.lineNumber),
    idxMarketplaceOrderLineItemsOrder: index('idx_marketplace_order_line_items_order').on(
      table.orderId,
      table.lineNumber
    ),
    rlsMarketplaceOrderLineItemsIsolation: pgPolicy('rls_marketplace_order_line_items_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const produceInventoryReservations = pgTable(
  'produce_inventory_reservations',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    quotationId: uuid('quotation_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    produceLotId: uuid('produce_lot_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    reservedQuantity: numeric('reserved_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    reservedBaseMilli: bigint('reserved_base_milli', { mode: 'number' }).notNull(),
    confirmedBaseMilli: bigint('confirmed_base_milli', { mode: 'number' }).default(0).notNull(),
    fulfilledBaseMilli: bigint('fulfilled_base_milli', { mode: 'number' }).default(0).notNull(),
    releasedBaseMilli: bigint('released_base_milli', { mode: 'number' }).default(0).notNull(),
    reservationStatus: varchar('reservation_status', { length: 24 }).default('RESERVED').notNull(),
    releaseIdempotencyKey: varchar('release_idempotency_key', { length: 96 }),
    reservedAt: timestamp('reserved_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    releaseReason: text('release_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    produceInventoryReservationsOrderKey: unique('produce_inventory_reservations_order_id_key').on(table.orderId),
    produceInventoryReservationsQuotationKey: unique('produce_inventory_reservations_quotation_id_key').on(
      table.quotationId
    ),
    produceInventoryReservationsReleaseKey: unique('produce_inventory_reservations_release_idempotency_key_key').on(
      table.releaseIdempotencyKey
    ),
    idxProduceInventoryReservationsLotStatus: index('idx_produce_inventory_reservations_lot_status').on(
      table.produceLotId,
      table.reservationStatus
    ),
    idxProduceInventoryReservationsListingStatus: index('idx_produce_inventory_reservations_listing_status').on(
      table.listingId,
      table.reservationStatus
    ),
    rlsProduceInventoryReservationsIsolation: pgPolicy('rls_produce_inventory_reservations_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceOrderCancellationRequests = pgTable(
  'marketplace_order_cancellation_requests',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    requestedByRole: varchar('requested_by_role', { length: 16 }).notNull(),
    requestedByUserId: uuid('requested_by_user_id').notNull(),
    requestedByDisplayName: varchar('requested_by_display_name', { length: 160 }).notNull(),
    requestReason: text('request_reason').notNull(),
    requestStatus: varchar('request_status', { length: 24 }).default('PENDING').notNull(),
    decidedByRole: varchar('decided_by_role', { length: 16 }),
    decidedByUserId: uuid('decided_by_user_id'),
    decisionNotes: text('decision_notes'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxMarketplaceOrderCancellationsOrder: index('idx_marketplace_order_cancellations_order').on(
      table.orderId,
      table.createdAt
    ),
    rlsMarketplaceOrderCancellationsIsolation: pgPolicy('rls_marketplace_order_cancellations_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceOrderHistory = pgTable(
  'marketplace_order_history',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    eventType: varchar('event_type', { length: 48 }).notNull(),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    reasonText: text('reason_text'),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxMarketplaceOrderHistoryOrder: index('idx_marketplace_order_history_order').on(
      table.orderId,
      table.createdAt
    ),
    rlsMarketplaceOrderHistoryIsolation: pgPolicy('rls_marketplace_order_history_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

// ============================================================================
// GC-10: PAYMENTS, COMMISSIONS, FARMER SETTLEMENTS & REFUNDS TABLES
// ============================================================================

export const marketplaceCommissionPolicies = pgTable(
  'marketplace_commission_policies',
  {
    id: uuid('id').primaryKey(),
    policyCode: varchar('policy_code', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    policyName: varchar('policy_name', { length: 160 }).notNull(),
    description: text('description'),
    scopeType: varchar('scope_type', { length: 32 }).notNull(),
    scopeCategory: varchar('scope_category', { length: 48 }),
    scopeCropName: varchar('scope_crop_name', { length: 120 }),
    scopeFarmerTenantId: uuid('scope_farmer_tenant_id'),
    scopeBuyerTenantId: uuid('scope_buyer_tenant_id'),
    calculationType: varchar('calculation_type', { length: 32 }).notNull(),
    rateBps: integer('rate_bps').default(0).notNull(),
    fixedFeePaise: bigint('fixed_fee_paise', { mode: 'number' }).default(0).notNull(),
    minCommissionPaise: bigint('min_commission_paise', { mode: 'number' }),
    maxCommissionPaise: bigint('max_commission_paise', { mode: 'number' }),
    applicableChargesPaise: bigint('applicable_charges_paise', { mode: 'number' }).default(0).notNull(),
    applicableChargesLabel: varchar('applicable_charges_label', { length: 160 }),
    taxPolicyEnabled: boolean('tax_policy_enabled').default(false).notNull(),
    taxRateBps: integer('tax_rate_bps').default(0).notNull(),
    taxPolicyLabel: varchar('tax_policy_label', { length: 120 }),
    priorityOrder: integer('priority_order').default(100).notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true }).defaultNow().notNull(),
    effectiveUntil: timestamp('effective_until', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    updatedByUserId: uuid('updated_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    policyCodeKey: unique('marketplace_commission_policies_policy_code_key').on(table.policyCode),
    publicDisplayIdKey: unique('marketplace_commission_policies_public_display_id_key').on(table.publicDisplayId),
    idxActiveScope: index('idx_commission_policies_active_scope').on(
      table.isActive,
      table.scopeType,
      table.priorityOrder,
      table.effectiveFrom
    ),
    rlsRead: pgPolicy('rls_commission_policies_read', {
      for: 'select',
      to: 'public',
      using: sql`scope_type IN ('GLOBAL_DEFAULT', 'CATEGORY', 'PRODUCT_CROP', 'PROMOTIONAL_WAIVER') OR scope_farmer_tenant_id = public.app_current_tenant_id() OR scope_buyer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceFarmerPayoutAccounts = pgTable(
  'marketplace_farmer_payout_accounts',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    farmerUserId: uuid('farmer_user_id').notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    payoutMethod: varchar('payout_method', { length: 24 }).notNull(),
    accountHolderName: varchar('account_holder_name', { length: 160 }).notNull(),
    bankName: varchar('bank_name', { length: 140 }),
    ifscCode: varchar('ifsc_code', { length: 16 }),
    maskedAccountNumber: varchar('masked_account_number', { length: 32 }),
    maskedUpiId: varchar('masked_upi_id', { length: 80 }),
    encryptedAccountPayload: text('encrypted_account_payload').notNull(),
    encryptionKeyVersion: varchar('encryption_key_version', { length: 32 }).default('v1').notNull(),
    accountFingerprintSha256: varchar('account_fingerprint_sha256', { length: 64 }).notNull(),
    verificationStatus: varchar('verification_status', { length: 32 }).default('VERIFICATION_PENDING').notNull(),
    verificationNotes: text('verification_notes'),
    verifiedByUserId: uuid('verified_by_user_id'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    consentGranted: boolean('consent_granted').default(false).notNull(),
    consentGrantedAt: timestamp('consent_granted_at', { withTimezone: true }),
    encryptionKeyId: varchar('encryption_key_id', { length: 64 }).default('v1-primary').notNull(),
    providerContactId: varchar('provider_contact_id', { length: 120 }),
    providerFundAccountId: varchar('provider_fund_account_id', { length: 120 }),
    providerValidationId: varchar('provider_validation_id', { length: 120 }),
    verifiedBeneficiaryName: varchar('verified_beneficiary_name', { length: 180 }),
    verificationFailureReason: text('verification_failure_reason'),
    isDefault: boolean('is_default').default(false).notNull(),
    accountStatus: varchar('account_status', { length: 24 }).default('ACTIVE').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('marketplace_farmer_payout_accounts_public_display_id_key').on(table.publicDisplayId),
    uqFingerprint: unique('uq_farmer_payout_account_fingerprint').on(table.tenantId, table.accountFingerprintSha256),
    idxTenantDefault: index('idx_farmer_payout_accounts_tenant_default').on(
      table.tenantId,
      table.accountStatus,
      table.isDefault,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_farmer_payout_accounts_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePaymentTransactions = pgTable(
  'marketplace_payment_transactions',
  {
    id: uuid('id').primaryKey(),
    paymentReference: varchar('payment_reference', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientPaymentId: varchar('client_payment_id', { length: 96 }).notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    paymentProvider: varchar('payment_provider', { length: 32 }).notNull(),
    paymentMode: varchar('payment_mode', { length: 24 }).default('SANDBOX').notNull(),
    paymentMethod: varchar('payment_method', { length: 24 }).notNull(),
    paymentStage: varchar('payment_stage', { length: 24 }).default('FULL').notNull(),
    grossAmountPaise: bigint('gross_amount_paise', { mode: 'number' }).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    transactionStatus: varchar('transaction_status', { length: 32 }).default('PAYMENT_INITIATED').notNull(),
    reconciliationStatus: varchar('reconciliation_status', { length: 36 }).default('UNRECONCILED').notNull(),
    gatewayReference: varchar('gateway_reference', { length: 120 }),
    callbackIdempotencyKey: varchar('callback_idempotency_key', { length: 120 }),
    providerIntentId: varchar('provider_intent_id', { length: 120 }),
    providerOrderId: varchar('provider_order_id', { length: 120 }),
    providerFeePaise: bigint('provider_fee_paise', { mode: 'number' }).default(0).notNull(),
    providerTaxPaise: bigint('provider_tax_paise', { mode: 'number' }).default(0).notNull(),
    netSettlementPaise: bigint('net_settlement_paise', { mode: 'number' }),
    providerSettlementRef: varchar('provider_settlement_ref', { length: 120 }),
    providerSettlementAt: timestamp('provider_settlement_at', { withTimezone: true }),
    checkoutPayloadJson: jsonb('checkout_payload_json').default({}).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    manualEvidenceReference: varchar('manual_evidence_reference', { length: 160 }),
    failureReason: text('failure_reason'),
    paymentNotes: text('payment_notes'),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    initiatedAt: timestamp('initiated_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    paymentRefKey: unique('marketplace_payment_transactions_payment_reference_key').on(table.paymentReference),
    publicDisplayIdKey: unique('marketplace_payment_transactions_public_display_id_key').on(table.publicDisplayId),
    gatewayRefKey: unique('marketplace_payment_transactions_gateway_reference_key').on(table.gatewayReference),
    callbackIdemKey: unique('marketplace_payment_transactions_callback_idempotency_key_key').on(
      table.callbackIdempotencyKey
    ),
    uqBuyerClientId: unique('uq_payment_buyer_client_id').on(table.buyerTenantId, table.clientPaymentId),
    idxOrderStatus: index('idx_payment_tx_order_status').on(table.orderId, table.transactionStatus, table.createdAt),
    idxBuyerCreated: index('idx_payment_tx_buyer_created').on(
      table.buyerTenantId,
      table.transactionStatus,
      table.createdAt
    ),
    idxFarmerCreated: index('idx_payment_tx_farmer_created').on(
      table.farmerTenantId,
      table.transactionStatus,
      table.createdAt
    ),
    idxReconciliation: index('idx_payment_tx_reconciliation').on(
      table.reconciliationStatus,
      table.transactionStatus,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_payment_transactions_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePaymentEvents = pgTable(
  'marketplace_payment_events',
  {
    id: uuid('id').primaryKey(),
    paymentTransactionId: uuid('payment_transaction_id').notNull(),
    orderId: uuid('order_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    eventType: varchar('event_type', { length: 48 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id'),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    reasonText: text('reason_text'),
    providerPayloadJson: jsonb('provider_payload_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqEventIdem: unique('uq_payment_event_idempotency').on(table.paymentTransactionId, table.idempotencyKey),
    idxTxCreated: index('idx_payment_events_tx_created').on(table.paymentTransactionId, table.createdAt),
    rlsIsolation: pgPolicy('rls_payment_events_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePaymentReconciliation = pgTable(
  'marketplace_payment_reconciliation',
  {
    id: uuid('id').primaryKey(),
    paymentTransactionId: uuid('payment_transaction_id').notNull(),
    orderId: uuid('order_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    expectedAmountPaise: bigint('expected_amount_paise', { mode: 'number' }).notNull(),
    settledProviderAmountPaise: bigint('settled_provider_amount_paise', { mode: 'number' }).notNull(),
    variancePaise: bigint('variance_paise', { mode: 'number' }).default(0).notNull(),
    gatewaySettlementReference: varchar('gateway_settlement_reference', { length: 120 }),
    reconciliationStatus: varchar('reconciliation_status', { length: 36 }).notNull(),
    reconciliationNotes: text('reconciliation_notes'),
    providerFeePaise: bigint('provider_fee_paise', { mode: 'number' }).default(0).notNull(),
    providerTaxPaise: bigint('provider_tax_paise', { mode: 'number' }).default(0).notNull(),
    netSettlementPaise: bigint('net_settlement_paise', { mode: 'number' }),
    providerSettlementAt: timestamp('provider_settlement_at', { withTimezone: true }),
    reconciliationRunId: uuid('reconciliation_run_id'),
    reviewedByUserId: uuid('reviewed_by_user_id'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNotes: text('review_notes'),
    escalationStatus: varchar('escalation_status', { length: 24 }).default('NONE').notNull(),
    reconciledByUserId: uuid('reconciled_by_user_id').notNull(),
    reconciledByDisplayName: varchar('reconciled_by_display_name', { length: 160 }).notNull(),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    txKey: unique('marketplace_payment_reconciliation_payment_transaction_id_key').on(table.paymentTransactionId),
    idxOrder: index('idx_payment_reconciliation_order').on(table.orderId, table.reconciliationStatus),
    rlsIsolation: pgPolicy('rls_payment_reconciliation_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceCommissionEntries = pgTable(
  'marketplace_commission_entries',
  {
    id: uuid('id').primaryKey(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    policyId: uuid('policy_id'),
    policyCodeSnapshot: varchar('policy_code_snapshot', { length: 40 }).notNull(),
    policySnapshotJson: jsonb('policy_snapshot_json').notNull(),
    originalOrderAmountPaise: bigint('original_order_amount_paise', { mode: 'number' }).notNull(),
    commissionBasis: varchar('commission_basis', { length: 32 }).notNull(),
    commissionRateBps: integer('commission_rate_bps').default(0).notNull(),
    fixedFeePaise: bigint('fixed_fee_paise', { mode: 'number' }).default(0).notNull(),
    commissionAmountPaise: bigint('commission_amount_paise', { mode: 'number' }).notNull(),
    applicableChargesPaise: bigint('applicable_charges_paise', { mode: 'number' }).default(0).notNull(),
    taxAmountPaise: bigint('tax_amount_paise', { mode: 'number' }).default(0).notNull(),
    farmerGrossPayablePaise: bigint('farmer_gross_payable_paise', { mode: 'number' }).notNull(),
    farmerNetPayablePaise: bigint('farmer_net_payable_paise', { mode: 'number' }).notNull(),
    isReversal: boolean('is_reversal').default(false).notNull(),
    reversedEntryId: uuid('reversed_entry_id'),
    calculatedByUserId: uuid('calculated_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('marketplace_commission_entries_public_display_id_key').on(table.publicDisplayId),
    idxFarmerCreated: index('idx_commission_entries_farmer_created').on(table.farmerTenantId, table.createdAt),
    rlsIsolation: pgPolicy('rls_commission_entries_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceFarmerPayables = pgTable(
  'marketplace_farmer_payables',
  {
    id: uuid('id').primaryKey(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    commissionEntryId: uuid('commission_entry_id'),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    grossOrderAmountPaise: bigint('gross_order_amount_paise', { mode: 'number' }).notNull(),
    confirmedPaidPaise: bigint('confirmed_paid_paise', { mode: 'number' }).default(0).notNull(),
    commissionDeductedPaise: bigint('commission_deducted_paise', { mode: 'number' }).default(0).notNull(),
    otherChargesPaise: bigint('other_charges_paise', { mode: 'number' }).default(0).notNull(),
    refundAdjustedPaise: bigint('refund_adjusted_paise', { mode: 'number' }).default(0).notNull(),
    netPayablePaise: bigint('net_payable_paise', { mode: 'number' }).default(0).notNull(),
    settledAmountPaise: bigint('settled_amount_paise', { mode: 'number' }).default(0).notNull(),
    remainingPayablePaise: bigint('remaining_payable_paise', { mode: 'number' }).default(0).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    payableStatus: varchar('payable_status', { length: 32 }).default('NOT_ELIGIBLE').notNull(),
    isOnHold: boolean('is_on_hold').default(false).notNull(),
    holdReason: text('hold_reason'),
    eligibilitySnapshotJson: jsonb('eligibility_snapshot_json').default({}).notNull(),
    eligibleAt: timestamp('eligible_at', { withTimezone: true }),
    fullySettledAt: timestamp('fully_settled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('marketplace_farmer_payables_public_display_id_key').on(table.publicDisplayId),
    orderKey: unique('marketplace_farmer_payables_order_id_key').on(table.orderId),
    idxFarmerStatus: index('idx_farmer_payables_farmer_status').on(
      table.farmerTenantId,
      table.payableStatus,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_farmer_payables_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceSettlementBatches = pgTable(
  'marketplace_settlement_batches',
  {
    id: uuid('id').primaryKey(),
    batchReference: varchar('batch_reference', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    payoutAccountId: uuid('payout_account_id'),
    payoutAccountSnapshotJson: jsonb('payout_account_snapshot_json').default({}).notNull(),
    totalGrossPaise: bigint('total_gross_paise', { mode: 'number' }).default(0).notNull(),
    totalCommissionPaise: bigint('total_commission_paise', { mode: 'number' }).default(0).notNull(),
    totalRefundAdjustmentsPaise: bigint('total_refund_adjustments_paise', { mode: 'number' }).default(0).notNull(),
    totalNetPayoutPaise: bigint('total_net_payout_paise', { mode: 'number' }).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    itemCount: integer('item_count').default(0).notNull(),
    settlementStatus: varchar('settlement_status', { length: 32 }).default('SETTLEMENT_PENDING').notNull(),
    payoutProvider: varchar('payout_provider', { length: 32 }).default('SANDBOX_MOCK').notNull(),
    payoutRail: varchar('payout_rail', { length: 24 }),
    providerPayoutId: varchar('provider_payout_id', { length: 120 }),
    bankUtrReference: varchar('bank_utr_reference', { length: 120 }),
    bankChargesPaise: bigint('bank_charges_paise', { mode: 'number' }).default(0).notNull(),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    payoutReference: varchar('payout_reference', { length: 120 }),
    createdByUserId: uuid('created_by_user_id').notNull(),
    approvedByUserId: uuid('approved_by_user_id'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    processedByUserId: uuid('processed_by_user_id'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    failureReason: text('failure_reason'),
    holdReason: text('hold_reason'),
    notes: text('notes'),
    retryCount: integer('retry_count').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    batchRefKey: unique('marketplace_settlement_batches_batch_reference_key').on(table.batchReference),
    publicDisplayIdKey: unique('marketplace_settlement_batches_public_display_id_key').on(table.publicDisplayId),
    idempotencyKey: unique('marketplace_settlement_batches_idempotency_key_key').on(table.idempotencyKey),
    payoutRefKey: unique('marketplace_settlement_batches_payout_reference_key').on(table.payoutReference),
    idxFarmerStatus: index('idx_settlement_batches_farmer_status').on(
      table.farmerTenantId,
      table.settlementStatus,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_settlement_batches_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceSettlementItems = pgTable(
  'marketplace_settlement_items',
  {
    id: uuid('id').primaryKey(),
    settlementBatchId: uuid('settlement_batch_id').notNull(),
    farmerPayableId: uuid('farmer_payable_id').notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    allocatedPayoutPaise: bigint('allocated_payout_paise', { mode: 'number' }).notNull(),
    itemStatus: varchar('item_status', { length: 32 }).default('PENDING').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqBatchPayable: unique('uq_settlement_item_batch_payable').on(table.settlementBatchId, table.farmerPayableId),
    idxBatch: index('idx_settlement_items_batch').on(table.settlementBatchId),
    idxPayable: index('idx_settlement_items_payable').on(table.farmerPayableId, table.itemStatus),
    rlsIsolation: pgPolicy('rls_settlement_items_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceSettlementEvents = pgTable(
  'marketplace_settlement_events',
  {
    id: uuid('id').primaryKey(),
    settlementBatchId: uuid('settlement_batch_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    eventType: varchar('event_type', { length: 48 }).notNull(),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id'),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    reasonText: text('reason_text'),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxBatchCreated: index('idx_settlement_events_batch_created').on(table.settlementBatchId, table.createdAt),
    rlsIsolation: pgPolicy('rls_settlement_events_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceRefundRequests = pgTable(
  'marketplace_refund_requests',
  {
    id: uuid('id').primaryKey(),
    refundReference: varchar('refund_reference', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientRefundId: varchar('client_refund_id', { length: 96 }).notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    paymentTransactionId: uuid('payment_transaction_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    refundType: varchar('refund_type', { length: 32 }).notNull(),
    requestedAmountPaise: bigint('requested_amount_paise', { mode: 'number' }).notNull(),
    approvedAmountPaise: bigint('approved_amount_paise', { mode: 'number' }),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    refundStatus: varchar('refund_status', { length: 32 }).default('REFUND_PENDING').notNull(),
    reasonText: text('reason_text').notNull(),
    requestedByRole: varchar('requested_by_role', { length: 16 }).notNull(),
    requestedByUserId: uuid('requested_by_user_id').notNull(),
    requestedByDisplayName: varchar('requested_by_display_name', { length: 160 }).notNull(),
    decidedByUserId: uuid('decided_by_user_id'),
    decidedByDisplayName: varchar('decided_by_display_name', { length: 160 }),
    decisionNotes: text('decision_notes'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    providerRefundId: varchar('provider_refund_id', { length: 120 }),
    retryCount: integer('retry_count').default(0).notNull(),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    refundRefKey: unique('marketplace_refund_requests_refund_reference_key').on(table.refundReference),
    publicDisplayIdKey: unique('marketplace_refund_requests_public_display_id_key').on(table.publicDisplayId),
    uqOrderClient: unique('uq_refund_request_order_client').on(table.orderId, table.clientRefundId),
    idxOrderStatus: index('idx_refund_requests_order_status').on(table.orderId, table.refundStatus, table.createdAt),
    idxBuyerCreated: index('idx_refund_requests_buyer_created').on(
      table.buyerTenantId,
      table.refundStatus,
      table.createdAt
    ),
    idxFarmerCreated: index('idx_refund_requests_farmer_created').on(
      table.farmerTenantId,
      table.refundStatus,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_refund_requests_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceRefundTransactions = pgTable(
  'marketplace_refund_transactions',
  {
    id: uuid('id').primaryKey(),
    refundRequestId: uuid('refund_request_id').notNull(),
    paymentTransactionId: uuid('payment_transaction_id').notNull(),
    orderId: uuid('order_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    providerRefundReference: varchar('provider_refund_reference', { length: 120 }).notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    transactionStatus: varchar('transaction_status', { length: 24 }).default('COMPLETED').notNull(),
    failureReason: text('failure_reason'),
    processedByUserId: uuid('processed_by_user_id').notNull(),
    providerPayloadJson: jsonb('provider_payload_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idemKey: unique('marketplace_refund_transactions_idempotency_key_key').on(table.idempotencyKey),
    providerRefKey: unique('marketplace_refund_transactions_provider_refund_reference_key').on(
      table.providerRefundReference
    ),
    idxRequest: index('idx_refund_tx_request').on(table.refundRequestId, table.createdAt),
    idxPayment: index('idx_refund_tx_payment').on(table.paymentTransactionId, table.createdAt),
    rlsIsolation: pgPolicy('rls_refund_transactions_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

// ============================================================================
// GC-11: LOGISTICS, DISPATCH, DELIVERY & PROOF OF FULFILMENT (MIGRATION 0015)
// ============================================================================

export const transporterProfiles = pgTable(
  'transporter_profiles',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    userId: uuid('user_id').notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    transporterName: varchar('transporter_name', { length: 180 }).notNull(),
    entityType: varchar('entity_type', { length: 24 }).notNull(),
    mobileE164: varchar('mobile_e164', { length: 24 }).notNull(),
    email: varchar('email', { length: 180 }),
    operatingRegionsJson: jsonb('operating_regions_json').default([]).notNull(),
    vehicleCategoriesJson: jsonb('vehicle_categories_json').default([]).notNull(),
    serviceAvailable: boolean('service_available').default(true).notNull(),
    verificationStatus: varchar('verification_status', { length: 32 }).default('PENDING_VERIFICATION').notNull(),
    verificationNotes: text('verification_notes'),
    verifiedByUserId: uuid('verified_by_user_id'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    preferredLocale: varchar('preferred_locale', { length: 8 }).default('en').notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('transporter_profiles_public_display_id_key').on(table.publicDisplayId),
    uqTenant: unique('uq_transporter_profiles_tenant').on(table.tenantId),
    idxVerification: index('idx_transporter_profiles_verification').on(
      table.verificationStatus,
      table.serviceAvailable,
      table.isArchived,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_transporter_profiles_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const transporterVehicles = pgTable(
  'transporter_vehicles',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    transporterProfileId: uuid('transporter_profile_id').notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    vehicleType: varchar('vehicle_type', { length: 32 }).notNull(),
    registrationNumber: varchar('registration_number', { length: 32 }).notNull(),
    capacityValue: numeric('capacity_value', { precision: 12, scale: 3 }).notNull(),
    capacityUnit: varchar('capacity_unit', { length: 24 }).notNull(),
    capacityKg: numeric('capacity_kg', { precision: 14, scale: 3 }).notNull(),
    driverName: varchar('driver_name', { length: 160 }).notNull(),
    driverMobileE164: varchar('driver_mobile_e164', { length: 24 }).notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('transporter_vehicles_public_display_id_key').on(table.publicDisplayId),
    uqReg: unique('uq_transporter_vehicle_reg').on(table.tenantId, table.registrationNumber),
    idxProfile: index('idx_transporter_vehicles_profile').on(
      table.transporterProfileId,
      table.isAvailable,
      table.isArchived,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_transporter_vehicles_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceShipments = pgTable(
  'marketplace_shipments',
  {
    id: uuid('id').primaryKey(),
    shipmentReference: varchar('shipment_reference', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    clientShipmentId: varchar('client_shipment_id', { length: 96 }).notNull(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    farmerUserId: uuid('farmer_user_id').notNull(),
    farmerDisplayName: varchar('farmer_display_name', { length: 160 }).notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    buyerProfileId: uuid('buyer_profile_id').notNull(),
    buyerUserId: uuid('buyer_user_id').notNull(),
    buyerDisplayName: varchar('buyer_display_name', { length: 160 }).notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    transporterProfileId: uuid('transporter_profile_id'),
    vehicleId: uuid('vehicle_id'),
    logisticsMode: varchar('logistics_mode', { length: 32 }).notNull(),
    pickupLocationLabel: varchar('pickup_location_label', { length: 240 }).notNull(),
    deliveryLocationLabel: varchar('delivery_location_label', { length: 240 }).notNull(),
    cropName: varchar('crop_name', { length: 120 }).notNull(),
    varietySeedName: varchar('variety_seed_name', { length: 120 }),
    plannedQuantity: numeric('planned_quantity', { precision: 14, scale: 3 }).notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    plannedNormalizedBaseMilli: bigint('planned_normalized_base_milli', { mode: 'number' }).notNull(),
    dispatchedQuantity: numeric('dispatched_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    dispatchedNormalizedBaseMilli: bigint('dispatched_normalized_base_milli', { mode: 'number' }).default(0).notNull(),
    deliveredQuantity: numeric('delivered_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    deliveredNormalizedBaseMilli: bigint('delivered_normalized_base_milli', { mode: 'number' }).default(0).notNull(),
    acceptedQuantity: numeric('accepted_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    acceptedNormalizedBaseMilli: bigint('accepted_normalized_base_milli', { mode: 'number' }).default(0).notNull(),
    rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    rejectedNormalizedBaseMilli: bigint('rejected_normalized_base_milli', { mode: 'number' }).default(0).notNull(),
    returnedQuantity: numeric('returned_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    returnedNormalizedBaseMilli: bigint('returned_normalized_base_milli', { mode: 'number' }).default(0).notNull(),
    scheduledPickupAt: timestamp('scheduled_pickup_at', { withTimezone: true }),
    actualPickupAt: timestamp('actual_pickup_at', { withTimezone: true }),
    expectedDeliveryAt: timestamp('expected_delivery_at', { withTimezone: true }),
    actualDeliveryAt: timestamp('actual_delivery_at', { withTimezone: true }),
    estimatedArrivalAt: timestamp('estimated_arrival_at', { withTimezone: true }),
    agreedTransportChargesPaise: bigint('agreed_transport_charges_paise', { mode: 'number' }).default(0).notNull(),
    transportPaymentResponsibility: varchar('transport_payment_responsibility', { length: 32 })
      .default('BUYER_PICKUP_NONE')
      .notNull(),
    specialHandlingInstructions: text('special_handling_instructions'),
    shipmentStatus: varchar('shipment_status', { length: 36 }).default('PLANNED').notNull(),
    lastStatusRemarks: text('last_status_remarks'),
    lastLocationLabel: varchar('last_location_label', { length: 240 }),
    lastLocationLat: numeric('last_location_lat', { precision: 10, scale: 6 }),
    lastLocationLng: numeric('last_location_lng', { precision: 10, scale: 6 }),
    locationConsentGranted: boolean('location_consent_granted').default(false).notNull(),
    pickupOtpHash: varchar('pickup_otp_hash', { length: 64 }),
    pickupOtpExpiresAt: timestamp('pickup_otp_expires_at', { withTimezone: true }),
    deliveryOtpHash: varchar('delivery_otp_hash', { length: 64 }),
    deliveryOtpExpiresAt: timestamp('delivery_otp_expires_at', { withTimezone: true }),
    archivedByFarmer: boolean('archived_by_farmer').default(false).notNull(),
    archivedByBuyer: boolean('archived_by_buyer').default(false).notNull(),
    archivedByTransporter: boolean('archived_by_transporter').default(false).notNull(),
    createdByRole: varchar('created_by_role', { length: 16 }).notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    shipmentRefKey: unique('marketplace_shipments_shipment_reference_key').on(table.shipmentReference),
    publicDisplayIdKey: unique('marketplace_shipments_public_display_id_key').on(table.publicDisplayId),
    uqOrderClient: unique('uq_shipment_order_client').on(table.orderId, table.clientShipmentId),
    idxOrderStatus: index('idx_shipments_order_status').on(table.orderId, table.shipmentStatus, table.createdAt),
    idxFarmerStatus: index('idx_shipments_farmer_status').on(table.farmerTenantId, table.shipmentStatus, table.createdAt),
    idxBuyerStatus: index('idx_shipments_buyer_status').on(table.buyerTenantId, table.shipmentStatus, table.createdAt),
    idxTransporterStatus: index('idx_shipments_transporter_status').on(
      table.transporterTenantId,
      table.shipmentStatus,
      table.createdAt
    ),
    rlsIsolation: pgPolicy('rls_shipments_participant_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceShipmentAssignments = pgTable(
  'marketplace_shipment_assignments',
  {
    id: uuid('id').primaryKey(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id').notNull(),
    transporterProfileId: uuid('transporter_profile_id').notNull(),
    vehicleId: uuid('vehicle_id'),
    assignmentStatus: varchar('assignment_status', { length: 24 }).default('ASSIGNED').notNull(),
    assignedByRole: varchar('assigned_by_role', { length: 16 }).notNull(),
    assignedByUserId: uuid('assigned_by_user_id').notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    reasonText: text('reason_text'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxShipment: index('idx_shipment_assignments_shipment').on(table.shipmentId, table.assignedAt),
    idxTransporter: index('idx_shipment_assignments_transporter').on(
      table.transporterTenantId,
      table.assignmentStatus,
      table.assignedAt
    ),
    rlsIsolation: pgPolicy('rls_shipment_assignments_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceShipmentStatusHistory = pgTable(
  'marketplace_shipment_status_history',
  {
    id: uuid('id').primaryKey(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    fromStatus: varchar('from_status', { length: 36 }),
    toStatus: varchar('to_status', { length: 36 }).notNull(),
    eventType: varchar('event_type', { length: 48 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id'),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    reasonText: text('reason_text'),
    remarks: text('remarks'),
    locationLabel: varchar('location_label', { length: 240 }),
    locationLat: numeric('location_lat', { precision: 10, scale: 6 }),
    locationLng: numeric('location_lng', { precision: 10, scale: 6 }),
    locationConsentGranted: boolean('location_consent_granted').default(false).notNull(),
    offlineCapturedAt: timestamp('offline_captured_at', { withTimezone: true }),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqIdem: unique('uq_shipment_status_idempotency').on(table.shipmentId, table.idempotencyKey),
    idxShipment: index('idx_shipment_status_history_shipment').on(table.shipmentId, table.createdAt),
    rlsIsolation: pgPolicy('rls_shipment_status_history_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePickupConfirmations = pgTable(
  'marketplace_pickup_confirmations',
  {
    id: uuid('id').primaryKey(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    farmerReadyAt: timestamp('farmer_ready_at', { withTimezone: true }),
    farmerReadyByUserId: uuid('farmer_ready_by_user_id'),
    transporterAcceptedAt: timestamp('transporter_accepted_at', { withTimezone: true }),
    driverAcknowledgedAt: timestamp('driver_acknowledged_at', { withTimezone: true }),
    driverAcknowledgementName: varchar('driver_acknowledgement_name', { length: 160 }),
    farmerHandoverConfirmedAt: timestamp('farmer_handover_confirmed_at', { withTimezone: true }),
    farmerHandoverByUserId: uuid('farmer_handover_by_user_id'),
    pickupOtpVerified: boolean('pickup_otp_verified').default(false).notNull(),
    actualPickupAt: timestamp('actual_pickup_at', { withTimezone: true }),
    confirmedPickupQuantity: numeric('confirmed_pickup_quantity', { precision: 14, scale: 3 }),
    confirmedPickupBaseMilli: bigint('confirmed_pickup_base_milli', { mode: 'number' }),
    discrepancyRecorded: boolean('discrepancy_recorded').default(false).notNull(),
    discrepancyNotes: text('discrepancy_notes'),
    pickupRemarks: text('pickup_remarks'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    shipmentKey: unique('marketplace_pickup_confirmations_shipment_id_key').on(table.shipmentId),
    rlsIsolation: pgPolicy('rls_pickup_confirmations_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceDeliveryConfirmations = pgTable(
  'marketplace_delivery_confirmations',
  {
    id: uuid('id').primaryKey(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    deliverySubmittedAt: timestamp('delivery_submitted_at', { withTimezone: true }),
    deliverySubmittedByRole: varchar('delivery_submitted_by_role', { length: 16 }),
    deliverySubmittedByUserId: uuid('delivery_submitted_by_user_id'),
    buyerConfirmedAt: timestamp('buyer_confirmed_at', { withTimezone: true }),
    buyerConfirmedByUserId: uuid('buyer_confirmed_by_user_id'),
    recipientName: varchar('recipient_name', { length: 160 }),
    deliveryOtpVerified: boolean('delivery_otp_verified').default(false).notNull(),
    actualDeliveryAt: timestamp('actual_delivery_at', { withTimezone: true }),
    deliveredQuantity: numeric('delivered_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    deliveredBaseMilli: bigint('delivered_base_milli', { mode: 'number' }).default(0).notNull(),
    acceptedQuantity: numeric('accepted_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    acceptedBaseMilli: bigint('accepted_base_milli', { mode: 'number' }).default(0).notNull(),
    rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    rejectedBaseMilli: bigint('rejected_base_milli', { mode: 'number' }).default(0).notNull(),
    qualityInspectionOutcome: varchar('quality_inspection_outcome', { length: 32 }).default('PENDING').notNull(),
    quantityDiscrepancyRecorded: boolean('quantity_discrepancy_recorded').default(false).notNull(),
    damageOrRejectionReason: text('damage_or_rejection_reason'),
    buyerRemarks: text('buyer_remarks'),
    deliveryIdempotencyKey: varchar('delivery_idempotency_key', { length: 120 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    shipmentKey: unique('marketplace_delivery_confirmations_shipment_id_key').on(table.shipmentId),
    idemKey: unique('marketplace_delivery_confirmations_delivery_idempotency_key_key').on(table.deliveryIdempotencyKey),
    rlsIsolation: pgPolicy('rls_delivery_confirmations_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceShipmentProofMedia = pgTable(
  'marketplace_shipment_proof_media',
  {
    id: uuid('id').primaryKey(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    proofStage: varchar('proof_stage', { length: 32 }).notNull(),
    storageTenantId: uuid('storage_tenant_id').notNull(),
    storageObjectKey: varchar('storage_object_key', { length: 512 }).notNull(),
    scopedObjectKey: varchar('scoped_object_key', { length: 512 }).notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 120 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256Checksum: varchar('sha256_checksum', { length: 64 }).notNull(),
    caption: varchar('caption', { length: 255 }),
    uploadedByRole: varchar('uploaded_by_role', { length: 16 }).notNull(),
    uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
    uploadedByDisplayName: varchar('uploaded_by_display_name', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uqDedup: unique('uq_shipment_proof_media_dedup').on(table.shipmentId, table.proofStage, table.sha256Checksum),
    idxShipment: index('idx_shipment_proof_media_shipment').on(table.shipmentId, table.proofStage, table.createdAt),
    rlsIsolation: pgPolicy('rls_shipment_proof_media_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceOrderQuantityReconciliations = pgTable(
  'marketplace_order_quantity_reconciliations',
  {
    id: uuid('id').primaryKey(),
    orderId: uuid('order_id').notNull(),
    orderReference: varchar('order_reference', { length: 40 }).notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    unit: varchar('unit', { length: 32 }).notNull(),
    unitDimension: varchar('unit_dimension', { length: 24 }).notNull(),
    originalConfirmedQuantity: numeric('original_confirmed_quantity', { precision: 14, scale: 3 }).notNull(),
    originalConfirmedBaseMilli: bigint('original_confirmed_base_milli', { mode: 'number' }).notNull(),
    reservedQuantity: numeric('reserved_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    reservedBaseMilli: bigint('reserved_base_milli', { mode: 'number' }).default(0).notNull(),
    plannedShipmentQuantity: numeric('planned_shipment_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    plannedShipmentBaseMilli: bigint('planned_shipment_base_milli', { mode: 'number' }).default(0).notNull(),
    dispatchedQuantity: numeric('dispatched_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    dispatchedBaseMilli: bigint('dispatched_base_milli', { mode: 'number' }).default(0).notNull(),
    deliveredQuantity: numeric('delivered_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    deliveredBaseMilli: bigint('delivered_base_milli', { mode: 'number' }).default(0).notNull(),
    acceptedQuantity: numeric('accepted_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    acceptedBaseMilli: bigint('accepted_base_milli', { mode: 'number' }).default(0).notNull(),
    rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    rejectedBaseMilli: bigint('rejected_base_milli', { mode: 'number' }).default(0).notNull(),
    returnedQuantity: numeric('returned_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    returnedBaseMilli: bigint('returned_base_milli', { mode: 'number' }).default(0).notNull(),
    outstandingQuantity: numeric('outstanding_quantity', { precision: 14, scale: 3 }).default('0').notNull(),
    outstandingBaseMilli: bigint('outstanding_base_milli', { mode: 'number' }).default(0).notNull(),
    fulfilmentStatus: varchar('fulfilment_status', { length: 32 }).default('UNPLANNED').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    orderKey: unique('marketplace_order_quantity_reconciliations_order_id_key').on(table.orderId),
    idxFarmer: index('idx_order_qty_reconcil_farmer').on(table.farmerTenantId, table.fulfilmentStatus, table.updatedAt),
    idxBuyer: index('idx_order_qty_reconcil_buyer').on(table.buyerTenantId, table.fulfilmentStatus, table.updatedAt),
    rlsIsolation: pgPolicy('rls_order_qty_reconcil_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceDeliveryExceptions = pgTable(
  'marketplace_delivery_exceptions',
  {
    id: uuid('id').primaryKey(),
    exceptionReference: varchar('exception_reference', { length: 40 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    exceptionType: varchar('exception_type', { length: 40 }).notNull(),
    exceptionStatus: varchar('exception_status', { length: 36 }).default('OPEN').notNull(),
    affectedQuantity: numeric('affected_quantity', { precision: 14, scale: 3 }),
    affectedBaseMilli: bigint('affected_base_milli', { mode: 'number' }),
    raisedByRole: varchar('raised_by_role', { length: 16 }).notNull(),
    raisedByUserId: uuid('raised_by_user_id').notNull(),
    raisedByDisplayName: varchar('raised_by_display_name', { length: 160 }).notNull(),
    description: text('description').notNull(),
    resolutionNotes: text('resolution_notes'),
    resolvedByUserId: uuid('resolved_by_user_id'),
    resolvedByDisplayName: varchar('resolved_by_display_name', { length: 160 }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    excRefKey: unique('marketplace_delivery_exceptions_exception_reference_key').on(table.exceptionReference),
    publicDisplayIdKey: unique('marketplace_delivery_exceptions_public_display_id_key').on(table.publicDisplayId),
    idxShipment: index('idx_delivery_exceptions_shipment').on(table.shipmentId, table.exceptionStatus, table.createdAt),
    idxOrder: index('idx_delivery_exceptions_order').on(table.orderId, table.exceptionStatus, table.createdAt),
    rlsIsolation: pgPolicy('rls_delivery_exceptions_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceTransportCharges = pgTable(
  'marketplace_transport_charges',
  {
    id: uuid('id').primaryKey(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    shipmentId: uuid('shipment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    buyerTenantId: uuid('buyer_tenant_id').notNull(),
    transporterTenantId: uuid('transporter_tenant_id'),
    quotedAmountPaise: bigint('quoted_amount_paise', { mode: 'number' }).default(0).notNull(),
    agreedAmountPaise: bigint('agreed_amount_paise', { mode: 'number' }).default(0).notNull(),
    adjustmentAmountPaise: bigint('adjustment_amount_paise', { mode: 'number' }).default(0).notNull(),
    finalAmountPaise: bigint('final_amount_paise', { mode: 'number' }).default(0).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    payerRole: varchar('payer_role', { length: 24 }).notNull(),
    payeeType: varchar('payee_type', { length: 24 }).notNull(),
    chargeStatus: varchar('charge_status', { length: 24 }).default('QUOTED').notNull(),
    adjustmentReason: text('adjustment_reason'),
    authorizedByUserId: uuid('authorized_by_user_id'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    version: integer('version').default(1).notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('marketplace_transport_charges_public_display_id_key').on(table.publicDisplayId),
    shipmentKey: unique('marketplace_transport_charges_shipment_id_key').on(table.shipmentId),
    idxOrder: index('idx_transport_charges_order').on(table.orderId, table.chargeStatus),
    idxTransporter: index('idx_transport_charges_transporter').on(table.transporterTenantId, table.chargeStatus),
    rlsIsolation: pgPolicy('rls_transport_charges_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id() OR buyer_tenant_id = public.app_current_tenant_id() OR transporter_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

// ============================================================================
// GC-12: LIVE PAYMENT GATEWAY, WEBHOOKS, RECONCILIATION & PAYOUTS (MIGRATION 0016)
// ============================================================================

export const marketplacePaymentWebhookEvents = pgTable(
  'marketplace_payment_webhook_events',
  {
    id: uuid('id').primaryKey(),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    webhookChannel: varchar('webhook_channel', { length: 16 }).notNull(),
    providerEventId: varchar('provider_event_id', { length: 160 }).notNull(),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    signatureVerified: boolean('signature_verified').default(false).notNull(),
    signatureHeaderPresent: boolean('signature_header_present').default(false).notNull(),
    rawPayloadSha256: varchar('raw_payload_sha256', { length: 64 }).notNull(),
    providerEventTimestamp: timestamp('provider_event_timestamp', { withTimezone: true }),
    processingStatus: varchar('processing_status', { length: 32 }).default('RECEIVED').notNull(),
    httpStatusCode: integer('http_status_code').default(200).notNull(),
    errorCode: varchar('error_code', { length: 80 }),
    errorDetail: text('error_detail'),
    farmerTenantId: uuid('farmer_tenant_id'),
    buyerTenantId: uuid('buyer_tenant_id'),
    paymentTransactionId: uuid('payment_transaction_id'),
    refundRequestId: uuid('refund_request_id'),
    settlementBatchId: uuid('settlement_batch_id'),
    payoutAccountId: uuid('payout_account_id'),
    sanitizedPayloadJson: jsonb('sanitized_payload_json').default({}).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => ({
    uqProviderEvent: unique('uq_webhook_provider_event_id').on(table.providerName, table.providerEventId),
    idxChannelStatus: index('idx_webhook_events_channel_status').on(
      table.webhookChannel,
      table.processingStatus,
      table.receivedAt
    ),
    idxPaymentTx: index('idx_webhook_events_payment_tx').on(table.paymentTransactionId, table.receivedAt),
    idxSettlement: index('idx_webhook_events_settlement').on(table.settlementBatchId, table.receivedAt),
    rlsIsolation: pgPolicy('rls_webhook_events_isolation', {
      for: 'select',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceProviderSettlementReports = pgTable(
  'marketplace_provider_settlement_reports',
  {
    id: uuid('id').primaryKey(),
    reportReference: varchar('report_reference', { length: 48 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    runMode: varchar('run_mode', { length: 24 }).notNull(),
    windowStartAt: timestamp('window_start_at', { withTimezone: true }),
    windowEndAt: timestamp('window_end_at', { withTimezone: true }),
    providerSettlementRef: varchar('provider_settlement_ref', { length: 120 }),
    totalCheckedCount: integer('total_checked_count').default(0).notNull(),
    matchedCount: integer('matched_count').default(0).notNull(),
    reconciledCount: integer('reconciled_count').default(0).notNull(),
    discrepancyCount: integer('discrepancy_count').default(0).notNull(),
    missingProviderCount: integer('missing_provider_count').default(0).notNull(),
    duplicateProviderCount: integer('duplicate_provider_count').default(0).notNull(),
    expectedGrossPaise: bigint('expected_gross_paise', { mode: 'number' }).default(0).notNull(),
    providerCapturedPaise: bigint('provider_captured_paise', { mode: 'number' }).default(0).notNull(),
    totalProviderFeesPaise: bigint('total_provider_fees_paise', { mode: 'number' }).default(0).notNull(),
    totalProviderTaxPaise: bigint('total_provider_tax_paise', { mode: 'number' }).default(0).notNull(),
    totalNetSettlementPaise: bigint('total_net_settlement_paise', { mode: 'number' }).default(0).notNull(),
    runStatus: varchar('run_status', { length: 36 }).default('COMPLETED').notNull(),
    sourceDigestSha256: varchar('source_digest_sha256', { length: 64 }),
    summaryJson: jsonb('summary_json').default({}).notNull(),
    triggeredByUserId: uuid('triggered_by_user_id'),
    triggeredByDisplayName: varchar('triggered_by_display_name', { length: 160 }).default('System').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => ({
    reportRefKey: unique('marketplace_provider_settlement_reports_report_reference_key').on(table.reportReference),
    publicDisplayIdKey: unique('marketplace_provider_settlement_reports_public_display_id_key').on(table.publicDisplayId),
    idxCreated: index('idx_provider_settlement_reports_created').on(
      table.providerName,
      table.runStatus,
      table.createdAt
    ),
    rlsAdminOnly: pgPolicy('rls_provider_settlement_reports_admin_only', {
      for: 'select',
      to: 'public',
      using: sql`FALSE`,
    }),
  })
).enableRLS();

export const marketplaceReconciliationExceptions = pgTable(
  'marketplace_reconciliation_exceptions',
  {
    id: uuid('id').primaryKey(),
    exceptionReference: varchar('exception_reference', { length: 48 }).notNull(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    reconciliationRunId: uuid('reconciliation_run_id'),
    paymentTransactionId: uuid('payment_transaction_id'),
    settlementBatchId: uuid('settlement_batch_id'),
    orderId: uuid('order_id'),
    farmerTenantId: uuid('farmer_tenant_id'),
    buyerTenantId: uuid('buyer_tenant_id'),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    providerReference: varchar('provider_reference', { length: 120 }),
    exceptionType: varchar('exception_type', { length: 40 }).notNull(),
    severity: varchar('severity', { length: 16 }).default('HIGH').notNull(),
    expectedAmountPaise: bigint('expected_amount_paise', { mode: 'number' }).default(0).notNull(),
    providerAmountPaise: bigint('provider_amount_paise', { mode: 'number' }).default(0).notNull(),
    variancePaise: bigint('variance_paise', { mode: 'number' }).default(0).notNull(),
    providerFeePaise: bigint('provider_fee_paise', { mode: 'number' }).default(0).notNull(),
    providerTaxPaise: bigint('provider_tax_paise', { mode: 'number' }).default(0).notNull(),
    reviewStatus: varchar('review_status', { length: 24 }).default('OPEN').notNull(),
    detailsText: text('details_text').notNull(),
    metadataJson: jsonb('metadata_json').default({}).notNull(),
    reviewedByUserId: uuid('reviewed_by_user_id'),
    reviewedByDisplayName: varchar('reviewed_by_display_name', { length: 160 }),
    reviewNotes: text('review_notes'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    excRefKey: unique('marketplace_reconciliation_exceptions_exception_reference_key').on(table.exceptionReference),
    publicDisplayIdKey: unique('marketplace_reconciliation_exceptions_public_display_id_key').on(table.publicDisplayId),
    idxStatus: index('idx_reconciliation_exceptions_status').on(
      table.reviewStatus,
      table.exceptionType,
      table.createdAt
    ),
    idxPayment: index('idx_reconciliation_exceptions_payment').on(table.paymentTransactionId, table.createdAt),
    rlsIsolation: pgPolicy('rls_reconciliation_exceptions_isolation', {
      for: 'select',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePayoutAccountVerificationEvents = pgTable(
  'marketplace_payout_account_verification_events',
  {
    id: uuid('id').primaryKey(),
    payoutAccountId: uuid('payout_account_id').notNull(),
    tenantId: uuid('tenant_id').notNull(),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    verificationMethod: varchar('verification_method', { length: 32 }).notNull(),
    providerValidationId: varchar('provider_validation_id', { length: 120 }),
    consentGranted: boolean('consent_granted').default(false).notNull(),
    consentGrantedAt: timestamp('consent_granted_at', { withTimezone: true }),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    beneficiaryNameReturned: varchar('beneficiary_name_returned', { length: 180 }),
    nameMatchScore: integer('name_match_score'),
    failureReason: text('failure_reason'),
    actorRole: varchar('actor_role', { length: 16 }).notNull(),
    actorUserId: uuid('actor_user_id'),
    actorDisplayName: varchar('actor_display_name', { length: 160 }).notNull(),
    sanitizedProviderResponseJson: jsonb('sanitized_provider_response_json').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idxAccount: index('idx_payout_acct_verif_events_account').on(table.payoutAccountId, table.createdAt),
    rlsIsolation: pgPolicy('rls_payout_acct_verif_events_isolation', {
      for: 'all',
      to: 'public',
      using: sql`tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplacePayoutExecutionAttempts = pgTable(
  'marketplace_payout_execution_attempts',
  {
    id: uuid('id').primaryKey(),
    settlementBatchId: uuid('settlement_batch_id').notNull(),
    farmerTenantId: uuid('farmer_tenant_id').notNull(),
    payoutAccountId: uuid('payout_account_id').notNull(),
    attemptNumber: integer('attempt_number').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
    payoutProvider: varchar('payout_provider', { length: 32 }).notNull(),
    payoutRail: varchar('payout_rail', { length: 24 }).notNull(),
    amountPaise: bigint('amount_paise', { mode: 'number' }).notNull(),
    bankChargesPaise: bigint('bank_charges_paise', { mode: 'number' }).default(0).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    providerPayoutId: varchar('provider_payout_id', { length: 120 }),
    bankUtrReference: varchar('bank_utr_reference', { length: 120 }),
    attemptStatus: varchar('attempt_status', { length: 32 }).default('PAYOUT_INITIATED').notNull(),
    failureReason: text('failure_reason'),
    initiatedByUserId: uuid('initiated_by_user_id').notNull(),
    initiatedByDisplayName: varchar('initiated_by_display_name', { length: 160 }).notNull(),
    sanitizedProviderPayloadJson: jsonb('sanitized_provider_payload_json').default({}).notNull(),
    initiatedAt: timestamp('initiated_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idemKey: unique('marketplace_payout_execution_attempts_idempotency_key_key').on(table.idempotencyKey),
    providerPayoutKey: unique('marketplace_payout_execution_attempts_provider_payout_id_key').on(
      table.providerPayoutId
    ),
    uqBatchNum: unique('uq_payout_attempt_batch_num').on(table.settlementBatchId, table.attemptNumber),
    idxBatchCreated: index('idx_payout_attempts_batch_created').on(table.settlementBatchId, table.createdAt),
    rlsIsolation: pgPolicy('rls_payout_execution_attempts_isolation', {
      for: 'all',
      to: 'public',
      using: sql`farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();

export const marketplaceProviderFeeRecords = pgTable(
  'marketplace_provider_fee_records',
  {
    id: uuid('id').primaryKey(),
    publicDisplayId: varchar('public_display_id', { length: 64 }).notNull(),
    feeCategory: varchar('fee_category', { length: 24 }).notNull(),
    providerName: varchar('provider_name', { length: 32 }).notNull(),
    paymentTransactionId: uuid('payment_transaction_id'),
    refundRequestId: uuid('refund_request_id'),
    settlementBatchId: uuid('settlement_batch_id'),
    farmerTenantId: uuid('farmer_tenant_id'),
    buyerTenantId: uuid('buyer_tenant_id'),
    grossAmountPaise: bigint('gross_amount_paise', { mode: 'number' }).default(0).notNull(),
    providerFeePaise: bigint('provider_fee_paise', { mode: 'number' }).default(0).notNull(),
    providerTaxPaise: bigint('provider_tax_paise', { mode: 'number' }).default(0).notNull(),
    netAmountPaise: bigint('net_amount_paise', { mode: 'number' }).default(0).notNull(),
    currencyCode: varchar('currency_code', { length: 8 }).default('INR').notNull(),
    providerReference: varchar('provider_reference', { length: 120 }),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    publicDisplayIdKey: unique('marketplace_provider_fee_records_public_display_id_key').on(table.publicDisplayId),
    idxCategoryDate: index('idx_provider_fee_records_category_date').on(
      table.feeCategory,
      table.providerName,
      table.recordedAt
    ),
    rlsIsolation: pgPolicy('rls_provider_fee_records_isolation', {
      for: 'all',
      to: 'public',
      using: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
      withCheck: sql`buyer_tenant_id = public.app_current_tenant_id() OR farmer_tenant_id = public.app_current_tenant_id()`,
    }),
  })
).enableRLS();


