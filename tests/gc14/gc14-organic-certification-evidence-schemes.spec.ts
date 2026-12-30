import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER } from '../../src/backend/foundation/database/database-foundation.service';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  enqueuePendingOfflineOrganicInput,
  KrishiSetuApiClient,
  loadPendingOfflineOrganicInputs,
  mapAuthSessionDtoToActiveSession,
  removePendingOfflineOrganicInput,
} from '../../src/frontend/api/krishisetu-api.client';
import { OrganicCertificationSection } from '../../src/frontend/components/OrganicCertificationSection';

function authHeaders(session: {
  sessionToken?: string;
  tenantId: string;
  userId: string;
  locale?: string;
}): Record<string, string> {
  return {
    Authorization: `Bearer ${session.sessionToken ?? ''}`,
    'x-tenant-id': session.tenantId,
    'x-user-id': session.userId,
    'x-locale': session.locale ?? 'en',
  };
}

function futureIsoDate(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
}

function futureIsoTimestamp(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

const VALID_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n',
  'utf8'
);
const VALID_PDF_BYTES_V2 = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Version 2 >>\nendobj\n%%EOF\n',
  'utf8'
);
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

describe('GC-14 — KrishiSetu Organic Certification, Farm Evidence & Government Scheme Connectivity', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001499';
  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let farmerCSession: ActiveFarmerSession;
  let buyerSession: ActiveFarmerSession;
  let buyerProfileId: string;

  // Farmer A existing GC-01..GC-07 entities
  let farmA1Id: string;
  let parcelA1Id: string;
  let plotA1Id: string;
  let cropCycleA1Id: string;
  let produceLotA1Id: string;
  let produceLotA2OtherCropId: string;

  // Farmer B existing farm
  let farmB1Id: string;

  // Persisted GC-14 entities for restart & cross-test verification
  let verifiedOrgId: string;
  let pgsApplicationId: string;
  let npopApplicationId: string;
  let farmerGroupId: string;
  let uploadedDocId: string;
  let uploadedDocV2Id: string;
  let verifiedOrganicListingId: string;
  let historicalOrderId: string;

  let prevModerationEnv: string | undefined;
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

  async function registerBuyerWithOtp(params: {
    phoneE164: string;
    fullName: string;
    businessName: string;
    districtName: string;
  }): Promise<{ session: ActiveFarmerSession; profileId: string }> {
    const otp = await apiClient.requestBuyerOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    const reg = await apiClient.registerOrSignInBuyerWithOtp({
      challengeId: otp.challengeId,
      phoneE164: params.phoneE164,
      otpCode: otp.demoOtpCode!,
      fullName: params.fullName,
      buyerType: 'WHOLESALER',
      businessName: params.businessName,
      stateName: 'Maharashtra',
      districtName: params.districtName,
      talukaOrCity: params.districtName,
      preferredLocale: 'en',
    });
    return {
      session: mapAuthSessionDtoToActiveSession(reg.session),
      profileId: reg.buyerProfile.id,
    };
  }

  beforeAll(async () => {
    prevModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    prevCertAdminEnv = process.env.CERTIFICATION_ADMIN_PHONES;
    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    process.env.CERTIFICATION_ADMIN_PHONES = ADMIN_PHONE;

    tempPersistDir = mkdtempSync(join(tmpdir(), 'ks-gc14-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');

    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    adminSession = await signInFarmerWithOtp(
      ADMIN_PHONE,
      'KrishiSetu Certification Admin'
    );
    farmerASession = await signInFarmerWithOtp(
      '+919820001401',
      'Savita Jadhav'
    );
    farmerBSession = await signInFarmerWithOtp(
      '+919820001402',
      'Prakash Shinde'
    );
    farmerCSession = await signInFarmerWithOtp(
      '+919820001403',
      'Meera Kulkarni'
    );
    const b = await registerBuyerWithOtp({
      phoneE164: '+919820001411',
      fullName: 'Rohan Joshi',
      businessName: 'Sahyadri Organic Foods Pvt Ltd',
      districtName: 'Pune',
    });
    buyerSession = b.session;
    buyerProfileId = b.profileId;

    // Seed Farmer A: Farm 1 -> Parcel 1 -> Plot 1 -> Crop Cycle (Turmeric) -> Activity -> Harvest -> Lot 1
    const farm1 = await apiClient.createFarm(farmerASession, {
      farmName: 'Jadhav Sahyadri Organic Farm',
      stateCode: 'MH',
      districtName: 'Satara',
      talukaName: 'Wai',
      villageName: 'Bavdhan',
      declaredAreaHectares: 3.2,
    });
    farmA1Id = farm1.farmId;

    const parcel1 = await apiClient.createParcel(farmerASession, {
      farmId: farmA1Id,
      parcelName: 'Gat 104 South',
      surveyOrGatNumber: '104/1',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Bavdhan',
      talukaName: 'Wai',
      districtName: 'Satara',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.88, 17.94],
            [73.881, 17.94],
            [73.881, 17.941],
            [73.88, 17.941],
            [73.88, 17.94],
          ],
        ],
      },
    });
    parcelA1Id = parcel1.parcelId;

    const plot1 = await apiClient.createPlot(farmerASession, {
      farmId: farmA1Id,
      parcelId: parcelA1Id,
      plotName: 'Turmeric Terrace A',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON',
      irrigationSource: 'DRIP',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.8801, 17.9401],
            [73.8804, 17.9401],
            [73.8804, 17.9409],
            [73.8801, 17.9409],
            [73.8801, 17.9401],
          ],
        ],
      },
    });
    plotA1Id = plot1.plotId;

    const cycle1 = await apiClient.createCropCycle(farmerASession, {
      farmId: farmA1Id,
      plotId: plotA1Id,
      cropName: 'Turmeric',
      varietyOrSeedName: 'Salem Organic',
      cropCategory: 'CASH_CROPS_SPICES',
      sowingDate: '2026-06-15',
      expectedHarvestDate: '2027-02-15',
      season: 'KHARIF',
    });
    cropCycleA1Id = cycle1.cropCycleId;

    await apiClient.recordActivity(farmerASession, {
      farmId: farmA1Id,
      plotId: plotA1Id,
      cropCycleId: cropCycleA1Id,
      activityType: 'ORGANIC_MANURE_APPLICATION',
      activityDate: '2026-07-10',
      productOrMaterialName: 'Desi Cow Vermicompost',
      quantity: 450,
      unit: 'KG',
      descriptionNotes:
        'Applied cow dung compost and Jeevamrut across Turmeric Terrace A',
    });

    const harvest1 = await apiClient.createHarvest(farmerASession, {
      farmId: farmA1Id,
      plotId: plotA1Id,
      cropCycleId: cropCycleA1Id,
      harvestDate: '2026-10-05',
      quantity: 600,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Sun-dried Salem organic turmeric rhizomes',
    });

    const lot1 = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest1.harvestId,
      quantity: 500,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageLocationName: 'Bavdhan Clean Dry Shed',
      qualityNotes: 'Single-origin turmeric lot for organic verification',
    });
    produceLotA1Id = lot1.lotId;

    // Second plot & crop cycle (Red Onion) on same farm to verify crop scope mismatch guard
    const plot2 = await apiClient.createPlot(farmerASession, {
      farmId: farmA1Id,
      parcelId: parcelA1Id,
      plotName: 'Onion Terrace B',
      declaredAreaHectares: 0.25,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON',
      irrigationSource: 'DRIP',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.8805, 17.9401],
            [73.8808, 17.9401],
            [73.8808, 17.9409],
            [73.8805, 17.9409],
            [73.8805, 17.9401],
          ],
        ],
      },
    });
    const cycle2 = await apiClient.createCropCycle(farmerASession, {
      farmId: farmA1Id,
      plotId: plot2.plotId,
      cropName: 'Red Onion',
      varietyOrSeedName: 'N-53',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      sowingDate: '2026-08-01',
      expectedHarvestDate: '2026-12-01',
      season: 'KHARIF',
    });
    const harvest2 = await apiClient.createHarvest(farmerASession, {
      farmId: farmA1Id,
      plotId: plot2.plotId,
      cropCycleId: cycle2.cropCycleId,
      harvestDate: '2026-10-10',
      quantity: 300,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Cured kharif red onions',
    });
    const lot2 = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest2.harvestId,
      quantity: 250,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageLocationName: 'Bavdhan Onion Chawl',
    });
    produceLotA2OtherCropId = lot2.lotId;

    // Seed Farmer B farm
    const farmB = await apiClient.createFarm(farmerBSession, {
      farmName: 'Shinde Western Ghats Farm',
      stateCode: 'MH',
      districtName: 'Kolhapur',
      talukaName: 'Panhala',
      villageName: 'Kodoli',
      declaredAreaHectares: 2.0,
    });
    farmB1Id = farmB.farmId;
  }, 60_000);

  afterAll(async () => {
    try {
      await app?.close();
    } catch {
      // ignore close errors
    }
    if (prevModerationEnv === undefined) {
      delete process.env.MARKETPLACE_MODERATION_REQUIRED;
    } else {
      process.env.MARKETPLACE_MODERATION_REQUIRED = prevModerationEnv;
    }
    if (prevCertAdminEnv === undefined) {
      delete process.env.CERTIFICATION_ADMIN_PHONES;
    } else {
      process.env.CERTIFICATION_ADMIN_PHONES = prevCertAdminEnv;
    }
    if (tempPersistDir) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
  });

  it('registers all 14 GC-14 relational tables in snapshot export order', () => {
    const gc14Tables = [
      'certification_organisations',
      'farmer_group_profiles',
      'farmer_group_memberships',
      'organic_certification_profiles',
      'certification_applications',
      'certification_application_status_history',
      'certification_farm_coverage',
      'certification_documents',
      'organic_input_applications',
      'certification_organisation_enquiries',
      'certification_inspections',
      'certification_corrective_actions',
      'government_scheme_catalog',
      'farmer_scheme_applications',
    ];
    for (const table of gc14Tables) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(table);
    }
  });

  it('serves pathway guidance, verified official portals, official schemes, and explicit non-authority disclaimer', async () => {
    const dashboard = await apiClient.getOrganicCertificationDashboard(
      farmerASession
    );
    expect(dashboard.platformDisclaimer).toMatch(
      /not an official certification authority|does not issue/i
    );
    expect(dashboard.pathwayGuides.length).toBeGreaterThanOrEqual(2);
    expect(dashboard.pathwayGuides.map((p) => p.scheme)).toEqual(
      expect.arrayContaining(['PGS_INDIA', 'NPOP'])
    );
    expect(dashboard.isCertificationAdmin).toBe(false);

    const orgs = await apiClient.listCertificationOrganisations(farmerASession);
    expect(orgs.length).toBeGreaterThanOrEqual(4);
    expect(orgs.every((o) => o.verificationStatus === 'VERIFIED')).toBe(true);
    expect(
      orgs.some((o) => o.organisationCode === 'ORG-NCONF-PGS-INDIA')
    ).toBe(true);
    expect(orgs.some((o) => o.organisationCode === 'ORG-APEDA-NPOP')).toBe(
      true
    );

    const schemes = await apiClient.listGovernmentSchemes(farmerASession, {
      state: 'Maharashtra',
    });
    expect(schemes.length).toBeGreaterThanOrEqual(3);
    expect(schemes.some((s) => s.schemeCode === 'SCHEME-PKVY')).toBe(true);
    expect(schemes.some((s) => s.schemeCode === 'SCHEME-MH-PDJSM')).toBe(true);
    expect(
      schemes.every((s) => s.officialPortalUrl.startsWith('https://'))
    ).toBe(true);
  });

  it('enforces admin-only agency creation & verification, rejects non-admin 403, and logs farmer enquiry', async () => {
    // Non-admin farmer cannot upsert certification organisations
    const forbiddenRes = await request(baseUrl)
      .post('/api/v1/organic-certification/admin/organisations')
      .set(authHeaders(farmerASession))
      .send({
        organisationCode: 'UNAUTH_ORG',
        organisationName: 'Unauthorised Org',
        organisationType: 'PGS_REGIONAL_COUNCIL',
        supportedSchemes: ['PGS_INDIA'],
        accreditationStatusNote: 'Unverified test entry',
        sourceAttribution: 'Test',
      });
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.errorCode).toBe('ERR_CERTIFICATION_ADMIN_REQUIRED');

    // Admin adds a verified Maharashtra Regional Council
    const createdOrg = await apiClient.adminUpsertCertificationOrganisation(
      adminSession,
      {
        organisationCode: 'MH_RC_SAHYADRI_TEST',
        organisationName: 'Sahyadri PGS Regional Council (Admin Verified)',
        organisationType: 'PGS_REGIONAL_COUNCIL',
        supportedSchemes: ['PGS_INDIA'],
        accreditationReference: 'RC-MH-VERIFIED-2026',
        accreditationStatusNote:
          'Authorised Regional Council under NCONF PGS-India.',
        statesServed: ['Maharashtra'],
        districtsServed: ['Satara', 'Pune', 'Kolhapur'],
        officialWebsiteUrl: 'https://pgsindia-ncof.gov.in/',
        verificationStatus: 'VERIFIED',
        sourceAttribution: 'NCONF Official PGS-India Regional Council Directory',
        verificationNotes: 'Verified by certification admin against NCONF portal.',
      }
    );
    verifiedOrgId = createdOrg.id;
    expect(createdOrg.verificationStatus).toBe('VERIFIED');

    // Farmer discovers the verified Maharashtra Regional Council by filter
    const mhOrgs = await apiClient.listCertificationOrganisations(
      farmerASession,
      {
        scheme: 'PGS_INDIA',
        state: 'Maharashtra',
        district: 'Satara',
        organisationType: 'PGS_REGIONAL_COUNCIL',
      }
    );
    expect(mhOrgs.some((o) => o.id === verifiedOrgId)).toBe(true);

    // Farmer logs an enquiry to the agency
    const enquiry = await apiClient.createCertificationOrganisationEnquiry(
      farmerASession,
      {
        organisationId: verifiedOrgId,
        farmId: farmA1Id,
        preferredScheme: 'PGS_INDIA',
        enquiryMessage:
          'Requesting guidance on forming a 6-farmer PGS local group in Wai taluka.',
      }
    );
    expect(enquiry.organisationId).toBe(verifiedOrgId);
    expect(enquiry.enquiryStatus).toBe('SUBMITTED');
  });

  it('supports Farmer Group / PGS / FPO coordination with strict member privacy and approval workflow', async () => {
    const group = await apiClient.createFarmerGroup(farmerASession, {
      groupName: 'Wai Sahyadri PGS Organic Group',
      groupType: 'PGS_LOCAL_GROUP',
      stateName: 'Maharashtra',
      districtName: 'Satara',
      talukaName: 'Wai',
      villageName: 'Bavdhan',
      supportedSchemes: ['PGS_INDIA'],
      cropsFocus: ['Turmeric', 'Ginger'],
      targetMemberCount: 6,
      description: 'Local 5+ farmer peer-review organic group.',
    });
    farmerGroupId = group.id;
    expect(group.externalRegistrationStatus).toBe('NOT_EXTERNALLY_VERIFIED');
    expect(group.approvedMemberCount).toBe(1);

    // Farmer B requests to join Farmer A's group
    const reqMembership = await apiClient.requestFarmerGroupMembership(
      farmerBSession,
      farmerGroupId,
      {
        linkedFarmIds: [farmB1Id],
        requestNote:
          'Practicing zero-chemical turmeric cultivation in Kolhapur.',
      }
    );
    expect(reqMembership.membershipStatus).toBe('REQUESTED');

    // Non-member Farmer C CANNOT read private member roster of Farmer A's group
    const outsiderRes = await request(baseUrl)
      .get(`/api/v1/organic-certification/groups/${farmerGroupId}/members`)
      .set(authHeaders(farmerCSession));
    expect(outsiderRes.status).toBe(403);
    expect(outsiderRes.body.errorCode).toBe('ERR_GROUP_MEMBERSHIP_REQUIRED');

    // Farmer A (coordinator) approves Farmer B
    const approved = await apiClient.decideFarmerGroupMembership(
      farmerASession,
      farmerGroupId,
      reqMembership.id,
      {
        decision: 'APPROVED',
        decisionNote: 'Welcome to the Wai PGS Local Group.',
      }
    );
    expect(approved.membershipStatus).toBe('APPROVED');

    // Coordinator Farmer A sees full group roster (2 members)
    const leaderRoster = await apiClient.listFarmerGroupMembers(
      farmerASession,
      farmerGroupId
    );
    expect(leaderRoster.length).toBe(2);

    // Approved member Farmer B can ONLY see their own membership row (strict member-to-member privacy!)
    const memberRoster = await apiClient.listFarmerGroupMembers(
      farmerBSession,
      farmerGroupId
    );
    expect(memberRoster.length).toBe(1);
    expect(memberRoster[0].memberTenantId).toBe(farmerBSession.tenantId);
  });

  it('records conversion history, organic inputs (with voice confirmation guard & idempotency), and builds farm evidence register reusing GC-01..GC-06 records', async () => {
    // Upsert organic profile for Farm A1
    const profile = await apiClient.upsertOrganicCertificationProfile(
      farmerASession,
      {
        farmId: farmA1Id,
        selectedPathway: 'PGS_INDIA',
        applicationMode: 'GROUP_FPO',
        conversionStartDate: '2024-06-01',
        conversionPeriodMonths: 36,
        previousLandUseDeclaration: 'Single-crop rainfed pulses before 2024.',
        previousChemicalInputUsage: 'Single foliar urea spray in March 2024.',
        historicalFarmingPractices:
          'Zero synthetic inputs since June 2024; cow dung compost and Jeevamrut.',
        waterSourceAndBufferNotes:
          'Dedicated borewell + 3-metre neem & gliricidia live fence along west boundary.',
        organicPracticesDeclared: true,
      }
    );
    expect(profile.selectedPathway).toBe('PGS_INDIA');
    expect(profile.organicPracticesDeclared).toBe(true);

    // Voice-assisted organic input WITHOUT confirmation must be rejected (422)
    const unconfirmedVoice = await request(baseUrl)
      .post('/api/v1/organic-certification/inputs')
      .set(authHeaders(farmerASession))
      .send({
        farmId: farmA1Id,
        plotId: plotA1Id,
        cropCycleId: cropCycleA1Id,
        applicationDate: '2026-08-12',
        inputCategory: 'BIOFERTILISER',
        productName: 'Desi Cow Jeevamrut',
        quantity: 200,
        unit: 'LITRE',
        applicationMethod: 'Drip Fertigation',
        voiceAssistedEntry: true,
        voiceConfirmedByFarmer: false,
      });
    expect(unconfirmedVoice.status).toBe(422);
    expect(unconfirmedVoice.body.errorCode).toBe(
      'ERR_VOICE_REVIEW_CONFIRMATION_REQUIRED'
    );

    // Confirmed organic input with idempotency key succeeds and deduplicates cleanly
    const clientInputId = 'gc14-offline-input-001';
    const createdInput = await apiClient.createOrganicInput(farmerASession, {
      farmId: farmA1Id,
      landParcelId: parcelA1Id,
      plotId: plotA1Id,
      cropCycleId: cropCycleA1Id,
      applicationDate: '2026-08-12',
      inputCategory: 'BIOFERTILISER',
      productName: 'Desi Cow Jeevamrut',
      quantity: 200,
      unit: 'LITRE',
      applicationMethod: 'Drip Fertigation',
      voiceAssistedEntry: true,
      voiceConfirmedByFarmer: true,
      clientInputId,
    });
    const duplicateInput = await apiClient.createOrganicInput(farmerASession, {
      farmId: farmA1Id,
      landParcelId: parcelA1Id,
      plotId: plotA1Id,
      cropCycleId: cropCycleA1Id,
      applicationDate: '2026-08-12',
      inputCategory: 'BIOFERTILISER',
      productName: 'Desi Cow Jeevamrut',
      quantity: 200,
      unit: 'LITRE',
      applicationMethod: 'Drip Fertigation',
      voiceAssistedEntry: true,
      voiceConfirmedByFarmer: true,
      clientInputId,
    });
    expect(duplicateInput.id).toBe(createdInput.id);

    // Farm Evidence Register aggregates existing GC-01..GC-06 records without duplicating them
    const register = await apiClient.getFarmEvidenceRegister(
      farmerASession,
      farmA1Id
    );
    expect(register.farms.length).toBe(1);
    const farmSummary = register.farms[0];
    expect(farmSummary.farmId).toBe(farmA1Id);
    expect(farmSummary.parcelCount).toBeGreaterThanOrEqual(1);
    expect(farmSummary.plotCount).toBeGreaterThanOrEqual(1);
    expect(farmSummary.activeCropCycleCount).toBeGreaterThanOrEqual(2);
    expect(farmSummary.activityLogCount).toBeGreaterThanOrEqual(1);
    expect(farmSummary.harvestRecordCount).toBeGreaterThanOrEqual(2);
    expect(farmSummary.produceLotCount).toBeGreaterThanOrEqual(2);
    expect(farmSummary.organicInputCount).toBeGreaterThanOrEqual(1);
    expect(farmSummary.profile).not.toBeNull();
  });

  it('enforces 15-state certification lifecycle, blocks farmer self-certification (403) & unconfirmed external submission (422), and allows admin authority verification', async () => {
    // 1. Create PGS application linked to existing Farm A1, Parcel A1, Plot A1, and Turmeric
    const appCreated = await apiClient.createCertificationApplication(
      farmerASession,
      {
        certificationScheme: 'PGS_INDIA',
        applicationMode: 'GROUP_FPO',
        organisationId: verifiedOrgId,
        farmerGroupId,
        statusNotes: 'Initial 2026-27 PGS-India group application draft.',
        farmCoverage: [
          {
            farmId: farmA1Id,
            landParcelId: parcelA1Id,
            plotId: plotA1Id,
            cropCycleId: cropCycleA1Id,
            coveredCropName: 'Turmeric',
            coveredAreaHectares: 0.28,
            conversionStage: 'YEAR_2_CONVERSION',
          },
        ],
      }
    );
    pgsApplicationId = appCreated.id;
    expect(appCreated.applicationStatus).toBe('APPLICATION_DRAFT');
    expect(appCreated.farmCoverage.length).toBe(1);

    // 2. Farmer MUST NOT be able to self-certify (403 ERR_CERTIFICATION_AUTHORITY_REQUIRED)
    const selfCertRes = await request(baseUrl)
      .patch(
        `/api/v1/organic-certification/applications/${pgsApplicationId}/status`
      )
      .set(authHeaders(farmerASession))
      .send({
        targetStatus: 'CERTIFIED',
        certificateNumber: 'FAKE-SELF-CERT-001',
      });
    expect(selfCertRes.status).toBe(403);
    expect(selfCertRes.body.errorCode).toBe(
      'ERR_CERTIFICATION_AUTHORITY_REQUIRED'
    );

    // 3. Invalid lifecycle jump (APPLICATION_DRAFT -> INSPECTION_COMPLETED directly) must fail (422)
    const invalidJumpRes = await request(baseUrl)
      .patch(
        `/api/v1/organic-certification/applications/${pgsApplicationId}/status`
      )
      .set(authHeaders(farmerASession))
      .send({
        targetStatus: 'INSPECTION_COMPLETED',
      });
    expect(invalidJumpRes.status).toBe(422);
    expect(invalidJumpRes.body.errorCode).toBe(
      'ERR_INVALID_CERTIFICATION_TRANSITION'
    );

    // 4. Attempting APPLICATION_SUBMITTED without externalSubmissionConfirmed must fail (422)
    const missingConfirmRes = await request(baseUrl)
      .patch(
        `/api/v1/organic-certification/applications/${pgsApplicationId}/status`
      )
      .set(authHeaders(farmerASession))
      .send({
        targetStatus: 'APPLICATION_SUBMITTED',
      });
    expect(missingConfirmRes.status).toBe(422);
    expect(missingConfirmRes.body.errorCode).toBe(
      'ERR_EXTERNAL_SUBMISSION_NOT_CONFIRMED'
    );

    // 5. Confirm actual external submission on official PGS-India portal
    const submitted = await apiClient.transitionCertificationApplicationStatus(
      farmerASession,
      pgsApplicationId,
      {
        targetStatus: 'APPLICATION_SUBMITTED',
        externalSubmissionConfirmed: true,
        externalSubmissionReference: 'PGS-MH-SAT-2026-8842',
        externalPortalName: 'NCONF PGS-India Portal (pgsindia-ncof.gov.in)',
      }
    );
    expect(submitted.applicationStatus).toBe('APPLICATION_SUBMITTED');
    expect(submitted.externalSubmissionReference).toBe('PGS-MH-SAT-2026-8842');

    // 6. Advance through agency review & inspection
    await apiClient.transitionCertificationApplicationStatus(
      farmerASession,
      pgsApplicationId,
      { targetStatus: 'UNDER_REVIEW' }
    );
    await apiClient.transitionCertificationApplicationStatus(
      farmerASession,
      pgsApplicationId,
      { targetStatus: 'INSPECTION_PENDING' }
    );
    await apiClient.transitionCertificationApplicationStatus(
      farmerASession,
      pgsApplicationId,
      { targetStatus: 'INSPECTION_COMPLETED' }
    );

    // 7. Record inspection & corrective action lifecycle
    const inspection = await apiClient.createCertificationInspection(
      farmerASession,
      {
        certificationApplicationId: pgsApplicationId,
        farmerGroupId,
        inspectionType: 'PGS_PEER_INSPECTION',
        scheduledDate: '2026-10-01',
        inspectorName: 'Peer Review Team (Wai PGS Group)',
        inspectorOrganisation:
          'Sahyadri PGS Regional Council (Admin Verified)',
        findingsSummary:
          'All organic logs verified; update compost pit signage.',
        nonConformitiesCount: 1,
      }
    );
    expect(inspection.inspectionType).toBe('PGS_PEER_INSPECTION');

    const ca = await apiClient.createCertificationCorrectiveAction(
      farmerASession,
      {
        certificationApplicationId: pgsApplicationId,
        inspectionId: inspection.id,
        actionTitle: 'Install compost pit date signboard',
        nonConformityDetails:
          'Mark compost batch date clearly near Terrace A.',
        dueDate: futureIsoDate(15),
      }
    );
    expect(ca.actionStatus).toBe('OPEN');

    // Farmer submits corrective action evidence
    const caSubmitted = await apiClient.updateCertificationCorrectiveAction(
      farmerASession,
      ca.id,
      {
        actionStatus: 'EVIDENCE_SUBMITTED',
        farmerResponse: 'Installed metal signboard and photographed.',
      }
    );
    expect(caSubmitted.actionStatus).toBe('EVIDENCE_SUBMITTED');

    // Admin verifies corrective action closure
    const caClosed = await apiClient.updateCertificationCorrectiveAction(
      adminSession,
      ca.id,
      {
        actionStatus: 'VERIFIED_CLOSED',
        verificationNotes: 'Photo evidence checked.',
      }
    );
    expect(caClosed.actionStatus).toBe('VERIFIED_CLOSED');

    // 8. Also create a second NPOP application in APPLICATION_DRAFT for unverified rejection tests
    const npopDraft = await apiClient.createCertificationApplication(
      farmerASession,
      {
        certificationScheme: 'NPOP',
        applicationMode: 'INDIVIDUAL',
        farmCoverage: [
          {
            farmId: farmA1Id,
            landParcelId: parcelA1Id,
            coveredCropName: 'Turmeric',
            coveredAreaHectares: 0.28,
          },
        ],
      }
    );
    npopApplicationId = npopDraft.id;
    expect(npopDraft.applicationStatus).toBe('APPLICATION_DRAFT');
  });

  it('secures private certification document vault with consent guard, SHA-256 versioning, authenticated download, and cross-tenant 404 isolation', async () => {
    // 1. Identity document WITHOUT explicit consent must be rejected (422)
    const noConsentRes = await request(baseUrl)
      .post('/api/v1/organic-certification/documents')
      .set(authHeaders(farmerASession))
      .send({
        certificationApplicationId: pgsApplicationId,
        farmId: farmA1Id,
        documentCategory: 'FARMER_IDENTITY_CONSENTED',
        documentTitle: 'Optional Voter ID',
        fileName: 'id.pdf',
        mimeType: 'application/pdf',
        base64Content: VALID_PDF_BYTES.toString('base64'),
        isSensitiveIdentity: true,
        consentGranted: false,
      });
    expect(noConsentRes.status).toBe(422);
    expect(noConsentRes.body.errorCode).toBe('ERR_IDENTITY_CONSENT_REQUIRED');

    // 2. Upload land ownership / 7/12 proof (version 1)
    const docV1 = await apiClient.uploadCertificationDocument(farmerASession, {
      certificationApplicationId: pgsApplicationId,
      farmId: farmA1Id,
      documentCategory: 'LAND_RECORD',
      documentTitle: 'Gat 104 7/12 Extract',
      fileName: 'gat104-712.pdf',
      mimeType: 'application/pdf',
      base64Content: VALID_PDF_BYTES.toString('base64'),
      consentGranted: true,
    });
    uploadedDocId = docV1.id;
    expect(docV1.versionNumber).toBe(1);
    expect(docV1.sha256Checksum).toBe(
      createHash('sha256').update(VALID_PDF_BYTES).digest('hex')
    );

    // 3. Upload version 2 replacing version 1 (audit-safe versioning)
    const docV2 = await apiClient.uploadCertificationDocument(farmerASession, {
      certificationApplicationId: pgsApplicationId,
      farmId: farmA1Id,
      documentCategory: 'LAND_RECORD',
      documentTitle: 'Gat 104 Updated 7/12 Extract',
      fileName: 'gat104-712-v2.pdf',
      mimeType: 'application/pdf',
      base64Content: VALID_PDF_BYTES_V2.toString('base64'),
      previousDocumentId: uploadedDocId,
      consentGranted: true,
    });
    uploadedDocV2Id = docV2.id;
    expect(docV2.versionNumber).toBe(2);
    expect(docV2.previousDocumentId).toBe(uploadedDocId);

    // 4. Upload external certificate copy (JPEG)
    const certPhoto = await apiClient.uploadCertificationDocument(
      farmerASession,
      {
        certificationApplicationId: pgsApplicationId,
        farmId: farmA1Id,
        documentCategory: 'ORGANIC_CERTIFICATE',
        documentTitle: 'PGS-India Green Certificate Copy',
        fileName: 'pgs-certificate.jpg',
        mimeType: 'image/jpeg',
        base64Content: VALID_JPEG_BYTES.toString('base64'),
        consentGranted: true,
      }
    );
    expect(certPhoto.mimeType).toBe('image/jpeg');

    // 5. Authenticated owner download succeeds and matches exact bytes
    const ownerDl = await request(baseUrl)
      .get(`/api/v1/organic-certification/documents/${uploadedDocV2Id}/download`)
      .set(authHeaders(farmerASession));
    expect(ownerDl.status).toBe(200);
    expect(ownerDl.headers['cache-control']).toMatch(/private,\s*no-store/i);
    expect(Buffer.from(ownerDl.body)).toEqual(VALID_PDF_BYTES_V2);

    // 6. Unauthenticated request is rejected (401)
    const unauthDl = await request(baseUrl).get(
      `/api/v1/organic-certification/documents/${uploadedDocV2Id}/download`
    );
    expect(unauthDl.status).toBe(401);

    // 7. Cross-tenant Farmer B CANNOT access Farmer A's private document (404)
    const crossTenantDl = await request(baseUrl)
      .get(`/api/v1/organic-certification/documents/${uploadedDocV2Id}/download`)
      .set(authHeaders(farmerBSession));
    expect(crossTenantDl.status).toBe(404);
  });

  it('generates downloadable Farmer Evidence Report (JSON & printable HTML) with mandatory non-certificate disclaimer', async () => {
    const jsonReport = await apiClient.getCertificationPreparationReport(
      farmerASession,
      pgsApplicationId
    );
    expect(jsonReport.officialDisclaimerBanner).toBe(
      'KrishiSetu Farmer Evidence Report — Not an Official Organic Certificate.'
    );
    expect(jsonReport.application.id).toBe(pgsApplicationId);
    expect(jsonReport.evidenceSummary.farms.length).toBeGreaterThanOrEqual(1);
    expect(
      jsonReport.evidenceSummary.organicInputs.length
    ).toBeGreaterThanOrEqual(1);
    expect(jsonReport.evidenceSummary.documents.length).toBeGreaterThanOrEqual(
      2
    );
    expect(jsonReport.inspections.length).toBeGreaterThanOrEqual(1);

    const htmlReport = await apiClient.downloadCertificationPreparationReportHtml(
      farmerASession,
      pgsApplicationId
    );
    expect(htmlReport).toContain(
      'KrishiSetu Farmer Evidence Report — Not an Official Organic Certificate.'
    );
    expect(htmlReport).toContain('PGS-MH-SAT-2026-8842');
    expect(htmlReport).toContain('Desi Cow Jeevamrut');
  });

  it('enforces verified organic claims on marketplace listings, rejects unverified/wrong-crop claims, displays verified status to buyers, and auto-downgrades open listings on suspension while preserving historical orders', async () => {
    // 1. Attempting PGS_CERTIFIED before admin verifies the certificate MUST FAIL (422)
    const unverifiedClaimRes = await request(baseUrl)
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: produceLotA1Id,
        displayTitle: 'Unverified Turmeric Organic Claim',
        availableQuantity: 100,
        unit: 'KG',
        expectedPriceInr: 180,
        priceUnit: 'PER_KG',
        pricingMode: 'NEGOTIABLE',
        qualityGrade: 'GRADE_A',
        availableFromDate: '2026-10-15',
        pickupLocationLabel: 'Bavdhan, Wai, Satara',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        organicClaimLabel: 'PGS_CERTIFIED',
        certificationApplicationId: pgsApplicationId,
      });
    expect(unverifiedClaimRes.status).toBe(422);
    expect(unverifiedClaimRes.body.errorCode).toBe(
      'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM'
    );

    // 2. Admin approves & certifies the external PGS-India certificate with valid authority & future expiry
    await apiClient.transitionCertificationApplicationStatus(
      adminSession,
      pgsApplicationId,
      {
        targetStatus: 'APPROVED',
        reasonNote: 'Inspection and corrective actions verified.',
      }
    );
    const certified = await apiClient.transitionCertificationApplicationStatus(
      adminSession,
      pgsApplicationId,
      {
        targetStatus: 'CERTIFIED',
        certificateNumber: 'PGS-IND-MH-2026-77104',
        issuingAuthorityName: 'NCONF PGS-India / Sahyadri Regional Council',
        certificateScopeCrops: ['Turmeric'],
        certificateIssuedAt: '2026-10-05',
        certificateValidFrom: '2026-10-05',
        certificateValidUntil: futureIsoDate(45), // within 60-day renewal window to test reminder too!
        certificateVerificationNotes:
          'Verified against official PGS-India portal certificate.',
      }
    );
    expect(certified.applicationStatus).toBe('CERTIFIED');
    expect(certified.certificateNumber).toBe('PGS-IND-MH-2026-77104');
    expect(certified.certificateVerifiedByRole).toBe('CERTIFICATION_ADMIN');

    // 3. Attempting to link the Turmeric certificate to a Red Onion produce lot MUST FAIL (422 scope mismatch)
    const wrongCropRes = await request(baseUrl)
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: produceLotA2OtherCropId,
        displayTitle: 'Wrong Crop Onion Claiming Turmeric Cert',
        availableQuantity: 100,
        unit: 'KG',
        expectedPriceInr: 60,
        priceUnit: 'PER_KG',
        pricingMode: 'FIXED',
        qualityGrade: 'GRADE_A',
        availableFromDate: '2026-10-15',
        pickupLocationLabel: 'Bavdhan, Wai, Satara',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        organicClaimLabel: 'PGS_CERTIFIED',
        certificationApplicationId: pgsApplicationId,
      });
    expect(wrongCropRes.status).toBe(422);
    expect(wrongCropRes.body.errorCode).toBe(
      'ERR_CERTIFICATION_SCOPE_MISMATCH'
    );

    // 4. Attempting NPOP_CERTIFIED with a PGS_INDIA certificate MUST FAIL (422 scheme mismatch)
    const wrongSchemeRes = await request(baseUrl)
      .post('/api/v1/marketplace/listings')
      .set(authHeaders(farmerASession))
      .send({
        produceLotId: produceLotA1Id,
        displayTitle: 'Turmeric Wrong Scheme Claim',
        availableQuantity: 100,
        unit: 'KG',
        expectedPriceInr: 185,
        priceUnit: 'PER_KG',
        pricingMode: 'FIXED',
        qualityGrade: 'GRADE_A',
        availableFromDate: '2026-10-15',
        pickupLocationLabel: 'Bavdhan, Wai, Satara',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        organicClaimLabel: 'NPOP_CERTIFIED',
        certificationApplicationId: pgsApplicationId,
      });
    expect(wrongSchemeRes.status).toBe(422);
    expect(wrongSchemeRes.body.errorCode).toBe(
      'ERR_UNVERIFIED_ORGANIC_CERTIFICATION_CLAIM'
    );

    // 5. Creating a Turmeric listing with matching verified PGS_CERTIFIED succeeds!
    const validListing = await apiClient.createMarketplaceListing(
      farmerASession,
      {
        produceLotId: produceLotA1Id,
        displayTitle: 'Verified PGS Organic Salem Turmeric',
        availableQuantity: 200,
        unit: 'KG',
        expectedPriceInr: 195,
        priceUnit: 'PER_KG',
        pricingMode: 'FIXED',
        qualityGrade: 'GRADE_A',
        availableFromDate: '2026-10-15',
        pickupLocationLabel: 'Bavdhan, Wai, Satara',
        deliveryOption: 'FARM_GATE_PICKUP',
        contactPreference: 'PLATFORM_INQUIRY_ONLY',
        organicClaimLabel: 'PGS_CERTIFIED',
        certificationApplicationId: pgsApplicationId,
        numericConfirmationChecked: true,
        submitForReview: true,
      }
    );
    verifiedOrganicListingId = validListing.id;
    expect(validListing.organicClaimLabel).toBe('PGS_CERTIFIED');
    expect(validListing.verifiedCertificateNumber).toBe('PGS-IND-MH-2026-77104');
    expect(validListing.verifiedCertificationAuthority).toContain(
      'NCONF PGS-India'
    );

    // 6. Buyer discovery & listing detail show verified PGS_CERTIFIED metadata
    const discovery = await apiClient.searchBuyerDiscoveryListings(
      buyerSession,
      {
        cropName: 'Turmeric',
      }
    );
    const matchedCard = discovery.items.find(
      (c) => c.id === verifiedOrganicListingId
    );
    expect(matchedCard).toBeDefined();
    expect(matchedCard?.organicClaimLabel).toBe('PGS_CERTIFIED');
    expect(matchedCard?.verifiedCertificateNumber).toBe('PGS-IND-MH-2026-77104');

    const buyerDetail = await apiClient.getBuyerListingDetail(
      buyerSession,
      verifiedOrganicListingId
    );
    expect(buyerDetail.organicClaimLabel).toBe('PGS_CERTIFIED');
    expect(buyerDetail.verifiedCertificationAuthority).toContain(
      'NCONF PGS-India'
    );

    // 7. Create a confirmed historical order on this verified listing before suspension
    const rfq = await apiClient.createRfq(buyerSession, {
      buyerProfileId,
      listingId: verifiedOrganicListingId,
      requiredQuantity: 50,
      unit: 'KG',
      targetPriceInr: 195,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      deliveryLocationLabel: 'Pune Organic Hub',
      buyerMessage: 'Ordering verified PGS organic turmeric',
    });
    const qtn = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq.id,
      offeredQuantity: 50,
      unit: 'KG',
      unitPriceInr: 195,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      validUntilIso: futureIsoTimestamp(5),
      farmerRemarks: 'Verified PGS turmeric lot ready',
    });
    const order = await apiClient.acceptQuotationAndCreateOrder(
      buyerSession,
      qtn.id,
      {}
    );
    const confirmedOrder = await apiClient.confirmOrder(
      farmerASession,
      order.id,
      {
        notes: 'Historical confirmed order prior to suspension test',
      }
    );
    historicalOrderId = confirmedOrder.id;
    expect(confirmedOrder.orderStatus).toBe('CONFIRMED');

    // 8. Trigger on-demand reminder check (certificate expires in 45 days <= 60 days)
    const reminderRun = await apiClient.evaluateCertificationReminders(
      farmerASession
    );
    expect(reminderRun.notificationsGenerated).toBeGreaterThanOrEqual(1);

    // 9. Admin suspends the certificate -> open marketplace listing MUST auto-downgrade while historical order stays intact!
    const suspended = await apiClient.transitionCertificationApplicationStatus(
      adminSession,
      pgsApplicationId,
      {
        targetStatus: 'SUSPENDED',
        suspensionOrRevocationReason:
          'Temporary suspension pending annual residue test renewal.',
      }
    );
    expect(suspended.applicationStatus).toBe('SUSPENDED');

    const buyerDetailAfterSuspend = await apiClient.getBuyerListingDetail(
      buyerSession,
      verifiedOrganicListingId
    );
    expect(buyerDetailAfterSuspend.organicClaimLabel).toBe(
      'ORGANIC_PRACTICES_DECLARED'
    );
    expect(buyerDetailAfterSuspend.verifiedCertificateNumber).toBeNull();

    // Historical confirmed order remains completely untouched and readable
    const historicalOrderCheck = await apiClient.getOrderDetail(
      buyerSession,
      historicalOrderId
    );
    expect(historicalOrderCheck.id).toBe(historicalOrderId);
    expect(historicalOrderCheck.orderStatus).toBe('CONFIRMED');
  });

  it('tracks farmer government scheme discovery and status without promising subsidy approval', async () => {
    const schemes = await apiClient.listGovernmentSchemes(farmerASession, {
      state: 'Maharashtra',
    });
    const pkvy = schemes.find((s) => s.schemeCode === 'SCHEME-PKVY')!;
    expect(pkvy).toBeDefined();

    await apiClient.trackGovernmentScheme(farmerASession, {
      schemeId: pkvy.id,
      farmId: farmA1Id,
      status: 'EXTERNAL_APPLIED',
      externalApplicationReference: 'PKVY-MH-2026-4410',
      assistanceRequestNotes:
        'Submitted cluster form via Taluka Krishi Adhikari office.',
    });

    const refreshedSchemes = await apiClient.listGovernmentSchemes(
      farmerASession,
      {
        state: 'Maharashtra',
      }
    );
    const updatedPkvy = refreshedSchemes.find(
      (s) => s.schemeCode === 'SCHEME-PKVY'
    );
    expect(updatedPkvy?.farmerStatus).toBe('EXTERNAL_APPLIED');
    expect(updatedPkvy?.externalApplicationReference).toBe('PKVY-MH-2026-4410');
  });

  it('preserves all GC-14 certification records and durable private document vault blobs across full server restart', async () => {
    await app.close();
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    // Verify application, documents, organic inputs, scheme tracking, and binary blob survived restart
    const dashAfterRestart = await apiClient.getOrganicCertificationDashboard(
      farmerASession
    );
    expect(
      dashAfterRestart.applications.some((a) => a.id === pgsApplicationId)
    ).toBe(true);
    expect(
      dashAfterRestart.applications.some((a) => a.id === npopApplicationId)
    ).toBe(true);
    expect(dashAfterRestart.myGroups.some((g) => g.id === farmerGroupId)).toBe(
      true
    );
    expect(dashAfterRestart.savedSchemesCount).toBeGreaterThanOrEqual(1);

    const dlAfterRestart = await request(baseUrl)
      .get(`/api/v1/organic-certification/documents/${uploadedDocV2Id}/download`)
      .set(authHeaders(farmerASession));
    expect(dlAfterRestart.status).toBe(200);
    expect(Buffer.from(dlAfterRestart.body)).toEqual(VALID_PDF_BYTES_V2);
  });

  it('supports tenant-isolated offline organic input queue and renders trilingual (en/hi/mr) OrganicCertificationSection with non-authority disclaimer', () => {
    // 1. Tenant-isolated offline organic input queue helpers
    const mockStorage = new Map<string, string>();
    (globalThis as unknown as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => mockStorage.get(k) ?? null,
        setItem: (k: string, v: string) => void mockStorage.set(k, v),
        removeItem: (k: string) => void mockStorage.delete(k),
      },
    };
    try {
      enqueuePendingOfflineOrganicInput({
        clientInputId: 'offline-in-1',
        tenantId: farmerASession.tenantId,
        capturedAtIso: new Date().toISOString(),
        payload: {
          farmId: farmA1Id,
          applicationDate: '2026-10-12',
          inputCategory: 'PEST_DISEASE_MANAGEMENT',
          productName: 'Cold-pressed Neem Cake',
          quantity: 50,
          unit: 'KG',
          applicationMethod: 'Soil Incorporation',
        },
      });
      expect(
        loadPendingOfflineOrganicInputs(farmerASession.tenantId).length
      ).toBe(1);
      expect(
        loadPendingOfflineOrganicInputs(farmerBSession.tenantId).length
      ).toBe(0);
      removePendingOfflineOrganicInput(farmerASession.tenantId, 'offline-in-1');
      expect(
        loadPendingOfflineOrganicInputs(farmerASession.tenantId).length
      ).toBe(0);
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
    }

    // 2. Trilingual SSR rendering of OrganicCertificationSection (en / hi / mr)
    for (const [locale, expectedFragment] of [
      ['en', 'Organic Certification &amp; Farm Evidence'],
      ['hi', 'जैविक प्रमाणन और खेत साक्ष्य'],
      ['mr', 'सेंद्रिय प्रमाणन व शेत पुरावे'],
    ] as const) {
      const html = renderToStaticMarkup(
        React.createElement(OrganicCertificationSection, {
          session: farmerASession,
          apiClient,
          locale,
          isOnline: true,
          farms: [],
          parcels: [],
          plots: [],
        })
      );
      expect(html).toContain(expectedFragment);
      expect(html).toContain('data-testid="organic-certification-disclaimer"');
    }
  });
});
