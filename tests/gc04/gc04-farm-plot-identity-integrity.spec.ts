import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CoreDomainService } from '../../src/backend/core-domain/services/core-domain.service';
import { CropActivityService } from '../../src/backend/core-domain/services/crop-activity.service';
import { GeoJsonPolygon } from '../../src/backend/core-domain/spatial/geospatial-validation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  buildDuplicatePlotNameErrorMessage,
  computeCanonicalPlotNameKey,
  normalizeAndValidateIndianMobileE164,
  reconcileAndAuditMobileIdentities,
  validateAndNormalizeFarmName,
  validateAndNormalizePlotName,
} from '../../src/shared/validation/krishisetu-identity-and-name-validation';

// Parent Land Parcel: 0.004 deg x 0.004 deg square in Nashik (~18.5 ha)
const PARENT_PARCEL_A_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.91, 20.11],
      [73.914, 20.11],
      [73.914, 20.114],
      [73.91, 20.114],
      [73.91, 20.11],
    ],
  ],
};

// Second distinct Land Parcel in the same farm
const PARENT_PARCEL_B_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.92, 20.11],
      [73.924, 20.11],
      [73.924, 20.114],
      [73.92, 20.114],
      [73.92, 20.11],
    ],
  ],
};

// Plot West: [73.9102..73.9115, 20.1102..20.1115]
const PLOT_WEST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9102, 20.1102],
      [73.9115, 20.1102],
      [73.9115, 20.1115],
      [73.9102, 20.1115],
      [73.9102, 20.1102],
    ],
  ],
};

// Scenario 1: Disjoint non-overlapping plot [73.9120..73.9132, 20.1102..20.1115]
const PLOT_DISJOINT_EAST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.912, 20.1102],
      [73.9132, 20.1102],
      [73.9132, 20.1115],
      [73.912, 20.1115],
      [73.912, 20.1102],
    ],
  ],
};

// Scenario 2: Interior overlap with PLOT_WEST_POLYGON ([73.9108..73.9119, 20.1105..20.1115])
const PLOT_OVERLAPPING_WEST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9108, 20.1105],
      [73.9119, 20.1105],
      [73.9119, 20.1115],
      [73.9108, 20.1115],
      [73.9108, 20.1105],
    ],
  ],
};

// Scenario 3: Completely inside PLOT_WEST_POLYGON ([73.9104..73.9112, 20.1104..20.1112])
const PLOT_CONTAINED_INSIDE_WEST_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9104, 20.1104],
      [73.9112, 20.1104],
      [73.9112, 20.1112],
      [73.9104, 20.1112],
      [73.9104, 20.1104],
    ],
  ],
};

// Scenario 4: Shared boundary (northern edge of PLOT_WEST_POLYGON at lat = 20.1115) without interior overlap
const PLOT_SHARED_BOUNDARY_NORTH_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9102, 20.1115],
      [73.9115, 20.1115],
      [73.9115, 20.1128],
      [73.9102, 20.1128],
      [73.9102, 20.1115],
    ],
  ],
};

// Scenario 5: Extending outside PARENT_PARCEL_A_POLYGON (east to 73.9160 > 73.9140)
const PLOT_EXTENDING_OUTSIDE_PARCEL_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.913, 20.112],
      [73.916, 20.112],
      [73.916, 20.1135],
      [73.913, 20.1135],
      [73.913, 20.112],
    ],
  ],
};

// Scenario 6: Self-intersecting bow-tie / figure-8 polygon
const PLOT_SELF_INTERSECTING_BOWTIE_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.912, 20.112],
      [73.9135, 20.1135],
      [73.9135, 20.112],
      [73.912, 20.1135],
      [73.912, 20.112],
    ],
  ],
};

// Scenario 8: Two overlapping candidate polygons in the northeast quadrant for concurrent creation test
const PLOT_CONCURRENT_CANDIDATE_1: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.912, 20.1122],
      [73.9134, 20.1122],
      [73.9134, 20.1136],
      [73.912, 20.1136],
      [73.912, 20.1122],
    ],
  ],
};

const PLOT_CONCURRENT_CANDIDATE_2: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [73.9124, 20.1124],
      [73.9137, 20.1124],
      [73.9137, 20.1137],
      [73.9124, 20.1137],
      [73.9124, 20.1124],
    ],
  ],
};

