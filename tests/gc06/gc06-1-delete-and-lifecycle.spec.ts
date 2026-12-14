import 'reflect-metadata';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import { DatabaseFoundationService } from '../../src/backend/foundation/database/database-foundation.service';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import { ActionConfirmationModal } from '../../src/frontend/components/ActionConfirmationModal';
import {
  ActivityMediaLightbox,
  mapActivityAttachmentToLightboxItem,
} from '../../src/frontend/components/ActivityMediaLightbox';
import { CropActivityTimelineModal } from '../../src/frontend/components/CropActivitySection';
import { ProduceLotsManagementScreen } from '../../src/frontend/components/HarvestProduceSection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

function buildSyntheticMp4Buffer(payloadSize = 2048): Buffer {
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    0x00, 0x00, 0x02, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32,
  ]);
  const moov = Buffer.from([
    0x00, 0x00, 0x00, 0x10, 0x6d, 0x6f, 0x6f, 0x76, 0x00, 0x00, 0x00, 0x08,
    0x66, 0x72, 0x65, 0x65,
  ]);
  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(8 + payloadSize, 0);
  mdatHeader.write('mdat', 4, 'ascii');
  const mdatPayload = Buffer.alloc(payloadSize);
  for (let i = 0; i < payloadSize; i += 1) {
    mdatPayload[i] = (i * 19 + 7) & 0xff;
  }
  return Buffer.concat([ftyp, moov, mdatHeader, mdatPayload]);
}

