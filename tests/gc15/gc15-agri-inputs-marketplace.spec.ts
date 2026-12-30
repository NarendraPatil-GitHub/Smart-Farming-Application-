import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  DatabaseFoundationService,
  SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER,
} from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { AgriInputsMarketplaceSection } from '../../src/frontend/components/AgriInputsMarketplaceSection';

function authHeaders(session: {
  sessionToken?: string;
  tenantId: string;
  userId: string;
  locale?: string;
}): Record<string, string> {
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-krishisetu-tenant-id': session.tenantId,
    'x-krishisetu-user-id': session.userId,
    'x-krishisetu-locale': session.locale ?? 'en',
  };
}

function futureIsoDate(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

function pastIsoDate(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

const VALID_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Producer (KrishiSetu-GC15-Test) >>\nendobj\n%%EOF\n',
  'utf8'
);

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

describe('GC-15 — KrishiSetu Agricultural Inputs Marketplace', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001599';
  let adminSession: ActiveFarmerSession;
  let sellerSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let memberSession: ActiveFarmerSession;

  // Farmer A existing GC-01..GC-04..GC-14 entities
  let farmAId: string;
  let parcelAId: string;
  let plotAId: string;
  let cropCycleAId: string;
  let farmerGroupId: string;
  let pgsAppId: string;

  // GC-15 persisted entities across tests
  let vermicompostCategoryId: string;
  let biofertiliserCategoryId: string;
  let sellerProfileId: string;
  let sellerLicenceId: string;
  let sellerDocId: string;
  let bioProductId: string;
  let vermiProductId: string;
  let directOrderId: string;
  let directOrderLineItemId: string;
  let bulkOrderId: string;
  let complaintId: string;

  let prevCertAdminEnv: string | undefined;

  async function bootApp(
    extraEnv: Record<string, string> = {}
  ): Promise<{
    instance: INestApplication;
    url: string;
    client: KrishiSetuApiClient;
  }> {
    const instance = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      MARKETPLACE_MODERATION_REQUIRED: 'false',
      PAYMENT_LIVE_MODE_ENABLED: 'false',
      PAYOUT_LIVE_MODE_ENABLED: 'false',
      CERTIFICATION_ADMIN_PHONES: ADMIN_PHONE,
      ...extraEnv,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;
    return { instance, url, client: new KrishiSetuApiClient(url) };
  }

  async function signInFarmerWithOtp(
    phoneE164: string,
    farmerName: string
  ): Promise<ActiveFarmerSession> {
    const challenge = await apiClient.requestLoginOtp({
      phoneE164,
      preferredLocale: 'en',
    });
    const verified = await apiClient.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName,
      primaryRole: 'FARM_OPERATOR',
      preferredLocale: 'en',
    });
    return mapAuthSessionDtoToActiveSession(verified);
  }

  beforeAll(async () => {
    prevCertAdminEnv = process.env.CERTIFICATION_ADMIN_PHONES;
    process.env.CERTIFICATION_ADMIN_PHONES = ADMIN_PHONE;

    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc15-store-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc15-pglite-'));

    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    adminSession = await signInFarmerWithOtp(ADMIN_PHONE, 'GC15 Platform Admin');
    sellerSession = await signInFarmerWithOtp('+919820001501', 'Sahyadri Bio-Agri Inputs');
    farmerASession = await signInFarmerWithOtp('+919820001502', 'Rameshwar Patil');
    farmerBSession = await signInFarmerWithOtp('+919820001503', 'Sunita Deshmukh');
    memberSession = await signInFarmerWithOtp('+919820001504', 'Kisan Group Member');

    // Create Farmer A's Farm -> Parcel -> Plot -> Crop Cycle for GC-14 integration
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Patil Organic Orchards',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.5,
      notes: 'GC-15 integration farm',
    });
    farmAId = farm.farmId;

    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farmAId,
      parcelName: 'North Black Soil Parcel',
      surveyOrGatNumber: 'GAT-412',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Pimpalgaon',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.98, 20.16],
            [73.981, 20.16],
            [73.981, 20.161],
            [73.98, 20.161],
            [73.98, 20.16],
          ],
        ],
      },
    });
    parcelAId = parcel.parcelId;

    const plot = await apiClient.createPlot(farmerASession, {
      farmId: farmAId,
      parcelId: parcelAId,
      plotName: 'Grape Block A',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON',
      irrigationSource: 'DRIP',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.9801, 20.1601],
            [73.9804, 20.1601],
            [73.9804, 20.1609],
            [73.9801, 20.1609],
            [73.9801, 20.1601],
          ],
        ],
      },
    });
    plotAId = plot.plotId;

    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farmAId,
      plotId: plotAId,
      cropName: 'Turmeric',
      varietyOrSeedName: 'Salem Organic',
      cropCategory: 'CASH_CROPS_SPICES',
      season: 'RABI',
      sowingDate: pastIsoDate(45),
      expectedHarvestDate: futureIsoDate(60),
    });
    cropCycleAId = cycle.cropCycleId;

    // Create a GC-14 Farmer Group (FPO) where Farmer A is FARMER_GROUP_LEADER and memberSession is ordinary MEMBER
    const group = await apiClient.createFarmerGroup(farmerASession, {
      groupName: 'Niphad Progressive FPO',
      groupType: 'FPO',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      supportedSchemes: ['PGS_INDIA'],
      cropsFocus: ['Grapes'],
      targetMemberCount: 10,
      description: 'GC-15 FPO bulk procurement test group',
    });
    farmerGroupId = group.id;

    // Member requests to join and Farmer A (leader) approves as ordinary MEMBER
    const memberReq = await apiClient.requestFarmerGroupMembership(
      memberSession,
      farmerGroupId,
      {
        requestNote: 'Joining Niphad Progressive FPO as member',
      }
    );
    await apiClient.decideFarmerGroupMembership(
      farmerASession,
      farmerGroupId,
      memberReq.id,
      {
        decision: 'APPROVED',
        decisionNote: 'Approved as ordinary group member',
      }
    );

    // Create a GC-14 certification application in DRAFT status to verify GC-15 never alters certification status
    const pgsApp = await apiClient.createCertificationApplication(farmerASession, {
      certificationScheme: 'PGS_INDIA',
      applicationMode: 'INDIVIDUAL',
      statusNotes: 'GC-15 invariance test application',
      farmCoverage: [
        {
          farmId: farmAId,
          landParcelId: parcelAId,
          plotId: plotAId,
          cropCycleId: cropCycleAId,
          coveredCropName: 'Grapes',
          coveredAreaHectares: 0.28,
        },
      ],
    });
    pgsAppId = pgsApp.id;
  }, 60_000);

  afterAll(async () => {
    if (prevCertAdminEnv === undefined) {
      delete process.env.CERTIFICATION_ADMIN_PHONES;
    } else {
      process.env.CERTIFICATION_ADMIN_PHONES = prevCertAdminEnv;
    }
    if (app) {
      await app.close();
    }
    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // TEST 1: Configurable Categories, Compliance Rules & Zero Fabricated Products
  // -------------------------------------------------------------------------
  it('1. seeds 8 configurable input categories, returns zero fake products initially, and allows admin custom categories & compliance rules', async () => {
    // Verify all 10 GC-15 tables are included in backup/restore snapshot list
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_categories');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_compliance_rules');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_seller_profiles');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_seller_licences');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_documents');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_products');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_cart_items');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_bulk_rfqs');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_bulk_quotations');
    expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain('agri_input_product_complaints');

    const categories = await apiClient.listAgriInputCategories();
    expect(categories.length).toBe(8);

    const codes = categories.map((c) => c.categoryCode);
    expect(codes).toEqual(
      expect.arrayContaining([
        'ORGANIC_MANURE_COMPOST',
        'VERMICOMPOST',
        'SEEDS_PLANTING_MATERIAL',
        'BIOFERTILISERS',
        'FERTILISERS_SOIL_NUTRIENTS',
        'BIOPESTICIDES_BIOLOGICAL_CONTROL',
        'SOIL_AMENDMENTS',
        'OTHER_PERMITTED_INPUTS',
      ])
    );

    const vermi = categories.find((c) => c.categoryCode === 'VERMICOMPOST')!;
    const bio = categories.find((c) => c.categoryCode === 'BIOFERTILISERS')!;
    expect(vermi.categoryNameHi.length).toBeGreaterThan(0);
    expect(vermi.categoryNameMr.length).toBeGreaterThan(0);
    expect(bio.requiredSellerLicenceTypes).toContain('FERTILISER_LICENCE');
    expect(bio.requiresBatchNumber).toBe(true);
    expect(bio.requiresMfgExpiryDates).toBe(true);

    vermicompostCategoryId = vermi.id;
    biofertiliserCategoryId = bio.id;

    // ZERO fabricated products in a clean deployment
    const initialProducts = await apiClient.discoverAgriInputProducts();
    expect(initialProducts).toEqual([]);

    // Non-admin cannot create compliance rule
    const nonAdminRuleRes = await request(baseUrl)
      .post('/api/v1/agri-inputs/admin/compliance-rules')
      .set(authHeaders(farmerASession))
      .send({
        ruleCode: 'MH_BIO_RULE',
        categoryId: biofertiliserCategoryId,
        stateCode: 'MH',
        ruleTitle: 'Maharashtra Biofertiliser Quality Rule',
      });
    expect(nonAdminRuleRes.status).toBe(403);

    // Admin creates state-specific compliance rule
    const rule = await apiClient.adminUpsertAgriInputComplianceRule(adminSession, {
      ruleCode: 'MH_BIO_QUALITY_2026',
      categoryId: biofertiliserCategoryId,
      stateCode: 'MH',
      ruleTitle: 'Maharashtra FCO Biofertiliser Compliance Rule',
      requiredLicenceTypes: ['FERTILISER_LICENCE'],
      requiredProductDocTypes: ['LAB_TEST_REPORT', 'PACKAGING_LABEL'],
      mandatoryAttributes: ['microbial_strain', 'cfu_count'],
      enforceExpiryCheck: true,
      statutoryReferenceNote: 'FCO Schedule III Biofertiliser specification',
    });
    expect(rule.ruleCode).toBe('MH_BIO_QUALITY_2026');
    expect(rule.stateCode).toBe('MH');

    const rules = await apiClient.listAgriInputComplianceRules(biofertiliserCategoryId);
    expect(rules.some((r) => r.ruleCode === 'MH_BIO_QUALITY_2026')).toBe(true);
  });

  // -------------------------------------------------------------------------
  // TEST 2: Seller Onboarding (No Aadhaar, Optional GSTIN), Private Docs & Verification
  // -------------------------------------------------------------------------
  it('2. onboards seller without Aadhaar or mandatory GSTIN, stores private documents durably, denies cross-tenant download, and verifies seller', async () => {
    const profile = await apiClient.upsertAgriInputSellerProfile(sellerSession, {
      sellerType: 'MANUFACTURER',
      businessName: 'Sahyadri Bio-Agri Inputs Pvt Ltd',
      legalEntityName: 'Sahyadri Bio-Agri Inputs Private Limited',
      contactPersonName: 'Prakash Kulkarni',
      contactPhoneE164: '+919820001501',
      contactEmail: 'compliance@sahyadribio.in',
      // GSTIN omitted intentionally (optional) — no Aadhaar field exists anywhere
      businessAddress: 'Plot 14, Ambad MIDC, Nashik',
      district: 'Nashik',
      stateCode: 'MH',
      pincode: '422010',
      operatingStates: ['MH', 'GJ'],
    });
    expect(profile.verificationStatus).toBe('DRAFT');
    expect(profile.gstin).toBeNull();
    expect(profile.publicDisplayId).toMatch(/^KRS-.*-SLR-/);
    sellerProfileId = profile.id;

    // Add valid bio-input statutory licence (FCO Fertiliser Licence)
    const licence = await apiClient.addAgriInputSellerLicence(sellerSession, {
      sellerProfileId,
      licenceType: 'FERTILISER_LICENCE',
      licenceNumber: 'MH-FCO-BIO-2026-8841',
      issuingAuthority: 'Commissioner of Agriculture, Maharashtra',
      applicableStateCode: 'MH',
      validFrom: pastIsoDate(60),
      validUntil: futureIsoDate(365),
    });
    expect(licence.verificationStatus).toBe('PENDING');
    expect(licence.isCurrentlyExpired).toBe(false);
    sellerLicenceId = licence.id;

    // Upload private licence copy (PDF)
    const uploadedDoc = await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'SELLER_LICENCE',
      entityId: sellerLicenceId,
      documentType: 'LICENCE_COPY',
      documentTitle: 'FCO Biofertiliser Registration Copy',
      fileName: 'fco-bio-licence.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BYTES.toString('base64'),
    });
    expect(uploadedDoc.sha256Checksum).toHaveLength(64);
    expect(uploadedDoc.byteSize).toBe(VALID_PDF_BYTES.length);
    sellerDocId = uploadedDoc.id;

    // Authenticated owner can download private document
    const ownerDl = await request(baseUrl)
      .get(`/api/v1/agri-inputs/documents/${sellerDocId}/download`)
      .set(authHeaders(sellerSession));
    expect(ownerDl.status).toBe(200);
    expect(ownerDl.headers['cache-control']).toBe('private, no-store');

    // Unauthenticated download MUST fail
    const unauthDl = await request(baseUrl).get(
      `/api/v1/agri-inputs/documents/${sellerDocId}/download`
    );
    expect(unauthDl.status).toBe(401);

    // Cross-tenant Farmer B download of seller private licence doc MUST fail (404)
    const crossTenantDl = await request(baseUrl)
      .get(`/api/v1/agri-inputs/documents/${sellerDocId}/download`)
      .set(authHeaders(farmerBSession));
    expect(crossTenantDl.status).toBe(404);

    // Admin can download private doc for compliance review
    const adminDl = await request(baseUrl)
      .get(`/api/v1/agri-inputs/documents/${sellerDocId}/download`)
      .set(authHeaders(adminSession));
    expect(adminDl.status).toBe(200);

    // Submit seller for verification
    const submitted = await apiClient.submitAgriInputSellerForVerification(
      sellerSession,
      sellerProfileId
    );
    expect(submitted.verificationStatus).toBe('SUBMITTED');

    // Admin verifies seller profile & licence
    const verifiedSeller = await apiClient.adminReviewAgriInputSeller(
      adminSession,
      sellerProfileId,
      {
        verificationStatus: 'VERIFIED',
        verificationNotes: 'Manufacturing unit and FCO credentials verified.',
      }
    );
    expect(verifiedSeller.verificationStatus).toBe('VERIFIED');
    expect(verifiedSeller.verifiedAtIso).toBeTruthy();

    const verifiedLicence = await apiClient.adminReviewAgriInputLicence(
      adminSession,
      sellerLicenceId,
      {
        verificationStatus: 'VERIFIED',
        verificationNotes: 'FCO registration verified against state record.',
      }
    );
    expect(verifiedLicence.verificationStatus).toBe('VERIFIED');
  });

  // -------------------------------------------------------------------------
  // TEST 3: Category Compliance Gate & Independent Scheme Organic Eligibility
  // -------------------------------------------------------------------------
  it('3. blocks incomplete/non-compliant product submission, enforces independent PGS/NPOP review, and publishes compliant product', async () => {
    // Create draft biofertiliser product with missing mandatory attributes & docs AND sellerClaimsOrganicMarketing=true
    const draftBio = await apiClient.upsertAgriInputProduct(sellerSession, {
      sellerProfileId,
      categoryId: biofertiliserCategoryId,
      subcategoryName: 'Rhizobium',
      skuCode: 'SBIO-AZO-1L',
      productName: 'Sahyadri Azotobacter Liquid Biofertiliser',
      productNameHi: 'सह्याद्रि एजोटोबैक्टर तरल जैव उर्वरक',
      productNameMr: 'सह्याद्री अ‍ॅझोटोबॅक्टर द्रव जैविक खत',
      brandName: 'Sahyadri Bio',
      manufacturerName: 'Sahyadri Bio-Agri Inputs Pvt Ltd',
      description: 'Nitrogen-fixing liquid biofertiliser for fruit orchards and vegetables.',
      specifications: {
        microbial_strain: 'Azotobacter chroococcum',
        // Missing cfu_count & carrier_type intentionally!
      },
      compositionText: 'Azotobacter chroococcum >= 1x10^8 CFU/ml in liquid carrier',
      packSizeValue: 1,
      packSizeUnit: 'LITRE',
      packSizeLabel: '1 Litre HDPE Bottle',
      unitPricePaise: 32000, // Rs 320
      gstRateBps: 500, // 5%
      deliveryChargePerPackPaise: 2500, // Rs 25
      minOrderQuantity: 1,
      maxOrderQuantity: 20,
      availableStockUnits: 5, // Intentional tight stock for concurrency test!
      batchNumber: 'BATCH-AZO-2026-09',
      manufacturingDate: pastIsoDate(15),
      expiryDate: futureIsoDate(300),
      storageInstructions: 'Store in cool dry shade below 30C',
      handlingPrecautions: 'Shake well before mixing with irrigation water',
      usageInstructions: 'Mix 1 litre in 200 litres water per acre drip fertigation',
      safetyWarnings: 'Do not mix directly with chemical fungicides',
      applicableStates: ['MH', 'GJ'],
      linkedLicenceIds: [sellerLicenceId],
      sellerClaimsOrganicMarketing: true,
    });
    bioProductId = draftBio.id;

    // Independent organic eligibility: marketing claim MUST NEVER auto-classify as PGS/NPOP permitted!
    expect(draftBio.sellerClaimsOrganicMarketing).toBe(true);
    expect(draftBio.pgsIndiaEligibilityStatus).toBe('UNKNOWN_UNDER_REVIEW');
    expect(draftBio.npopEligibilityStatus).toBe('UNKNOWN_UNDER_REVIEW');

    // Submitting for review MUST FAIL because mandatory attributes & product docs (LAB_TEST_REPORT, PACKAGING_LABEL) are missing
    const blockedSubmit = await request(baseUrl)
      .patch(`/api/v1/agri-inputs/seller/products/${bioProductId}/lifecycle`)
      .set(authHeaders(sellerSession))
      .send({ targetStatus: 'PENDING_REVIEW' });
    expect(blockedSubmit.status).toBe(422);
    expect(blockedSubmit.body.errorCode).toBe('ERR_INPUT_COMPLIANCE_INCOMPLETE');

    // Complete mandatory specifications
    await apiClient.upsertAgriInputProduct(sellerSession, {
      id: bioProductId,
      sellerProfileId,
      categoryId: biofertiliserCategoryId,
      subcategoryName: 'Rhizobium',
      skuCode: 'SBIO-AZO-1L',
      productName: 'Sahyadri Azotobacter Liquid Biofertiliser',
      productNameHi: 'सह्याद्रि एजोटोबैक्टर तरल जैव उर्वरक',
      productNameMr: 'सह्याद्री अ‍ॅझोटोबॅक्टर द्रव जैविक खत',
      brandName: 'Sahyadri Bio',
      manufacturerName: 'Sahyadri Bio-Agri Inputs Pvt Ltd',
      description: 'Nitrogen-fixing liquid biofertiliser for fruit orchards and vegetables.',
      specifications: {
        microbial_strain: 'Azotobacter chroococcum',
        cfu_count: '1x10^8 CFU/ml',
        cfu_count_per_gram_or_ml: '1x10^8 CFU/ml',
        carrier_base: 'Liquid',
        shelf_life_months: 12,
      },
      compositionText: 'Azotobacter chroococcum >= 1x10^8 CFU/ml in liquid carrier',
      packSizeValue: 1,
      packSizeUnit: 'LITRE',
      packSizeLabel: '1 Litre HDPE Bottle',
      unitPricePaise: 32000,
      gstRateBps: 500,
      deliveryChargePerPackPaise: 2500,
      minOrderQuantity: 1,
      maxOrderQuantity: 20,
      availableStockUnits: 5,
      batchNumber: 'BATCH-AZO-2026-09',
      manufacturingDate: pastIsoDate(15),
      expiryDate: futureIsoDate(300),
      storageInstructions: 'Store in cool dry shade below 30C',
      handlingPrecautions: 'Shake well before mixing with irrigation water',
      usageInstructions: 'Mix 1 litre in 200 litres water per acre drip fertigation',
      safetyWarnings: 'Do not mix directly with chemical fungicides',
      applicableStates: ['MH', 'GJ'],
      linkedLicenceIds: [sellerLicenceId],
      sellerClaimsOrganicMarketing: true,
    });

    // Upload required LAB_TEST_REPORT, PRODUCT_SPEC_SHEET, and PACKAGING_LABEL
    await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'PRODUCT',
      entityId: bioProductId,
      documentType: 'LAB_TEST_REPORT',
      documentTitle: 'NCOF Accredited CFU Lab Test Report',
      fileName: 'azo-lab-report.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BYTES.toString('base64'),
    });
    await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'PRODUCT',
      entityId: bioProductId,
      documentType: 'PRODUCT_SPEC_SHEET',
      documentTitle: 'FCO Biofertiliser Specification Sheet',
      fileName: 'azo-spec-sheet.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BYTES.toString('base64'),
    });
    await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'PRODUCT',
      entityId: bioProductId,
      documentType: 'PACKAGING_LABEL',
      documentTitle: 'Front & Back Bottle Label',
      fileName: 'azo-label.jpg',
      mimeType: 'image/jpeg',
      contentBase64: VALID_JPEG_BYTES.toString('base64'),
    });

    // Submit now succeeds -> PENDING_REVIEW
    const pending = await apiClient.updateAgriInputProductLifecycle(
      sellerSession,
      bioProductId,
      { targetStatus: 'PENDING_REVIEW' }
    );
    expect(pending.listingStatus).toBe('PENDING_REVIEW');

    // Admin approves -> PUBLISHED
    const published = await apiClient.adminReviewAgriInputProduct(
      adminSession,
      bioProductId,
      {
        targetStatus: 'PUBLISHED',
        reviewNotes: 'All FCO biofertiliser docs and batch details verified.',
      }
    );
    expect(published.listingStatus).toBe('PUBLISHED');

    // Admin independently reviews scheme-specific organic eligibility (PGS permitted, NPOP restricted)
    const orgReviewed = await apiClient.adminReviewAgriInputOrganicEligibility(
      adminSession,
      bioProductId,
      {
        pgsIndiaEligibilityStatus: 'PERMITTED_VERIFIED',
        npopEligibilityStatus: 'RESTRICTED_VERIFIED',
        organicEligibilitySource: 'APEDA NPOP Annex 1 & NCOF PGS-India Input List (2026)',
        organicEligibilityNotes: 'Permitted under PGS-India; requires CB prior approval under NPOP.',
      }
    );
    expect(orgReviewed.pgsIndiaEligibilityStatus).toBe('PERMITTED_VERIFIED');
    expect(orgReviewed.npopEligibilityStatus).toBe('RESTRICTED_VERIFIED');
    expect(orgReviewed.organicEligibilitySource).toContain('APEDA');

    // Test seller pause -> re-publish lifecycle
    const paused = await apiClient.updateAgriInputProductLifecycle(
      sellerSession,
      bioProductId,
      { targetStatus: 'PAUSED' }
    );
    expect(paused.listingStatus).toBe('PAUSED');
    const hiddenWhilePaused = await apiClient.discoverAgriInputProducts({
      categoryCode: 'BIOFERTILISERS',
    });
    expect(hiddenWhilePaused.find((p) => p.id === bioProductId)).toBeUndefined();

    const republished = await apiClient.updateAgriInputProductLifecycle(
      sellerSession,
      bioProductId,
      { targetStatus: 'PUBLISHED' }
    );
    expect(republished.listingStatus).toBe('PUBLISHED');

    // Also publish a Vermicompost product (no statutory licence required) for bulk RFQ tests
    const draftVermi = await apiClient.upsertAgriInputProduct(sellerSession, {
      sellerProfileId,
      categoryId: vermicompostCategoryId,
      subcategoryName: 'Eisenia Fetida Vermicompost',
      skuCode: 'SBIO-VERMI-50KG',
      productName: 'Sahyadri Sieved Vermicompost 50kg',
      brandName: 'Sahyadri Bio',
      manufacturerName: 'Sahyadri Bio-Agri Inputs Pvt Ltd',
      description: 'Fine sieved cow-dung vermicompost rich in humus.',
      specifications: {
        earthworm_species_or_process: 'Eisenia fetida aerobic vermibed',
        moisture_pct: '22%',
        organic_carbon_pct: '18.5%',
      },
      compositionText: '100% decomposed cow dung vermicompost',
      packSizeValue: 50,
      packSizeUnit: 'KG',
      packSizeLabel: '50 kg HDPE Bag',
      unitPricePaise: 45000, // Rs 450
      gstRateBps: 0,
      deliveryChargePerPackPaise: 4000, // Rs 40
      minOrderQuantity: 2,
      maxOrderQuantity: 500,
      availableStockUnits: 120,
      batchNumber: 'BATCH-VERMI-2026-04',
      manufacturingDate: pastIsoDate(10),
      expiryDate: futureIsoDate(360),
      applicableStates: ['MH'],
      sellerClaimsOrganicMarketing: true,
    });
    vermiProductId = draftVermi.id;

    await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'PRODUCT',
      entityId: vermiProductId,
      documentType: 'PRODUCT_SPEC_SHEET',
      documentTitle: 'Vermicompost Nutrient & Moisture Spec Sheet',
      fileName: 'vermi-spec.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BYTES.toString('base64'),
    });
    await apiClient.updateAgriInputProductLifecycle(sellerSession, vermiProductId, {
      targetStatus: 'PENDING_REVIEW',
    });
    await apiClient.adminReviewAgriInputProduct(adminSession, vermiProductId, {
      targetStatus: 'PUBLISHED',
    });
  });

  // -------------------------------------------------------------------------
  // TEST 4: Farmer Discovery & Filtering + Detail View
  // -------------------------------------------------------------------------
  it('4. supports farmer product discovery with category, state, PGS eligibility, search, and stock filters', async () => {
    const allPublished = await apiClient.discoverAgriInputProducts({ inStockOnly: true });
    expect(allPublished.length).toBe(2);

    const pgsFiltered = await apiClient.discoverAgriInputProducts({
      categoryCode: 'BIOFERTILISERS',
      stateCode: 'MH',
      pgsStatus: 'PERMITTED_VERIFIED',
      search: 'Azotobacter',
    });
    expect(pgsFiltered.length).toBe(1);
    expect(pgsFiltered[0].id).toBe(bioProductId);
    expect(pgsFiltered[0].sellerSummary?.verificationStatus).toBe('VERIFIED');
    expect(pgsFiltered[0].sellerSummary?.gstinPresent).toBe(false);

    const detail = await apiClient.getAgriInputProductDetail(farmerASession, bioProductId);
    expect(detail.verifiedLicences?.length).toBeGreaterThanOrEqual(1);
    expect(detail.productDocuments?.length).toBe(3);
    expect(detail.batchNumber).toBe('BATCH-AZO-2026-09');
  });

  // -------------------------------------------------------------------------
  // TEST 5: Concurrency-Safe Inventory Checkout + Explicit Farmer Confirmation
  // -------------------------------------------------------------------------
  it('5. enforces explicit farmer confirmation and prevents negative inventory under concurrent checkout', async () => {
    // Reject checkout when farmerConfirmedOrder is false
    const unconfirmedRes = await request(baseUrl)
      .post('/api/v1/agri-inputs/orders/checkout')
      .set(authHeaders(farmerASession))
      .send({
        items: [{ productId: bioProductId, quantityPacks: 2 }],
        deliveryLocationLabel: 'Pimpalgaon Farm Gate, Nashik',
        farmerConfirmedOrder: false,
      });
    expect(unconfirmedRes.status).toBe(400);
    expect(unconfirmedRes.body.errorCode).toBe('ERR_EXPLICIT_PURCHASE_CONFIRMATION_REQUIRED');

    // Product bioProductId currently has availableStockUnits = 5.
    // Fire TWO simultaneous orders each requesting 4 packs! Exactly ONE must succeed and ONE must fail with 409!
    const [resA, resB] = await Promise.all([
      request(baseUrl)
        .post('/api/v1/agri-inputs/orders/checkout')
        .set(authHeaders(farmerASession))
        .send({
          items: [{ productId: bioProductId, quantityPacks: 4 }],
          deliveryLocationLabel: 'Pimpalgaon Farm Gate, Nashik',
          deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
          farmerConfirmedOrder: true,
        }),
      request(baseUrl)
        .post('/api/v1/agri-inputs/orders/checkout')
        .set(authHeaders(farmerBSession))
        .send({
          items: [{ productId: bioProductId, quantityPacks: 4 }],
          deliveryLocationLabel: 'Dindori Farm Gate, Nashik',
          deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
          farmerConfirmedOrder: true,
        }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const failedRes = resA.status === 409 ? resA : resB;
    expect(failedRes.body.errorCode).toBe('ERR_INSUFFICIENT_STOCK');

    const succeededRes = resA.status === 201 ? resA : resB;
    const winnerSession = resA.status === 201 ? farmerASession : farmerBSession;

    // Verify stock is strictly 1 (never negative!)
    const updatedDetail = await apiClient.getAgriInputProductDetail(farmerASession, bioProductId);
    expect(updatedDetail.availableStockUnits).toBe(1);
    expect(updatedDetail.reservedStockUnits).toBe(4);

    // If Farmer B happened to win the race, cancel Farmer B's order and let Farmer A buy via Cart so Farmer A owns directOrderId for GC-14 test!
    if (winnerSession.userId === farmerBSession.userId) {
      const winnerOrder = succeededRes.body[0];
      await apiClient.updateAgriInputOrderStatus(
        farmerBSession,
        winnerOrder.id,
        'CANCELLED',
        'Releasing stock after concurrency race test'
      );
      // Confirm stock was atomically released back to 5!
      const restored = await apiClient.getAgriInputProductDetail(farmerASession, bioProductId);
      expect(restored.availableStockUnits).toBe(5);

      // Farmer A adds to cart & checks out cleanly
      await apiClient.upsertAgriInputCartItem(farmerASession, {
        productId: bioProductId,
        quantityPacks: 3,
        notes: 'Deliver before 10am',
      });
      const cart = await apiClient.getAgriInputCart(farmerASession);
      expect(cart.items.length).toBe(1);
      expect(cart.subtotalPaise).toBe(3 * 32000);
      expect(cart.gstPaise).toBe(Math.round(3 * 32000 * 0.05));

      const createdOrders = await apiClient.checkoutAgriInputOrder(farmerASession, {
        fromCart: true,
        deliveryLocationLabel: 'Patil Organic Orchards, Pimpalgaon',
        deliveryTerms: 'LOCAL_DELIVERY_POSSIBLE',
        farmerConfirmedOrder: true,
      });
      expect(createdOrders.length).toBe(1);
      directOrderId = createdOrders[0].id;
      directOrderLineItemId = createdOrders[0].lineItems[0].id;
    } else {
      directOrderId = succeededRes.body[0].id;
      directOrderLineItemId = succeededRes.body[0].lineItems[0].id;
    }
  });

  // -------------------------------------------------------------------------
  // TEST 6: Unified GC-09 / GC-10 Payment (Sandbox) + GC-11 Logistics Reuse
  // -------------------------------------------------------------------------
  it('6. reuses GC-10 payment initiation/settlement (sandbox mode) and GC-11 logistics shipment on the exact GC-15 input order', async () => {
    // Initiate payment using existing GC-10 FinancialManagementService endpoint
    const payment = await apiClient.initiatePayment(farmerASession, {
      orderId: directOrderId,
      paymentMethod: 'UPI',
      paymentProvider: 'SANDBOX_MOCK',
      paymentStage: 'FULL',
      paymentNotes: 'GC-15 sandbox UPI payment for agricultural inputs',
    });
    expect(payment.id).toBeTruthy();

    // Confirm sandbox payment via existing GC-10 confirm endpoint
    const confirmedPayment = await apiClient.confirmPayment(
      farmerASession,
      payment.id,
      {
        gatewayReference: 'SBX-UPI-GC15-0001',
        notes: 'Sandbox UPI confirmation',
      }
    );
    expect(confirmedPayment.transactionStatus).toBe('PAYMENT_SUCCESS');

    // Create shipment using existing GC-11 LogisticsFulfilmentService endpoint on the exact same GC-15 order!
    const shipment = await apiClient.createShipment(sellerSession, {
      orderId: directOrderId,
      logisticsMode: 'FARMER_ARRANGED',
      pickupLocationLabel: 'Sahyadri Bio Warehouse, Ambad MIDC, Nashik',
      deliveryLocationLabel: 'Patil Organic Orchards, Pimpalgaon',
      scheduledPickupAtIso: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      expectedDeliveryAtIso: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
    expect(shipment.id).toBeTruthy();

    // Verify order summary reflects paid amount + shipment count
    const orders = await apiClient.listAgriInputOrders(farmerASession, 'BUYER');
    const matched = orders.find((o) => o.id === directOrderId);
    expect(matched).toBeDefined();
    expect(matched!.paidAmountPaise).toBeGreaterThan(0);
    expect(matched!.shipmentsCount).toBe(1);
    expect(matched!.invoiceNumber).toMatch(/^INV-INP-/);
  });

  // -------------------------------------------------------------------------
  // TEST 7: FPO Bulk Procurement with RBAC Authority & Member Consent Checks
  // -------------------------------------------------------------------------
  it('7. enforces FPO group purchasing authority & per-member consent, then executes bulk RFQ -> quotation -> counter -> order conversion', async () => {
    // Ordinary MEMBER must be denied creating a group bulk RFQ
    const memberDenied = await request(baseUrl)
      .post('/api/v1/agri-inputs/bulk-rfqs')
      .set(authHeaders(memberSession))
      .send({
        farmerGroupId,
        productId: vermiProductId,
        memberAggregations: [
          { memberName: 'Kisan Group Member', requestedPacks: 10, consentRecorded: true },
        ],
        deliveryLocationLabel: 'Niphad FPO Collection Centre',
      });
    expect(memberDenied.status).toBe(403);
    expect(memberDenied.body.errorCode).toBe('ERR_GROUP_PURCHASE_AUTHORITY_REQUIRED');

    // Authorised leader without member consent recorded MUST be denied
    const missingConsent = await request(baseUrl)
      .post('/api/v1/agri-inputs/bulk-rfqs')
      .set(authHeaders(farmerASession))
      .send({
        farmerGroupId,
        productId: vermiProductId,
        memberAggregations: [
          { memberName: 'Rameshwar Patil', requestedPacks: 20, consentRecorded: true },
          { memberName: 'Kisan Group Member', requestedPacks: 15, consentRecorded: false },
        ],
        deliveryLocationLabel: 'Niphad FPO Collection Centre',
      });
    expect(missingConsent.status).toBe(403);
    expect(missingConsent.body.errorCode).toBe('ERR_MEMBER_CONSENT_REQUIRED');

    // Authorised leader with full member consent creates Bulk RFQ (35 bags total)
    const rfq = await apiClient.createAgriInputBulkRfq(farmerASession, {
      farmerGroupId,
      productId: vermiProductId,
      memberAggregations: [
        {
          memberUserId: farmerASession.userId,
          memberName: 'Rameshwar Patil',
          farmId: farmAId,
          requestedPacks: 20,
          consentRecorded: true,
        },
        {
          memberUserId: memberSession.userId,
          memberName: 'Kisan Group Member',
          requestedPacks: 15,
          consentRecorded: true,
        },
      ],
      targetUnitPricePaise: 40000,
      deliveryLocationLabel: 'Niphad FPO Collection Centre, Nashik',
      expectedDeliveryDate: futureIsoDate(7),
      notes: 'Rabi basal vermicompost bulk procurement',
    });
    expect(rfq.totalRequestedPacks).toBe(35);
    expect(rfq.rfqStatus).toBe('OPEN');

    // Seller submits quotation
    const quote = await apiClient.submitAgriInputBulkQuotation(sellerSession, rfq.id, {
      offeredPacks: 35,
      offeredUnitPricePaise: 42000, // Rs 420/bag
      gstRateBps: 0,
      deliveryChargePaise: 50000, // Rs 500 flat transport
      validDays: 10,
      sellerNotes: 'Bulk FPO discount applied',
    });
    expect(quote.quotationStatus).toBe('SUBMITTED');

    // FPO leader counters at Rs 410/bag
    const countered = await apiClient.counterAgriInputBulkQuotation(
      farmerASession,
      quote.id,
      {
        counterUnitPricePaise: 41000,
        counterNotes: 'Requesting Rs 410/bag for 35 bags pickup',
      }
    );
    expect(countered.quotationStatus).toBe('COUNTERED');
    expect(countered.counterUnitPricePaise).toBe(41000);

    // FPO leader accepts quotation -> converts to unified marketplace_orders (FPO_BULK_RFQ)
    const bulkOrder = await apiClient.acceptAgriInputBulkQuotation(
      farmerASession,
      quote.id
    );
    expect(bulkOrder.inputOrderType).toBe('FPO_BULK_RFQ');
    expect(bulkOrder.farmerGroupId).toBe(farmerGroupId);
    expect(bulkOrder.totalOrderPaise).toBe(35 * 41000 + 50000);
    bulkOrderId = bulkOrder.id;

    // Verify vermicompost stock atomically reduced from 120 -> 85
    const vermiAfter = await apiClient.getAgriInputProductDetail(farmerASession, vermiProductId);
    expect(vermiAfter.availableStockUnits).toBe(85);
    expect(vermiAfter.reservedStockUnits).toBe(35);
  });

  // -------------------------------------------------------------------------
  // TEST 8: GC-14 Organic Certification Integration (Explicit Confirmation, Zero Auto-Alteration)
  // -------------------------------------------------------------------------
  it('8. never auto-creates organic input applications on purchase, requires explicit farmer confirmation, and never alters certification status', async () => {
    // Verify ZERO organic_input_applications were auto-created upon buying biofertiliser
    const beforeApps = await apiClient.listOrganicInputs(farmerASession, farmAId);
    expect(beforeApps.length).toBe(0);

    // Reject recording without explicit farmerConfirmedApplication: true
    const unconfirmed = await request(baseUrl)
      .post(`/api/v1/agri-inputs/orders/${directOrderId}/record-organic-application`)
      .set(authHeaders(farmerASession))
      .send({
        orderLineItemId: directOrderLineItemId,
        farmId: farmAId,
        landParcelId: parcelAId,
        plotId: plotAId,
        cropCycleId: cropCycleAId,
        applicationDate: new Date().toISOString().slice(0, 10),
        quantity: 1,
        unit: 'LITRE',
        applicationMethod: 'DRIP_FERTIGATION',
        farmerConfirmedApplication: false,
      });
    expect(unconfirmed.status).toBe(400);
    expect(unconfirmed.body.errorCode).toBe('ERR_EXPLICIT_FARMER_CONFIRMATION_REQUIRED');

    // Explicit farmer confirmation records traceable entry in GC-14 organic_input_applications
    const recorded = await apiClient.recordOrganicApplicationFromInputOrder(
      farmerASession,
      directOrderId,
      {
        orderLineItemId: directOrderLineItemId,
        farmId: farmAId,
        landParcelId: parcelAId,
        plotId: plotAId,
        cropCycleId: cropCycleAId,
        applicationDate: new Date().toISOString().slice(0, 10),
        quantity: 1,
        unit: 'LITRE',
        applicationMethod: 'DRIP_FERTIGATION',
        notes: 'Applied to Grape Block A after bud break',
        farmerConfirmedApplication: true,
      }
    );
    expect(recorded.id).toBeTruthy();

    // Confirm entry appears in GC-14 organic_input_applications register
    const afterApps = await apiClient.listOrganicInputs(farmerASession, farmAId);
    expect(afterApps.length).toBe(1);
    expect(afterApps[0].id).toBe(recorded.id);

    // Confirm Farmer A's PGS-India certification application status was NEVER altered!
    const certApps = await apiClient.listCertificationApplications(farmerASession);
    const pgsAfter = certApps.find((a) => a.id === pgsAppId);
    expect(pgsAfter).toBeDefined();
    expect(pgsAfter!.applicationStatus).toBe('APPLICATION_DRAFT');
  });

  // -------------------------------------------------------------------------
  // TEST 9: Product Quality & Suspected Counterfeit Complaints (Never Auto-Labels Counterfeit)
  // -------------------------------------------------------------------------
  it('9. records suspected counterfeit complaint linked to order/batch/delivery exception without auto-labeling counterfeit', async () => {
    const evidence = await apiClient.uploadAgriInputDocument(farmerASession, {
      entityType: 'COMPLAINT',
      entityId: directOrderId,
      documentType: 'COMPLAINT_EVIDENCE',
      documentTitle: 'Broken Bottle Seal Photograph',
      fileName: 'seal-broken.jpg',
      mimeType: 'image/jpeg',
      contentBase64: VALID_JPEG_BYTES.toString('base64'),
    });

    const complaint = await apiClient.createAgriInputComplaint(farmerASession, {
      orderId: directOrderId,
      orderLineItemId: directOrderLineItemId,
      complaintCategory: 'SUSPECTED_COUNTERFEIT',
      batchNumber: 'BATCH-AZO-2026-09',
      description: 'Tamper-evident seal appeared broken on 1 bottle upon delivery.',
      evidenceDocumentIds: [evidence.id],
      markOrderDisputed: true,
    });
    complaintId = complaint.id;
    expect(complaint.investigationStatus).toBe('REPORTED');
    // CRITICAL SAFETY RULE: Complaint alone MUST NEVER auto-label a product as confirmed counterfeit!
    expect(complaint.confirmedCounterfeitByAuthority).toBe(false);
    expect(complaint.deliveryExceptionId).toBeTruthy();

    // Seller responds to complaint
    const responded = await apiClient.respondToAgriInputComplaint(
      sellerSession,
      complaintId,
      'Batch retention sample verified genuine at warehouse; offering replacement bottle.'
    );
    expect(responded.supplierResponseNotes).toContain('retention sample');

    // Admin updates complaint investigation & reviews supplier quality summary
    const investigated = await apiClient.adminUpdateAgriInputComplaint(
      adminSession,
      complaintId,
      {
        investigationStatus: 'UNDER_INVESTIGATION',
        adminInvestigationNotes: 'Requested transport seal audit and lab verification.',
        confirmedCounterfeitByAuthority: false,
      }
    );
    expect(investigated.investigationStatus).toBe('UNDER_INVESTIGATION');
    expect(investigated.confirmedCounterfeitByAuthority).toBe(false);

    const adminOverview = await apiClient.getAgriInputsAdminOverview(adminSession);
    expect(adminOverview.financialSafety.paymentLiveModeEnabled).toBe(false);
    expect(adminOverview.financialSafety.payoutLiveModeEnabled).toBe(false);
    expect(adminOverview.financialSafety.sandboxModeEnforced).toBe(true);
    const supplierQuality = adminOverview.supplierQualitySummary.find(
      (s) => s.sellerProfileId === sellerProfileId
    );
    expect(supplierQuality).toBeDefined();
    expect(supplierQuality!.totalComplaints).toBe(1);
    expect(supplierQuality!.openComplaints).toBe(1);
  });

  // -------------------------------------------------------------------------
  // TEST 10: Cross-Tenant RLS Isolation
  // -------------------------------------------------------------------------
  it('10. enforces strict cross-tenant RLS isolation across orders, seller profiles, cart, and complaints', async () => {
    // Farmer B sees zero orders belonging to Farmer A
    const farmerBOrders = await apiClient.listAgriInputOrders(farmerBSession, 'ALL');
    expect(farmerBOrders.find((o) => o.id === directOrderId)).toBeUndefined();
    expect(farmerBOrders.find((o) => o.id === bulkOrderId)).toBeUndefined();

    // Farmer B has no seller profile (cannot see sellerSession's profile)
    const farmerBSeller = await apiClient.getMyAgriInputSellerProfile(farmerBSession);
    expect(farmerBSeller).toBeNull();

    // Farmer B sees zero complaints filed by Farmer A
    const farmerBComplaints = await apiClient.listAgriInputComplaints(farmerBSession);
    expect(farmerBComplaints.find((c) => c.id === complaintId)).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // TEST 11: Seller Suspension & Licence Expiry Auto-Hides Listings While Preserving Historical Orders
  // -------------------------------------------------------------------------
  it('11. hides listings and blocks new checkout when seller is suspended or licence expires, while preserving historical orders', async () => {
    // Suspend seller via admin
    const suspended = await apiClient.adminReviewAgriInputSeller(
      adminSession,
      sellerProfileId,
      {
        verificationStatus: 'SUSPENDED',
        rejectionOrSuspensionReason: 'Temporary audit hold during complaint review.',
      }
    );
    expect(suspended.verificationStatus).toBe('SUSPENDED');

    // Suspended seller's products MUST NOT appear in farmer discovery
    const discoveredWhileSuspended = await apiClient.discoverAgriInputProducts();
    expect(discoveredWhileSuspended.length).toBe(0);

    // Checkout against suspended seller's product MUST be blocked
    const checkoutBlocked = await request(baseUrl)
      .post('/api/v1/agri-inputs/orders/checkout')
      .set(authHeaders(farmerBSession))
      .send({
        items: [{ productId: vermiProductId, quantityPacks: 2 }],
        deliveryLocationLabel: 'Dindori Farm',
        farmerConfirmedOrder: true,
      });
    expect(checkoutBlocked.status).toBe(422);

    // Existing historical orders MUST remain fully intact and readable!
    const historicalOrders = await apiClient.listAgriInputOrders(farmerASession, 'BUYER');
    expect(historicalOrders.some((o) => o.id === directOrderId)).toBe(true);
    expect(historicalOrders.some((o) => o.id === bulkOrderId)).toBe(true);

    // Restore seller to VERIFIED and explicitly re-approve suspended listings via admin governance
    await apiClient.adminReviewAgriInputSeller(adminSession, sellerProfileId, {
      verificationStatus: 'VERIFIED',
      verificationNotes: 'Audit hold lifted.',
    });
    await apiClient.adminReviewAgriInputProduct(adminSession, bioProductId, {
      targetStatus: 'PUBLISHED',
      reviewNotes: 'Re-published after audit clearance.',
    });
    await apiClient.adminReviewAgriInputProduct(adminSession, vermiProductId, {
      targetStatus: 'PUBLISHED',
      reviewNotes: 'Re-published after audit clearance.',
    });

    // Now expire the seller's FCO licence to verify live licence-expiry gate
    const db = app.get(DatabaseFoundationService);
    await db.withTenantTransaction(sellerSession.tenantId, async (tx) => {
      await tx.query(
        `UPDATE public.agri_input_seller_licences SET valid_until = $2::DATE WHERE id = $1::UUID`,
        [sellerLicenceId, pastIsoDate(1)]
      );
    });

    // Biofertiliser (which requires FERTILISER_LICENCE) MUST be hidden due to expired licence,
    // while Vermicompost (no mandatory licence) remains discoverable!
    const discoveredAfterExpiry = await apiClient.discoverAgriInputProducts();
    expect(discoveredAfterExpiry.find((p) => p.id === bioProductId)).toBeUndefined();
    expect(discoveredAfterExpiry.find((p) => p.id === vermiProductId)).toBeDefined();

    // Restore licence validity for restart persistence check
    await db.withTenantTransaction(sellerSession.tenantId, async (tx) => {
      await tx.query(
        `UPDATE public.agri_input_seller_licences SET valid_until = $2::DATE WHERE id = $1::UUID`,
        [sellerLicenceId, futureIsoDate(365)]
      );
    });
  });

  // -------------------------------------------------------------------------
  // TEST 12: Trilingual UI SSR Check (en / hi / mr) & Restart Persistence
  // -------------------------------------------------------------------------
  it('12. renders trilingual (en/hi/mr) UI cleanly and preserves all GC-15 data across server restart', async () => {
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(AgriInputsMarketplaceSection, {
          session: farmerASession,
          apiClient,
          locale: loc,
          isOnline: true,
          farms: [],
          parcels: [],
          plots: [],
          onBackToHome: () => {},
        })
      );
      expect(html).toContain('agri-inputs-marketplace-section');
      if (loc === 'hi') expect(html).toContain('कृषि आदान बाज़ार');
      if (loc === 'mr') expect(html).toContain('कृषी निविष्ठा बाजारपेठ');
    }

    // Restart application against same durable PGLite directory & blob storage
    await app.close();
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    const categoriesAfterRestart = await apiClient.listAgriInputCategories();
    expect(categoriesAfterRestart.length).toBe(8);

    const productsAfterRestart = await apiClient.discoverAgriInputProducts();
    expect(productsAfterRestart.length).toBe(2);

    const ordersAfterRestart = await apiClient.listAgriInputOrders(farmerASession, 'BUYER');
    expect(ordersAfterRestart.some((o) => o.id === directOrderId)).toBe(true);
    expect(ordersAfterRestart.some((o) => o.id === bulkOrderId)).toBe(true);

    // Verify private document bytes survive restart from durable storage
    const dlAfterRestart = await request(baseUrl)
      .get(`/api/v1/agri-inputs/documents/${sellerDocId}/download`)
      .set(authHeaders(sellerSession));
    expect(dlAfterRestart.status).toBe(200);
  }, 45_000);
});
