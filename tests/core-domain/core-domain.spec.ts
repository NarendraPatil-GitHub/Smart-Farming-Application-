import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateUuidV7 } from '../../src/backend/core-domain/common/uuidv7.util';
import {
  GeoJsonPolygon,
} from '../../src/backend/core-domain/spatial/geospatial-validation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import { MigrationRunnerService } from '../../src/backend/foundation/database/migration-runner.service';

// Valid ~4.64 hectare parcel polygon in Nashik, Maharashtra (EPSG:4326 [lon, lat])
const PARCEL_POLYGON_NASHIK: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.79, 20.01],
      [73.792, 20.01],
      [73.792, 20.012],
      [73.79, 20.012],
      [73.79, 20.01],
    ],
  ],
};

// Plot 1 (West half of parcel: ~2.32 ha)
const PLOT_WEST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.79, 20.01],
      [73.791, 20.01],
      [73.791, 20.012],
      [73.79, 20.012],
      [73.79, 20.01],
    ],
  ],
};

// Plot 2 (East half of parcel sharing the 1D central bund [73.791, 20.01..20.012]: ~2.32 ha)
const PLOT_EAST_SHARED_BUND_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.791, 20.01],
      [73.792, 20.01],
      [73.792, 20.012],
      [73.791, 20.012],
      [73.791, 20.01],
    ],
  ],
};

// Plot overlapping interior of Plot 1
const PLOT_OVERLAPPING_INTERIOR_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.7905, 20.0102],
      [73.7915, 20.0102],
      [73.7915, 20.0118],
      [73.7905, 20.0118],
      [73.7905, 20.0102],
    ],
  ],
};

// Plot completely nested inside Plot 1
const PLOT_NESTED_INSIDE_WEST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.7902, 20.0102],
      [73.7908, 20.0102],
      [73.7908, 20.0108],
      [73.7902, 20.0108],
      [73.7902, 20.0102],
    ],
  ],
};

// Plot extending outside parent parcel
const PLOT_OUTSIDE_PARCEL_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.791, 20.01],
      [73.795, 20.01],
      [73.795, 20.012],
      [73.791, 20.012],
      [73.791, 20.01],
    ],
  ],
};

