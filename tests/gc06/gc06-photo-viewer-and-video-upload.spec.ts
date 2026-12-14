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
import { createFoundationApp } from '../../src/backend/foundation/bootstrap';
import {
  ActiveFarmerSession,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../../src/frontend/api/krishisetu-api.client';
import {
  ActivityMediaLightbox,
  mapActivityAttachmentToLightboxItem,
} from '../../src/frontend/components/ActivityMediaLightbox';
import {
  CropActivityTimelineModal,
  HomeMyCropsSection,
  RecordActivityModal,
} from '../../src/frontend/components/CropActivitySection';
import { FARMER_TRANSLATIONS } from '../../src/frontend/i18n/farmer-translations';
import {
  DEFAULT_ACTIVITY_PHOTO_MAX_BYTES,
  DEFAULT_ACTIVITY_VIDEO_MAX_BYTES,
  validateActivityMediaFile,
  validateActivityMediaSignature,
} from '../../src/shared/validation/activity-media-validation';

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

// Minimal valid JPEG SOI + APP0 JFIF + EOI bytes
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08,
  0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a,
  0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d,
  0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20, 0x22,
  0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34,
  0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xd9,
]);

function buildSyntheticMp4Buffer(payloadSize = 4096): Buffer {
  // Valid ISO BMFF ftyp box (24 bytes): size=24, type='ftyp', major='isom', minor=0x200, brands=['isom','mp42']
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    0x00, 0x00, 0x02, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x32,
  ]);
  // Minimal moov box (16 bytes)
  const moov = Buffer.from([
    0x00, 0x00, 0x00, 0x10, 0x6d, 0x6f, 0x6f, 0x76, 0x00, 0x00, 0x00, 0x08,
    0x66, 0x72, 0x65, 0x65,
  ]);
  // mdat box with deterministic payload bytes for exact Range verification
  const mdatTotalLen = 8 + payloadSize;
  const mdatHeader = Buffer.alloc(8);
  mdatHeader.writeUInt32BE(mdatTotalLen, 0);
  mdatHeader.write('mdat', 4, 'ascii');
  const mdatPayload = Buffer.alloc(payloadSize);
  for (let i = 0; i < payloadSize; i += 1) {
    mdatPayload[i] = (i * 31 + 17) & 0xff;
  }
  return Buffer.concat([ftyp, moov, mdatHeader, mdatPayload]);
}

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.122 Mobile Safari/537.36';

