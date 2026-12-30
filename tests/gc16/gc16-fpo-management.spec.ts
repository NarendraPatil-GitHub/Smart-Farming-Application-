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
import { SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { FpoManagementSection } from '../../src/frontend/components/FpoManagementSection';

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

const VALID_PDF_BASE64 = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Producer (KrishiSetu-GC16-Test) >>\nendobj\n%%EOF\n',
  'utf8'
).toString('base64');

describe('GC-16 — KrishiSetu FPO & Farmer Group Management Platform', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001699';
  let prevFpoAdminEnv: string | undefined;

  let adminSession: ActiveFarmerSession;
  let founderSession: ActiveFarmerSession; // FPO_OWNER / CHAIRPERSON
  let ceoSession: ActiveFarmerSession; // CEO_MANAGER / SALES_MANAGER / PROCUREMENT_MANAGER / ACCOUNTANT
  let memberASession: ActiveFarmerSession; // Regular MEMBER_FARMER with Onion lot
  let memberBSession: ActiveFarmerSession; // Second MEMBER_FARMER + Outsider test
  let buyerSession: ActiveFarmerSession; // B2B Buyer for collective listing order
  let sellerSession: ActiveFarmerSession; // Agri-inputs seller for GC-15 collective procurement test

  // Core upstream entities for Member A
  let farmAId: string;
  let parcelAId: string;
  let plotAId: string;
  let cropCycleAId: string;
  let harvestAId: string;
  let produceLotAId: string; // 1000 kg Onion lot
  let produceLotA2Id: string; // 500 kg Onion lot for FPO_OWNED ownership separation test

  // GC-16 entities persisted across tests
  let fpoGroupId: string;
  let informalGroupId: string;
  let ceoMembershipId: string;
  let memberAMembershipId: string;
  let farmAAssocId: string;
  let lotAAssocId: string;
  let centreId: string;
  let memberOwnedAggId: string;
  let fpoOwnedAggId: string;
  let collectiveListingId: string;
  let collectiveOrderId: string;
  let financialAllocationId: string;
  let financialGovApprovalId: string;
  let inventoryAdjApprovalId: string;
  let uploadedDocId: string;

  async function bootApp(): Promise<{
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
      FPO_ADMIN_PHONES: ADMIN_PHONE,
      AGRI_INPUTS_ADMIN_PHONES: ADMIN_PHONE,
      CERTIFICATION_ADMIN_PHONES: ADMIN_PHONE,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const addr = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${addr.port}`;
    return { instance, url, client: new KrishiSetuApiClient(url) };
  }

  async function bootstrapUser(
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
    prevFpoAdminEnv = process.env.FPO_ADMIN_PHONES;
    process.env.FPO_ADMIN_PHONES = ADMIN_PHONE;
    process.env.AGRI_INPUTS_ADMIN_PHONES = ADMIN_PHONE;
    process.env.CERTIFICATION_ADMIN_PHONES = ADMIN_PHONE;
    process.env.PAYMENT_LIVE_MODE_ENABLED = 'false';
    process.env.PAYOUT_LIVE_MODE_ENABLED = 'false';

    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc16-store-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc16-pglite-'));

    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    adminSession = await bootstrapUser(ADMIN_PHONE, 'Platform Admin');
    founderSession = await bootstrapUser('+919820001601', 'Suresh Deshmukh');
    ceoSession = await bootstrapUser('+919820001602', 'Meera Kulkarni');
    memberASession = await bootstrapUser('+919820001603', 'Ramesh Patil');
    memberBSession = await bootstrapUser('+919820001604', 'Kiran Jadhav');
    buyerSession = await bootstrapUser('+919820001605', 'Ananya Wholesale');
    sellerSession = await bootstrapUser('+919820001606', 'Prakash BioInputs');

    // Create Member A's real GC-01..GC-06 traceability chain: Farm -> Parcel -> Plot -> Crop Cycle -> Harvest -> Produce Lots
    const farm = await apiClient.createFarm(memberASession, {
      farmName: 'Patil Valley Farm',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      declaredAreaHectares: 4.5,
      notes: 'GC-16 FPO traceability farm',
    });
    farmAId = farm.farmId;

    const parcel = await apiClient.createParcel(memberASession, {
      farmId: farmAId,
      parcelName: 'Survey 104 East',
      surveyOrGatNumber: 'GAT-104/2',
      declaredAreaHectares: 1.16,
      areaDiscrepancyAcknowledged: true,
      villageName: 'Lasalgaon',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.22, 20.14],
            [74.221, 20.14],
            [74.221, 20.141],
            [74.22, 20.141],
            [74.22, 20.14],
          ],
        ],
      },
    });
    parcelAId = parcel.parcelId;

    const plot = await apiClient.createPlot(memberASession, {
      farmId: farmAId,
      parcelId: parcelAId,
      plotName: 'Onion Block A',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      soilType: 'BLACK_COTTON',
      irrigationSource: 'DRIP',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2201, 20.1401],
            [74.2204, 20.1401],
            [74.2204, 20.1409],
            [74.2201, 20.1409],
            [74.2201, 20.1401],
          ],
        ],
      },
    });
    plotAId = plot.plotId;

    const cycle = await apiClient.createCropCycle(memberASession, {
      farmId: farmAId,
      plotId: plotAId,
      cropName: 'Red Onion',
      varietyOrSeedName: 'N-53',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'KHARIF',
      sowingDate: '2026-06-15',
      expectedHarvestDate: '2026-10-15',
    });
    cropCycleAId = cycle.cropCycleId;

    const harvest = await apiClient.createHarvest(memberASession, {
      farmId: farmAId,
      plotId: plotAId,
      cropCycleId: cropCycleAId,
      cropName: 'Red Onion',
      varietyOrSeedName: 'N-53',
      harvestDate: '2026-10-10',
      quantity: 1600,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Cured bulbs sorted at farm',
    });
    harvestAId = harvest.harvestId;

    const lot1 = await apiClient.createProduceLot(memberASession, {
      harvestId: harvestAId,
      quantity: 1000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageLocationName: 'Farm Shed 1',
    });
    produceLotAId = lot1.lotId;

    const lot2 = await apiClient.createProduceLot(memberASession, {
      harvestId: harvestAId,
      quantity: 500,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      storageLocationName: 'Farm Shed 2',
    });
    produceLotA2Id = lot2.lotId;
  }, 60_000);

  afterAll(async () => {
    if (prevFpoAdminEnv === undefined) delete process.env.FPO_ADMIN_PHONES;
    else process.env.FPO_ADMIN_PHONES = prevFpoAdminEnv;
    await app?.close();
    rmSync(tempPersistDir, { recursive: true, force: true });
    rmSync(pgliteDataDir, { recursive: true, force: true });
  });

  it('1. Registers FPO and Informal Collective with strict legal distinction; blocks marking informal group legally registered', async () => {
    const fpo = await apiClient.createOrUpdateFpoOrganisation(founderSession, {
      groupName: 'Sahyadri Onion Producers FPC',
      groupType: 'FPC',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Lasalgaon',
      externalRegistrationNumber: 'U01110MH2024PTC123456',
      externalAuthorityName: 'Ministry of Corporate Affairs (MCA)',
      cropsFocus: ['Red Onion', 'Grapes'],
      agriculturalActivities: ['Collective Grading', 'Direct B2B Sales'],
      submitForVerification: true,
    });
    fpoGroupId = fpo.id;
    expect(fpo.groupType).toBe('FPC');
    expect(fpo.platformVerificationStatus).toBe('SUBMITTED');
    expect(fpo.isLegallyRegisteredEntity).toBe(false);
    expect(fpo.myMembershipRole).toBe('FPO_OWNER');

    const informal = await apiClient.createOrUpdateFpoOrganisation(founderSession, {
      groupName: 'Lasalgaon Village Growers Collective',
      groupType: 'INFORMAL_COLLECTIVE',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      externalRegistrationNumber: 'FAKE-CIN-SHOULD-BE-STRIPPED',
      submitForVerification: true,
    });
    informalGroupId = informal.id;
    expect(informal.externalRegistrationNumber).toBeNull();
    expect(informal.isLegallyRegisteredEntity).toBe(false);
    expect(informal.legalDistinctionNotice).toContain('Not a legally incorporated FPO/FPC');

    // Non-admin cannot verify FPO
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/admin/organisations/${fpoGroupId}/review`)
      .set(authHeaders(founderSession))
      .send({ platformVerificationStatus: 'VERIFIED' })
      .expect(403);

    // Admin CANNOT mark INFORMAL_COLLECTIVE as legally registered
    const illegalRes = await request(app.getHttpServer())
      .post(`/api/v1/fpo/admin/organisations/${informalGroupId}/review`)
      .set(authHeaders(adminSession))
      .send({
        platformVerificationStatus: 'VERIFIED',
        isLegallyRegisteredEntity: true,
      })
      .expect(400);
    expect(illegalRes.body.errorCode).toBe('ERR_INFORMAL_GROUP_CANNOT_BE_LEGALLY_REGISTERED');

    // Admin CAN verify FPC cleanly
    const verifiedFpo = await apiClient.adminReviewFpoOrganisation(adminSession, fpoGroupId, {
      platformVerificationStatus: 'VERIFIED',
      externalRegistrationStatus: 'EXTERNALLY_REGISTERED_VERIFIED',
      isLegallyRegisteredEntity: true,
      verificationNotes: 'MCA incorporation certificate reviewed',
    });
    expect(verifiedFpo.platformVerificationStatus).toBe('VERIFIED');
    expect(verifiedFpo.isLegallyRegisteredEntity).toBe(true);
  });

  it('2. Uploads and retrieves private FPO registration documents with strict tenant/group access control', async () => {
    const doc = await apiClient.uploadFpoDocument(founderSession, {
      farmerGroupId: fpoGroupId,
      entityType: 'FPO_REGISTRATION',
      entityId: fpoGroupId,
      documentType: 'REGISTRATION_CERTIFICATE',
      documentTitle: 'Certificate of Incorporation',
      originalFilename: 'sahyadri_coi.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BASE64,
    });
    uploadedDocId = doc.id;
    expect(doc.byteSize).toBeGreaterThan(20);

    // Authorized owner can download private document
    const dlRes = await request(app.getHttpServer())
      .get(`/api/v1/fpo/organisations/${fpoGroupId}/documents/${uploadedDocId}/download`)
      .set(authHeaders(founderSession))
      .expect(200);
    expect(dlRes.headers['cache-control']).toContain('private');

    // Unrelated user gets 403
    await request(app.getHttpServer())
      .get(`/api/v1/fpo/organisations/${fpoGroupId}/documents/${uploadedDocId}/download`)
      .set(authHeaders(memberBSession))
      .expect(403);
  });

  it('3. Supports single-login multi-group membership, mobile invite, join request, role updates, exit, rejoin & history', async () => {
    // Invite CEO by mobile number as CEO_MANAGER
    const invitedCeo = await apiClient.inviteFpoMember(founderSession, fpoGroupId, {
      phoneE164: '+919820001602',
      memberRole: 'CEO_MANAGER',
      invitationNote: 'Operations and finance oversight',
    });
    ceoMembershipId = invitedCeo.id;
    expect(invitedCeo.membershipStatus).toBe('INVITED');

    // CEO accepts invitation
    const acceptedCeo = await apiClient.acceptFpoInvitation(ceoSession, fpoGroupId);
    expect(acceptedCeo.membershipStatus).toBe('APPROVED');
    expect(acceptedCeo.memberRole).toBe('CEO_MANAGER');

    // Member A requests to join BOTH the FPC and the Informal Collective (multi-group single user!)
    const joinReq1 = await apiClient.requestToJoinFpo(memberASession, fpoGroupId, {
      requestNote: 'Onion grower from Lasalgaon',
    });
    memberAMembershipId = joinReq1.id;
    expect(joinReq1.membershipStatus).toBe('REQUESTED');

    const joinReq2 = await apiClient.requestToJoinFpo(memberASession, informalGroupId, {
      requestNote: 'Village collective member',
    });
    expect(joinReq2.membershipStatus).toBe('REQUESTED');

    // CEO approves Member A in FPC; Founder approves Member A in Informal Collective
    const approvedA = await apiClient.manageFpoMember(ceoSession, fpoGroupId, memberAMembershipId, {
      action: 'APPROVE',
      reason: 'Verified local farmer',
    });
    expect(approvedA.membershipStatus).toBe('APPROVED');
    expect(approvedA.memberRole).toBe('MEMBER_FARMER');

    await apiClient.manageFpoMember(founderSession, informalGroupId, joinReq2.id, {
      action: 'APPROVE',
    });

    // Member A personal summary reflects BOTH memberships under single login
    const summaryA = await apiClient.getFpoMemberPersonalSummary(memberASession);
    expect(summaryA.memberships.length).toBe(2);

    // Member A voluntarily exits Informal Collective and rejoins (rejoinCount increments + immutable history logged)
    const exited = await apiClient.exitFpoOrganisation(memberASession, informalGroupId, 'Seasonal break');
    expect(exited.membershipStatus).toBe('WITHDRAWN');

    const rejoinedReq = await apiClient.requestToJoinFpo(memberASession, informalGroupId, {
      requestNote: 'Rejoining for next season',
    });
    expect(rejoinedReq.rejoinCount).toBe(1);

    const history = await apiClient.listFpoMembershipHistory(founderSession, informalGroupId);
    const eventTypes = history.map((h) => h.eventType);
    expect(eventTypes).toContain('VOLUNTARY_EXIT');
    expect(eventTypes).toContain('REJOINED');
  });

  it('4. Strictly enforces RBAC: regular MEMBER_FARMER cannot perform admin/operations actions', async () => {
    // Member A (MEMBER_FARMER) tries to invite someone -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/members/invite`)
      .set(authHeaders(memberASession))
      .send({ phoneE164: '+919820001604', memberRole: 'MEMBER_FARMER' })
      .expect(403);

    // Member A tries to create collection centre -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/collection-centres`)
      .set(authHeaders(memberASession))
      .send({
        centreName: 'Unauthorized Centre',
        stateName: 'Maharashtra',
        districtName: 'Nashik',
        addressText: 'Nowhere',
      })
      .expect(403);

    // Outsider Member B tries to read FPO members -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/fpo/organisations/${fpoGroupId}/members`)
      .set(authHeaders(memberBSession))
      .expect(403);
  });

  it('5. Enforces explicit member consent & legal ownership retention for farm/lot associations and blocks unconsented aggregation', async () => {
    // Reject missing explicit consent
    const noConsentRes = await request(app.getHttpServer())
      .post('/api/v1/fpo/asset-associations')
      .set(authHeaders(memberASession))
      .send({
        farmerGroupId: fpoGroupId,
        assetType: 'FARM',
        assetId: farmAId,
        aggregationAuthorized: true,
        marketingSellingAuthorized: true,
        memberExplicitConsentGranted: false,
      })
      .expect(400);
    expect(noConsentRes.body.errorCode).toBe('ERR_EXPLICIT_MEMBER_CONSENT_REQUIRED');

    // Founder cannot associate Member A's farm on Member A's behalf (cross-tenant ownership check -> 404)
    await request(app.getHttpServer())
      .post('/api/v1/fpo/asset-associations')
      .set(authHeaders(founderSession))
      .send({
        farmerGroupId: fpoGroupId,
        assetType: 'FARM',
        assetId: farmAId,
        aggregationAuthorized: true,
        memberExplicitConsentGranted: true,
      })
      .expect(404);

    // Create collection centre & schedule first
    const centre = await apiClient.createFpoCollectionCentre(ceoSession, fpoGroupId, {
      centreName: 'Lasalgaon Packhouse & Weighbridge',
      facilityType: 'PACK_HOUSE',
      stateName: 'Maharashtra',
      districtName: 'Nashik',
      blockTalukaName: 'Niphad',
      villageName: 'Lasalgaon',
      addressText: 'Plot 12, Lasalgaon Market Road',
      storageCapacityKg: 50000,
    });
    centreId = centre.id;

    const schedule = await apiClient.createFpoCollectionSchedule(ceoSession, fpoGroupId, {
      collectionCentreId: centreId,
      cropName: 'Red Onion',
      varietyName: 'N-53',
      seasonLabel: 'KHARIF-2026',
      scheduledDate: '2026-10-12',
      expectedQuantityKg: 5000,
    });
    expect(schedule.cropName).toBe('Red Onion');

    // Attempting aggregation BEFORE Member A grants consent -> 403 ERR_AGGREGATION_CONSENT_REQUIRED
    const preConsentAgg = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/aggregations`)
      .set(authHeaders(ceoSession))
      .send({
        memberTenantId: memberASession.tenantId,
        collectionCentreId: centreId,
        produceLotId: produceLotAId,
        ownershipModel: 'MEMBER_OWNED_FPO_CUSTODY',
        grossDeliveredQuantity: 600,
        acceptedQuantity: 580,
        rejectedQuantity: 20,
        qualityGrade: 'GRADE_A',
      })
      .expect(403);
    expect(preConsentAgg.body.errorCode).toBe('ERR_AGGREGATION_CONSENT_REQUIRED');

    // Member A explicitly associates Farm + Produce Lots (retaining legal ownership!)
    const farmAssoc = await apiClient.associateFpoMemberAsset(memberASession, {
      farmerGroupId: fpoGroupId,
      assetType: 'FARM',
      assetId: farmAId,
      operationalManagementAuthorized: true,
      custodyAuthorized: true,
      aggregationAuthorized: true,
      marketingSellingAuthorized: true,
      memberExplicitConsentGranted: true,
      consentScopeNotes: 'Kharif 2026 onion collective marketing',
    });
    farmAAssocId = farmAssoc.id;
    expect(farmAssoc.legalOwnerParty).toBe('MEMBER_FARMER');
    expect(farmAssoc.ownershipNotice).toContain('Legal ownership remains strictly with the Member Farmer');

    const lotAssoc = await apiClient.associateFpoMemberAsset(memberASession, {
      farmerGroupId: fpoGroupId,
      assetType: 'PRODUCE_LOT',
      assetId: produceLotAId,
      custodyAuthorized: true,
      aggregationAuthorized: true,
      marketingSellingAuthorized: true,
      memberExplicitConsentGranted: true,
    });
    lotAAssocId = lotAssoc.id;
    expect(lotAssoc.associationStatus).toBe('ACTIVE');
  });

  it('6. Prevents duplicate & concurrent over-aggregation on the same produce lot via atomic FOR UPDATE lock', async () => {
    // Two concurrent requests each try to aggregate 600 kg from Member A's 1000 kg produceLotAId!
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/fpo/organisations/${fpoGroupId}/aggregations`)
        .set(authHeaders(ceoSession))
        .send({
          clientAggregationId: 'race-agg-1',
          memberTenantId: memberASession.tenantId,
          collectionCentreId: centreId,
          produceLotId: produceLotAId,
          aggregationBatchCode: 'BATCH-ONION-01',
          seasonLabel: 'KHARIF-2026',
          ownershipModel: 'MEMBER_OWNED_FPO_CUSTODY',
          grossDeliveredQuantity: 620,
          acceptedQuantity: 600,
          rejectedQuantity: 20,
          qualityGrade: 'GRADE_A',
          moisturePct: 11.2,
          weighmentSlipReference: 'WS-1001',
        }),
      request(app.getHttpServer())
        .post(`/api/v1/fpo/organisations/${fpoGroupId}/aggregations`)
        .set(authHeaders(ceoSession))
        .send({
          clientAggregationId: 'race-agg-2',
          memberTenantId: memberASession.tenantId,
          collectionCentreId: centreId,
          produceLotId: produceLotAId,
          aggregationBatchCode: 'BATCH-ONION-01',
          seasonLabel: 'KHARIF-2026',
          ownershipModel: 'MEMBER_OWNED_FPO_CUSTODY',
          grossDeliveredQuantity: 620,
          acceptedQuantity: 600,
          rejectedQuantity: 20,
          qualityGrade: 'GRADE_A',
          moisturePct: 11.2,
          weighmentSlipReference: 'WS-1002',
        }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
    const winner = r1.status === 201 ? r1 : r2;
    const loser = r1.status === 409 ? r1 : r2;
    expect(loser.body.errorCode).toBe('ERR_DUPLICATE_OR_EXCESS_AGGREGATION');
    memberOwnedAggId = winner.body.id;
    expect(winner.body.acceptedBaseMilli).toBe(600000);
    expect(winner.body.farmId).toBe(farmAId);
    expect(winner.body.produceLotId).toBe(produceLotAId);
    expect(winner.body.verifiedOrganicEligible).toBe(false);

    // Also aggregate Member A's second lot (produceLotA2Id = 500 kg) under FPO_OWNED model for ownership separation test
    const fpoOwnedAgg = await apiClient.recordFpoProduceAggregation(ceoSession, fpoGroupId, {
      clientAggregationId: 'fpo-owned-agg-1',
      memberTenantId: memberASession.tenantId,
      collectionCentreId: centreId,
      produceLotId: produceLotA2Id,
      aggregationBatchCode: 'BATCH-FPO-OWNED-01',
      ownershipModel: 'FPO_OWNED',
      grossDeliveredQuantity: 400,
      acceptedQuantity: 400,
      qualityGrade: 'GRADE_A',
    });
    fpoOwnedAggId = fpoOwnedAgg.id;
    expect(fpoOwnedAgg.ownershipModel).toBe('FPO_OWNED');
  });

  it('7. Enforces ownership separation, organic scope check, double-selling prevention & publishes collective listing into GC-07/GC-09', async () => {
    // 7A. Attempt to mix MEMBER_OWNED_FPO_CUSTODY and FPO_OWNED in one collective listing -> 400 ERR_OWNERSHIP_MODEL_MISMATCH
    const mixRes = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/collective-listings`)
      .set(authHeaders(ceoSession))
      .send({
        ownershipModel: 'MEMBER_OWNED_AUTHORIZED_MARKETING',
        displayTitle: 'Mixed Ownership Invalid Listing',
        qualityGrade: 'GRADE_A',
        expectedPriceInr: 28,
        pickupLocationLabel: 'Lasalgaon Packhouse',
        allocations: [
          { aggregationId: memberOwnedAggId, allocateQuantityKg: 200 },
          { aggregationId: fpoOwnedAggId, allocateQuantityKg: 200 },
        ],
      })
      .expect(400);
    expect(mixRes.body.errorCode).toBe('ERR_OWNERSHIP_MODEL_MISMATCH');

    // 7B. Attempt to claim CERTIFIED_ORGANIC on uncertified member farm -> 400 ERR_ORGANIC_SCOPE_VERIFICATION_FAILED
    const orgClaimRes = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/collective-listings`)
      .set(authHeaders(ceoSession))
      .send({
        ownershipModel: 'MEMBER_OWNED_AUTHORIZED_MARKETING',
        displayTitle: 'Unverified Organic Onion Claim',
        qualityGrade: 'GRADE_A',
        expectedPriceInr: 35,
        pickupLocationLabel: 'Lasalgaon Packhouse',
        requestOrganicCertifiedClaim: true,
        allocations: [{ aggregationId: memberOwnedAggId, allocateQuantityKg: 300 }],
      })
      .expect(400);
    expect(orgClaimRes.body.errorCode).toBe('ERR_ORGANIC_SCOPE_VERIFICATION_FAILED');

    // 7C. Valid collective listing for 500 kg out of 600 kg available
    const listing = await apiClient.createFpoCollectiveListing(ceoSession, fpoGroupId, {
      ownershipModel: 'MEMBER_OWNED_AUTHORIZED_MARKETING',
      displayTitle: 'Sahyadri FPC Grade-A Lasalgaon Red Onion',
      qualityGrade: 'GRADE_A',
      expectedPriceInr: 28,
      priceUnit: 'PER_KG',
      pickupLocationLabel: 'Lasalgaon Packhouse & Weighbridge',
      allocations: [
        {
          aggregationId: memberOwnedAggId,
          allocateQuantityKg: 500,
          agreedMemberUnitPricePaise: 2600,
        },
      ],
    });
    collectiveListingId = listing.listingId;
    expect(listing.listingStatus).toBe('PUBLISHED');
    expect(listing.availableQuantity).toBe(500);
    expect(listing.organicClaimLabel).toBe('CONVENTIONAL');

    // 7D. Double-selling prevention: only 100 kg remains, trying to list 250 kg fails with 409 ERR_INSUFFICIENT_AGGREGATED_STOCK
    const doubleSellRes = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/collective-listings`)
      .set(authHeaders(ceoSession))
      .send({
        ownershipModel: 'MEMBER_OWNED_AUTHORIZED_MARKETING',
        displayTitle: 'Double Sell Attempt',
        qualityGrade: 'GRADE_A',
        expectedPriceInr: 28,
        pickupLocationLabel: 'Lasalgaon Packhouse',
        allocations: [{ aggregationId: memberOwnedAggId, allocateQuantityKg: 250 }],
      })
      .expect(409);
    expect(doubleSellRes.body.errorCode).toBe('ERR_INSUFFICIENT_AGGREGATED_STOCK');
  });

  it('8. Reuses GC-08/GC-09 B2B Buyer RFQ -> Quotation -> Order on the FPO collective listing and tracks live dashboard metrics', async () => {
    // Enable buyer profile for Buyer session using existing GC-08 API
    const enabledBuyer = await apiClient.enableBuyerAccount(buyerSession, {
      fullName: 'Ananya Wholesale',
      buyerType: 'WHOLESALER',
      businessName: 'Deccan Fresh Buyers Pvt Ltd',
      stateCode: 'MH',
      stateName: 'Maharashtra',
      districtName: 'Pune',
      talukaOrCity: 'Haveli',
    });
    const buyerProfileId = enabledBuyer.buyerProfile.id;

    // Buyer creates RFQ against the collective listing using existing GC-09 API
    const rfq = await apiClient.createRfq(buyerSession, {
      listingId: collectiveListingId,
      buyerProfileId,
      requiredQuantity: 400,
      unit: 'KG',
      targetPriceInr: 28,
      targetPriceUnit: 'PER_KG',
      deliveryPreference: 'FARM_GATE_PICKUP',
      preferredFulfilmentDate: '2026-10-20',
      buyerMessage: 'Need 400 kg cured Grade-A Red Onion from FPO batch',
    });

    // Farmer/Member responds with Quotation using existing GC-09 API
    const quote = await apiClient.createQuotation(memberASession, {
      rfqId: rfq.id,
      offeredQuantity: 400,
      unit: 'KG',
      unitPriceInr: 28,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: 'FARM_GATE_PICKUP',
      expectedFulfilmentDate: '2026-10-20',
      validUntilIso: new Date(Date.now() + 7 * 86400_000).toISOString(),
      farmerRemarks: 'FPO collective batch ready at Lasalgaon Packhouse',
    });

    // Buyer accepts quotation -> creates GC-09 marketplace_order
    const order = await apiClient.acceptQuotationAndCreateOrder(buyerSession, quote.id, {
      clientAcceptanceId: `gc16-accept-${Date.now()}`,
      buyerComment: 'Confirmed 400 kg collective order',
    });
    collectiveOrderId = order.id;
    expect(order.orderReference).toBeTruthy();

    // FPO Collective Sales view & Live Operations Dashboard reflect the real order & filtered metrics!
    const sales = await apiClient.listFpoCollectiveSalesAndOrders(ceoSession, fpoGroupId);
    expect(sales.listings.length).toBe(1);
    expect(sales.orders.length).toBe(1);
    expect(sales.orders[0].id).toBe(collectiveOrderId);

    const dash = await apiClient.getFpoOperationsDashboard(ceoSession, fpoGroupId, {
      district: 'Nashik',
      crop: 'Onion',
    });
    expect(dash.metrics.activeMembers).toBe(3); // Founder + CEO + Member A
    expect(dash.metrics.associatedFarmsCount).toBe(1);
    expect(dash.metrics.collectiveListingsCount).toBe(1);
    expect(dash.metrics.openBuyerOrdersCount).toBe(1);
    expect(dash.metrics.aggregatedAcceptedBaseMilli).toBe(1000000); // 600 + 400 kg
    expect(dash.financialSandboxNotice).toContain('PAYMENT_LIVE_MODE_ENABLED=false');
  });

  it('9. Enforces Maker-Checker governance on Member Financial Allocations & Inventory Adjustments (blocks self-approval, locks on approval)', async () => {
    // 9A. Missing deduction reason -> 400 ERR_DEDUCTION_REASON_REQUIRED
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/financial-allocations`)
      .set(authHeaders(ceoSession))
      .send({
        orderId: collectiveOrderId,
        aggregationId: memberOwnedAggId,
        allocationMethod: 'QUANTITY_BASED',
        contributedQuantityKg: 400,
        agreedUnitPricePaise: 2800,
        deductions: [{ deductionType: 'FPO_COMMISSION', amountPaise: 30000, reason: '' }],
      })
      .expect(400);

    // 9B. CEO (Maker) creates transparent member financial allocation (400 kg @ Rs 28 = Rs 11,200 gross; Rs 400 itemized deductions -> Rs 10,800 net)
    const createdFin = await apiClient.createFpoMemberFinancialAllocation(ceoSession, fpoGroupId, {
      orderId: collectiveOrderId,
      aggregationId: memberOwnedAggId,
      allocationMethod: 'QUANTITY_BASED',
      contributedQuantityKg: 400,
      agreedUnitPricePaise: 2800,
      deductions: [
        { deductionType: 'FPO_COMMISSION', amountPaise: 25000, reason: 'Board-approved 2.2% marketing fee' },
        { deductionType: 'PACKAGING_HANDLING', amountPaise: 15000, reason: 'Mesh bags & grading labour' },
      ],
      allocationAgreementNotes: 'Kharif 2026 onion pool settlement',
    });
    financialAllocationId = createdFin.allocation.id;
    financialGovApprovalId = createdFin.governanceApproval.id;
    expect(createdFin.allocation.grossSaleSharePaise).toBe(1120000);
    expect(createdFin.allocation.totalDeductionsPaise).toBe(40000);
    expect(createdFin.allocation.netPayableToMemberPaise).toBe(1080000);
    expect(createdFin.allocation.approvalStatus).toBe('PENDING_APPROVAL');
    expect(createdFin.allocation.isImmutableLocked).toBe(false);

    // 9C. MAKER (CEO) tries to self-approve -> 403 ERR_MAKER_CHECKER_VIOLATION!
    const selfApproveRes = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/governance-approvals/${financialGovApprovalId}/decide`)
      .set(authHeaders(ceoSession))
      .send({ decision: 'APPROVED', decisionReason: 'Trying to self-approve' })
      .expect(403);
    expect(selfApproveRes.body.errorCode).toBe('ERR_MAKER_CHECKER_VIOLATION');

    // 9D. CHECKER (Founder / Chairperson, a DIFFERENT user) approves -> locks statement immutably!
    const approvedGov = await apiClient.decideFpoGovernanceApproval(
      founderSession,
      fpoGroupId,
      financialGovApprovalId,
      { decision: 'APPROVED', decisionReason: 'Verified weighment & buyer order totals' }
    );
    expect(approvedGov.approvalStatus).toBe('APPROVED');

    const finList = await apiClient.listFpoMemberFinancialAllocations(memberASession, fpoGroupId);
    const lockedStmt = finList.find((x) => x.id === financialAllocationId);
    expect(lockedStmt?.approvalStatus).toBe('APPROVED');
    expect(lockedStmt?.isImmutableLocked).toBe(true);
    expect(lockedStmt?.memberSettlementStatus).toBe('APPROVED_AWAITING_PAYOUT');

    // 9E. Inventory Shrinkage Adjustment requires Maker-Checker approval and updates available stock cleanly
    const adjReq = await apiClient.requestFpoInventoryMovement(ceoSession, fpoGroupId, {
      aggregationId: memberOwnedAggId,
      movementType: 'DAMAGE_SHRINKAGE_ADJUSTMENT',
      quantityDeltaBaseMilli: -25000, // -25 kg curing moisture loss
      reason: 'Measured 25 kg curing moisture loss at packhouse',
    });
    expect(adjReq.status).toBe('PENDING_APPROVAL');
    inventoryAdjApprovalId = adjReq.governanceApproval!.id;

    // Maker cannot self-approve inventory adjustment
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/governance-approvals/${inventoryAdjApprovalId}/decide`)
      .set(authHeaders(ceoSession))
      .send({ decision: 'APPROVED', decisionReason: 'Self-approve attempt' })
      .expect(403);

    // Checker approves -> available stock drops from 100 kg to 75 kg
    await apiClient.decideFpoGovernanceApproval(founderSession, fpoGroupId, inventoryAdjApprovalId, {
      decision: 'APPROVED',
      decisionReason: 'Physical stock count verified',
    });
    const aggsAfter = await apiClient.listFpoProduceAggregations(ceoSession, fpoGroupId);
    const updatedAgg = aggsAfter.find((a) => a.id === memberOwnedAggId);
    expect(updatedAgg?.availableInventoryBaseMilli).toBe(75000);
  });

  it('10. Integrates GC-15 Collective Input Procurement (Bulk RFQ + Member-Wise Distribution + Member Receipt Acknowledgement)', async () => {
    // Register & verify an Agri-Inputs seller & product using GC-15 APIs
    const categories = await apiClient.listAgriInputCategories();
    const compostCat =
      categories.find((c) => c.categoryCode === 'VERMICOMPOST') ?? categories[0];

    const sellerProfile = await apiClient.upsertAgriInputSellerProfile(sellerSession, {
      sellerType: 'MANUFACTURER',
      businessName: 'GreenShield BioInputs Pvt Ltd',
      legalEntityName: 'GreenShield BioInputs Private Limited',
      contactPersonName: 'Prakash BioInputs',
      contactPhoneE164: '+919820001606',
      contactEmail: 'ops@greenshield.in',
      businessAddress: 'Plot 22, MIDC Satpur, Nashik',
      district: 'Nashik',
      stateCode: 'MH',
      pincode: '422007',
      operatingStates: ['MH'],
    });
    await apiClient.adminReviewAgriInputSeller(adminSession, sellerProfile.id, {
      verificationStatus: 'VERIFIED',
      verificationNotes: 'Verified for GC-16 collective procurement test',
    });
    const prod = await apiClient.upsertAgriInputProduct(sellerSession, {
      sellerProfileId: sellerProfile.id,
      categoryId: compostCat.id,
      subcategoryName: 'Eisenia Fetida Vermicompost',
      skuCode: 'GS-VERMI-50KG',
      productName: 'Neem Enriched Vermicompost 50kg',
      brandName: 'GreenShield',
      manufacturerName: 'GreenShield BioInputs Pvt Ltd',
      description: 'Organic neem cake enriched vermicompost for onion crops',
      specifications: {
        earthworm_species_or_process: 'Eisenia fetida aerobic vermibed',
        moisture_pct: '21%',
        organic_carbon_pct: '19%',
      },
      compositionText: '100% decomposed cow dung vermicompost with neem cake',
      packSizeValue: 50,
      packSizeUnit: 'KG',
      packSizeLabel: '50 kg HDPE Bag',
      unitPricePaise: 45000,
      gstRateBps: 0,
      deliveryChargePerPackPaise: 3000,
      minOrderQuantity: 5,
      maxOrderQuantity: 500,
      availableStockUnits: 500,
      batchNumber: 'GS-VC-2026-09',
      manufacturingDate: '2026-09-01',
      expiryDate: '2027-09-01',
      applicableStates: ['MH'],
      sellerClaimsOrganicMarketing: true,
    });
    await apiClient.uploadAgriInputDocument(sellerSession, {
      entityType: 'PRODUCT',
      entityId: prod.id,
      documentType: 'PRODUCT_SPEC_SHEET',
      documentTitle: 'Vermicompost Nutrient Spec Sheet',
      fileName: 'vermi-spec.pdf',
      mimeType: 'application/pdf',
      contentBase64: VALID_PDF_BASE64,
    });
    await apiClient.updateAgriInputProductLifecycle(sellerSession, prod.id, {
      targetStatus: 'PENDING_REVIEW',
    });
    await apiClient.adminReviewAgriInputProduct(adminSession, prod.id, {
      targetStatus: 'PUBLISHED',
      reviewNotes: 'Approved for marketplace listing',
    });

    // CEO (GC-16 CEO_MANAGER role recognized in GC-15 assertGroupPurchaseAuthorityInTx!) creates collective Bulk RFQ
    const bulkRfq = await apiClient.createAgriInputBulkRfq(ceoSession, {
      farmerGroupId: fpoGroupId,
      productId: prod.id,
      memberAggregations: [
        {
          memberUserId: memberASession.userId,
          memberName: 'Ramesh Patil',
          farmId: farmAId,
          requestedPacks: 25,
          consentRecorded: true,
        },
        {
          memberUserId: founderSession.userId,
          memberName: 'Suresh Deshmukh',
          requestedPacks: 15,
          consentRecorded: true,
        },
      ],
      targetUnitPricePaise: 41000,
      deliveryLocationLabel: 'Lasalgaon Packhouse, Nashik',
      expectedDeliveryDate: '2026-10-25',
      notes: 'Kharif collective vermicompost demand',
    });
    expect(bulkRfq.totalRequestedPacks).toBe(40);

    // Record member-wise distribution on GC-16
    const dist = await apiClient.recordFpoProcurementDistribution(ceoSession, fpoGroupId, {
      bulkRfqId: bulkRfq.id,
      memberTenantId: memberASession.tenantId,
      memberDisplayName: 'Ramesh Patil',
      requestedPacks: 25,
      approvedPacks: 25,
      procuredPacks: 25,
      distributedPacks: 20,
      productBatchNumber: 'GS-VC-2026-09',
      supplierName: 'GreenShield BioInputs',
      memberConsentRecorded: true,
    });
    expect(dist.outstandingPacks).toBe(5);
    expect(dist.distributionStatus).toBe('PARTIALLY_DISTRIBUTED');

    // Only Member A can acknowledge receipt (Founder cannot forge Member A's acknowledgement!)
    await request(app.getHttpServer())
      .post(`/api/v1/fpo/procurement-distributions/${dist.id}/acknowledge`)
      .set(authHeaders(founderSession))
      .send({ notes: 'Forged ack' })
      .expect(404);

    const acked = await apiClient.acknowledgeFpoProcurementDistribution(
      memberASession,
      dist.id,
      'Received 20 bags at Lasalgaon centre'
    );
    expect(acked.memberAcknowledgedReceipt).toBe(true);
    expect(acked.distributionStatus).toBe('ACKNOWLEDGED');
  });

  it('11. Provides Organic Certification Coordination (strict per-farm scope), Consent Withdrawal Enforcement, CSV Reports & Trilingual SSR', async () => {
    // 11A. Organic certification coordination confirms non-authority disclaimer & uncertified farm status
    const cert = await apiClient.getFpoCertificationCoordination(founderSession, fpoGroupId);
    expect(cert.disclaimer).toContain('An FPO is not a certification authority');
    expect(cert.memberFarmCoverage.length).toBe(1);
    expect(cert.memberFarmCoverage[0].isExplicitlyCertified).toBe(false);

    // 11B. Member A withdraws asset consent -> subsequent marketing allocation is immediately blocked!
    await apiClient.updateFpoAssetAssociationStatus(memberASession, farmAAssocId, {
      action: 'WITHDRAW',
      reason: 'Withdrawing future marketing consent',
    });
    await apiClient.updateFpoAssetAssociationStatus(memberASession, lotAAssocId, {
      action: 'WITHDRAW',
      reason: 'Withdrawing lot consent',
    });

    const postWithdrawListing = await request(app.getHttpServer())
      .post(`/api/v1/fpo/organisations/${fpoGroupId}/collective-listings`)
      .set(authHeaders(ceoSession))
      .send({
        ownershipModel: 'MEMBER_OWNED_AUTHORIZED_MARKETING',
        displayTitle: 'Post-Withdrawal Sale Attempt',
        qualityGrade: 'GRADE_A',
        expectedPriceInr: 28,
        pickupLocationLabel: 'Lasalgaon Packhouse',
        allocations: [{ aggregationId: memberOwnedAggId, allocateQuantityKg: 50 }],
      })
      .expect(403);
    expect(postWithdrawListing.body.errorCode).toBe('ERR_MARKETING_AUTHORITY_NOT_CONSENTED');

    // 11C. Operational CSV reports
    const memberReport = await apiClient.generateFpoReportExport(ceoSession, fpoGroupId, 'MEMBER_DIRECTORY');
    expect(memberReport.rowCount).toBe(3);
    expect(memberReport.csvContent).toContain('Suresh Deshmukh');
    expect(memberReport.csvContent).toContain('Ramesh Patil');

    const finReport = await apiClient.generateFpoReportExport(
      ceoSession,
      fpoGroupId,
      'MEMBER_FINANCIAL_ENTITLEMENTS'
    );
    expect(finReport.rowCount).toBe(1);
    expect(finReport.csvContent).toContain('10800.00');

    // 11D. Trilingual SSR render verification (en, hi, mr)
    for (const loc of ['en', 'hi', 'mr'] as const) {
      const html = renderToStaticMarkup(
        React.createElement(FpoManagementSection, {
          session: founderSession,
          apiClient,
          locale: loc,
          farms: [],
          parcels: [],
          plots: [],
          cropCycles: [],
          harvests: [],
          produceLots: [],
          onBackToHome: () => undefined,
        })
      );
      expect(html).toContain('fpo-management-platform');
      if (loc === 'en') expect(html).toContain('FPO &amp; Farmer Group Operations');
      if (loc === 'hi') expect(html).toContain('FPO एवं किसान समूह प्रबंधन');
      if (loc === 'mr') expect(html).toContain('FPO व शेतकरी गट व्यवस्थापन');
    }
  });

  it('12. Preserves all GC-16 records across full server restart and includes all 11 fpo_* tables in durable snapshot order', async () => {
    // Verify all 11 GC-16 tables are registered in durable snapshot FK order
    const requiredTables = [
      'fpo_organisation_documents',
      'fpo_membership_history',
      'fpo_member_asset_associations',
      'fpo_collection_centres',
      'fpo_collection_schedules',
      'fpo_produce_aggregations',
      'fpo_inventory_movements',
      'fpo_collective_listing_allocations',
      'fpo_input_procurement_distributions',
      'fpo_member_financial_allocations',
      'fpo_governance_approvals',
    ];
    for (const tbl of requiredTables) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(tbl);
    }

    // Close and reboot NestJS + PGLite from disk
    await app.close();
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    const orgsAfterRestart = await apiClient.listMyFpoOrganisations(founderSession);
    expect(orgsAfterRestart.some((o) => o.id === fpoGroupId && o.platformVerificationStatus === 'VERIFIED')).toBe(true);

    const finsAfterRestart = await apiClient.listFpoMemberFinancialAllocations(ceoSession, fpoGroupId);
    expect(finsAfterRestart.some((f) => f.id === financialAllocationId && f.isImmutableLocked)).toBe(true);
  }, 60_000);
});
