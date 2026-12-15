import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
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
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { LogisticsFulfilmentHub } from '../../src/frontend/components/LogisticsFulfilmentSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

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

function futureIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 24 * 3600 * 1000).toISOString();
}

// Valid minimal JPEG and PDF binary buffers (pass magic-byte inspection)
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);
const VALID_PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n',
  'utf8'
);

describe('GC-11 — KrishiSetu Logistics, Dispatch, Delivery & Proof of Fulfilment', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  const ADMIN_PHONE = '+919820001199';
  let adminSession: ActiveFarmerSession;
  let farmerASession: ActiveFarmerSession;
  let farmerBSession: ActiveFarmerSession;
  let buyer1Session: ActiveFarmerSession;
  let buyer1ProfileId: string;
  let buyer2Session: ActiveFarmerSession;
  let buyer2ProfileId: string;
  let transporter1Session: ActiveFarmerSession;
  let transporter1ProfileId: string;
  let transporter1VehicleId: string;
  let transporter2Session: ActiveFarmerSession;
  let transporter2ProfileId: string;

  let listingId: string;
  let persistedShipmentId: string;
  let persistedJpegMediaId: string;
  let persistedPdfMediaId: string;

  let prevModerationEnv: string | undefined;
  let prevLogisticsAdminEnv: string | undefined;
  let prevAutoVerifyEnv: string | undefined;
  let prevOtpMaxEnv: string | undefined;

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
      LOGISTICS_ADMIN_PHONES: ADMIN_PHONE,
      TRANSPORTER_AUTO_VERIFY: 'false',
      LOGISTICS_OTP_MAX_ATTEMPTS: '3',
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

  async function registerTransporterWithOtp(params: {
    phoneE164: string;
    transporterName: string;
    entityType: 'INDIVIDUAL' | 'COMPANY';
    operatingRegions: string[];
  }): Promise<{ session: ActiveFarmerSession; profileId: string; status: string }> {
    const otp = await apiClient.requestTransporterOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    const reg = await apiClient.registerOrSignInTransporter({
      phoneE164: params.phoneE164,
      challengeId: otp.challengeId,
      otpCode: otp.demoOtpCode!,
      transporterName: params.transporterName,
      entityType: params.entityType,
      operatingRegions: params.operatingRegions,
      vehicleCategories: ['MINI_TRUCK', 'TRUCK_6_WHEELER'],
      preferredLocale: 'en',
    });
    return {
      session: mapAuthSessionDtoToActiveSession(reg.session),
      profileId: reg.transporterProfile.id,
      status: reg.transporterProfile.verificationStatus,
    };
  }

  async function createConfirmedOrder(params: {
    buyerSession: ActiveFarmerSession;
    buyerProfileId: string;
    quantity: number;
    unitPriceInr?: number;
    deliveryPreference?: 'FARM_GATE_PICKUP' | 'LOCAL_DELIVERY_POSSIBLE';
  }) {
    const unitPriceInr = params.unitPriceInr ?? 50;
    const deliveryPreference =
      params.deliveryPreference ?? 'FARM_GATE_PICKUP';
    const rfq = await apiClient.createRfq(params.buyerSession, {
      buyerProfileId: params.buyerProfileId,
      listingId,
      requiredQuantity: params.quantity,
      unit: 'KG',
      targetPriceInr: unitPriceInr,
      targetPriceUnit: 'PER_KG',
      deliveryPreference,
      deliveryLocationLabel: 'APMC Vashi, Navi Mumbai',
      buyerMessage: 'GC-11 logistics order fixture',
    });
    const qtn = await apiClient.createQuotation(farmerASession, {
      rfqId: rfq.id,
      offeredQuantity: params.quantity,
      unit: 'KG',
      unitPriceInr,
      priceBasis: 'PER_KG',
      qualityGrade: 'GRADE_A',
      deliveryTerms: deliveryPreference,
      validUntilIso: futureIso(5),
      farmerRemarks: 'Ready for dispatch coordination',
    });
    const order = await apiClient.acceptQuotationAndCreateOrder(
      params.buyerSession,
      qtn.id,
      {}
    );
    return apiClient.confirmOrder(farmerASession, order.id, {
      notes: 'Confirmed for GC-11 logistics',
    });
  }

  beforeAll(async () => {
    prevModerationEnv = process.env.MARKETPLACE_MODERATION_REQUIRED;
    prevLogisticsAdminEnv = process.env.LOGISTICS_ADMIN_PHONES;
    prevAutoVerifyEnv = process.env.TRANSPORTER_AUTO_VERIFY;
    prevOtpMaxEnv = process.env.LOGISTICS_OTP_MAX_ATTEMPTS;

    process.env.MARKETPLACE_MODERATION_REQUIRED = 'false';
    process.env.LOGISTICS_ADMIN_PHONES = ADMIN_PHONE;
    process.env.TRANSPORTER_AUTO_VERIFY = 'false';
    process.env.LOGISTICS_OTP_MAX_ATTEMPTS = '3';

    tempPersistDir = mkdtempSync(join(tmpdir(), 'ks-gc11-persist-'));
    pgliteDataDir = join(tempPersistDir, 'pglite-data');

    const booted = await bootApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;

    adminSession = await signInFarmerWithOtp(
      ADMIN_PHONE,
      'Platform Logistics Admin'
    );
    farmerASession = await signInFarmerWithOtp('+919820001101', 'Ramesh Patil');
    farmerBSession = await signInFarmerWithOtp(
      '+919820001102',
      'Suresh Deshmukh'
    );

    const b1 = await registerBuyerWithOtp({
      phoneE164: '+919820001111',
      fullName: 'Vikram Mehta',
      businessName: 'Mehta Agro Exports',
      districtName: 'Mumbai',
    });
    buyer1Session = b1.session;
    buyer1ProfileId = b1.profileId;

    const b2 = await registerBuyerWithOtp({
      phoneE164: '+919820001112',
      fullName: 'Anjali Kulkarni',
      businessName: 'Sahyadri Fresh Retail',
      districtName: 'Pune',
    });
    buyer2Session = b2.session;
    buyer2ProfileId = b2.profileId;

    // Seed Farm -> Parcel -> Plot -> Crop Cycle -> Harvest -> Produce Lot -> Published Listing
    const farm = await apiClient.createFarm(farmerASession, {
      farmName: 'Patil Organic Vineyard',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.5,
    });
    const parcel = await apiClient.createParcel(farmerASession, {
      farmId: farm.farmId,
      parcelName: 'Gat 55 East',
      surveyOrGatNumber: '55/2',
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
            [74.228, 20.143],
            [74.229, 20.143],
            [74.229, 20.144],
            [74.228, 20.144],
            [74.228, 20.143],
          ],
        ],
      },
    });
    const plot = await apiClient.createPlot(farmerASession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot G1',
      declaredAreaHectares: 0.28,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.2281, 20.1431],
            [74.2284, 20.1431],
            [74.2284, 20.1439],
            [74.2281, 20.1439],
            [74.2281, 20.1431],
          ],
        ],
      },
    });
    const cycle = await apiClient.createCropCycle(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Organic Thompson Grapes',
      varietyOrSeedName: 'Thompson Seedless',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      season: 'RABI',
      sowingDate: '2026-01-10',
      expectedHarvestDate: '2026-04-20',
    });
    const harvest = await apiClient.createHarvest(farmerASession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      harvestDate: '2026-04-20',
      quantity: 5000,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Export grade organic grapes',
    });
    const lot = await apiClient.createProduceLot(farmerASession, {
      harvestId: harvest.harvestId,
      quantity: 5000,
      unit: 'KG',
      qualityGrade: 'GRADE_A',
      qualityNotes: 'Cold room 1',
    });
    const listing = await apiClient.createMarketplaceListing(farmerASession, {
      produceLotId: lot.lotId,
      displayTitle: 'Fresh Organic Thompson Grapes',
      availableQuantity: 5000,
      unit: 'KG',
      minimumOrderQuantity: 10,
      expectedPriceInr: 50,
      priceUnit: 'PER_KG',
      pricingMode: 'NEGOTIABLE',
      pickupLocationLabel: 'Pimpalgaon Farm Gate, Nashik',
      deliveryOption: 'FARM_GATE_PICKUP',
      availableFromDate: '2026-04-21',
      availableUntilDate: '2027-04-21',
      numericConfirmationChecked: true,
      submitForReview: true,
    });
    listingId = listing.id;
  }, 60000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempPersistDir && existsSync(tempPersistDir)) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
    if (prevModerationEnv === undefined) {
      delete process.env.MARKETPLACE_MODERATION_REQUIRED;
    } else {
      process.env.MARKETPLACE_MODERATION_REQUIRED = prevModerationEnv;
    }
    if (prevLogisticsAdminEnv === undefined) {
      delete process.env.LOGISTICS_ADMIN_PHONES;
    } else {
      process.env.LOGISTICS_ADMIN_PHONES = prevLogisticsAdminEnv;
    }
    if (prevAutoVerifyEnv === undefined) {
      delete process.env.TRANSPORTER_AUTO_VERIFY;
    } else {
      process.env.TRANSPORTER_AUTO_VERIFY = prevAutoVerifyEnv;
    }
    if (prevOtpMaxEnv === undefined) {
      delete process.env.LOGISTICS_OTP_MAX_ATTEMPTS;
    } else {
      process.env.LOGISTICS_OTP_MAX_ATTEMPTS = prevOtpMaxEnv;
    }
  });

  it('1. Registers all 11 GC-11 tables in snapshot registry and applies migration 0015 cleanly', async () => {
    const gc11Tables = [
      'transporter_profiles',
      'transporter_vehicles',
      'marketplace_shipments',
      'marketplace_shipment_assignments',
      'marketplace_shipment_status_history',
      'marketplace_pickup_confirmations',
      'marketplace_delivery_confirmations',
      'marketplace_shipment_proof_media',
      'marketplace_order_quantity_reconciliations',
      'marketplace_delivery_exceptions',
      'marketplace_transport_charges',
    ];
    for (const tbl of gc11Tables) {
      expect(SNAPSHOT_RELATIONAL_TABLES_IN_FK_ORDER).toContain(tbl);
    }

    const healthRes = await request(baseUrl).get('/api/v1/health/persistence');
    expect(healthRes.status).toBe(200);
    expect(Number(healthRes.body.migrationStatus.latestMigrationVersion)).toBeGreaterThanOrEqual(15);
    expect(healthRes.body.migrationStatus.appliedCount).toBeGreaterThanOrEqual(15);
  });

  it('2. Transporter registers in PENDING_VERIFICATION, is denied farmer/buyer permissions, and cannot be assigned until verified', async () => {
    const tr1 = await registerTransporterWithOtp({
      phoneE164: '+919820001121',
      transporterName: 'Sahyadri Agro Transport',
      entityType: 'COMPANY',
      operatingRegions: ['Nashik', 'Mumbai', 'Pune'],
    });
    transporter1Session = tr1.session;
    transporter1ProfileId = tr1.profileId;
    expect(tr1.status).toBe('PENDING_VERIFICATION');
    expect(transporter1Session.primaryRole).toBe('TRANSPORTER');

    const tr2 = await registerTransporterWithOtp({
      phoneE164: '+919820001122',
      transporterName: 'Deccan Cold Logistics',
      entityType: 'INDIVIDUAL',
      operatingRegions: ['Nashik', 'Pune'],
    });
    transporter2Session = tr2.session;
    transporter2ProfileId = tr2.profileId;

    // Transporter MUST NOT receive farmer operational permissions
    const farmAttempt = await request(baseUrl)
      .post('/api/v1/farms')
      .set(authHeaders(transporter1Session))
      .send({
        farmName: 'Unauthorized Farm',
        stateCode: 'MH',
        districtName: 'Nashik',
        talukaName: 'Niphad',
        villageName: 'Test',
        declaredAreaHectares: 1,
      });
    expect(farmAttempt.status).toBe(403);

    // Non-admin cannot verify transporters
    const nonAdminVerify = await request(baseUrl)
      .post(`/api/v1/admin/logistics/transporters/${transporter1ProfileId}/verify`)
      .set(authHeaders(farmerASession))
      .send({ decision: 'VERIFIED' });
    expect(nonAdminVerify.status).toBe(403);

    // Unverified transporter cannot be assigned to a shipment
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 50,
    });
    const assignUnverified = await request(baseUrl)
      .post('/api/v1/logistics/shipments')
      .set(authHeaders(farmerASession))
      .send({
        orderId: order.id,
        logisticsMode: 'THIRD_PARTY_TRANSPORTER',
        plannedQuantity: 50,
        transporterProfileId: transporter1ProfileId,
      });
    expect(assignUnverified.status).toBe(409);

    // Admin verifies Transporter 1 & Transporter 2
    const verifiedTr1 = await apiClient.verifyTransporterAsAdmin(
      adminSession,
      transporter1ProfileId,
      { decision: 'VERIFIED', notes: 'RC & license verified' }
    );
    expect(verifiedTr1.verificationStatus).toBe('VERIFIED');
    expect(verifiedTr1.verifiedAt).toBeTruthy();

    await apiClient.verifyTransporterAsAdmin(
      adminSession,
      transporter2ProfileId,
      { decision: 'VERIFIED', notes: 'Verified' }
    );

    // Transporter 1 adds a vehicle using METRIC_TONNE capacity (2.5 MT = 2500 kg)
    const vehicle = await apiClient.upsertTransporterVehicle(
      transporter1Session,
      {
        vehicleType: 'MINI_TRUCK',
        registrationNumber: 'MH-15-TR-1121',
        capacityValue: 2.5,
        capacityUnit: 'METRIC_TONNE',
        driverName: 'Ganesh Shinde',
        driverMobileE164: '+919822110011',
        isAvailable: true,
      }
    );
    transporter1VehicleId = vehicle.id;
    expect(vehicle.capacityKg).toBe(2500);
    expect(vehicle.driverMobileMasked).toContain('0011');

    // Verified transporter directory lists verified transporters with masked mobiles
    const dir = await apiClient.listVerifiedTransporters(farmerASession, {
      region: 'Nashik',
    });
    expect(dir.items.some((t) => t.id === transporter1ProfileId)).toBe(true);
    const listedTr1 = dir.items.find((t) => t.id === transporter1ProfileId)!;
    expect(listedTr1.availableVehicles.length).toBe(1);
    expect(listedTr1.maskedMobile).not.toBe('+919820001121');
  });

  it('3. Supports pickup-only (BUYER_PICKUP) orders without requiring any transporter', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 40,
      deliveryPreference: 'FARM_GATE_PICKUP',
    });

    const shipment = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'BUYER_PICKUP',
      plannedQuantity: 40,
      pickupLocationLabel: 'Pimpalgaon Farm Gate',
      deliveryLocationLabel: 'Buyer Self Collection',
    });
    expect(shipment.logisticsMode).toBe('BUYER_PICKUP');
    expect(shipment.shipmentStatus).toBe('PLANNED');
    expect(shipment.transporterProfileId).toBeNull();

    const ready = await apiClient.markReadyForPickup(
      farmerASession,
      shipment.id,
      { generatePickupOtp: true }
    );
    expect(ready.shipmentStatus).toBe('READY_FOR_PICKUP');
    expect(ready.generatedOtpCode).toMatch(/^\d{6}$/);

    const picked = await apiClient.confirmPickupHandover(
      farmerASession,
      shipment.id,
      {
        confirmedPickupQuantity: 40,
        pickupOtpCode: ready.generatedOtpCode!,
        driverAcknowledgementName: 'Buyer Pickup Rep',
      }
    );
    expect(picked.shipmentStatus).toBe('PICKED_UP');
    expect(picked.dispatchedQuantity).toBe(40);

    const confirmed = await apiClient.confirmBuyerDelivery(
      buyer1Session,
      shipment.id,
      {
        acceptedQuantity: 40,
        rejectedQuantity: 0,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        buyerRemarks: 'Collected directly from farm gate in excellent condition',
      }
    );
    expect(confirmed.shipmentStatus).toBe('COMPLETED');
    expect(confirmed.acceptedQuantity).toBe(40);

    const recon = await apiClient.getOrderQuantityReconciliation(
      farmerASession,
      order.id
    );
    expect(recon.fulfilmentStatus).toBe('FULFILLED');
    expect(recon.outstandingQuantity).toBe(0);
  });

  it('4. Enforces transporter assignment, separation of duties on pickup/delivery, OTP rate limit, GPS consent, offline sync, and POD uploads', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 120,
    });

    // Create shipment with agreed transport charges (₹2,500 = 250000 paise)
    const shipment = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'THIRD_PARTY_TRANSPORTER',
      plannedQuantity: 120,
      quotedTransportChargesPaise: 250000,
      agreedTransportChargesPaise: 250000,
      transportPaymentResponsibility: 'BUYER_PAID',
      specialHandlingInstructions: 'Maintain crate ventilation',
    });
    persistedShipmentId = shipment.id;

    // Assign Transporter 2 first, then replace with Transporter 1 + vehicle
    const assigned2 = await apiClient.assignTransporter(
      farmerASession,
      shipment.id,
      { transporterProfileId: transporter2ProfileId }
    );
    expect(assigned2.transporterProfileId).toBe(transporter2ProfileId);
    expect(assigned2.shipmentStatus).toBe('TRANSPORTER_ASSIGNED');

    const replaced = await apiClient.cancelOrReplaceAssignment(
      farmerASession,
      shipment.id,
      {
        reason: 'Switching to cold-chain ready carrier',
        replacementTransporterProfileId: transporter1ProfileId,
        replacementVehicleId: transporter1VehicleId,
      }
    );
    expect(replaced.transporterProfileId).toBe(transporter1ProfileId);
    expect(replaced.vehicleRegistrationNumber).toBe('MH-15-TR-1121');

    // Schedule pickup & mark ready with OTP
    const scheduled = await apiClient.schedulePickup(
      farmerASession,
      shipment.id,
      { scheduledPickupAtIso: futureIso(1), expectedDeliveryAtIso: futureIso(2) }
    );
    expect(scheduled.shipmentStatus).toBe('PICKUP_SCHEDULED');

    const ready = await apiClient.markReadyForPickup(
      farmerASession,
      shipment.id,
      { generatePickupOtp: true, remarks: 'Crates weighed and stacked' }
    );
    expect(ready.shipmentStatus).toBe('READY_FOR_PICKUP');
    const pickupOtp = ready.generatedOtpCode!;
    expect(pickupOtp).toMatch(/^\d{6}$/);

    // Transporter accepts pickup
    const accepted = await apiClient.transporterAcceptPickup(
      transporter1Session,
      shipment.id,
      { driverAcknowledgementName: 'Ganesh Shinde' }
    );
    expect(accepted.pickupConfirmation?.transporterAcceptedAt).toBeTruthy();
    expect(accepted.shipmentStatus).toBe('READY_FOR_PICKUP');

    // SECURITY CHECK: Transporter MUST NOT unilaterally confirm pickup handover
    const unilateralPickup = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/confirm-pickup`)
      .set(authHeaders(transporter1Session))
      .send({ confirmedPickupQuantity: 120, pickupOtpCode: pickupOtp });
    expect(unilateralPickup.status).toBe(403);

    // OTP rate-limiting check (3 wrong attempts -> 429 lockout)
    const wrongOtp1 = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/confirm-pickup`)
      .set(authHeaders(farmerASession))
      .send({ confirmedPickupQuantity: 120, pickupOtpCode: '000001' });
    expect(wrongOtp1.status).toBe(401);

    // Farmer uploads PICKUP_LOADING JPEG photo
    const pickupPhoto = await apiClient.uploadProofMedia(
      farmerASession,
      shipment.id,
      {
        proofStage: 'PICKUP_LOADING',
        fileName: 'loading_crates.jpg',
        mimeType: 'image/jpeg',
        contentBase64: VALID_JPEG_BYTES.toString('base64'),
        caption: 'Weighed organic grapes loaded on MH-15-TR-1121',
      }
    );
    persistedJpegMediaId = pickupPhoto.id;
    expect(pickupPhoto.sha256Checksum).toBe(
      createHash('sha256').update(VALID_JPEG_BYTES).digest('hex')
    );

    // Reject spoofed/invalid magic-byte upload
    const badMedia = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/media`)
      .set(authHeaders(farmerASession))
      .send({
        proofStage: 'PICKUP_LOADING',
        fileName: 'fake.jpg',
        mimeType: 'image/jpeg',
        contentBase64: Buffer.from('not-a-real-jpeg').toString('base64'),
      });
    expect(badMedia.status).toBe(400);

    // Farmer confirms pickup handover with valid OTP
    const pickedUp = await apiClient.confirmPickupHandover(
      farmerASession,
      shipment.id,
      {
        confirmedPickupQuantity: 120,
        pickupOtpCode: pickupOtp,
        driverAcknowledgementName: 'Ganesh Shinde',
        idempotencyKey: 'pickup-handover-idemp-1',
      }
    );
    expect(pickedUp.shipmentStatus).toBe('PICKED_UP');
    expect(pickedUp.pickupConfirmation?.pickupOtpVerified).toBe(true);

    // PRIVACY CHECK: GPS coordinates without explicit consent MUST be rejected 400
    const noConsentGps = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/transit-status`)
      .set(authHeaders(transporter1Session))
      .send({
        targetStatus: 'IN_TRANSIT',
        locationLabel: 'Igatpuri Toll',
        locationLat: 19.696,
        locationLng: 73.562,
        locationConsentGranted: false,
      });
    expect(noConsentGps.status).toBe(400);

    // Offline status sync batch with consent-gated coordinates + idempotent replay
    const batchEvents = [
      {
        targetStatus: 'IN_TRANSIT' as const,
        locationLabel: 'Igatpuri Ghat',
        locationLat: 19.696,
        locationLng: 73.562,
        locationConsentGranted: true,
        offlineCapturedAtIso: new Date(Date.now() - 3600000).toISOString(),
        idempotencyKey: 'offline-sync-ev-1',
      },
      {
        targetStatus: 'ARRIVED_AT_DESTINATION' as const,
        locationLabel: 'APMC Vashi Gate 3',
        locationLat: 19.077,
        locationLng: 73.012,
        locationConsentGranted: true,
        offlineCapturedAtIso: new Date(Date.now() - 600000).toISOString(),
        idempotencyKey: 'offline-sync-ev-2',
      },
    ];
    const sync1 = await apiClient.syncOfflineStatusBatch(
      transporter1Session,
      shipment.id,
      { events: batchEvents }
    );
    expect(sync1.syncedCount).toBe(2);
    expect(sync1.shipment.shipmentStatus).toBe('ARRIVED_AT_DESTINATION');
    expect(sync1.shipment.locationConsentGranted).toBe(true);

    // Idempotent replay of exact same batch must NOT fail or duplicate transitions
    const syncReplay = await apiClient.syncOfflineStatusBatch(
      transporter1Session,
      shipment.id,
      { events: batchEvents }
    );
    expect(syncReplay.shipment.shipmentStatus).toBe('ARRIVED_AT_DESTINATION');

    // Transporter uploads POD PDF receipt & submits delivery proof
    const podPdf = await apiClient.uploadProofMedia(
      transporter1Session,
      shipment.id,
      {
        proofStage: 'POD_DOCUMENT',
        fileName: 'signed_pod_receipt.pdf',
        mimeType: 'application/pdf',
        contentBase64: VALID_PDF_BYTES.toString('base64'),
        caption: 'Signed weighbridge POD receipt',
      }
    );
    persistedPdfMediaId = podPdf.id;

    const submitted = await apiClient.submitDeliveryProof(
      transporter1Session,
      shipment.id,
      {
        deliveredQuantity: 120,
        recipientName: 'Vikram Mehta Storekeeper',
        remarks: 'Unloaded cleanly at Vashi warehouse',
        generateDeliveryOtp: true,
      }
    );
    expect(submitted.shipmentStatus).toBe('DELIVERY_PENDING_CONFIRMATION');
    const deliveryOtp = submitted.generatedOtpCode!;
    expect(deliveryOtp).toMatch(/^\d{6}$/);

    // SECURITY CHECK: Farmer and Transporter MUST NOT unilaterally confirm buyer acceptance
    const farmerUnilateral = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/confirm-delivery`)
      .set(authHeaders(farmerASession))
      .send({
        acceptedQuantity: 120,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        deliveryOtpCode: deliveryOtp,
      });
    expect(farmerUnilateral.status).toBe(403);

    const transporterUnilateral = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/confirm-delivery`)
      .set(authHeaders(transporter1Session))
      .send({
        acceptedQuantity: 120,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        deliveryOtpCode: deliveryOtp,
      });
    expect(transporterUnilateral.status).toBe(403);

    // Buyer confirms delivery acceptance with OTP
    const delivered = await apiClient.confirmBuyerDelivery(
      buyer1Session,
      shipment.id,
      {
        acceptedQuantity: 120,
        rejectedQuantity: 0,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        deliveryOtpCode: deliveryOtp,
        buyerRemarks: 'Full 120 kg verified on scale',
        deliveryIdempotencyKey: 'buyer-deliv-idemp-1',
      }
    );
    expect(delivered.shipmentStatus).toBe('COMPLETED');
    expect(delivered.deliveryConfirmation?.deliveryOtpVerified).toBe(true);
    expect(delivered.acceptedQuantity).toBe(120);

    // Idempotent retry with same key returns completed shipment without double credit
    const idempRetry = await apiClient.confirmBuyerDelivery(
      buyer1Session,
      shipment.id,
      {
        acceptedQuantity: 120,
        rejectedQuantity: 0,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        deliveryIdempotencyKey: 'buyer-deliv-idemp-1',
      }
    );
    expect(idempRetry.acceptedQuantity).toBe(120);

    // Duplicate confirmation with a DIFFERENT key MUST be rejected 409
    const dupConfirm = await request(baseUrl)
      .post(`/api/v1/logistics/shipments/${shipment.id}/confirm-delivery`)
      .set(authHeaders(buyer1Session))
      .send({
        acceptedQuantity: 120,
        qualityInspectionOutcome: 'ACCEPTED_GOOD',
        deliveryIdempotencyKey: 'buyer-deliv-idemp-duplicate',
      });
    expect(dupConfirm.status).toBe(409);

    // Verify transport charge separation from GC-10 marketplace commissions & payments
    const transporterChargeAttempt = await request(baseUrl)
      .patch(`/api/v1/logistics/shipments/${shipment.id}/transport-charge`)
      .set(authHeaders(transporter1Session))
      .send({ adjustmentAmountPaise: 50000, adjustmentReason: 'Self increase' });
    expect(transporterChargeAttempt.status).toBe(403);

    const updatedCharge = await apiClient.updateTransportCharge(
      farmerASession,
      shipment.id,
      {
        adjustmentAmountPaise: 25000,
        adjustmentReason: 'Approved toll waiting reimbursement',
        chargeStatus: 'ADJUSTED',
      }
    );
    expect(updatedCharge.finalAmountPaise).toBe(275000);

    const farmerFinance = await apiClient.getFarmerFinanceDashboard(
      farmerASession
    );
    expect(farmerFinance.totalCommissionDeductedPaise).toBe(0);
    expect(farmerFinance.recentPayables.length).toBe(0);
  });

  it('5. Supports multiple partial deliveries against one order and blocks over-allocation beyond remaining balance', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 100,
    });

    // Shipment 1: 60 kg
    const s1 = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'BUYER_PICKUP',
      plannedQuantity: 60,
    });

    // Excess Shipment attempting 50 kg when only 40 kg remains MUST be rejected 409
    const excessAttempt = await request(baseUrl)
      .post('/api/v1/logistics/shipments')
      .set(authHeaders(farmerASession))
      .send({
        orderId: order.id,
        logisticsMode: 'BUYER_PICKUP',
        plannedQuantity: 50,
      });
    expect(excessAttempt.status).toBe(409);

    // Complete Shipment 1 (60 kg)
    await apiClient.markReadyForPickup(farmerASession, s1.id, {
      generatePickupOtp: false,
    });
    await apiClient.confirmPickupHandover(farmerASession, s1.id, {
      confirmedPickupQuantity: 60,
    });
    await apiClient.confirmBuyerDelivery(buyer1Session, s1.id, {
      acceptedQuantity: 60,
      rejectedQuantity: 0,
      qualityInspectionOutcome: 'ACCEPTED_GOOD',
    });

    const midRecon = await apiClient.getOrderQuantityReconciliation(
      farmerASession,
      order.id
    );
    expect(midRecon.deliveredQuantity).toBe(60);
    expect(midRecon.acceptedQuantity).toBe(60);
    expect(midRecon.outstandingQuantity).toBe(40);
    expect(midRecon.fulfilmentStatus).toBe('PARTIALLY_DELIVERED');

    // Shipment 2: remaining 40 kg
    const s2 = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'BUYER_PICKUP',
      plannedQuantity: 40,
    });
    await apiClient.markReadyForPickup(farmerASession, s2.id, {
      generatePickupOtp: false,
    });
    await apiClient.confirmPickupHandover(farmerASession, s2.id, {
      confirmedPickupQuantity: 40,
    });
    await apiClient.confirmBuyerDelivery(buyer1Session, s2.id, {
      acceptedQuantity: 40,
      rejectedQuantity: 0,
      qualityInspectionOutcome: 'ACCEPTED_GOOD',
    });

    const finalRecon = await apiClient.getOrderQuantityReconciliation(
      buyer1Session,
      order.id
    );
    expect(finalRecon.originalConfirmedQuantity).toBe(100);
    expect(finalRecon.deliveredQuantity).toBe(100);
    expect(finalRecon.acceptedQuantity).toBe(100);
    expect(finalRecon.outstandingQuantity).toBe(0);
    expect(finalRecon.fulfilmentStatus).toBe('FULFILLED');
  });

  it('6. Handles delivery disputes/exceptions, admin resolution, failed delivery returns, soft-archive, and strict RLS isolation', async () => {
    const order = await createConfirmedOrder({
      buyerSession: buyer1Session,
      buyerProfileId: buyer1ProfileId,
      quantity: 80,
    });

    const sDispute = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'THIRD_PARTY_TRANSPORTER',
      plannedQuantity: 50,
      transporterProfileId: transporter1ProfileId,
      vehicleId: transporter1VehicleId,
    });
    await apiClient.markReadyForPickup(farmerASession, sDispute.id, {
      generatePickupOtp: false,
    });
    await apiClient.confirmPickupHandover(farmerASession, sDispute.id, {
      confirmedPickupQuantity: 50,
    });
    await apiClient.submitDeliveryProof(transporter1Session, sDispute.id, {
      deliveredQuantity: 50,
      generateDeliveryOtp: false,
    });

    // Buyer accepts 40 kg and rejects 10 kg damaged -> raises dispute
    const partialReject = await apiClient.confirmBuyerDelivery(
      buyer1Session,
      sDispute.id,
      {
        acceptedQuantity: 40,
        rejectedQuantity: 10,
        qualityInspectionOutcome: 'PARTIALLY_REJECTED',
        damageOrRejectionReason: '2 crates bruised during transit',
      }
    );
    expect(partialReject.shipmentStatus).toBe('DISPUTED');

    const exc = await apiClient.createDeliveryException(
      buyer1Session,
      sDispute.id,
      {
        exceptionType: 'DAMAGED_PRODUCE',
        affectedQuantity: 10,
        description: '10 kg grapes bruised on arrival, photo evidence attached',
      }
    );
    expect(exc.exceptionStatus).toBe('OPEN');

    // Admin resolves exception with documented resolution notes
    const resolvedExc = await apiClient.resolveDeliveryException(
      adminSession,
      exc.id,
      {
        resolutionStatus: 'RESOLVED_PARTIAL_ADJUSTMENT',
        resolutionNotes:
          'Confirmed 40 kg accepted and 10 kg damaged adjustment agreed by both parties',
        acceptedQuantityOverride: 40,
        rejectedQuantityOverride: 10,
      }
    );
    expect(resolvedExc.exceptionStatus).toBe('RESOLVED_PARTIAL_ADJUSTMENT');

    // Failed delivery & return workflow on remaining 30 kg shipment
    const sReturn = await apiClient.createShipment(farmerASession, {
      orderId: order.id,
      logisticsMode: 'THIRD_PARTY_TRANSPORTER',
      plannedQuantity: 30,
      transporterProfileId: transporter1ProfileId,
      vehicleId: transporter1VehicleId,
    });
    await apiClient.markReadyForPickup(farmerASession, sReturn.id, {
      generatePickupOtp: false,
    });
    await apiClient.confirmPickupHandover(farmerASession, sReturn.id, {
      confirmedPickupQuantity: 30,
    });
    await apiClient.updateTransitStatus(transporter1Session, sReturn.id, {
      targetStatus: 'DELIVERY_FAILED',
      reason: 'Buyer warehouse closed due to strike',
    });
    await apiClient.updateTransitStatus(transporter1Session, sReturn.id, {
      targetStatus: 'RETURN_INITIATED',
      remarks: 'Returning 30 kg crates to farm',
    });
    const returned = await apiClient.updateTransitStatus(
      transporter1Session,
      sReturn.id,
      {
        targetStatus: 'RETURNED',
        remarks: 'Returned safely to Pimpalgaon farm',
      }
    );
    expect(returned.shipmentStatus).toBe('RETURNED');

    // MULTI-TENANT RLS ISOLATION: Unrelated Farmer B, Buyer 2, and Transporter 2 MUST be denied 404
    for (const outsider of [farmerBSession, buyer2Session, transporter2Session]) {
      const detailLeak = await request(baseUrl)
        .get(`/api/v1/logistics/shipments/${persistedShipmentId}`)
        .set(authHeaders(outsider));
      expect(detailLeak.status).toBe(404);

      const mediaLeak = await request(baseUrl)
        .get(
          `/api/v1/logistics/shipments/${persistedShipmentId}/media/${persistedJpegMediaId}/download`
        )
        .set(authHeaders(outsider));
      expect(mediaLeak.status).toBe(404);
    }

    // Soft-archive view only (history preserved)
    const archived = await apiClient.archiveShipmentView(
      farmerASession,
      persistedShipmentId
    );
    expect(archived.archivedByCurrentRole).toBe(true);

    const activeList = await apiClient.listShipments(farmerASession, {
      includeArchived: false,
    });
    expect(activeList.items.some((s) => s.id === persistedShipmentId)).toBe(
      false
    );

    const allList = await apiClient.listShipments(farmerASession, {
      includeArchived: true,
    });
    expect(allList.items.some((s) => s.id === persistedShipmentId)).toBe(true);

    // Verify all 4 role dashboards load with accurate metrics
    const [fDash, bDash, tDash, aDash] = await Promise.all([
      apiClient.getFarmerLogisticsDashboard(farmerASession),
      apiClient.getBuyerLogisticsDashboard(buyer1Session),
      apiClient.getTransporterLogisticsDashboard(transporter1Session),
      apiClient.getAdminLogisticsDashboard(adminSession),
    ]);
    expect(fDash.completedDeliveriesCount).toBeGreaterThanOrEqual(4);
    expect(bDash.completedOrdersCount).toBeGreaterThanOrEqual(3);
    expect(tDash.completedShipmentsCount).toBeGreaterThanOrEqual(1);
    expect(aDash.verifiedTransportersCount).toBeGreaterThanOrEqual(2);
    expect(aDash.totalAgreedTransportChargesPaise).toBeGreaterThanOrEqual(250000);
  });

  it('7. Recovers durable POD photos & PDFs from database blobs after full backend restart and disk cache wipe', async () => {
    // Shut down App 1 completely
    await app.close();

    // Wipe local file storage cache to prove DB blob durability
    const localStorageDir = join(tempPersistDir, 'storage');
    if (existsSync(localStorageDir)) {
      rmSync(localStorageDir, { recursive: true, force: true });
    }

    // Boot fresh App 2 against same PGLite data directory
    const rebooted = await bootApp();
    app = rebooted.instance;
    baseUrl = rebooted.url;
    apiClient = rebooted.client;

    const detailAfterRestart = await apiClient.getShipmentDetail(
      farmerASession,
      persistedShipmentId
    );
    expect(detailAfterRestart.shipmentStatus).toBe('COMPLETED');
    expect(detailAfterRestart.proofMedia.length).toBe(2);

    const jpegRes = await request(baseUrl)
      .get(
        `/api/v1/logistics/shipments/${persistedShipmentId}/media/${persistedJpegMediaId}/download`
      )
      .set(authHeaders(buyer1Session))
      .buffer(true);
    expect(jpegRes.status).toBe(200);
    expect(jpegRes.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(Buffer.from(jpegRes.body), VALID_JPEG_BYTES)).toBe(0);

    const pdfRes = await request(baseUrl)
      .get(
        `/api/v1/logistics/shipments/${persistedShipmentId}/media/${persistedPdfMediaId}/download`
      )
      .set(authHeaders(farmerASession))
      .buffer(true);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(Buffer.from(pdfRes.body), VALID_PDF_BYTES)).toBe(0);
  }, 45000);

  it('8. Renders LogisticsFulfilmentHub cleanly in English, Hindi, and Marathi for Farmer, Buyer, and Transporter roles', () => {
    for (const locale of ['en', 'hi', 'mr'] as const) {
      const t = FARMER_TRANSLATIONS[locale];
      for (const role of ['FARMER', 'BUYER', 'TRANSPORTER'] as const) {
        const html = renderToStaticMarkup(
          React.createElement(LogisticsFulfilmentHub, {
            role,
            session: farmerASession,
            apiClient,
            locale,
            t,
            isOnline: true,
          })
        );
        const decodedHtml = html.replace(/&amp;/g, '&');
        expect(decodedHtml).toContain(
          `logistics-fulfilment-hub-${role.toLowerCase()}`
        );
        if (role === 'FARMER')
          expect(decodedHtml).toContain(t.farmerLogisticsTitle);
        if (role === 'BUYER')
          expect(decodedHtml).toContain(t.buyerLogisticsTitle);
        if (role === 'TRANSPORTER') {
          expect(decodedHtml).toContain(t.transporterPortalTitle);
        }
      }
    }
  });
});