describe('GC-06 — Activity Photo Viewer & End-to-End Video Upload Reliability', () => {
  let app: INestApplication;
  let baseUrl: string;
  let apiClient: KrishiSetuApiClient;
  let tempPersistDir: string;
  let pgliteDataDir: string;

  async function startIsolatedApp(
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
      ...extraEnv,
    });
    await instance.init();
    const server = await instance.listen(0, '127.0.0.1');
    const address = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;
    return {
      instance,
      url,
      client: new KrishiSetuApiClient(url),
    };
  }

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
      villageOrFarmGroupName?: string;
    }
  ): Promise<ActiveFarmerSession> {
    const challenge = await client.requestLoginOtp({
      phoneE164: params.phoneE164,
      preferredLocale: 'en',
    });
    expect(challenge.devTestOtpCode).toMatch(/^\d{6}$/);

    const verified = await client.verifyLoginOtp({
      challengeId: challenge.challengeId,
      phoneE164: params.phoneE164,
      otpCode: challenge.devTestOtpCode!,
      farmerName: params.farmerName,
      primaryRole: params.primaryRole ?? 'FARM_OPERATOR',
      preferredLocale: 'en',
      villageOrFarmGroupName: params.villageOrFarmGroupName,
    });

    return mapAuthSessionDtoToActiveSession(verified, 'en');
  }

  beforeAll(async () => {
    tempPersistDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc06-test-'));
    pgliteDataDir = join(tempPersistDir, 'pglite');
    const booted = await startIsolatedApp();
    app = booted.instance;
    baseUrl = booted.url;
    apiClient = booted.client;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempPersistDir && existsSync(tempPersistDir)) {
      rmSync(tempPersistDir, { recursive: true, force: true });
    }
  });

  it('GC-06.1: validates supported photo/MP4 formats, magic bytes, and size limits with clear user-facing messages', () => {
    const validMp4 = buildSyntheticMp4Buffer(512);
    expect(validateActivityMediaSignature(validMp4, 'video/mp4')).toEqual({
      valid: true,
    });
    expect(validateActivityMediaSignature(VALID_PNG_BYTES, 'image/png')).toEqual(
      { valid: true }
    );
    expect(
      validateActivityMediaSignature(VALID_JPEG_BYTES, 'image/jpeg')
    ).toEqual({ valid: true });

    // Spoofed MP4 magic bytes must fail signature validation
    const spoofedMp4 = Buffer.from('MZ\x90\x00ThisIsNotAnMp4VideoFile', 'utf8');
    const spoofRes = validateActivityMediaSignature(spoofedMp4, 'video/mp4');
    expect(spoofRes.valid).toBe(false);
    if (!spoofRes.valid) {
      expect(spoofRes.reason).toContain('MP4');
    }

    // Unsupported formats must fail cleanly
    const aviCheck = validateActivityMediaFile({
      fileName: 'field-clip.avi',
      mimeType: 'video/x-msvideo',
      sizeBytes: 1024,
    });
    expect(aviCheck.valid).toBe(false);
    if (!aviCheck.valid) {
      expect(aviCheck.errorCode).toBe('ERR_ACTIVITY_MEDIA_UNSUPPORTED_FORMAT');
      expect(aviCheck.farmerFriendlyDetail).toContain('MP4');
    }

    const exeCheck = validateActivityMediaFile({
      fileName: 'payload.exe',
      mimeType: 'application/x-msdownload',
      sizeBytes: 2048,
    });
    expect(exeCheck.valid).toBe(false);
    if (!exeCheck.valid) {
      expect(exeCheck.errorCode).toBe('ERR_ACTIVITY_MEDIA_UNSUPPORTED_FORMAT');
    }

    // Oversized photo and oversized video rejected with exact limit messaging
    const bigPhotoCheck = validateActivityMediaFile({
      fileName: 'huge.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: DEFAULT_ACTIVITY_PHOTO_MAX_BYTES + 1,
    });
    expect(bigPhotoCheck.valid).toBe(false);
    if (!bigPhotoCheck.valid) {
      expect(bigPhotoCheck.errorCode).toBe('ERR_ACTIVITY_PHOTO_TOO_LARGE');
    }

    const bigVideoCheck = validateActivityMediaFile({
      fileName: 'huge.mp4',
      mimeType: 'video/mp4',
      sizeBytes: DEFAULT_ACTIVITY_VIDEO_MAX_BYTES + 1,
    });
    expect(bigVideoCheck.valid).toBe(false);
    if (!bigVideoCheck.valid) {
      expect(bigVideoCheck.errorCode).toBe('ERR_ACTIVITY_VIDEO_TOO_LARGE');
      expect(bigVideoCheck.farmerFriendlyDetail).toContain('20.0 MB');
    }
  });

  it('GC-06.2: expands activity photo thumbnails into full-screen lightbox with zoom/prev-next/close UI, enforces auth/tenant isolation, and survives logout/re-login and backend restart', async () => {
    // Sign in Owner A
    const ownerSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060601',
      farmerName: 'Prakash Narayan Shinde',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Shinde Grape Farms',
    });

    // Sign in completely unrelated Tenant B farmer
    const outsiderSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060602',
      farmerName: 'Sandeep Kulkarni',
      primaryRole: 'FARM_OPERATOR',
      villageOrFarmGroupName: 'Kulkarni Mango Orchard',
    });

    // Create Farm -> Parcel -> Plot -> Crop Cycle for Owner A
    const farm = await apiClient.createFarm(ownerSession, {
      farmName: 'Shinde East Vineyard',
      villageName: 'Niphad',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      declaredAreaHectares: 2.5,
    });
    const parcel = await apiClient.createParcel(ownerSession, {
      farmId: farm.farmId,
      parcelName: 'Gat 102 East',
      stateCode: 'MH',
      districtName: 'Nashik',
      talukaName: 'Niphad',
      villageName: 'Niphad',
      surveyOrGatNumber: '102/1',
      declaredAreaHectares: 1.5,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.1, 20.07],
            [74.1012, 20.07],
            [74.1012, 20.0712],
            [74.1, 20.0712],
            [74.1, 20.07],
          ],
        ],
      },
    });
    const plot = await apiClient.createPlot(ownerSession, {
      farmId: farm.farmId,
      parcelId: parcel.parcelId,
      plotName: 'Plot A Grapes',
      declaredAreaHectares: 1.0,
      areaDiscrepancyAcknowledged: true,
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [74.1001, 20.0701],
            [74.101, 20.0701],
            [74.101, 20.071],
            [74.1001, 20.071],
            [74.1001, 20.0701],
          ],
        ],
      },
    });
    const cycle = await apiClient.createCropCycle(ownerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropName: 'Grapes',
      varietyOrSeedName: 'Thompson Seedless',
      cropCategory: 'FRUITS_ORCHARD',
      season: 'PERENNIAL',
      sowingDate: '2026-01-10',
    });

    // Record activity with Photo 1 (PNG) and attach Photo 2 (JPEG) via binary media endpoint
    const activity = await apiClient.recordActivity(ownerSession, {
      farmId: farm.farmId,
      plotId: plot.plotId,
      cropCycleId: cycle.cropCycleId,
      activityType: 'CROP_INSPECTION',
      activityDate: '2026-02-15',
      descriptionNotes: 'Checking grape canopy and drip lateral pressure',
      photos: [
        {
          fileName: 'canopy-photo-1.png',
          mimeType: 'image/png',
          base64Content: VALID_PNG_BYTES.toString('base64'),
          caption: 'Morning canopy view',
        },
      ],
    });
    expect(activity.photos).toHaveLength(1);
    const photo1 = activity.photos[0];
    expect(photo1.mediaType).toBe('IMAGE');
    expect(photo1.uploadStatus).toBe('COMPLETED');

    const jpegUploadRes = await request(baseUrl)
      .post(`/api/v1/activities/${activity.activityId}/media`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .set('Content-Type', 'image/jpeg')
      .set('X-File-Name', 'drip-line-photo-2.jpg')
      .set('X-Media-Caption', 'Drip lateral pressure check')
      .set('User-Agent', ANDROID_CHROME_UA)
      .send(VALID_JPEG_BYTES);
    expect(jpegUploadRes.status).toBe(201);
    const photo2 = jpegUploadRes.body;
    expect(photo2.mediaType).toBe('IMAGE');
    expect(photo2.mimeType).toBe('image/jpeg');
    expect(photo2.originalFileName).toBe('drip-line-photo-2.jpg');
    expect(photo2.sizeBytes).toBe(VALID_JPEG_BYTES.length);
    expect(photo2.storageReference).toBeTruthy();

    // Verify full-size high-resolution retrieval via authenticated Bearer endpoint
    const photo1FullRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo1.photoId}/content`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(photo1FullRes.status).toBe(200);
    expect(photo1FullRes.headers['content-type']).toContain('image/png');
    expect(photo1FullRes.headers['accept-ranges']).toBe('bytes');
    expect(photo1FullRes.headers['x-content-type-options']).toBe('nosniff');
    expect(
      createHash('sha256').update(photo1FullRes.body).digest('hex')
    ).toBe(createHash('sha256').update(VALID_PNG_BYTES).digest('hex'));

    const photo2FullRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo2.photoId}/content`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(photo2FullRes.status).toBe(200);
    expect(photo2FullRes.headers['content-type']).toContain('image/jpeg');
    expect(
      createHash('sha256').update(photo2FullRes.body).digest('hex')
    ).toBe(createHash('sha256').update(VALID_JPEG_BYTES).digest('hex'));

    // Verify unauthorized outsider tenant CANNOT retrieve full-size photo (403/404)
    const outsiderPhotoRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo1.photoId}/content`)
      .set('Authorization', `Bearer ${outsiderSession.sessionToken}`);
    expect([403, 404]).toContain(outsiderPhotoRes.status);

    // Verify unauthenticated request is strictly rejected (401)
    const unauthPhotoRes = await request(baseUrl).get(
      `/api/v1/activities/${activity.activityId}/photos/${photo1.photoId}/content`
    );
    expect(unauthPhotoRes.status).toBe(401);

    // Verify UI rendering: thumbnails are interactive expand buttons in Home, Timeline, and RecordActivityModal
    const listedActivities = (await apiClient.listActivities(ownerSession))
      .items;
    const savedActivity = listedActivities.find(
      (a) => a.activityId === activity.activityId
    )!;
    expect(savedActivity.photos).toHaveLength(2);

    const homeHtml = renderToStaticMarkup(
      React.createElement(HomeMyCropsSection, {
        t: FARMER_TRANSLATIONS.en,
        farms: [farm],
        plots: [plot],
        cropCycles: [cycle],
        activities: [savedActivity],
        pendingOfflineActivities: [],
        session: ownerSession,
        apiClient,
        onOpenStartCrop: () => undefined,
        onOpenRecordActivity: () => undefined,
        onOpenTimeline: () => undefined,
        onCompleteCropCycle: () => undefined,
      })
    );
    expect(homeHtml).toContain(
      `data-testid="recent-activity-photo-${photo1.photoId}"`
    );
    expect(homeHtml).toContain('aria-label="Expand photo canopy-photo-1.png"');

    const timelineHtml = renderToStaticMarkup(
      React.createElement(CropActivityTimelineModal, {
        t: FARMER_TRANSLATIONS.en,
        farms: [farm],
        plots: [plot],
        cropCycles: [cycle],
        activities: [savedActivity],
        session: ownerSession,
        apiClient,
        onRecordNewActivity: () => undefined,
        onClose: () => undefined,
      })
    );
    expect(timelineHtml).toContain(
      `data-testid="timeline-photo-card-${photo1.photoId}"`
    );
    expect(timelineHtml).toContain(
      `data-testid="activity-photo-img-${photo1.photoId}"`
    );
    expect(timelineHtml).toContain('Tap to expand');

    const recordModalHtml = renderToStaticMarkup(
      React.createElement(RecordActivityModal, {
        t: FARMER_TRANSLATIONS.en,
        isSubmitting: false,
        farms: [farm],
        plots: [plot],
        cropCycles: [cycle],
        session: ownerSession,
        apiClient,
        onSubmit: async () => undefined,
        onCancel: () => undefined,
      })
    );
    expect(recordModalHtml).toContain('data-testid="activity-media-file-input"');
    expect(recordModalHtml).toContain('video/mp4');

    // Verify ActivityMediaLightbox renders full-screen viewer with aspect-ratio preservation, zoom controls, multi-photo Prev/Next, and Back/Close navigation
    const lightboxItems = savedActivity.photos.map((p) =>
      mapActivityAttachmentToLightboxItem(p)
    );
    const lightboxHtml = renderToStaticMarkup(
      React.createElement(ActivityMediaLightbox, {
        items: lightboxItems,
        initialIndex: 0,
        session: ownerSession,
        apiClient,
        onClose: () => undefined,
      })
    );
    expect(lightboxHtml).toContain('data-testid="activity-media-lightbox"');
    expect(lightboxHtml).toContain('data-testid="lightbox-close-btn"');
    expect(lightboxHtml).toContain('data-testid="lightbox-back-btn"');
    expect(lightboxHtml).toContain('data-testid="lightbox-zoom-in"');
    expect(lightboxHtml).toContain('data-testid="lightbox-zoom-out"');
    expect(lightboxHtml).toContain('data-testid="lightbox-zoom-reset"');
    expect(lightboxHtml).toContain('data-testid="lightbox-prev-btn"');
    expect(lightboxHtml).toContain('data-testid="lightbox-next-btn"');
    expect(lightboxHtml).toContain('data-testid="lightbox-full-image"');
    expect(lightboxHtml).toContain('object-contain');
    expect(lightboxHtml).toContain('1 / 2');

    // Logout -> verify old token is rejected -> Re-login -> verify full-size photo accessible
    await apiClient.logoutSession(ownerSession);
    const revokedRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo1.photoId}/content`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`);
    expect(revokedRes.status).toBe(401);

    const reloginSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060601',
      farmerName: 'Prakash Narayan Shinde',
    });
    const reloginActivities = await apiClient.listActivities(reloginSession);
    expect(
      reloginActivities.items.some((a) => a.activityId === activity.activityId)
    ).toBe(true);
    const reloginPhotoRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo2.photoId}/content`)
      .set('Authorization', `Bearer ${reloginSession.sessionToken}`);
    expect(reloginPhotoRes.status).toBe(200);

    // Simulate backend restart + ephemeral local disk wipe to verify recovery from durable DB blobs
    await app.close();
    const localObjectsDir = join(tempPersistDir, 'objects');
    if (existsSync(localObjectsDir)) {
      rmSync(localObjectsDir, { recursive: true, force: true });
    }
    const restarted = await startIsolatedApp();
    app = restarted.instance;
    baseUrl = restarted.url;
    apiClient = restarted.client;

    const afterRestartPhotoRes = await request(baseUrl)
      .get(`/api/v1/activities/${activity.activityId}/photos/${photo2.photoId}/content`)
      .set('Authorization', `Bearer ${reloginSession.sessionToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(afterRestartPhotoRes.status).toBe(200);
    expect(
      createHash('sha256').update(afterRestartPhotoRes.body).digest('hex')
    ).toBe(createHash('sha256').update(VALID_JPEG_BYTES).digest('hex'));
  });

  it('GC-06.3: supports end-to-end MP4 video upload, metadata persistence, signed HTTP Range streaming, retry deduplication, security checks, and restart durability', async () => {
    // Re-authenticate Owner A and Outsider B
    const ownerSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060601',
      farmerName: 'Prakash Narayan Shinde',
    });
    const outsiderSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060602',
      farmerName: 'Sandeep Kulkarni',
    });

    // Verify media upload policy endpoint
    const policy = await apiClient.getActivityMediaPolicy(ownerSession);
    expect(policy.supportedVideoMimeTypes).toContain('video/mp4');
    expect(policy.supportedPhotoMimeTypes).toEqual(
      expect.arrayContaining(['image/jpeg', 'image/png', 'image/webp'])
    );
    expect(policy.maxVideoBytes).toBe(DEFAULT_ACTIVITY_VIDEO_MAX_BYTES);
    expect(policy.maxPhotoBytes).toBe(DEFAULT_ACTIVITY_PHOTO_MAX_BYTES);

    const existingActivities = await apiClient.listActivities(ownerSession);
    const targetActivity = existingActivities.items[0];
    expect(targetActivity).toBeTruthy();

    // 1) Reject unsupported formats (.avi, .exe, spoofed .mp4) with HTTP 415
    const aviReject = await request(baseUrl)
      .post(`/api/v1/activities/${targetActivity.activityId}/media`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .set('Content-Type', 'video/x-msvideo')
      .set('X-File-Name', 'tractor-pass.avi')
      .send(Buffer.from('RIFF\x24\x00\x00\x00AVI LIST', 'ascii'));
    expect(aviReject.status).toBe(415);

    const exeReject = await request(baseUrl)
      .post(`/api/v1/activities/${targetActivity.activityId}/media`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'malware.exe')
      .send(Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'ascii'));
    expect(exeReject.status).toBe(415);

    const spoofedMp4Reject = await request(baseUrl)
      .post(`/api/v1/activities/${targetActivity.activityId}/media`)
      .set('Authorization', `Bearer ${ownerSession.sessionToken}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'fake-video.mp4')
      .send(Buffer.from('<html>not a real mp4 file</html>', 'utf8'));
    expect(spoofedMp4Reject.status).toBe(415);
    expect(spoofedMp4Reject.body.errorCode).toBe(
      'ERR_ACTIVITY_MEDIA_INVALID_SIGNATURE'
    );

    // 2) Simulate interrupted/cancelled upload via AbortController, then retry with same clientUploadId
    const validMp4 = buildSyntheticMp4Buffer(8192);
    const mp4Blob = new Blob([new Uint8Array(validMp4)], { type: 'video/mp4' });
    const stableUploadId = 'gc06-retry-upload-id-001';

    const cancelController = new AbortController();
    cancelController.abort();
    await expect(
      apiClient.uploadActivityMediaBinary(
        ownerSession,
        targetActivity.activityId,
        mp4Blob,
        {
          fileName: 'drip-irrigation-walkthrough.mp4',
          mimeType: 'video/mp4',
          caption: 'Morning drip lateral walkthrough',
          durationSeconds: 18.5,
          clientUploadId: stableUploadId,
          signal: cancelController.signal,
        }
      )
    ).rejects.toMatchObject({
      errorCode: 'ERR_UPLOAD_CANCELLED',
    });

    // Retry with same clientUploadId & progress callback
    const progressPoints: number[] = [];
    const uploadedVideo1 = await apiClient.uploadActivityMediaBinary(
      ownerSession,
      targetActivity.activityId,
      mp4Blob,
      {
        fileName: 'drip-irrigation-walkthrough.mp4',
        mimeType: 'video/mp4',
        caption: 'Morning drip lateral walkthrough',
        durationSeconds: 18.5,
        clientUploadId: stableUploadId,
        onProgress: (pct) => progressPoints.push(pct),
      }
    );
    expect(progressPoints).toContain(100);
    expect(uploadedVideo1.mediaType).toBe('VIDEO');
    expect(uploadedVideo1.mimeType).toBe('video/mp4');
    expect(uploadedVideo1.originalFileName).toBe(
      'drip-irrigation-walkthrough.mp4'
    );
    expect(uploadedVideo1.sizeBytes).toBe(validMp4.length);
    expect(uploadedVideo1.durationSeconds).toBe(18.5);
    expect(uploadedVideo1.uploadStatus).toBe('COMPLETED');
    expect(uploadedVideo1.storageReference).toBeTruthy();
    expect(uploadedVideo1.streamUrl).toContain(
      `/api/v1/activities/${targetActivity.activityId}/media/${uploadedVideo1.photoId}/stream`
    );

    // Second retry (network timeout duplicate retry scenario) MUST NOT create duplicate attachment
    const uploadedVideoDuplicateRetry =
      await apiClient.uploadActivityMediaBinary(
        ownerSession,
        targetActivity.activityId,
        mp4Blob,
        {
          fileName: 'drip-irrigation-walkthrough.mp4',
          mimeType: 'video/mp4',
          caption: 'Morning drip lateral walkthrough',
          durationSeconds: 18.5,
          clientUploadId: stableUploadId,
        }
      );
    expect(uploadedVideoDuplicateRetry.photoId).toBe(uploadedVideo1.photoId);

    const refreshedActivities = (await apiClient.listActivities(ownerSession))
      .items;
    const refreshedTarget = refreshedActivities.find(
      (a) => a.activityId === targetActivity.activityId
    )!;
    const videosOnActivity = refreshedTarget.photos.filter(
      (p) => p.mediaType === 'VIDEO'
    );
    expect(videosOnActivity).toHaveLength(1);
    expect(videosOnActivity[0].originalFileName).toBe(
      'drip-irrigation-walkthrough.mp4'
    );
    expect(videosOnActivity[0].durationSeconds).toBe(18.5);
    expect(videosOnActivity[0].uploadStatus).toBe('COMPLETED');
    // Video binary must NEVER be base64-inlined in activity list JSON
    expect(videosOnActivity[0].previewDataUrl).toBeUndefined();

    // Verify video thumbnail/preview renders in Timeline and Lightbox renders <video controls playsInline>
    const timelineWithVideoHtml = renderToStaticMarkup(
      React.createElement(CropActivityTimelineModal, {
        t: FARMER_TRANSLATIONS.en,
        farms: [],
        plots: [],
        cropCycles: [],
        activities: [refreshedTarget],
        session: ownerSession,
        apiClient,
        onRecordNewActivity: () => undefined,
        onClose: () => undefined,
      })
    );
    expect(timelineWithVideoHtml).toContain(
      `data-testid="timeline-video-card-${uploadedVideo1.photoId}"`
    );
    expect(timelineWithVideoHtml).toContain('0:19');

    const videoLightboxHtml = renderToStaticMarkup(
      React.createElement(ActivityMediaLightbox, {
        items: [mapActivityAttachmentToLightboxItem(videosOnActivity[0])],
        initialIndex: 0,
        session: ownerSession,
        apiClient,
        onClose: () => undefined,
      })
    );
    expect(videoLightboxHtml).toContain('data-testid="activity-media-lightbox"');
    expect(videoLightboxHtml).toContain('drip-irrigation-walkthrough.mp4');
    expect(videoLightboxHtml).toContain('0:19');

    // 3) Mint short-lived signed playback token & verify HTTP Range (206 Partial Content) streaming with Android User-Agent
    const tokenRes = await apiClient.createActivityMediaPlaybackToken(
      ownerSession,
      targetActivity.activityId,
      uploadedVideo1.photoId
    );
    expect(tokenRes.playbackToken).toBeTruthy();
    expect(tokenRes.streamUrl).toContain('?pt=');
    expect(tokenRes.mimeType).toBe('video/mp4');
    const signedStreamPath = (() => {
      const parsed = new URL(tokenRes.streamUrl);
      return `${parsed.pathname}${parsed.search}`;
    })();

    const range1 = await request(baseUrl)
      .get(signedStreamPath)
      .set('Range', 'bytes=0-63')
      .set('User-Agent', ANDROID_CHROME_UA)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(range1.status).toBe(206);
    expect(range1.headers['content-type']).toContain('video/mp4');
    expect(range1.headers['accept-ranges']).toBe('bytes');
    expect(range1.headers['content-range']).toBe(
      `bytes 0-63/${validMp4.length}`
    );
    expect(Buffer.compare(range1.body, validMp4.subarray(0, 64))).toBe(0);

    const range2 = await request(baseUrl)
      .get(signedStreamPath)
      .set('Range', 'bytes=64-255')
      .set('User-Agent', ANDROID_CHROME_UA)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(range2.status).toBe(206);
    expect(range2.headers['content-range']).toBe(
      `bytes 64-255/${validMp4.length}`
    );
    expect(Buffer.compare(range2.body, validMp4.subarray(64, 256))).toBe(0);

    const invalidRange = await request(baseUrl)
      .get(signedStreamPath)
      .set('Range', `bytes=${validMp4.length + 100}-${validMp4.length + 200}`);
    expect(invalidRange.status).toBe(416);

    // 4) Security: unauthorized farm user cannot upload, mint token, or stream; tampered token rejected
    const outsiderUpload = await request(baseUrl)
      .post(`/api/v1/activities/${targetActivity.activityId}/media`)
      .set('Authorization', `Bearer ${outsiderSession.sessionToken}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'intruder.mp4')
      .send(validMp4);
    expect([403, 404]).toContain(outsiderUpload.status);

    const outsiderToken = await request(baseUrl)
      .post(
        `/api/v1/activities/${targetActivity.activityId}/media/${uploadedVideo1.photoId}/playback-token`
      )
      .set('Authorization', `Bearer ${outsiderSession.sessionToken}`);
    expect([403, 404]).toContain(outsiderToken.status);

    const outsiderStream = await request(baseUrl)
      .get(
        `/api/v1/activities/${targetActivity.activityId}/media/${uploadedVideo1.photoId}/stream`
      )
      .set('Authorization', `Bearer ${outsiderSession.sessionToken}`);
    expect([403, 404]).toContain(outsiderStream.status);

    const tamperedStream = await request(baseUrl).get(
      `${signedStreamPath}tampered`
    );
    expect(tamperedStream.status).toBe(401);

    // 5) Backend restart + local disk object cache wipe -> video must remain playable & byte-identical
    await app.close();
    const localObjectsDir = join(tempPersistDir, 'objects');
    if (existsSync(localObjectsDir)) {
      rmSync(localObjectsDir, { recursive: true, force: true });
    }
    const restarted = await startIsolatedApp();
    app = restarted.instance;
    baseUrl = restarted.url;
    apiClient = restarted.client;

    const afterRestartToken = await apiClient.createActivityMediaPlaybackToken(
      ownerSession,
      targetActivity.activityId,
      uploadedVideo1.photoId
    );
    const afterRestartStreamPath = (() => {
      const parsed = new URL(afterRestartToken.streamUrl);
      return `${parsed.pathname}${parsed.search}`;
    })();
    const afterRestartStream = await request(baseUrl)
      .get(afterRestartStreamPath)
      .set('User-Agent', ANDROID_CHROME_UA)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(afterRestartStream.status).toBe(200);
    expect(
      createHash('sha256').update(afterRestartStream.body).digest('hex')
    ).toBe(createHash('sha256').update(validMp4).digest('hex'));

    // Revoking session immediately invalidates the already-issued playback token too
    await apiClient.logoutSession(ownerSession);
    const revokedPlaybackStream = await request(baseUrl).get(
      afterRestartStreamPath
    );
    expect(revokedPlaybackStream.status).toBe(401);
  });

  it('GC-06.4: enforces configurable ACTIVITY_VIDEO_MAX_BYTES server-side with HTTP 413 RFC 9457 error', async () => {
    const tightLimitDir = mkdtempSync(join(tmpdir(), 'krishisetu-gc06-limit-'));
    let limitApp: INestApplication | null = null;
    try {
      limitApp = await createFoundationApp({
        NODE_ENV: 'test',
        DEPLOYMENT_MODE: 'SAAS_SHARED',
        ADAPTER_MODE: 'local_mock',
        DB_ENGINE_MODE: 'pglite_wasm',
        PGLITE_DATA_DIR: join(tightLimitDir, 'pglite'),
        LOCAL_STORAGE_PERSIST_DIR: tightLimitDir,
        KRISHISETU_DURABLE_MIRROR_DIR: 'disabled',
        ACTIVITY_VIDEO_MAX_BYTES: '65536', // 64 KiB configured limit for test
      });
      await limitApp.init();
      const server = await limitApp.listen(0, '127.0.0.1');
      const addr = server.address() as AddressInfo;
      const limitUrl = `http://127.0.0.1:${addr.port}`;
      const limitClient = new KrishiSetuApiClient(limitUrl);

      const session = await signInWithOtp(limitClient, {
        phoneE164: '+919822060609',
        farmerName: 'Vijay Patil',
        primaryRole: 'FARM_OPERATOR',
        villageOrFarmGroupName: 'Patil Sugarcane Farm',
      });
      const policy = await limitClient.getActivityMediaPolicy(session);
      expect(policy.maxVideoBytes).toBe(65536);

      const farm = await limitClient.createFarm(session, {
        farmName: 'Patil Farm',
        villageName: 'Niphad',
        talukaName: 'Niphad',
        districtName: 'Nashik',
        stateCode: 'MH',
        declaredAreaHectares: 2.0,
      });
      const activity = await limitClient.recordActivity(session, {
        farmId: farm.farmId,
        activityScope: 'FARM_WIDE',
        activityType: 'CROP_INSPECTION',
        activityDate: '2026-02-20',
      });

      // Oversized 80 KiB MP4 must be rejected with HTTP 413 and clear farmer-friendly message
      const oversizedMp4 = buildSyntheticMp4Buffer(80 * 1024);
      const rejectRes = await request(limitUrl)
        .post(`/api/v1/activities/${activity.activityId}/media`)
        .set('Authorization', `Bearer ${session.sessionToken}`)
        .set('Content-Type', 'video/mp4')
        .set('X-File-Name', 'too-large-clip.mp4')
        .send(oversizedMp4);
      expect(rejectRes.status).toBe(413);
      expect(rejectRes.body.errorCode).toBe('ERR_ACTIVITY_VIDEO_TOO_LARGE');
      expect(rejectRes.body.detail).toContain('64 KB');
    } finally {
      if (limitApp) {
        await limitApp.close();
      }
      if (existsSync(tightLimitDir)) {
        rmSync(tightLimitDir, { recursive: true, force: true });
      }
    }
  });

  it('GC-06.5: enforces same-tenant farm-level authorization (worker assigned only to Farm 2 cannot access Farm 1 photo/video, while Farm 2 media works)', async () => {
    const ownerSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060601',
      farmerName: 'Prakash Narayan Shinde',
    });
    const farms = (await apiClient.listFarms(ownerSession)).items;
    const farm1 = farms[0];
    expect(farm1).toBeTruthy();

    const farm1Activities = (
      await apiClient.listActivities(ownerSession, { farmId: farm1.farmId })
    ).items;
    const farm1Activity = farm1Activities[0];
    expect(farm1Activity).toBeTruthy();
    const farm1Photo = farm1Activity.photos.find((p) => p.mediaType === 'IMAGE')!;
    const farm1Video = farm1Activity.photos.find((p) => p.mediaType === 'VIDEO')!;
    expect(farm1Photo).toBeTruthy();
    expect(farm1Video).toBeTruthy();

    // Create Farm 2 under the same owner/tenant and assign a Worker ONLY to Farm 2
    const farm2 = await apiClient.createFarm(ownerSession, {
      farmName: 'Shinde West Pomegranate Block',
      villageName: 'Niphad',
      talukaName: 'Niphad',
      districtName: 'Nashik',
      stateCode: 'MH',
      declaredAreaHectares: 1.8,
    });
    await apiClient.addFarmStaff(ownerSession, farm2.farmId, {
      displayName: 'Ganesh Field Worker',
      phoneE164: '+919822060605',
      assignedRole: 'WORKER',
      canAccessOperationalData: true,
      canRecordActivities: true,
    });

    // Worker signs in via OTP
    const workerSession = await signInWithOtp(apiClient, {
      phoneE164: '+919822060605',
      farmerName: 'Ganesh Field Worker',
      primaryRole: 'WORKER',
    });

    // Worker MUST BE DENIED accessing Farm 1's full-size photo, uploading to Farm 1, or streaming Farm 1's video
    const deniedPhoto = await request(baseUrl)
      .get(
        `/api/v1/activities/${farm1Activity.activityId}/photos/${farm1Photo.photoId}/content`
      )
      .set('Authorization', `Bearer ${workerSession.sessionToken}`);
    expect([403, 404]).toContain(deniedPhoto.status);

    const deniedVideoToken = await request(baseUrl)
      .post(
        `/api/v1/activities/${farm1Activity.activityId}/media/${farm1Video.photoId}/playback-token`
      )
      .set('Authorization', `Bearer ${workerSession.sessionToken}`);
    expect([403, 404]).toContain(deniedVideoToken.status);

    const deniedVideoUpload = await request(baseUrl)
      .post(`/api/v1/activities/${farm1Activity.activityId}/media`)
      .set('Authorization', `Bearer ${workerSession.sessionToken}`)
      .set('Content-Type', 'video/mp4')
      .set('X-File-Name', 'unauthorized.mp4')
      .send(buildSyntheticMp4Buffer(512));
    expect([403, 404]).toContain(deniedVideoUpload.status);

    // Worker CAN record activity + attach photo & MP4 video + view/stream on authorized Farm 2
    const farm2Activity = await apiClient.recordActivity(workerSession, {
      farmId: farm2.farmId,
      activityScope: 'FARM_WIDE',
      activityType: 'CROP_INSPECTION',
      activityDate: '2026-02-22',
      descriptionNotes: 'Worker check on pomegranate drip line',
    });
    const workerMp4 = buildSyntheticMp4Buffer(1024);
    const workerVideo = await apiClient.uploadActivityMediaBinary(
      workerSession,
      farm2Activity.activityId,
      new Blob([new Uint8Array(workerMp4)], { type: 'video/mp4' }),
      {
        fileName: 'worker-farm2-check.mp4',
        mimeType: 'video/mp4',
        durationSeconds: 7.5,
      }
    );
    expect(workerVideo.mediaType).toBe('VIDEO');
    const workerToken = await apiClient.createActivityMediaPlaybackToken(
      workerSession,
      farm2Activity.activityId,
      workerVideo.photoId
    );
    const parsedWorkerUrl = new URL(workerToken.streamUrl);
    const workerStreamRes = await request(baseUrl)
      .get(`${parsedWorkerUrl.pathname}${parsedWorkerUrl.search}`)
      .set('Range', 'bytes=0-31');
    expect(workerStreamRes.status).toBe(206);
  });
});