describe('GC-04 — Farm, Plot & Identity Data Integrity (Native Cloud SQL PostGIS 3.6.4 + Shared Validation)', () => {
  let app: INestApplication;
  let dbService: DatabaseFoundationService;
  let coreService: CoreDomainService;
  let cropActivityService: CropActivityService;

  const runSuffix = Date.now().toString().slice(-6);
  const ownerPhone = `+919860${runSuffix}`;

  beforeAll(async () => {
    app = await createFoundationApp({
      NODE_ENV: 'development',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'postgres_native',
      SQL_HOST: process.env.SQL_HOST,
      SQL_DB_NAME: process.env.SQL_DB_NAME,
      SQL_ADMIN_USER: process.env.SQL_ADMIN_USER,
      SQL_ADMIN_PASSWORD: process.env.SQL_ADMIN_PASSWORD,
      SQL_USER: process.env.SQL_USER,
      SQL_PASSWORD: process.env.SQL_PASSWORD,
      OTP_DELIVERY_MODE: 'MOCK',
      PHOTO_DB_BYTEA_FALLBACK_ENABLED: 'false',
      LOCAL_STORAGE_PERSIST_DIR: '/data/KrishiSetu',
      INTERNAL_DIAGNOSTICS_TOKEN: 'local_dev_diagnostics_token_12345',
    });

    dbService = app.get(DatabaseFoundationService);
    coreService = app.get(CoreDomainService);
    cropActivityService = app.get(CropActivityService);
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  // ==========================================================================
  // 1. FARM NAME VALIDATION
  // ==========================================================================
  describe('1. Farm Name Validation (Shared Frontend & Backend + en/hi/mr)', () => {
    it('Rejects numeric-only farm names ("123456") and accepts valid English, Hindi & Marathi farm names', () => {
      // Required specification examples:
      const numericOnly = validateAndNormalizeFarmName('123456', 'en');
      expect(numericOnly.isValid).toBe(false);
      expect(numericOnly.errorCode).toBe('ERR_FARM_NAME_NUMERIC_ONLY');
      expect(numericOnly.farmerFriendlyMessage).toContain('letter');

      const pimpalgaon = validateAndNormalizeFarmName('Pimpalgaon Farm', 'en');
      expect(pimpalgaon.isValid).toBe(true);
      expect(pimpalgaon.normalizedName).toBe('Pimpalgaon Farm');

      const marathiFamily = validateAndNormalizeFarmName('शेतकरी कुटुंब', 'mr');
      expect(marathiFamily.isValid).toBe(true);
      expect(marathiFamily.normalizedName).toBe('शेतकरी कुटुंब');

      const hindiMarathi2026 = validateAndNormalizeFarmName(
        'कृषी फार्म 2026',
        'hi'
      );
      expect(hindiMarathi2026.isValid).toBe(true);
      expect(hindiMarathi2026.normalizedName).toBe('कृषी फार्म 2026');

      const farm21 = validateAndNormalizeFarmName('Farm 21', 'en');
      expect(farm21.isValid).toBe(true);
      expect(farm21.normalizedName).toBe('Farm 21');
    });

    it('Rejects empty, whitespace-only, too-short, too-long, and punctuation-only names with localized en/hi/mr messages', () => {
      expect(validateAndNormalizeFarmName('', 'en').errorCode).toBe(
        'ERR_FARM_NAME_REQUIRED'
      );
      expect(validateAndNormalizeFarmName('   \t\n  ', 'hi').errorCode).toBe(
        'ERR_FARM_NAME_REQUIRED'
      );
      expect(validateAndNormalizeFarmName('A', 'mr').errorCode).toBe(
        'ERR_INVALID_FARM_NAME_LENGTH'
      );
      expect(
        validateAndNormalizeFarmName('F'.repeat(121), 'en').errorCode
      ).toBe('ERR_INVALID_FARM_NAME_LENGTH');
      expect(validateAndNormalizeFarmName('--- 999 ---', 'mr').errorCode).toBe(
        'ERR_FARM_NAME_NUMERIC_ONLY'
      );

      // Verify Hindi and Marathi localized messages
      const hiErr = validateAndNormalizeFarmName('123456', 'hi');
      expect(hiErr.title).toContain('खेत');
      const mrErr = validateAndNormalizeFarmName('123456', 'mr');
      expect(mrErr.title).toContain('शेताचे');

      // Verify trimming & internal whitespace collapsing
      const spaced = validateAndNormalizeFarmName(
        '  कृषी   फार्म   2026  ',
        'mr'
      );
      expect(spaced.isValid).toBe(true);
      expect(spaced.normalizedName).toBe('कृषी फार्म 2026');
    });

    it('Enforces Farm Name validation in Backend CoreDomainService.createFarm and updateFarm', async () => {
      const otpReq = await coreService.requestLoginOtp({
        phoneE164: ownerPhone,
        preferredLocale: 'en',
      });
      const verified = await coreService.verifyLoginOtp({
        challengeId: otpReq.challengeId,
        phoneE164: ownerPhone,
        otpCode: otpReq.demoOtpCode!,
        farmerName: 'GC04 Validation Farmer',
        villageOrFarmGroupName: 'GC04 Validation Workspace',
      });

      const ctx = {
        tenantId: verified.tenantId,
        userId: verified.userId,
        locale: 'en' as const,
        phoneE164: ownerPhone,
      };

      // Reject "123456" on createFarm
      await expect(
        coreService.createFarm(ctx, {
          farmName: '123456',
          stateCode: 'MH',
          districtName: 'Nashik',
          talukaName: 'Niphad',
          villageName: 'Pimpalgaon',
          declaredAreaHectares: 2.0,
        })
      ).rejects.toThrow();

      // Accept "कृषी फार्म 2026" on createFarm
      const created = await coreService.createFarm(ctx, {
        farmName: '  कृषी फार्म 2026  ',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon',
        declaredAreaHectares: 2.0,
      });
      expect(created.farmName).toBe('कृषी फार्म 2026');

      // Reject numeric-only "998877" on updateFarm
      await expect(
        coreService.updateFarm(ctx, created.farmId, {
          farmName: '998877',
        })
      ).rejects.toThrow();

      // Accept "शेतकरी कुटुंब" on updateFarm
      const updated = await coreService.updateFarm(ctx, created.farmId, {
        farmName: 'शेतकरी कुटुंब',
      });
      expect(updated.farmName).toBe('शेतकरी कुटुंब');
    }, 30_000);
  });

  // ==========================================================================
  // 2. PLOT BOUNDARY OVERLAP VALIDATION (LIVE NATIVE POSTGIS 3.6.4 + LEVEL C)
  // ==========================================================================
  describe('2. Plot Boundary Overlap Validation — All 8 Mandatory PostGIS Scenarios', () => {
    let ctx: {
      tenantId: string;
      userId: string;
      locale: 'en';
      phoneE164: string;
    };
    let farmId: string;
    let parcelAId: string;
    let parcelBId: string;
    let plotWestId: string;
    let plotDisjointEastId: string;

    beforeAll(async () => {
      const spatialPhone = `+919861${runSuffix}`;
      const otpReq = await coreService.requestLoginOtp({
        phoneE164: spatialPhone,
        preferredLocale: 'en',
      });
      const verified = await coreService.verifyLoginOtp({
        challengeId: otpReq.challengeId,
        phoneE164: spatialPhone,
        otpCode: otpReq.demoOtpCode!,
        farmerName: 'GC04 PostGIS Farmer',
        villageOrFarmGroupName: 'GC04 PostGIS Workspace',
      });

      ctx = {
        tenantId: verified.tenantId,
        userId: verified.userId,
        locale: 'en',
        phoneE164: spatialPhone,
      };

      const farm = await coreService.createFarm(ctx, {
        farmName: 'Pimpalgaon Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        declaredAreaHectares: 40.0,
      });
      farmId = farm.farmId;

      const parcelA = await coreService.createLandParcel(ctx, {
        farmId,
        parcelName: 'North River Gat 101',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        surveyOrGatNumber: `101/A-${runSuffix}`,
        declaredAreaHectares: 18.5,
        boundaryGeoJson: PARENT_PARCEL_A_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      parcelAId = parcelA.parcelId;

      const parcelB = await coreService.createLandParcel(ctx, {
        farmId,
        parcelName: 'South Canal Gat 102',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Pimpalgaon Baswant',
        surveyOrGatNumber: `102/B-${runSuffix}`,
        declaredAreaHectares: 18.5,
        boundaryGeoJson: PARENT_PARCEL_B_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      parcelBId = parcelB.parcelId;
    });

    it('Confirms test execution against live native PostGIS 3.6+ on Cloud SQL', async () => {
      expect(dbService.getActiveEngine()).toBe('postgres_native');
      const caps = await dbService.probeCapabilities();
      expect(caps.postgisAvailable).toBe(true);
      expect(caps.postgisInstalledVersion).toContain('3.6');
    });

    it('Scenario 1: Accepts two non-overlapping plots within the same parent parcel', async () => {
      const plotWest = await coreService.createPlot(ctx, {
        farmId,
        parcelId: parcelAId,
        plotName: 'Plot West',
        declaredAreaHectares: 1.95,
        boundaryGeoJson: PLOT_WEST_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      expect(plotWest.plotId).toBeTruthy();
      expect(plotWest.computedAreaHectares).toBeGreaterThan(1.5);
      plotWestId = plotWest.plotId;

      const plotEast = await coreService.createPlot(ctx, {
        farmId,
        parcelId: parcelAId,
        plotName: 'Plot East',
        declaredAreaHectares: 1.8,
        boundaryGeoJson: PLOT_DISJOINT_EAST_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      expect(plotEast.plotId).toBeTruthy();
      plotDisjointEastId = plotEast.plotId;
    }, 30_000);

    it('Scenario 2: Rejects two overlapping plots and identifies the conflicting plot ("Plot West")', async () => {
      let caughtError: any = null;
      try {
        await coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Plot Overlapping West',
          declaredAreaHectares: 1.3,
          boundaryGeoJson: PLOT_OVERLAPPING_WEST_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeTruthy();
      const response = caughtError.getResponse();
      expect(response.errorCode).toBe(
        'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE'
      );
      expect(response.detail).toContain('Plot West');
    }, 30_000);

    it('Scenario 3: Rejects one plot completely inside another existing plot', async () => {
      let caughtError: any = null;
      try {
        await coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Plot Nested Inside West',
          declaredAreaHectares: 0.75,
          boundaryGeoJson: PLOT_CONTAINED_INSIDE_WEST_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeTruthy();
      const response = caughtError.getResponse();
      expect(response.errorCode).toBe('ERR_PLOT_CONTAINED_IN_SIBLING');
      expect(response.detail).toContain('Plot West');
    }, 30_000);

    it('Scenario 4: Permits shared boundary between adjacent plots without interior overlap (ST_Touches)', async () => {
      const plotSharedNorth = await coreService.createPlot(ctx, {
        farmId,
        parcelId: parcelAId,
        plotName: 'Plot Shared Bund North',
        declaredAreaHectares: 1.95,
        boundaryGeoJson: PLOT_SHARED_BOUNDARY_NORTH_POLYGON,
        areaDiscrepancyAcknowledged: true,
      });
      expect(plotSharedNorth.plotId).toBeTruthy();
      expect(plotSharedNorth.plotName).toBe('Plot Shared Bund North');
    }, 30_000);

    it('Scenario 5: Rejects plot extending beyond its parent parcel boundary', async () => {
      let caughtError: any = null;
      try {
        await coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Plot Outside Parcel',
          declaredAreaHectares: 3.5,
          boundaryGeoJson: PLOT_EXTENDING_OUTSIDE_PARCEL_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeTruthy();
      const response = caughtError.getResponse();
      expect(response.errorCode).toBe('ERR_PLOT_EXTENDS_OUTSIDE_FARM');
    }, 30_000);

    it('Scenario 6: Rejects invalid / self-intersecting bow-tie polygon geometry', async () => {
      let caughtError: any = null;
      try {
        await coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Plot Self Intersecting',
          declaredAreaHectares: 1.2,
          boundaryGeoJson: PLOT_SELF_INTERSECTING_BOWTIE_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeTruthy();
      const response = caughtError.getResponse();
      expect(response.errorCode).toBe('ERR_INVALID_POLYGON_GEOMETRY');
    }, 30_000);

    it('Scenario 7: Rejects updating an existing plot to overlap another plot, and recalculates geodesic area on valid boundary update', async () => {
      let caughtError: any = null;
      try {
        await coreService.updatePlot(ctx, plotDisjointEastId, {
          boundaryGeoJson: PLOT_OVERLAPPING_WEST_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeTruthy();
      const response = caughtError.getResponse();
      expect(response.errorCode).toBe(
        'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE'
      );
      expect(response.detail).toContain('Plot West');

      // Valid boundary update on plotDisjointEastId recalculates computedAreaHectares and reconciles declaredAreaHectares
      const slightlyExpandedEastPolygon: GeoJsonPolygon = {
        type: 'Polygon',
        coordinates: [
          [
            [73.912, 20.1102],
            [73.9135, 20.1102],
            [73.9135, 20.1117],
            [73.912, 20.1117],
            [73.912, 20.1102],
          ],
        ],
      };
      const updatedPlot = await coreService.updatePlot(
        ctx,
        plotDisjointEastId,
        {
          boundaryGeoJson: slightlyExpandedEastPolygon,
          areaDiscrepancyAcknowledged: true,
        }
      );
      expect(updatedPlot.computedAreaHectares).toBeGreaterThan(2.2);
      expect(updatedPlot.declaredAreaHectares).toBeCloseTo(
        updatedPlot.computedAreaHectares,
        2
      );
    }, 30_000);

    it('Scenario 8: Prevents concurrent plot creation attempts from bypassing overlap validation (FOR UPDATE + per-parcel lock)', async () => {
      const results = await Promise.allSettled([
        coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Concurrent Plot Alpha',
          declaredAreaHectares: 2.2,
          boundaryGeoJson: PLOT_CONCURRENT_CANDIDATE_1,
          areaDiscrepancyAcknowledged: true,
        }),
        coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelAId,
          plotName: 'Concurrent Plot Beta',
          declaredAreaHectares: 1.9,
          boundaryGeoJson: PLOT_CONCURRENT_CANDIDATE_2,
          areaDiscrepancyAcknowledged: true,
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      );

      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);
      const rejectionPayload = rejected[0].reason.getResponse();
      expect(rejectionPayload.errorCode).toBe(
        'ERR_PLOT_INTERIOR_OVERLAP_EXCEEDS_TOLERANCE'
      );
    }, 30_000);

    // ========================================================================
    // 3. PLOT NAME DUPLICATE VALIDATION
    // ========================================================================
    it('Requirement 3: Prevents duplicate plot names within the same parcel (case-insensitive, whitespace-collapsed, Unicode NFC) while allowing the same plot name in a different parcel', async () => {
      // Create "Plot A" in Parcel B
      const plotAInParcelB = await coreService.createPlot(ctx, {
        farmId,
        parcelId: parcelBId,
        plotName: 'Plot A',
        declaredAreaHectares: 1.95,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [
            [
              [73.9202, 20.1102],
              [73.9215, 20.1102],
              [73.9215, 20.1115],
              [73.9202, 20.1115],
              [73.9202, 20.1102],
            ],
          ],
        },
        areaDiscrepancyAcknowledged: true,
      });
      expect(plotAInParcelB.plotName).toBe('Plot A');

      // Attempt to create "plot a" in the SAME parcel (Parcel B) with a non-overlapping boundary -> must be rejected!
      let dupCaseErr: any = null;
      try {
        await coreService.createPlot(ctx, {
          farmId,
          parcelId: parcelBId,
          plotName: '  plot   a  ',
          declaredAreaHectares: 1.8,
          boundaryGeoJson: {
            type: 'Polygon',
            coordinates: [
              [
                [73.922, 20.1102],
                [73.9232, 20.1102],
                [73.9232, 20.1115],
                [73.922, 20.1115],
                [73.922, 20.1102],
              ],
            ],
          },
          areaDiscrepancyAcknowledged: true,
        });
      } catch (err) {
        dupCaseErr = err;
      }
      expect(dupCaseErr).toBeTruthy();
      expect(dupCaseErr.getResponse().errorCode).toBe(
        'ERR_DUPLICATE_PLOT_IN_PARCEL'
      );

      // Creating "Plot A" in a DIFFERENT parcel (Parcel A) -> must be permitted!
      const plotAInParcelA = await coreService.createPlot(ctx, {
        farmId,
        parcelId: parcelAId,
        plotName: 'Plot A',
        declaredAreaHectares: 1.1,
        boundaryGeoJson: {
          type: 'Polygon',
          coordinates: [
            [
              [73.9102, 20.1129],
              [73.9112, 20.1129],
              [73.9112, 20.1138],
              [73.9102, 20.1138],
              [73.9102, 20.1129],
            ],
          ],
        },
        areaDiscrepancyAcknowledged: true,
      });
      expect(plotAInParcelA.plotName).toBe('Plot A');
      expect(plotAInParcelA.parcelId).toBe(parcelAId);

      // Attempt to update "Plot West" in Parcel A to "plot a" -> must be rejected!
      let updateDupErr: any = null;
      try {
        await coreService.updatePlot(ctx, plotWestId, {
          plotName: '  plot   a ',
        });
      } catch (err) {
        updateDupErr = err;
      }
      expect(updateDupErr).toBeTruthy();
      expect(updateDupErr.getResponse().errorCode).toBe(
        'ERR_DUPLICATE_PLOT_IN_PARCEL'
      );

      // Shared helper unit checks
      expect(computeCanonicalPlotNameKey('  Plot   A  ')).toBe('plot a');
      expect(validateAndNormalizePlotName('  Plot   A  ', 'en').normalizedName).toBe(
        'Plot A'
      );
      expect(
        buildDuplicatePlotNameErrorMessage('Plot A', 'mr').detail
      ).toContain('Plot A');
    }, 30_000);
  });

  // ==========================================================================
  // 4. FARM ACTIVITY HISTORY — 3+ PLOTS & 10+ ACTIVITIES RETRIEVAL & FILTERS
  // ==========================================================================
  describe('4. Farm Activity History — Multi-Plot & Farm-Wide Retrieval Reconciliation', () => {
    it(
      'Retains plotId across 3 plots and 11 activities (including farm-wide activities) and reconciles plot timelines, combined farm timeline, filters, and database counts',
      async () => {
        const activityPhone = `+919862${runSuffix}`;
        const otpReq = await coreService.requestLoginOtp({
          phoneE164: activityPhone,
          preferredLocale: 'en',
        });
        const verified = await coreService.verifyLoginOtp({
          challengeId: otpReq.challengeId,
          phoneE164: activityPhone,
          otpCode: otpReq.demoOtpCode!,
          farmerName: 'GC04 Activity History Farmer',
          villageOrFarmGroupName: 'GC04 Activity Workspace',
        });

        const ctx = {
          tenantId: verified.tenantId,
          userId: verified.userId,
          locale: 'en' as const,
          phoneE164: activityPhone,
        };

        const farm = await coreService.createFarm(ctx, {
          farmName: 'Nashik Multi-Plot Farm',
          stateCode: 'MH',
          districtName: 'Nashik',
          talukaName: 'Dindori',
          villageName: 'Vani',
          declaredAreaHectares: 18.0,
        });

        const parcel = await coreService.createLandParcel(ctx, {
          farmId: farm.farmId,
          parcelName: 'Vani Survey 55',
          stateCode: 'MH',
          districtName: 'Nashik',
          talukaName: 'Dindori',
          villageName: 'Vani',
          surveyOrGatNumber: `55-${runSuffix}`,
          declaredAreaHectares: 18.0,
          boundaryGeoJson: PARENT_PARCEL_A_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });

        // Create 3 distinct non-overlapping plots in the parcel
        const plot1 = await coreService.createPlot(ctx, {
          farmId: farm.farmId,
          parcelId: parcel.parcelId,
          plotName: 'Plot 1 Onion Block',
          declaredAreaHectares: 1.95,
          boundaryGeoJson: PLOT_WEST_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });

        const plot2 = await coreService.createPlot(ctx, {
          farmId: farm.farmId,
          parcelId: parcel.parcelId,
          plotName: 'Plot 2 Tomato Block',
          declaredAreaHectares: 1.8,
          boundaryGeoJson: PLOT_DISJOINT_EAST_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });

        const plot3 = await coreService.createPlot(ctx, {
          farmId: farm.farmId,
          parcelId: parcel.parcelId,
          plotName: 'Plot 3 Soybean Block',
          declaredAreaHectares: 1.95,
          boundaryGeoJson: PLOT_SHARED_BOUNDARY_NORTH_POLYGON,
          areaDiscrepancyAcknowledged: true,
        });

        // Start crop cycles on each of the 3 plots
        const crop1 = await cropActivityService.createCropCycle(ctx, {
          farmId: farm.farmId,
          plotId: plot1.plotId,
          cropName: 'Onion (कांदा)',
          season: 'RABI',
          sowingDate: '2026-10-01',
          initialStatus: 'ACTIVE',
        });

        const crop2 = await cropActivityService.createCropCycle(ctx, {
          farmId: farm.farmId,
          plotId: plot2.plotId,
          cropName: 'Tomato (टोमॅटो)',
          season: 'RABI',
          sowingDate: '2026-10-02',
          initialStatus: 'ACTIVE',
        });

        const crop3 = await cropActivityService.createCropCycle(ctx, {
          farmId: farm.farmId,
          plotId: plot3.plotId,
          cropName: 'Soybean (सोयाबीन)',
          season: 'KHARIF',
          sowingDate: '2026-09-15',
          initialStatus: 'ACTIVE',
        });

        // Record 3 activities on Plot 1
        const p1Types = [
          'SOIL_PREPARATION',
          'SOWING_PLANTING',
          'IRRIGATION',
        ] as const;
        for (let i = 0; i < p1Types.length; i++) {
          const rec = await cropActivityService.recordFarmActivity(ctx, {
            farmId: farm.farmId,
            plotId: plot1.plotId,
            cropCycleId: crop1.cropCycleId,
            activityScope: 'PLOT_SPECIFIC',
            clientActivityId: `gc04-p1-act-${i}-${runSuffix}`,
            activityType: p1Types[i],
            activityDate: `2026-10-0${i + 3}`,
            descriptionNotes: `Plot 1 activity #${i + 1}`,
          });
          expect(rec.plotId).toBe(plot1.plotId);
          expect(rec.activityScope).toBe('PLOT_SPECIFIC');
        }

        // Record 3 activities on Plot 2
        const p2Types = [
          'FERTILIZER_APPLICATION',
          'WEED_CONTROL',
          'PEST_CONTROL',
        ] as const;
        for (let i = 0; i < p2Types.length; i++) {
          const rec = await cropActivityService.recordFarmActivity(ctx, {
            farmId: farm.farmId,
            plotId: plot2.plotId,
            cropCycleId: crop2.cropCycleId,
            activityScope: 'PLOT_SPECIFIC',
            clientActivityId: `gc04-p2-act-${i}-${runSuffix}`,
            activityType: p2Types[i],
            activityDate: `2026-10-0${i + 6}`,
            productOrMaterialName:
              p2Types[i] === 'FERTILIZER_APPLICATION'
                ? 'NPK 19:19:19'
                : undefined,
            pestOrDiseaseName:
              p2Types[i] === 'PEST_CONTROL' ? 'Thrips' : undefined,
            descriptionNotes: `Plot 2 activity #${i + 1}`,
          });
          expect(rec.plotId).toBe(plot2.plotId);
          expect(rec.activityScope).toBe('PLOT_SPECIFIC');
        }

        // Record 3 activities on Plot 3
        const p3Types = [
          'IRRIGATION',
          'CROP_INSPECTION',
          'WEED_CONTROL',
        ] as const;
        for (let i = 0; i < p3Types.length; i++) {
          const rec = await cropActivityService.recordFarmActivity(ctx, {
            farmId: farm.farmId,
            plotId: plot3.plotId,
            cropCycleId: crop3.cropCycleId,
            activityScope: 'PLOT_SPECIFIC',
            clientActivityId: `gc04-p3-act-${i}-${runSuffix}`,
            activityType: p3Types[i],
            activityDate: `2026-10-1${i}`,
            descriptionNotes: `Plot 3 activity #${i + 1}`,
          });
          expect(rec.plotId).toBe(plot3.plotId);
          expect(rec.activityScope).toBe('PLOT_SPECIFIC');
        }

        // Record 2 Farm-Wide activities (plotId = null, cropCycleId = null, activityScope = 'FARM_WIDE')
        const fw1 = await cropActivityService.recordFarmActivity(ctx, {
          farmId: farm.farmId,
          activityScope: 'FARM_WIDE',
          clientActivityId: `gc04-fw-act-1-${runSuffix}`,
          activityType: 'OTHER',
          activityDate: '2026-10-14',
          descriptionNotes:
            'Farm-wide solar pump and main pipeline maintenance',
        });
        expect(fw1.plotId).toBeNull();
        expect(fw1.cropCycleId).toBeNull();
        expect(fw1.activityScope).toBe('FARM_WIDE');

        const fw2 = await cropActivityService.recordFarmActivity(ctx, {
          farmId: farm.farmId,
          activityScope: 'FARM_WIDE',
          clientActivityId: `gc04-fw-act-2-${runSuffix}`,
          activityType: 'OTHER',
          activityDate: '2026-10-15',
          descriptionNotes: 'Farm-wide perimeter fencing inspection',
        });
        expect(fw2.plotId).toBeNull();
        expect(fw2.cropCycleId).toBeNull();
        expect(fw2.activityScope).toBe('FARM_WIDE');

        // 1. Selecting Plot 1 returns all 3 activities for Plot 1
        const plot1History = await cropActivityService.listFarmActivities(ctx, {
          plotId: plot1.plotId,
        });
        expect(plot1History.totalCount).toBe(3);
        expect(plot1History.items.length).toBe(3);
        expect(plot1History.items.every((a) => a.plotId === plot1.plotId)).toBe(
          true
        );

        // 2. Switching to Plot 2 returns all 3 activities for Plot 2
        const plot2History = await cropActivityService.listFarmActivities(ctx, {
          plotId: plot2.plotId,
        });
        expect(plot2History.totalCount).toBe(3);
        expect(plot2History.items.length).toBe(3);
        expect(plot2History.items.every((a) => a.plotId === plot2.plotId)).toBe(
          true
        );

        // 3. Switching to Plot 3 returns all 3 activities for Plot 3
        const plot3History = await cropActivityService.listFarmActivities(ctx, {
          plotId: plot3.plotId,
        });
        expect(plot3History.totalCount).toBe(3);
        expect(plot3History.items.length).toBe(3);
        expect(plot3History.items.every((a) => a.plotId === plot3.plotId)).toBe(
          true
        );

        // 4. Selecting the Farm displays the complete authorized farm activity history (9 plot-specific + 2 farm-wide = 11)
        const fullFarmHistory = await cropActivityService.listFarmActivities(
          ctx,
          {
            farmId: farm.farmId,
          }
        );
        expect(fullFarmHistory.totalCount).toBe(11);
        expect(fullFarmHistory.items.length).toBe(11);
        expect(
          fullFarmHistory.items.filter((a) => a.activityScope === 'FARM_WIDE')
            .length
        ).toBe(2);
        expect(
          fullFarmHistory.items.filter(
            (a) => a.activityScope === 'PLOT_SPECIFIC'
          ).length
        ).toBe(9);

        // 5. Filtering by activityScope = 'FARM_WIDE' returns only the 2 farm-wide activities
        const farmWideOnly = await cropActivityService.listFarmActivities(ctx, {
          farmId: farm.farmId,
          activityScope: 'FARM_WIDE',
        });
        expect(farmWideOnly.totalCount).toBe(2);
        expect(farmWideOnly.items.every((a) => a.plotId === null)).toBe(true);

        // 6. Filtering by activityType = 'IRRIGATION' across the farm returns the 2 irrigation records (1 on Plot 1 + 1 on Plot 3)
        const irrigationOnly = await cropActivityService.listFarmActivities(
          ctx,
          {
            farmId: farm.farmId,
            activityType: 'IRRIGATION',
          }
        );
        expect(irrigationOnly.totalCount).toBe(2);

        // 7. Reconcile API counts with direct PostgreSQL query counts under tenant RLS context
        const dbCounts = await dbService.withTenantTransaction(
          ctx.tenantId,
          async (tx) => {
            const totalRes = await tx.query<{ cnt: string }>(
              `SELECT COUNT(*)::TEXT AS cnt FROM public.farm_activities WHERE tenant_id = $1::UUID AND farm_id = $2::UUID`,
              [ctx.tenantId, farm.farmId]
            );
            const p1Res = await tx.query<{ cnt: string }>(
              `SELECT COUNT(*)::TEXT AS cnt FROM public.farm_activities WHERE tenant_id = $1::UUID AND plot_id = $2::UUID`,
              [ctx.tenantId, plot1.plotId]
            );
            const fwRes = await tx.query<{ cnt: string }>(
              `SELECT COUNT(*)::TEXT AS cnt FROM public.farm_activities WHERE tenant_id = $1::UUID AND farm_id = $2::UUID AND activity_scope = 'FARM_WIDE'`,
              [ctx.tenantId, farm.farmId]
            );
            return {
              total: Number(totalRes.rows[0]?.cnt ?? 0),
              plot1: Number(p1Res.rows[0]?.cnt ?? 0),
              farmWide: Number(fwRes.rows[0]?.cnt ?? 0),
            };
          }
        );

        expect(dbCounts.total).toBe(fullFarmHistory.totalCount);
        expect(dbCounts.plot1).toBe(plot1History.totalCount);
        expect(dbCounts.farmWide).toBe(farmWideOnly.totalCount);
      },
      45_000
    );
  });

  // ==========================================================================
  // 5. INDIAN MOBILE NUMBER NORMALIZATION & DUPLICATE RECONCILIATION
  // ==========================================================================
  describe('5. Indian Mobile Number Normalization & Canonical E.164 Identity', () => {
    it('Normalizes all 5 required Indian mobile formats to canonical "+919665056381"', () => {
      const equivalentFormats = [
        '9665056381',
        '+919665056381',
        '+91 9665056381',
        '09665056381',
        '+91-96650-56381',
      ];

      for (const raw of equivalentFormats) {
        const res = normalizeAndValidateIndianMobileE164(raw, 'en');
        expect(res.isValid).toBe(true);
        expect(res.phoneE164).toBe('+919665056381');
        expect(res.subscriber10Digit).toBe('9665056381');
        expect(coreService.normalizePhoneE164(raw)).toBe('+919665056381');
      }
    });

    it('Rejects invalid lengths, repeated country codes, +910..., landlines, unsupported prefixes, and malformed characters', () => {
      const invalidInputs = [
        '',
        '   ',
        '966505638', // 9 digits
        '96650563812', // 11 digits not starting with 0
        '19665056381', // arbitrary leading digit 1 (must NOT be stripped!)
        '+91+919665056381', // repeated country code
        '+91919665056381', // repeated 91
        '+9109665056381', // +91 followed by trunk prefix 0
        '009665056381', // double leading zero
        '+14155552671', // non-Indian country code
        '5665056381', // starts with 5 (invalid Indian mobile prefix)
        '02224136541', // Mumbai landline
        '+91 96650 abc81', // letters
        '+91--9665056381', // double hyphen
      ];

      for (const raw of invalidInputs) {
        const res = normalizeAndValidateIndianMobileE164(raw, 'en');
        expect(res.isValid).toBe(false);
        expect(res.phoneE164).toBeNull();
        expect(() => coreService.normalizePhoneE164(raw)).toThrow();
      }
    });

    it('Produces a duplicate identity reconciliation report without silently merging distinct accounts and verifies live Cloud SQL identity table', async () => {
      const sampleReport = reconcileAndAuditMobileIdentities([
        { id: 'user-1', phoneRaw: '9665056381', displayName: 'Farmer One' },
        { id: 'user-2', phoneRaw: '+91-96650-56381', displayName: 'Farmer Two' },
        { id: 'user-3', phoneRaw: '+919822112233', displayName: 'Farmer Three' },
      ]);
      expect(sampleReport.totalInspected).toBe(3);
      expect(sampleReport.duplicateIdentityGroups.length).toBe(1);
      expect(
        sampleReport.duplicateIdentityGroups[0]?.canonicalPhoneE164
      ).toBe('+919665056381');
      expect(sampleReport.canSafelyApplyUniqueConstraint).toBe(false);

      // Live Cloud SQL identity reconciliation audit
      const liveReport = await coreService.auditExistingMobileIdentities();
      expect(liveReport.duplicateIdentityGroups.length).toBe(0);
      expect(liveReport.invalidFormatRecords.length).toBe(0);
      expect(liveReport.canSafelyApplyUniqueConstraint).toBe(true);
    }, 30_000);

    it(
      'Resolves equivalent mobile formats during OTP login, registration, and worker assignment to one canonical user identity',
      async () => {
        const baseSubscriber = `9765${runSuffix}`;
        const domesticNoPrefix = baseSubscriber;
        const domesticZeroPrefix = `0${baseSubscriber}`;
        const hyphenatedE164 = `+91-${baseSubscriber.slice(0, 5)}-${baseSubscriber.slice(5)}`;
        const canonicalE164 = `+91${baseSubscriber}`;

        // 1. Register farmer using domestic 10-digit input ("9765XXXXXX")
        const otp1 = await coreService.requestLoginOtp({
          phoneE164: domesticNoPrefix,
          preferredLocale: 'en',
        });
        expect(otp1.isExistingFarmer).toBe(false);

        const session1 = await coreService.verifyLoginOtp({
          challengeId: otp1.challengeId,
          phoneE164: domesticZeroPrefix, // verify with "09765XXXXXX"
          otpCode: otp1.demoOtpCode!,
          farmerName: 'Ramesh Canonical Patil',
          villageOrFarmGroupName: 'Canonical Mobile Farm Workspace',
        });
        expect(session1.phoneE164).toBe(canonicalE164);

        // 2. Subsequent login with "+91-9765X-XXXXX" recognizes the existing farmer and resolves to the exact same userId
        const otp2 = await coreService.requestLoginOtp({
          phoneE164: hyphenatedE164,
          preferredLocale: 'en',
        });
        expect(otp2.isExistingFarmer).toBe(true);

        const session2 = await coreService.verifyLoginOtp({
          challengeId: otp2.challengeId,
          phoneE164: `+91 ${baseSubscriber}`,
          otpCode: otp2.demoOtpCode!,
        });
        expect(session2.userId).toBe(session1.userId);
        expect(session2.phoneE164).toBe(canonicalE164);
      },
      30_000
    );
  });
});