describe('GC-06.1 — Production Media Ceiling, Delete Workflows, Dependency Guards & Audit', () => {
  let app: INestApplication;
  let db: DatabaseFoundationService;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  async function signInWithOtp(
    client: KrishiSetuApiClient,
    params: {
      phoneE164: string;
      farmerName: string;
      primaryRole?:
        | 'FARM_OPERATOR'
        | 'FARM_MANAGER'
        | 'FAMILY_MEMBER'
        | 'WORKER'
        | 'LAND_OWNER';
    }
  ): Promise<ActiveFarmerSession> {
    const reqRes = await client.requestLoginOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    expect(reqRes.devTestOtpCode).toMatch(/^\d{6}$/);
    const verifyRes = await client.verifyLoginOtp({
      challengeId: reqRes.challengeId,
      phoneE164: params.phoneE164,
      otpCode: reqRes.devTestOtpCode!,
      farmerName: params.farmerName,
      primaryRole: params.primaryRole ?? 'FARM_OPERATOR',
      preferredLocale: 'en',
    });
    return mapAuthSessionDtoToActiveSession(verifyRes, 'en');
  }

  async function setupHierarchy(
    client: KrishiSetuApiClient,
    session: ActiveFarmerSession,
    tag: string
  ) {
    const farm = await client.createFarm(session, {
      farmName: `Delete Test Farm ${tag}`,
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 6.0,
    });
    const parcel = await client.createParcel(session, {
      farmId: farm.farmId,
      parcelName: `North Parcel ${tag}`,
      surveyOrGatNumber: `GAT-${tag}`,
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Pimpalgaon',
      declaredAreaHectares: 4.17,
      boundaryGeoJson: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [73.98, 20.17],
              [73.982, 20.17],
              [73.982, 20.1718],
              [73.98, 20.1718],
              [73.98, 20.17],
            ],
          ],
        ],
      },
      relationshipType: 'OWNER',
    });
    const plot = await client.createPlot(session, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: `Plot ${tag}`,
      soilType: 'BLACK_COTTON',
      irrigationSource: 'DRIP',
      declaredAreaHectares: 1.39,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [73.9802, 20.1702],
            [73.9814, 20.1702],
            [73.9814, 20.1712],
            [73.9802, 20.1712],
            [73.9802, 20.1702],
          ],
        ],
      },
    });
    const crop = await client.createCropCycle(session, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Tomato',
      cropCategory: 'VEGETABLES_HORTICULTURE',
      varietyOrSeedName: 'Abhinav',
      season: 'RABI',
      sowingDate: '2026-10-10',
      expectedHarvestDate: '2027-01-15',
    });
    return { farm, parcel, plot, crop };
  }

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc061-media-'));
    pgliteDataDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc061-pg-'));
    // Intentionally configure an oversized video env limit (50 MiB) to prove server caps at 20 MiB
    app = await createFoundationApp({
      NODE_ENV: 'test',
      DEPLOYMENT_MODE: 'SAAS_SHARED',
      ADAPTER_MODE: 'local_mock',
      DB_ENGINE_MODE: 'pglite_wasm',
      PGLITE_DATA_DIR: pgliteDataDir,
      LOCAL_STORAGE_PERSIST_DIR: tempPersistDir,
      KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
      ACTIVITY_VIDEO_MAX_BYTES: String(50 * 1024 * 1024),
    });
    await app.init();
    db = app.get(DatabaseFoundationService);
    const server = await app.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiClient = new KrishiSetuApiClient(baseUrl);
  }, 60_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    for (const dir of [tempPersistDir, pgliteDataDir]) {
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('1. Caps ACTIVITY_VIDEO_MAX_BYTES at the 20 MiB storage_object_blobs ceiling even when env requests 50 MiB', async () => {
    const owner = await signInWithOtp(apiClient, {
      phoneE164: '+919822061001',
      farmerName: 'Policy Farmer',
    });
    const policy = await apiClient.getActivityMediaPolicy(owner);
    expect(policy.maxPhotoBytes).toBe(10 * 1024 * 1024);
    expect(policy.maxVideoBytes).toBe(20 * 1024 * 1024);
    expect(policy.supportedVideoMimeTypes).toContain('video/mp4');
  });

  it('2. Deletes activity photos & MP4 videos cleanly: 404 on content/stream, revokes playback tokens, deletes unshared blob, preserves shared blob, supports idempotent retry & re-upload, and logs audit', async () => {
    const owner = await signInWithOtp(apiClient, {
      phoneE164: '+919822061002',
      farmerName: 'Media Delete Farmer',
    });
    const { plot, crop } = await setupHierarchy(apiClient, owner, 'M1');

    const activity = await apiClient.recordActivity(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'PEST_CONTROL',
      activityDate: '2026-11-15',
      descriptionNotes: 'Morning fungicide spray check',
      photos: [
        {
          fileName: 'leaf_photo.png',
          mimeType: 'image/png',
          base64Content: VALID_PNG_BYTES.toString('base64'),
          caption: 'Leaf inspection',
        },
      ],
    });
    const photo = activity.photos[0];
    expect(photo).toBeTruthy();

    const mp4Buf = buildSyntheticMp4Buffer(3072);
    const uploadedVideoRes = await request(baseUrl)
      .post(`/api/v1/activities/${activity.activityId}/media`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .set('Content-Type', 'video/mp4')
      .set('x-file-name', 'spray_clip.mp4')
      .set('x-media-duration-seconds', '12.5')
      .send(mp4Buf)
      .expect(201);
    const video = uploadedVideoRes.body as {
      photoId: string;
      storageReference: string;
      fileName: string;
    };

    // Mint a valid playback token and prove HTTP 206 streaming works BEFORE delete
    const tokenRes = await apiClient.createActivityMediaPlaybackToken(
      owner,
      activity.activityId,
      video.photoId
    );
    const preStream = await request(baseUrl)
      .get(tokenRes.streamUrl.replace(baseUrl, ''))
      .set('Range', 'bytes=0-63')
      .expect(206);
    expect(preStream.headers['content-range']).toMatch(/^bytes 0-63\//);

    // Verify blob exists in public.storage_object_blobs before delete
    const preBlob = await db.queryAsAppUser<{ scoped_object_key: string }>(
      `SELECT scoped_object_key FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [video.storageReference]
    );
    expect(preBlob.rows.length).toBe(1);

    // Delete the video with an explicit reason
    const delVideo = await apiClient.deleteActivityMedia(
      owner,
      activity.activityId,
      video.photoId,
      'Uploaded wrong clip'
    );
    expect(delVideo.deleted).toBe(true);
    expect(delVideo.alreadyDeleted).toBe(false);
    expect(delVideo.storageBinaryDeleted).toBe(true);
    expect(delVideo.sharedBinaryPreserved).toBe(false);
    expect(delVideo.reason).toBe('Uploaded wrong clip');

    // Old playback token is immediately rejected (404)
    await request(baseUrl)
      .get(tokenRes.streamUrl.replace(baseUrl, ''))
      .set('Range', 'bytes=0-63')
      .expect(404);

    // Direct authenticated stream & content endpoints return 404
    await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/media/${video.photoId}/stream`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(404);
    await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${video.photoId}/content`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(404);

    // Underlying blob was purged from public.storage_object_blobs
    const postBlob = await db.queryAsAppUser<{ scoped_object_key: string }>(
      `SELECT scoped_object_key FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [video.storageReference]
    );
    expect(postBlob.rows.length).toBe(0);

    // List activities no longer shows deleted video, still shows photo
    const listAfter = await apiClient.listActivities(owner, {
      plotId: plot.plotId,
    });
    const refreshedAct = listAfter.items.find(
      (a) => a.activityId === activity.activityId
    );
    expect(refreshedAct?.photos.map((p) => p.photoId)).toEqual([photo.photoId]);

    // Idempotent retry returns 200 with alreadyDeleted: true
    const delVideoRetry = await apiClient.deleteActivityMedia(
      owner,
      activity.activityId,
      video.photoId
    );
    expect(delVideoRetry.deleted).toBe(true);
    expect(delVideoRetry.alreadyDeleted).toBe(true);

    // Audit event persisted in domain_audit_events
    const auditRows = await db.withTenantTransaction(owner.tenantId, (tx) =>
      tx.query<{
        actor_user_id: string;
        action_type: string;
        payload_json: Record<string, unknown>;
      }>(
        `SELECT actor_user_id, action_type, payload_json
         FROM public.domain_audit_events
         WHERE tenant_id = $1::UUID
           AND entity_type = 'FARM_ACTIVITY_MEDIA'
           AND entity_id = $2::UUID
           AND action_type = 'ACTIVITY_MEDIA_DELETED'`,
        [owner.tenantId, video.photoId]
      )
    );
    expect(auditRows.rows.length).toBe(1);
    expect(auditRows.rows[0].actor_user_id).toBe(owner.userId);
    expect(auditRows.rows[0].payload_json.reason).toBe('Uploaded wrong clip');

    // Re-uploading the EXACT same MP4 file succeeds after deletion (SHA-256 tombstoning works)
    const reuploadRes = await request(baseUrl)
      .post(`/api/v1/activities/${activity.activityId}/media`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .set('Content-Type', 'video/mp4')
      .set('x-file-name', 'spray_clip_reupload.mp4')
      .send(mp4Buf)
      .expect(201);
    expect(reuploadRes.body.photoId).not.toBe(video.photoId);

    // Shared binary preservation test: create a second active reference pointing to photo's scoped_object_key
    await db.withTenantTransaction(owner.tenantId, async (tx) => {
      const otherAct = await tx.query<{ id: string }>(
        `SELECT id FROM public.farm_activities WHERE tenant_id = $1::UUID LIMIT 1`,
        [owner.tenantId]
      );
      await tx.query(
        `INSERT INTO public.farm_activity_photos (
          id, tenant_id, farm_activity_id, storage_object_key, scoped_object_key,
          file_name, mime_type, size_bytes, sha256_checksum, uploaded_by_user_id
        ) VALUES (
          '01950000-0000-7000-8000-000000009901'::UUID, $1::UUID, $2::UUID, $3, $4,
          'shared_ref.png', 'image/png', $5, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', $6::UUID
        )`,
        [
          owner.tenantId,
          otherAct.rows[0].id,
          photo.objectKey,
          photo.storageReference,
          photo.sizeBytes,
          owner.userId,
        ]
      );
    });

    const delSharedPhoto = await apiClient.deleteActivityMedia(
      owner,
      activity.activityId,
      photo.photoId
    );
    expect(delSharedPhoto.deleted).toBe(true);
    expect(delSharedPhoto.sharedBinaryPreserved).toBe(true);
    expect(delSharedPhoto.storageBinaryDeleted).toBe(false);

    // Blob is STILL present in storage_object_blobs because the other active reference needs it
    const sharedBlobStillThere = await db.queryAsAppUser<{ scoped_object_key: string }>(
      `SELECT scoped_object_key FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [photo.storageReference]
    );
    expect(sharedBlobStillThere.rows.length).toBe(1);
  });

  it('3. Archives erroneous farm activity with media cascade, and blocks deleting activities linked to harvests or completed crop cycles', async () => {
    const owner = await signInWithOtp(apiClient, {
      phoneE164: '+919822061003',
      farmerName: 'Activity Archive Farmer',
    });
    const { plot, crop } = await setupHierarchy(apiClient, owner, 'A1');

    // A) Erroneous activity with photo -> archived cleanly
    const wrongAct = await apiClient.recordActivity(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-11-18',
      descriptionNotes: 'Duplicate entry by mistake',
      photos: [
        {
          fileName: 'erroneous.png',
          mimeType: 'image/png',
          base64Content: VALID_PNG_BYTES.toString('base64'),
        },
      ],
    });
    const wrongPhotoId = wrongAct.photos[0].photoId;
    const wrongPhotoRef = wrongAct.photos[0].storageReference;
    const wrongToken = await apiClient.createActivityMediaPlaybackToken(
      owner,
      wrongAct.activityId,
      wrongPhotoId
    );

    const archived = await apiClient.archiveActivity(
      owner,
      wrongAct.activityId,
      'Duplicate entry'
    );
    expect(archived.archived).toBe(true);
    expect(archived.alreadyArchived).toBe(false);
    expect(archived.archivedMediaCount).toBe(1);
    expect(archived.deletedBinaryCount).toBe(1);

    // Playback token & activity detail are gone (404), blob removed
    await request(baseUrl)
      .get(wrongToken.streamUrl.replace(baseUrl, ''))
      .expect(404);
    await request(baseUrl)
      .get(`/api/v1/activities/${wrongAct.activityId}`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(404);
    const purgedBlob = await db.queryAsAppUser<{ scoped_object_key: string }>(
      `SELECT scoped_object_key FROM public.storage_object_blobs WHERE scoped_object_key = $1`,
      [wrongPhotoRef]
    );
    expect(purgedBlob.rows.length).toBe(0);

    // Idempotent retry
    const retryArch = await apiClient.archiveActivity(owner, wrongAct.activityId);
    expect(retryArch.archived).toBe(true);
    expect(retryArch.alreadyArchived).toBe(true);

    // B) Activity linked to a harvest -> blocked (409)
    const harvestRes = await apiClient.createHarvest(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      harvestDate: '2026-12-01',
      harvestType: 'PARTIAL_HARVEST',
      quantity: 250,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'First picking',
    });
    expect(harvestRes.linkedFarmActivityId).toBeTruthy();

    const blockedHarvestAct = await request(baseUrl)
      .delete(`/api/v1/activities/${harvestRes.linkedFarmActivityId}`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .send({ reason: 'Try delete linked' })
      .expect(409);
    expect(blockedHarvestAct.body.errorCode).toBe('ERR_ACTIVITY_LINKED_TO_HARVEST');

    // C) Activity in COMPLETED crop cycle -> blocked (409)
    const lockedAct = await apiClient.recordActivity(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'IRRIGATION',
      activityDate: '2026-11-22',
      descriptionNotes: 'Final irrigation before completion',
    });
    await apiClient.completeCropCycle(owner, crop.cropCycleId, '2026-12-05');

    const blockedCompletedAct = await request(baseUrl)
      .delete(`/api/v1/activities/${lockedAct.activityId}`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(409);
    expect(blockedCompletedAct.body.errorCode).toBe(
      'ERR_ACTIVITY_COMPLETED_CROP_CYCLE_LOCKED'
    );
  });

  it('4. Enforces dependency-checked archive/cancel/close across Crop Cycle, Produce Lot, Plot, Parcel, and Farm with idempotency & audit', async () => {
    const owner = await signInWithOtp(apiClient, {
      phoneE164: '+919822061004',
      farmerName: 'Lifecycle Guard Farmer',
    });
    const { farm, parcel, plot, crop } = await setupHierarchy(
      apiClient,
      owner,
      'L1'
    );

    const harvest = await apiClient.createHarvest(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      harvestDate: '2026-11-25',
      harvestType: 'PARTIAL_HARVEST',
      quantity: 400,
      unit: 'KG',
      estimatedQualityGrade: 'GRADE_A',
      harvestNotes: 'Main tomato harvest',
    });
    const lot = await apiClient.createProduceLot(owner, {
      harvestId: harvest.harvestId,
      quantity: 150,
      unit: 'KG',
      separationBasis: 'QUALITY',
      qualityGrade: 'GRADE_A',
      farmerNotes: 'Crate batch 1',
    });

    // 1. Crop cycle with harvest CANNOT be cancelled (409)
    const cancelBlocked = await request(baseUrl)
      .post(`/api/v1/crop-cycles/${crop.cropCycleId}/cancel`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .send({ reason: 'Mistake' })
      .expect(409);
    expect(cancelBlocked.body.errorCode).toBe(
      'ERR_CROP_CYCLE_HAS_HARVESTS_USE_COMPLETE'
    );

    // 2. Plot, Parcel, and Farm CANNOT be archived while active crop & open lot exist (409)
    const plotBlocked = await request(baseUrl)
      .post(`/api/v1/plots/${plot.plotId}/archive`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(409);
    expect(plotBlocked.body.errorCode).toBe('ERR_PLOT_HAS_ACTIVE_DEPENDENCIES');

    const parcelBlocked = await request(baseUrl)
      .post(`/api/v1/parcels/${parcel.parcelId}/archive`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(409);
    expect(parcelBlocked.body.errorCode).toBe(
      'ERR_PARCEL_HAS_ACTIVE_DEPENDENCIES'
    );

    const farmBlocked = await request(baseUrl)
      .post(`/api/v1/farms/${farm.farmId}/archive`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .expect(409);
    expect(farmBlocked.body.errorCode).toBe('ERR_FARM_HAS_ACTIVE_DEPENDENCIES');

    // PATCH routes also enforce the same dependency guard
    await request(baseUrl)
      .patch(`/api/v1/farms/${farm.farmId}`)
      .set('Authorization', `Bearer ${owner.sessionToken}`)
      .send({ farmStatus: 'ARCHIVED' })
      .expect(409);

    // 3. Complete crop cycle, then close produce lot (preserving harvest allocation)
    await apiClient.completeCropCycle(owner, crop.cropCycleId, '2026-12-01');
    const closedLot = await apiClient.closeProduceLot(
      owner,
      lot.lotId,
      'Batch consumed locally'
    );
    expect(closedLot.lotStatus).toBe('CLOSED');
    expect(closedLot.alreadyClosed).toBe(false);

    // Harvest reconciliation remains intact (150 kg allocated out of 400 kg)
    const refreshedHarvest = await apiClient.getHarvest(
      owner,
      harvest.harvestId
    );
    expect(refreshedHarvest.reconciliation.allocatedToLotsQuantity).toBe(150);

    // Idempotent lot close
    const closedLotRetry = await apiClient.closeProduceLot(owner, lot.lotId);
    expect(closedLotRetry.alreadyClosed).toBe(true);

    // 4. Now archive Plot -> Parcel -> Farm cleanly in bottom-up order
    const archPlot = await apiClient.archivePlot(
      owner,
      plot.plotId,
      'Seasonal restructuring'
    );
    expect(archPlot.plotStatus).toBe('ARCHIVED');
    expect(archPlot.alreadyArchived).toBe(false);
    expect((await apiClient.archivePlot(owner, plot.plotId)).alreadyArchived).toBe(
      true
    );

    const archParcel = await apiClient.archiveParcel(
      owner,
      parcel.parcelId,
      'Lease ended'
    );
    expect(archParcel.lifecycleStatus).toBe('ARCHIVED');
    expect(archParcel.alreadyArchived).toBe(false);
    expect(
      (await apiClient.archiveParcel(owner, parcel.parcelId)).alreadyArchived
    ).toBe(true);

    const archFarm = await apiClient.archiveFarm(
      owner,
      farm.farmId,
      'Consolidated into main estate'
    );
    expect(archFarm.farmStatus).toBe('ARCHIVED');
    expect(archFarm.alreadyArchived).toBe(false);
    expect((await apiClient.archiveFarm(owner, farm.farmId)).alreadyArchived).toBe(
      true
    );

    // Verify all lifecycle audit events exist
    const audits = await db.withTenantTransaction(owner.tenantId, (tx) =>
      tx.query<{ action_type: string }>(
        `SELECT action_type FROM public.domain_audit_events
         WHERE tenant_id = $1::UUID
           AND action_type IN ('PRODUCE_LOT_CLOSED', 'PLOT_ARCHIVED', 'PARCEL_ARCHIVED', 'FARM_ARCHIVED')`,
        [owner.tenantId]
      )
    );
    const actions = new Set(audits.rows.map((r) => r.action_type));
    expect(actions.has('PRODUCE_LOT_CLOSED')).toBe(true);
    expect(actions.has('PLOT_ARCHIVED')).toBe(true);
    expect(actions.has('PARCEL_ARCHIVED')).toBe(true);
    expect(actions.has('FARM_ARCHIVED')).toBe(true);
  });

  it('5. Enforces strict farm RBAC and cross-tenant isolation on all delete & archive endpoints', async () => {
    const owner = await signInWithOtp(apiClient, {
      phoneE164: '+919822061005',
      farmerName: 'RBAC Owner',
    });
    const { farm, parcel, plot, crop } = await setupHierarchy(
      apiClient,
      owner,
      'R1'
    );

    const ownerActivity = await apiClient.recordActivity(owner, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'CROP_INSPECTION',
      activityDate: '2026-11-20',
      descriptionNotes: 'Owner scouting',
      photos: [
        {
          fileName: 'owner_scout.png',
          mimeType: 'image/png',
          base64Content: VALID_PNG_BYTES.toString('base64'),
        },
      ],
    });
    const ownerPhotoId = ownerActivity.photos[0].photoId;

    // Add a FARM_WORKER and a VIEWER to this farm
    await apiClient.addFarmStaff(owner, farm.farmId, {
      phoneE164: '+919822061006',
      displayName: 'Field Worker One',
      assignmentRole: 'WORKER',
    });
    await apiClient.addFarmStaff(owner, farm.farmId, {
      phoneE164: '+919822061007',
      displayName: 'Audit Viewer One',
      assignmentRole: 'VIEWER',
    });

    const worker = await signInWithOtp(apiClient, {
      phoneE164: '+919822061006',
      farmerName: 'Field Worker One',
      primaryRole: 'WORKER',
    });
    const viewer = await signInWithOtp(apiClient, {
      phoneE164: '+919822061007',
      farmerName: 'Audit Viewer One',
    });
    const outsider = await signInWithOtp(apiClient, {
      phoneE164: '+919822061008',
      farmerName: 'Outsider Tenant',
    });

    // Worker CANNOT delete owner's photo or owner's activity (403)
    await request(baseUrl)
      .delete(`/api/v1/activities/${ownerActivity.activityId}/media/${ownerPhotoId}`)
      .set('Authorization', `Bearer ${worker.sessionToken}`)
      .expect(403);
    await request(baseUrl)
      .delete(`/api/v1/activities/${ownerActivity.activityId}`)
      .set('Authorization', `Bearer ${worker.sessionToken}`)
      .expect(403);

    // Worker CANNOT archive plot, parcel, or farm (403)
    await request(baseUrl)
      .post(`/api/v1/plots/${plot.plotId}/archive`)
      .set('Authorization', `Bearer ${worker.sessionToken}`)
      .expect(403);
    await request(baseUrl)
      .post(`/api/v1/parcels/${parcel.parcelId}/archive`)
      .set('Authorization', `Bearer ${worker.sessionToken}`)
      .expect(403);
    await request(baseUrl)
      .post(`/api/v1/farms/${farm.farmId}/archive`)
      .set('Authorization', `Bearer ${worker.sessionToken}`)
      .expect(403);

    // Worker CAN delete their OWN activity/media
    const workerAct = await apiClient.recordActivity(worker, {
      plotId: plot.plotId,
      cropCycleId: crop.cropCycleId,
      activityType: 'WEED_CONTROL',
      activityDate: '2026-11-21',
      descriptionNotes: 'Worker own activity',
    });
    const workerDelOwn = await apiClient.archiveActivity(
      worker,
      workerAct.activityId,
      'Worker typo'
    );
    expect(workerDelOwn.archived).toBe(true);

    // Viewer CANNOT delete or archive anything (403)
    await request(baseUrl)
      .delete(`/api/v1/activities/${ownerActivity.activityId}`)
      .set('Authorization', `Bearer ${viewer.sessionToken}`)
      .expect(403);

    // Outsider tenant gets 404 without leaking existence or mutating owner data
    await request(baseUrl)
      .delete(`/api/v1/activities/${ownerActivity.activityId}/media/${ownerPhotoId}`)
      .set('Authorization', `Bearer ${outsider.sessionToken}`)
      .expect(404);
    await request(baseUrl)
      .delete(`/api/v1/activities/${ownerActivity.activityId}`)
      .set('Authorization', `Bearer ${outsider.sessionToken}`)
      .expect(404);
    await request(baseUrl)
      .post(`/api/v1/farms/${farm.farmId}/archive`)
      .set('Authorization', `Bearer ${outsider.sessionToken}`)
      .expect(404);

    // Owner's activity and photo remain completely intact
    const intact = await apiClient.listActivities(owner, { plotId: plot.plotId });
    expect(
      intact.items.find((a) => a.activityId === ownerActivity.activityId)?.photos
        .length
    ).toBe(1);
  });

  it('6. Renders confirmation dialogs and delete/archive/close controls cleanly in UI SSR', () => {
    const t = FARMER_TRANSLATIONS.en;

    const modalHtml = renderToStaticMarkup(
      React.createElement(ActionConfirmationModal, {
        title: 'Delete Activity Photo?',
        entityLabel: 'leaf_photo.png (128 KB)',
        description: 'This photo will be removed immediately.',
        confirmButtonLabel: 'Delete Photo',
        showReasonInput: true,
        errorMessage: 'Network error. Please retry.',
        onConfirm: () => undefined,
        onCancel: () => undefined,
      })
    );
    expect(modalHtml).toContain('Delete Activity Photo?');
    expect(modalHtml).toContain('leaf_photo.png (128 KB)');
    expect(modalHtml).toContain('Retry Delete Photo');
    expect(modalHtml).toContain('action-confirm-reason-input');

    const samplePhoto = {
      photoId: '01950000-0000-7000-8000-000000001111',
      activityId: '01950000-0000-7000-8000-000000002222',
      fileName: 'field_check.jpg',
      originalFileName: 'field_check.jpg',
      mimeType: 'image/jpeg',
      mediaType: 'IMAGE' as const,
      sizeBytes: 24576,
      fileSizeBytes: 24576,
      durationSeconds: null,
      uploadStatus: 'COMPLETED' as const,
      bucketName: 'krishisetu-media',
      objectKey: 'activities/a/p.jpg',
      storageReference: 'tenant/t/activities/a/p.jpg',
      sha256Checksum: 'a'.repeat(64),
      caption: 'Field photo',
      presignedDownloadUrl: 'http://localhost/p.jpg',
      presignedExpiresInSeconds: 900,
      contentUrl: '/api/v1/activities/a/photos/p/content',
      streamUrl: '/api/v1/activities/a/media/p/stream',
      previewDataUrl: 'data:image/jpeg;base64,/9j/',
      createdAtIso: '2026-11-20T09:00:00.000Z',
    };

    const lightboxHtml = renderToStaticMarkup(
      React.createElement(ActivityMediaLightbox, {
        items: [mapActivityAttachmentToLightboxItem(samplePhoto)],
        initialIndex: 0,
        onDeleteMedia: async () => undefined,
        onClose: () => undefined,
      })
    );
    expect(lightboxHtml).toContain('lightbox-delete-btn');

    const timelineHtml = renderToStaticMarkup(
      React.createElement(CropActivityTimelineModal, {
        t,
        plots: [],
        cropCycles: [],
        activities: [
          {
            activityId: samplePhoto.activityId,
            clientActivityId: 'cli-1',
            farmId: '01950000-0000-7000-8000-000000003333',
            parcelId: null,
            plotId: null,
            cropCycleId: null,
            activityScope: 'FARM_WIDE',
            activityType: 'CROP_INSPECTION',
            farmerFriendlyTypeLabel: 'Field Inspection',
            activityDate: '2026-11-20',
            activityAtIso: '2026-11-20T09:00:00.000Z',
            descriptionNotes: 'Morning check',
            quantity: null,
            unit: null,
            productOrMaterialName: null,
            applicationDosage: null,
            applicationMethod: null,
            irrigationMethod: null,
            pestOrDiseaseName: null,
            materialSubtype: null,
            labourCount: null,
            durationHours: null,
            costInr: null,
            syncStatus: 'SYNCHRONIZED',
            deduplicatedRetry: false,
            photos: [samplePhoto],
            createdByUserId: '01950000-0000-7000-8000-000000004444',
            createdAtIso: '2026-11-20T09:00:00.000Z',
            updatedAtIso: '2026-11-20T09:00:00.000Z',
          },
        ],
        onRecordNewActivity: () => undefined,
        onDeleteActivityMedia: async () => undefined,
        onArchiveActivity: async () => undefined,
        onClose: () => undefined,
      })
    );
    expect(timelineHtml).toContain(`timeline-archive-activity-btn-${samplePhoto.activityId}`);
    expect(timelineHtml).toContain(`timeline-delete-media-btn-${samplePhoto.photoId}`);

    const lotHtml = renderToStaticMarkup(
      React.createElement(ProduceLotsManagementScreen, {
        t,
        farms: [],
        plots: [],
        cropCycles: [],
        harvests: [],
        produceLots: [
          {
            lotId: '01950000-0000-7000-8000-000000005555',
            tenantId: '01950000-0000-7000-8000-000000001234',
            clientLotId: 'lot-1',
            harvestId: '01950000-0000-7000-8000-000000006666',
            farmId: '01950000-0000-7000-8000-000000003333',
            parcelId: '01950000-0000-7000-8000-000000007777',
            plotId: '01950000-0000-7000-8000-000000008888',
            cropCycleId: '01950000-0000-7000-8000-000000009999',
            lotCode: 'LOT-001',
            publicDisplayId: 'LOT-001',
            cropName: 'Tomato',
            varietyOrSeedName: 'Abhinav',
            harvestDate: '2026-11-20',
            quantity: 100,
            unit: 'KG',
            unitDimension: 'WEIGHT_MASS',
            quantityKgEquivalent: 100,
            separationBasis: 'QUALITY',
            qualityGrade: 'GRADE_A',
            farmerFriendlyQualityLabel: 'Grade A',
            qualityDeclarationType: 'FARMER_SELF_DECLARED',
            farmerFriendlyQualityDeclarationLabel: 'Farmer Declared',
            qualityNotes: null,
            visualQualityObservations: null,
            cropSpecificQualityAttributes: {},
            lotStatus: 'HARVESTED',
            farmerFriendlyStatusLabel: 'Harvested',
            storageType: null,
            farmerFriendlyStorageTypeLabel: null,
            storageLocationName: null,
            storageDate: null,
            packagingType: null,
            bagOrCrateCount: null,
            storageNotes: null,
            intendedDestination: null,
            farmerNotes: null,
            deduplicatedRetry: false,
            photos: [],
            createdAtIso: '2026-11-20T09:00:00.000Z',
            updatedAtIso: '2026-11-20T09:00:00.000Z',
          },
        ],
        inventoryOverview: null,
        onBackToHome: () => undefined,
        onOpenRecordHarvest: () => undefined,
        onOpenEditHarvest: () => undefined,
        onOpenCreateProduceLot: () => undefined,
        onOpenEditProduceLot: () => undefined,
        onOpenUpdateStorage: () => undefined,
        onCloseProduceLot: () => undefined,
      })
    );
    expect(lotHtml).toContain('close-produce-lot-btn-01950000-0000-7000-8000-000000005555');
  });
});