describe('WU-P0-31 — Core Domain & Persistence + Farmer-First UX Standard Verification Suite', () => {
  let app: INestApplication;
  let dbService: DatabaseFoundationService;
  let migrationRunner: MigrationRunnerService;

  const tenantAId = generateUuidV7();
  const operatorAId = generateUuidV7();
  const passiveLandownerAId = generateUuidV7();
  const managerAId = generateUuidV7();

  const tenantBId = generateUuidV7();
  const operatorBId = generateUuidV7();

  let farmAId = '';
  let parcelAId = '';
  let plotWestId = '';

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
    });
    dbService = app.get(DatabaseFoundationService);
    migrationRunner = app.get(MigrationRunnerService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('1. [Database Migrations & RLS Schema Enforcement] applies 0002_core_domain_persistence_and_rls.sql, skips 0003 native PostGIS migration in PGLite, and verifies FORCE ROW LEVEL SECURITY on all domain tables', async () => {
    const summary = migrationRunner.getMigrationSummary();
    expect(summary.appliedVersions).toContain('0001');
    expect(summary.appliedVersions).toContain('0002');

    const m0003 = summary.records.find((r) => r.version === '0003');
    expect(m0003?.status).toBe('SKIPPED_REQUIRES_NATIVE_POSTGIS');

    const rlsRes = await dbService.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class
       WHERE relnamespace = 'public'::regnamespace
         AND relname IN (
           'tenants', 'tenant_entitlements', 'user_accounts', 'tenant_memberships',
           'farms', 'farm_management_assignments', 'land_parcels', 'land_relationships',
           'plots', 'domain_audit_events'
         )`
    );

    expect(rlsRes.rows).toHaveLength(10);
    for (const row of rlsRes.rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it('2. [Farmer Onboarding & Workspace Bootstrap] bootstraps Tenant A and Tenant B farmer workspaces with UUIDv7 IDs, immutable public display IDs, and trilingual farmer feedback', async () => {
    const resA = await request(app.getHttpServer())
      .post('/api/v1/workspaces/bootstrap')
      .send({
        tenantId: tenantAId,
        userId: operatorAId,
        farmerName: 'Ramesh Tukaram Patil',
        phoneE164: '+919822011223',
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: 'mr',
        villageOrFarmGroupName: 'Pimpalgaon Baswant Krishi Gat',
      })
      .expect(201);

    expect(resA.body.farmer.userId).toBe(operatorAId);
    expect(resA.body.farmer.publicDisplayId).toMatch(/^KRS[A-Z0-9]+-IN-USR-[A-F0-9]{6}$/);
    expect(resA.body.feedback.message).toBe('शेत यशस्वीरित्या तयार झाले आहे.');

    // Register a passive Landowner and a Farm Manager in Tenant A
    const ownerRes = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        userId: passiveLandownerAId,
        displayName: 'Shankar Rao Deshmukh (Landowner)',
        phoneE164: '+919822011224',
        role: 'LAND_OWNER',
      })
      .expect(201);
    expect(ownerRes.body.primaryRole).toBe('LAND_OWNER');

    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        userId: managerAId,
        displayName: 'Suresh Jadhav (Manager)',
        phoneE164: '+919822011225',
        role: 'FARM_MANAGER',
      })
      .expect(201);

    // Bootstrap Tenant B for cross-tenant isolation testing
    await request(app.getHttpServer())
      .post('/api/v1/workspaces/bootstrap')
      .send({
        tenantId: tenantBId,
        userId: operatorBId,
        farmerName: 'Mahesh Solanki',
        phoneE164: '+919822099887',
        primaryRole: 'FARM_OPERATOR',
        preferredLocale: 'hi',
      })
      .expect(201);
  });

  it('3. [Farm CRUD & Ownership vs. Operational Management Separation] creates a farm with distinct Landowner and Farm Operator, blocking passive Landowner from operational or financial access until explicitly authorized', async () => {
    const createFarmRes = await request(app.getHttpServer())
      .post('/api/v1/farms')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .set('x-locale', 'en')
      .send({
        farmName: 'Sahyadri Organic Vineyard',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        declaredAreaHectares: 4.64,
        primaryOwnerUserId: passiveLandownerAId,
        primaryOperatorUserId: operatorAId,
        boundaryGeoJson: PARCEL_POLYGON_NASHIK,
        notes: 'Main grape and onion block',
      })
      .expect(201);

    farmAId = createFarmRes.body.farmId;
    expect(createFarmRes.body.primaryOwnerUserId).toBe(passiveLandownerAId);
    expect(createFarmRes.body.primaryOperatorUserId).toBe(operatorAId);
    expect(createFarmRes.body.computedAreaHectares).toBeGreaterThan(4.5);
    expect(createFarmRes.body.computedAreaHectares).toBeLessThan(4.8);
    expect(createFarmRes.body.feedback.code).toBe('FARM_CREATED_SUCCESS');

    // Passive Landowner attempts to access operational farm details -> 403 ERR_FARM_OPERATIONAL_ACCESS_DENIED
    const passiveOpAttempt = await request(app.getHttpServer())
      .get(`/api/v1/farms/${farmAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', passiveLandownerAId)
      .expect(403);
    expect(passiveOpAttempt.body.errorCode).toBe(
      'ERR_FARM_OPERATIONAL_ACCESS_DENIED'
    );

    // Passive Landowner attempts to access farm financial records -> 403 ERR_FARM_OPERATIONAL_ACCESS_DENIED
    const passiveFinAttempt = await request(app.getHttpServer())
      .get(`/api/v1/farms/${farmAId}?includeFinancials=true`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', passiveLandownerAId)
      .expect(403);
    expect(passiveFinAttempt.body.errorCode).toBe(
      'ERR_FARM_OPERATIONAL_ACCESS_DENIED'
    );
    expect(passiveFinAttempt.body.detail).toContain(
      'Land ownership alone does not grant access to farm financial records'
    );

    // Assign operational (but NOT financial) access to Farm Manager
    await request(app.getHttpServer())
      .post(`/api/v1/farms/${farmAId}/assignments`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        assignedUserId: managerAId,
        assignmentRole: 'FARM_MANAGER',
        canAccessOperationalData: true,
        canAccessFinancialData: false,
        canModifyParcelsAndPlots: true,
      })
      .expect(201);

    // Farm Manager can view operational farm details
    await request(app.getHttpServer())
      .get(`/api/v1/farms/${farmAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', managerAId)
      .expect(200);

    // Farm Manager is blocked from financial view
    await request(app.getHttpServer())
      .get(`/api/v1/farms/${farmAId}?includeFinancials=true`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', managerAId)
      .expect(403);

    // Update Farm details
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/farms/${farmAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmName: 'Sahyadri Export Vineyard & Onion Farm',
        notes: 'Updated drip lines installed',
      })
      .expect(200);
    expect(patchRes.body.farmName).toBe(
      'Sahyadri Export Vineyard & Onion Farm'
    );
  });

  it('4. [Geospatial Validation: EPSG:4326, Ring Closure, Self-Intersection, India Bounds & Area Discrepancy Bands] rejects invalid geometries with plain-language farmer instructions', async () => {
    // 4a. Unclosed polygon ring rejected
    const unclosedRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'Unclosed Gat 101',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '101/1',
        declaredAreaHectares: 4.64,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [
            [
              [73.79, 20.01],
              [73.792, 20.01],
              [73.792, 20.012],
              [73.79, 20.012],
            ],
          ],
        },
      })
      .expect(422);
    expect(unclosedRes.body.errorCode).toBe('ERR_POLYGON_RING_NOT_CLOSED');
    expect(unclosedRes.body.detail).toContain('connect the last corner back');

    // 4b. Self-intersecting bow-tie polygon rejected
    const bowTieRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'BowTie Gat 102',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '102/1',
        declaredAreaHectares: 2.3,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [
            [
              [73.79, 20.01],
              [73.792, 20.012],
              [73.792, 20.01],
              [73.79, 20.012],
              [73.79, 20.01],
            ],
          ],
        },
      })
      .expect(422);
    expect(bowTieRes.body.errorCode).toBe('ERR_INVALID_POLYGON_GEOMETRY');

    // 4c. Coordinates outside India (e.g., swapped [lat, lon] = [20.01, 73.79]) rejected
    const swappedRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'Swapped Coords Gat',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '103/1',
        declaredAreaHectares: 4.64,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [
            [
              [20.01, 73.79],
              [20.012, 73.79],
              [20.012, 73.792],
              [20.01, 73.792],
              [20.01, 73.79],
            ],
          ],
        },
      })
      .expect(422);
    expect(swappedRes.body.errorCode).toBe(
      'ERR_COORDINATES_OUTSIDE_INDIA_BOUNDS'
    );

    // 4d. Area discrepancy between 5% and 20% requires acknowledgement
    const discrepancy10PctRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'Discrepancy 10% Gat',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '104/1',
        declaredAreaHectares: 4.15, // ~11.8% difference vs ~4.64 ha computed
        boundaryGeoJson: PARCEL_POLYGON_NASHIK,
        areaDiscrepancyAcknowledged: false,
      })
      .expect(422);
    expect(discrepancy10PctRes.body.errorCode).toBe(
      'ERR_AREA_DISCREPANCY_ACK_REQUIRED'
    );

    // 4e. Area discrepancy > 20% rejected without owner override reason
    const discrepancy35PctRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'Discrepancy 35% Gat',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '105/1',
        declaredAreaHectares: 3.0,
        boundaryGeoJson: PARCEL_POLYGON_NASHIK,
        areaDiscrepancyAcknowledged: true,
      })
      .expect(422);
    expect(discrepancy35PctRes.body.errorCode).toBe(
      'ERR_AREA_DISCREPANCY_EXCEEDS_20PCT'
    );
  });

  it('5. [Parcel Lifecycle: Draft -> Provisional -> Verified -> Disputed -> Archived] enforces workflow eligibility restrictions on Provisional, Disputed, and Archived parcels', async () => {
    // Create parcel in PROVISIONAL status
    const createParcelRes = await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelName: 'Gat 142/A Main Block',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        surveyOrGatNumber: '142/A',
        declaredAreaHectares: 4.64,
        boundaryGeoJson: PARCEL_POLYGON_NASHIK,
        initialStatus: 'PROVISIONAL',
        landownerUserId: passiveLandownerAId,
        landownerDisplayName: 'Shankar Rao Deshmukh',
        relationshipType: 'OWNER',
        ownershipSharePct: 75,
        grantLandownerOperationalAccess: false,
        grantLandownerFinancialAccess: false,
      })
      .expect(201);

    parcelAId = createParcelRes.body.parcelId;
    expect(createParcelRes.body.lifecycleStatus).toBe('PROVISIONAL');
    expect(createParcelRes.body.eligibility).toEqual({
      canAddPlotsAndFarmOperations: true,
      marketplaceListingEligible: false,
      organicCertificationEligible: false,
      standaloneEstateActivationEligible: false,
    });
    expect(createParcelRes.body.legalTitleDisclaimer).toBe(
      'OPERATIONAL_AND_REVENUE_RECORD_MATCH_ONLY_NOT_JUDICIAL_TITLE'
    );

    // Add co-owner relationship (25% share)
    const relRes = await request(app.getHttpServer())
      .post(`/api/v1/parcels/${parcelAId}/relationships`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        holderDisplayName: ' Tukaram Patil (Leaseholder)',
        relationshipType: 'LEASEHOLDER',
        ownershipSharePct: 25,
        grantsOperationalAccess: true,
      })
      .expect(201);
    expect(relRes.body.ownershipSharePct).toBe(25);

    // PROVISIONAL parcel MUST NOT be eligible for marketplace listing, organic certification, or standalone estate activation
    for (const workflow of [
      'MARKETPLACE_LISTING',
      'ORGANIC_CERTIFICATION',
      'STANDALONE_ESTATE_ACTIVATION',
    ] as const) {
      const checkRes = await request(app.getHttpServer())
        .post(`/api/v1/parcels/${parcelAId}/check-eligibility`)
        .set('x-tenant-id', tenantAId)
        .set('x-user-id', operatorAId)
        .send({ workflow })
        .expect(422);
      expect(checkRes.body.errorCode).toBe(
        'ERR_PARCEL_VERIFICATION_REQUIRED_FOR_WORKFLOW'
      );
    }

    // Transition PROVISIONAL -> VERIFIED
    const verifyRes = await request(app.getHttpServer())
      .patch(`/api/v1/parcels/${parcelAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        targetLifecycleStatus: 'VERIFIED',
        registryVerificationLevel: 'GOVT_SOURCE_RECORD_MATCHED',
      })
      .expect(200);

    expect(verifyRes.body.lifecycleStatus).toBe('VERIFIED');
    expect(verifyRes.body.eligibility).toEqual({
      canAddPlotsAndFarmOperations: true,
      marketplaceListingEligible: true,
      organicCertificationEligible: true,
      standaloneEstateActivationEligible: true,
    });

    // VERIFIED parcel passes marketplace & certification eligibility check
    const eligibleRes = await request(app.getHttpServer())
      .post(`/api/v1/parcels/${parcelAId}/check-eligibility`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({ workflow: 'MARKETPLACE_LISTING' })
      .expect(200);
    expect(eligibleRes.body.eligible).toBe(true);
  });

  it('6. [Plot CRUD, Containment & Sibling-Plot Topology Rules] allows adjacent plots sharing a 1D bund, rejects plots outside parent parcel, and rejects duplicate, nested, or overlapping sibling plots', async () => {
    // 6a. Create West Plot (~2.32 ha) inside Parcel A
    const westRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', managerAId) // Manager has operational modify permission
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'West Grape Block A1',
        declaredAreaHectares: 2.32,
        boundaryGeoJson: PLOT_WEST_POLYGON,
        soilType: 'BLACK_COTTON_REGUR',
        irrigationSource: 'DRIP_IRRIGATION',
      })
      .expect(201);

    plotWestId = westRes.body.plotId;
    expect(westRes.body.areaValidationStatus).toBe('VALID');
    expect(westRes.body.feedback.code).toBe('PLOT_SAVED_SUCCESS');

    // 6b. Create East Plot sharing the central 1D boundary bund with West Plot -> ALLOWED
    const eastRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', managerAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'East Onion Block A2',
        declaredAreaHectares: 2.32,
        boundaryGeoJson: PLOT_EAST_SHARED_BUND_POLYGON,
      })
      .expect(201);
    expect(eastRes.body.plotName).toBe('East Onion Block A2');

    // 6c. Duplicate plot boundary rejected with ERR_PLOT_DUPLICATE_GEOMETRY
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'Duplicate West Block',
        declaredAreaHectares: 2.32,
        boundaryGeoJson: PLOT_WEST_POLYGON,
      })
      .expect(422);
    expect(dupRes.body.errorCode).toBe('ERR_PLOT_DUPLICATE_GEOMETRY');

    // 6d. Nested sub-plot inside West Plot rejected with ERR_PLOT_CONTAINED_IN_SIBLING
    const nestedRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'Nested Sub-Plot',
        declaredAreaHectares: 0.42,
        boundaryGeoJson: PLOT_NESTED_INSIDE_WEST_POLYGON,
        areaDiscrepancyAcknowledged: true,
      })
      .expect(422);
    expect(nestedRes.body.errorCode).toBe('ERR_PLOT_CONTAINED_IN_SIBLING');

    // 6e. Interior overlapping plot rejected with ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE
    const overlapRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'Overlapping Middle Plot',
        declaredAreaHectares: 1.85,
        boundaryGeoJson: PLOT_OVERLAPPING_INTERIOR_POLYGON,
        areaDiscrepancyAcknowledged: true,
      })
      .expect(422);
    expect(overlapRes.body.errorCode).toBe(
      'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE'
    );

    // 6f. Plot extending outside parent parcel boundary rejected with ERR_PLOT_EXTENDS_OUTSIDE_FARM
    const outsideRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'Out of Bounds Plot',
        declaredAreaHectares: 9.2,
        boundaryGeoJson: PLOT_OUTSIDE_PARCEL_POLYGON,
        areaDiscrepancyAcknowledged: true,
      })
      .expect(422);
    expect(outsideRes.body.errorCode).toBe('ERR_PLOT_EXTENDS_OUTSIDE_FARM');

    // 6g. Update plot status & attributes
    const updatePlotRes = await request(app.getHttpServer())
      .patch(`/api/v1/plots/${plotWestId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        plotName: 'West Export Grape Block A1',
        plotStatus: 'FALLOW',
      })
      .expect(200);
    expect(updatePlotRes.body.plotStatus).toBe('FALLOW');
    expect(updatePlotRes.body.farmerFriendlyStatusLabel).toBe(
      'Resting / Fallow'
    );
  });

  it('7. [Disputed & Archived Parcel Restrictions] blocks creating plots or running commercial workflows when a parcel is marked DISPUTED or ARCHIVED', async () => {
    // Transition Parcel A to DISPUTED
    const disputedRes = await request(app.getHttpServer())
      .patch(`/api/v1/parcels/${parcelAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        targetLifecycleStatus: 'DISPUTED',
        disputeReason: 'Boundary bund measurement review with adjacent Gat 143',
      })
      .expect(200);

    expect(disputedRes.body.lifecycleStatus).toBe('DISPUTED');
    expect(disputedRes.body.eligibility.canAddPlotsAndFarmOperations).toBe(
      false
    );
    expect(disputedRes.body.eligibility.marketplaceListingEligible).toBe(false);

    // Attempting to create a plot on a DISPUTED parcel is blocked
    const blockedPlotRes = await request(app.getHttpServer())
      .post('/api/v1/plots')
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        farmId: farmAId,
        parcelId: parcelAId,
        plotName: 'New Plot During Dispute',
        declaredAreaHectares: 2.32,
        boundaryGeoJson: PLOT_WEST_POLYGON,
      })
      .expect(422);
    expect(blockedPlotRes.body.errorCode).toBe(
      'ERR_PARCEL_LIFECYCLE_BLOCKS_PLOT_CREATION'
    );

    // Transition DISPUTED -> ARCHIVED
    const archivedRes = await request(app.getHttpServer())
      .patch(`/api/v1/parcels/${parcelAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        targetLifecycleStatus: 'ARCHIVED',
      })
      .expect(200);
    expect(archivedRes.body.lifecycleStatus).toBe('ARCHIVED');

    // Archived parcel is immutable
    await request(app.getHttpServer())
      .patch(`/api/v1/parcels/${parcelAId}`)
      .set('x-tenant-id', tenantAId)
      .set('x-user-id', operatorAId)
      .send({
        parcelName: 'Attempt Rename After Archive',
      })
      .expect(422);
  });

  it('8. [Cross-Tenant RLS & Authorization Isolation (SEC-RLS-001..009)] prevents Tenant B from reading, listing, or mutating Tenant A farms, parcels, or plots', async () => {
    // Tenant B lists farms -> 0 items (never sees Tenant A farm)
    const listFarmsB = await request(app.getHttpServer())
      .get('/api/v1/farms')
      .set('x-tenant-id', tenantBId)
      .set('x-user-id', operatorBId)
      .expect(200);
    expect(listFarmsB.body.totalCount).toBe(0);
    expect(listFarmsB.body.items).toHaveLength(0);

    // Tenant B attempts IDOR GET on Tenant A farm, parcel, and plot -> 404 Not Found
    await request(app.getHttpServer())
      .get(`/api/v1/farms/${farmAId}`)
      .set('x-tenant-id', tenantBId)
      .set('x-user-id', operatorBId)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/parcels/${parcelAId}`)
      .set('x-tenant-id', tenantBId)
      .set('x-user-id', operatorBId)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/plots/${plotWestId}`)
      .set('x-tenant-id', tenantBId)
      .set('x-user-id', operatorBId)
      .expect(404);

    // Tenant B attempts to create a parcel attached to Tenant A farmId -> 404 Not Found
    await request(app.getHttpServer())
      .post('/api/v1/parcels')
      .set('x-tenant-id', tenantBId)
      .set('x-user-id', operatorBId)
      .send({
        farmId: farmAId,
        parcelName: 'Cross-Tenant Injection Parcel',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        surveyOrGatNumber: '999',
        declaredAreaHectares: 4.64,
        boundaryGeoJson: PARCEL_POLYGON_NASHIK,
      })
      .expect(404);

    // Verify Tenant A audit events were persisted and are invisible to Tenant B under RLS
    const auditEventsA = await dbService.withTenantTransaction(
      tenantAId,
      async (tx) => {
        const res = await tx.query<{ action_type: string }>(
          'SELECT action_type FROM public.domain_audit_events ORDER BY occurred_at ASC'
        );
        return res.rows;
      }
    );
    expect(auditEventsA.length).toBeGreaterThanOrEqual(8);

    const auditEventsB = await dbService.withTenantTransaction(
      tenantBId,
      async (tx) => {
        const res = await tx.query<{ action_type: string }>(
          'SELECT action_type FROM public.domain_audit_events WHERE entity_id = $1::UUID',
          [farmAId]
        );
        return res.rows;
      }
    );
    expect(auditEventsB).toHaveLength(0);
  });
});
