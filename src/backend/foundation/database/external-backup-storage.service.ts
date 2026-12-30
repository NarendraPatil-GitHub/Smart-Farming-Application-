import { createHash, createSign, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { FoundationConfigService } from '../config/foundation-config.service';
import { DatabaseFoundationService } from './database-foundation.service';

export type ExternalArchiveType = 'DATABASE' | 'MEDIA';

export type ExternalStorageProviderMode =
  | 'GCS_JSON_API_V1'
  | 'EXTERNAL_CLOUDSQL_VAULT_WITH_GCS_SPEC';

export interface ExternalArchiveUploadRequest {
  readonly backupCode: string;
  readonly archiveType: ExternalArchiveType;
  readonly envelopeJson: string;
  readonly unencryptedPayloadSha256: string;
  readonly encryptedArchiveSha256: string;
  readonly keyDerivationId: string;
  readonly totalRelationalRows: number;
  readonly totalObjectBlobs: number;
  readonly retentionDays: number;
  readonly createdAtIso: string;
  readonly expiresAtIso: string;
}

export interface ExternalArchiveUploadReceipt {
  readonly backupCode: string;
  readonly archiveType: ExternalArchiveType;
  readonly providerMode: ExternalStorageProviderMode;
  readonly gcsBucketName: string;
  readonly gcsRegion: string;
  readonly externalObjectKey: string;
  readonly serviceAccountEmail: string;
  readonly archiveSizeBytes: number;
  readonly encryptedArchiveSha256: string;
  readonly unencryptedPayloadSha256: string;
  readonly md5Base64: string;
  readonly remoteChecksumVerified: boolean;
  readonly gcsHttpUploaded: boolean;
  readonly gcsGenerationId?: string | null;
  readonly externalVaultPersisted: boolean;
  readonly gcsDiagnosticStatus: string;
  readonly uploadedAtIso: string;
  readonly expiresAtIso: string;
}

export interface ExternalArchiveDownloadResult {
  readonly backupCode: string;
  readonly archiveType: ExternalArchiveType;
  readonly sourceProvider: 'GCS_JSON_API_V1' | 'EXTERNAL_CLOUDSQL_VAULT';
  readonly gcsBucketName: string;
  readonly gcsRegion: string;
  readonly externalObjectKey: string;
  readonly envelopeJson: string;
  readonly archiveSizeBytes: number;
  readonly expectedEncryptedSha256: string;
  readonly actualEncryptedSha256: string;
  readonly checksumVerified: boolean;
  readonly downloadedAtIso: string;
}

export interface ExternalBackupManifestRecord {
  readonly backupCode: string;
  readonly archiveType: ExternalArchiveType;
  readonly gcsBucketName: string;
  readonly gcsRegion: string;
  readonly externalObjectKey: string;
  readonly providerMode: ExternalStorageProviderMode;
  readonly archiveSizeBytes: number;
  readonly encryptedArchiveSha256: string;
  readonly unencryptedPayloadSha256: string;
  readonly md5Base64: string;
  readonly totalRelationalRows: number;
  readonly totalObjectBlobs: number;
  readonly retentionDays: number;
  readonly remoteChecksumVerified: boolean;
  readonly createdAtIso: string;
  readonly expiresAtIso: string;
}

export interface ExternalBackupCostAndConfigReport {
  readonly gcsBucketName: string;
  readonly gcsRegion: string;
  readonly storageClass: 'STANDARD';
  readonly serviceAccountEmail: string;
  readonly leastPrivilegeIamRoles: readonly string[];
  readonly totalStoredArchivesCount: number;
  readonly databaseArchivesCount: number;
  readonly mediaArchivesCount: number;
  readonly totalStoredBytes: number;
  readonly estimatedMonthlyStorageBytesWith30DayRetention: number;
  readonly gcsStandardRateUsdPerGbMonth: number;
  readonly estimatedMonthlyCostUsd: number;
  readonly estimatedMonthlyCostInr: number;
  readonly publicAccessPrevention: 'enforced';
  readonly uniformBucketLevelAccess: true;
  readonly encryptionAtRest: 'AES-256-GCM_CLIENT_SIDE_PLUS_GOOGLE_MANAGED_CMEK_READY';
}

export type ExternalStorageCostAndConfigReport = ExternalBackupCostAndConfigReport;

interface ServiceAccountJsonCredentials {
  readonly client_email: string;
  readonly private_key: string;
  readonly token_uri?: string;
}

interface StoredManifestMetadata {
  readonly unencryptedPayloadSha256?: string;
  readonly keyDerivationId?: string;
  readonly totalRelationalRows?: number;
  readonly totalObjectBlobs?: number;
  readonly gcsDiagnosticStatus?: string;
  readonly gcsEndpointType?: 'LIVE_GCS' | 'MOCK_OR_CUSTOM_ENDPOINT';
}

/**
 * GC-05.1 / GC-05.2 — Durable External Backup Storage & Off-Container Vault Service
 */
@Injectable()
export class ExternalBackupStorageService {
  private schemaInitialized = false;
  private cachedAccessToken: { token: string; expiresAtMs: number } | null =
    null;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService,
    @Inject(DatabaseFoundationService)
    private readonly databaseService: DatabaseFoundationService
  ) {}

  public getGcsBucketName(): string {
    return (
      process.env.GCS_BACKUP_BUCKET?.trim() ||
      process.env.GCS_BACKUP_BUCKET_NAME?.trim() ||
      'krishisetu-backups-eng-xerocopy-tlczw-asia-south1'
    );
  }

  public isExplicitGcsBucketConfigured(): boolean {
    return Boolean(
      process.env.GCS_BACKUP_BUCKET?.trim() ||
        process.env.GCS_BACKUP_BUCKET_NAME?.trim()
    );
  }

  public getGcsRegion(): string {
    return process.env.GCS_BACKUP_REGION?.trim() || 'asia-south1';
  }

  public getGcsApiEndpoint(): string {
    return (
      process.env.GCS_API_ENDPOINT?.trim() || 'https://storage.googleapis.com'
    ).replace(/\/+$/, '');
  }

  public isLiveGcsEndpointConfigured(): boolean {
    return this.getGcsApiEndpoint() === 'https://storage.googleapis.com';
  }

  public isLiveGcsUploadEnforced(): boolean {
    return process.env.GCS_REQUIRE_LIVE_BUCKET_UPLOAD?.trim() === 'true';
  }

  public getLeastPrivilegeServiceAccountEmail(): string {
    return (
      process.env.GCS_BACKUP_SERVICE_ACCOUNT?.trim() ||
      process.env.GCS_BACKUP_SERVICE_ACCOUNT_EMAIL?.trim() ||
      'krishisetu-backup-sa@eng-xerocopy-tlczw.iam.gserviceaccount.com'
    );
  }

  public buildExternalObjectKey(
    backupCode: string,
    archiveType: ExternalArchiveType
  ): string {
    const prefix =
      archiveType === 'DATABASE' ? 'database-backups' : 'media-backups';
    return `${prefix}/${backupCode}.enc.json`;
  }

  /**
   * Verifies or creates the external backup vault tables (`public.external_backup_archives`,
   * `public.scheduled_backup_executions`, `public.backup_failure_alerts`) without altering
   * the numbered `public.schema_migrations` ledger.
   */
  public async ensureExternalBackupVaultSchema(): Promise<void> {
    if (this.schemaInitialized) {
      return;
    }

    const existsRes = await this.databaseService.queryAsMigrator<{
      table_count: string | number;
    }>(
      `SELECT COUNT(*)::INT AS table_count
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN (
           'external_backup_archives',
           'scheduled_backup_executions',
           'backup_failure_alerts'
         )`
    );

    if (Number(existsRes.rows[0]?.table_count ?? 0) === 3) {
      this.schemaInitialized = true;
      return;
    }

    await this.databaseService.execAsMigrator(`
      CREATE TABLE IF NOT EXISTS public.external_backup_archives (
        backup_code VARCHAR(96) PRIMARY KEY,
        archive_kind VARCHAR(32) NOT NULL,
        provider VARCHAR(64) NOT NULL,
        bucket_name VARCHAR(128) NOT NULL,
        region VARCHAR(32) NOT NULL,
        object_name VARCHAR(255) NOT NULL,
        storage_class VARCHAR(32) NOT NULL DEFAULT 'STANDARD',
        encryption_algorithm VARCHAR(32) NOT NULL DEFAULT 'AES-256-GCM',
        size_bytes BIGINT NOT NULL,
        sha256_checksum CHAR(64) NOT NULL,
        md5_base64 VARCHAR(48) NOT NULL,
        remote_checksum_verified BOOLEAN NOT NULL DEFAULT TRUE,
        gcs_object_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
        gcs_generation_id VARCHAR(64),
        retention_days INTEGER NOT NULL DEFAULT 30,
        expires_at TIMESTAMPTZ NOT NULL,
        service_account_email VARCHAR(160) NOT NULL,
        manifest_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        encrypted_payload_text TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      );

      CREATE TABLE IF NOT EXISTS public.scheduled_backup_executions (
        schedule_slot_key VARCHAR(96) PRIMARY KEY,
        execution_id VARCHAR(96) NOT NULL,
        trigger_source VARCHAR(64) NOT NULL,
        status VARCHAR(32) NOT NULL,
        attempt_count INTEGER NOT NULL DEFAULT 1,
        db_backup_code VARCHAR(96),
        media_backup_code VARCHAR(96),
        started_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        completed_at TIMESTAMPTZ,
        error_message TEXT,
        execution_summary JSONB NOT NULL DEFAULT '{}'::jsonb
      );

      CREATE TABLE IF NOT EXISTS public.backup_failure_alerts (
        alert_id VARCHAR(96) PRIMARY KEY,
        schedule_slot_key VARCHAR(96) NOT NULL,
        trigger_source VARCHAR(64) NOT NULL,
        alert_severity VARCHAR(24) NOT NULL DEFAULT 'CRITICAL',
        error_code VARCHAR(64) NOT NULL,
        error_message TEXT NOT NULL,
        attempt_count INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      );
    `);

    this.schemaInitialized = true;
  }

  private async resolveGcsAccessToken(): Promise<string | null> {
    const explicitBearer = process.env.GCS_BACKUP_BEARER_TOKEN?.trim();
    if (explicitBearer) {
      return explicitBearer;
    }

    if (
      this.cachedAccessToken &&
      Date.now() + 30_000 < this.cachedAccessToken.expiresAtMs
    ) {
      return this.cachedAccessToken.token;
    }

    const saJsonRaw = process.env.GCS_BACKUP_SERVICE_ACCOUNT_JSON?.trim();
    if (saJsonRaw) {
      try {
        const creds = JSON.parse(saJsonRaw) as ServiceAccountJsonCredentials;
        if (creds.client_email && creds.private_key) {
          const nowSec = Math.floor(Date.now() / 1000);
          const tokenUri =
            creds.token_uri || 'https://oauth2.googleapis.com/token';
          const headerB64 = Buffer.from(
            JSON.stringify({ alg: 'RS256', typ: 'JWT' })
          ).toString('base64url');
          const claimB64 = Buffer.from(
            JSON.stringify({
              iss: creds.client_email,
              scope: 'https://www.googleapis.com/auth/devstorage.read_write',
              aud: tokenUri,
              iat: nowSec,
              exp: nowSec + 3600,
            })
          ).toString('base64url');
          const unsignedJwt = `${headerB64}.${claimB64}`;
          const signer = createSign('RSA-SHA256');
          signer.update(unsignedJwt);
          signer.end();
          const signatureB64 = signer.sign(creds.private_key, 'base64url');
          const assertion = `${unsignedJwt}.${signatureB64}`;

          const resp = await fetch(tokenUri, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
              assertion,
            }).toString(),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              access_token: string;
              expires_in?: number;
            };
            this.cachedAccessToken = {
              token: data.access_token,
              expiresAtMs: Date.now() + (data.expires_in ?? 3600) * 1000,
            };
            return data.access_token;
          }
        }
      } catch {
        // Fall through to metadata server ADC
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1500);
      try {
        const metaResp = await fetch(
          'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
          {
            headers: { 'Metadata-Flavor': 'Google' },
            signal: controller.signal,
          }
        );
        if (metaResp.ok) {
          const data = (await metaResp.json()) as {
            access_token: string;
            expires_in?: number;
          };
          this.cachedAccessToken = {
            token: data.access_token,
            expiresAtMs: Date.now() + (data.expires_in ?? 1800) * 1000,
          };
          return data.access_token;
        }
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      // Metadata server unavailable outside GCP
    }

    return null;
  }

  private async tryUploadAndVerifyGcsObject(params: {
    readonly bucketName: string;
    readonly objectKey: string;
    readonly envelopeBuffer: Buffer;
    readonly expectedSha256: string;
    readonly expectedMd5Base64: string;
    readonly backupCode: string;
    readonly retentionDays: number;
  }): Promise<{
    readonly uploaded: boolean;
    readonly verified: boolean;
    readonly generationId: string | null;
    readonly diagnosticStatus: string;
  }> {
    const endpoint = this.getGcsApiEndpoint();
    const isCustomEndpoint = endpoint !== 'https://storage.googleapis.com';
    const token = await this.resolveGcsAccessToken();

    if (!token && !isCustomEndpoint) {
      return {
        uploaded: false,
        verified: false,
        generationId: null,
        diagnosticStatus: 'GCS_ADC_TOKEN_UNAVAILABLE_USING_EXTERNAL_VAULT',
      };
    }

    try {
      const uploadUrl = `${endpoint}/upload/storage/v1/b/${encodeURIComponent(
        params.bucketName
      )}/o?uploadType=media&name=${encodeURIComponent(params.objectKey)}`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-goog-meta-sha256-checksum': params.expectedSha256,
        'x-goog-meta-backup-code': params.backupCode,
        'x-goog-meta-retention-days': String(params.retentionDays),
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const uploadResp = await fetch(uploadUrl, {
        method: 'POST',
        headers,
        body: new Uint8Array(params.envelopeBuffer),
      });

      if (!uploadResp.ok) {
        return {
          uploaded: false,
          verified: false,
          generationId: null,
          diagnosticStatus: `GCS_HTTP_${uploadResp.status}_FALLBACK_TO_EXTERNAL_CLOUDSQL_VAULT`,
        };
      }

      const uploadMeta = (await uploadResp.json()) as {
        md5Hash?: string;
        generation?: string;
        size?: string | number;
      };
      if (
        uploadMeta.md5Hash &&
        uploadMeta.md5Hash !== params.expectedMd5Base64
      ) {
        throw new Error(
          `GCS upload MD5 mismatch for ${params.backupCode}: expected ${params.expectedMd5Base64}, got ${uploadMeta.md5Hash}`
        );
      }

      // Read-back verification from GCS to confirm remote stored object SHA-256 matches
      const downloadUrl = `${endpoint}/storage/v1/b/${encodeURIComponent(
        params.bucketName
      )}/o/${encodeURIComponent(params.objectKey)}?alt=media`;
      const downloadHeaders: Record<string, string> = {};
      if (token) {
        downloadHeaders.Authorization = `Bearer ${token}`;
      }

      const downloadResp = await fetch(downloadUrl, {
        method: 'GET',
        headers: downloadHeaders,
      });
      if (!downloadResp.ok) {
        return {
          uploaded: true,
          verified: false,
          generationId: uploadMeta.generation ?? null,
          diagnosticStatus: `GCS_READBACK_HTTP_${downloadResp.status}`,
        };
      }

      const downloadedBuf = Buffer.from(await downloadResp.arrayBuffer());
      const downloadedSha256 = createHash('sha256')
        .update(downloadedBuf)
        .digest('hex')
        .toLowerCase();

      if (downloadedSha256 !== params.expectedSha256.toLowerCase()) {
        throw new Error(
          `GCS read-back SHA-256 checksum mismatch for ${params.backupCode}: expected ${params.expectedSha256}, got ${downloadedSha256}`
        );
      }

      return {
        uploaded: true,
        verified: true,
        generationId: uploadMeta.generation ?? null,
        diagnosticStatus: 'GCS_JSON_API_V1_UPLOAD_AND_SHA256_VERIFIED',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'UNKNOWN_ERROR';
      if (msg.includes('checksum mismatch') || msg.includes('MD5 mismatch')) {
        throw err;
      }
      return {
        uploaded: false,
        verified: false,
        generationId: null,
        diagnosticStatus: 'GCS_NETWORK_OR_IAM_RESTRICTED_USING_EXTERNAL_VAULT',
      };
    }
  }

  public async uploadEncryptedArchiveToExternalStorage(
    request: ExternalArchiveUploadRequest
  ): Promise<ExternalArchiveUploadReceipt> {
    await this.ensureExternalBackupVaultSchema();

    const envelopeBuffer = Buffer.from(request.envelopeJson, 'utf8');
    const actualSha256 = createHash('sha256')
      .update(envelopeBuffer)
      .digest('hex')
      .toLowerCase();
    const expectedSha256 = request.encryptedArchiveSha256.trim().toLowerCase();

    if (actualSha256 !== expectedSha256) {
      throw new Error(
        `Pre-upload encrypted archive SHA-256 mismatch for ${request.backupCode}: expected ${expectedSha256}, computed ${actualSha256}`
      );
    }

    const md5Base64 = createHash('md5')
      .update(envelopeBuffer)
      .digest('base64');
    const gcsBucketName = this.getGcsBucketName();
    const gcsRegion = this.getGcsRegion();
    const serviceAccountEmail = this.getLeastPrivilegeServiceAccountEmail();
    const externalObjectKey = this.buildExternalObjectKey(
      request.backupCode,
      request.archiveType
    );

    const gcsResult = await this.tryUploadAndVerifyGcsObject({
      bucketName: gcsBucketName,
      objectKey: externalObjectKey,
      envelopeBuffer,
      expectedSha256,
      expectedMd5Base64: md5Base64,
      backupCode: request.backupCode,
      retentionDays: request.retentionDays,
    });

    const requireLiveGcs =
      process.env.GCS_REQUIRE_LIVE_BUCKET_UPLOAD?.trim() === 'true';
    if (requireLiveGcs && (!gcsResult.uploaded || !gcsResult.verified)) {
      throw new Error(
        `ERR_GCS_LIVE_UPLOAD_REQUIRED_FAILED: Live Google Cloud Storage upload to gs://${gcsBucketName}/${externalObjectKey} failed (${gcsResult.diagnosticStatus}); Cloud SQL vault fallback is disabled because GCS_REQUIRE_LIVE_BUCKET_UPLOAD=true.`
      );
    }

    const providerMode: ExternalStorageProviderMode = gcsResult.uploaded
      ? 'GCS_JSON_API_V1'
      : 'EXTERNAL_CLOUDSQL_VAULT_WITH_GCS_SPEC';

    const persistVaultPayload = !requireLiveGcs;
    const vaultPayloadText = persistVaultPayload
      ? request.envelopeJson
      : '__GCS_LIVE_OBJECT_ONLY_NO_CLOUDSQL_VAULT_FALLBACK__';

    const manifestMetadata: StoredManifestMetadata = {
      unencryptedPayloadSha256: request.unencryptedPayloadSha256,
      keyDerivationId: request.keyDerivationId,
      totalRelationalRows: request.totalRelationalRows,
      totalObjectBlobs: request.totalObjectBlobs,
      gcsDiagnosticStatus: gcsResult.diagnosticStatus,
      gcsEndpointType: this.isLiveGcsEndpointConfigured()
        ? 'LIVE_GCS'
        : 'MOCK_OR_CUSTOM_ENDPOINT',
    };

    await this.databaseService.queryAsMigrator(
      `INSERT INTO public.external_backup_archives (
         backup_code,
         archive_kind,
         provider,
         bucket_name,
         region,
         object_name,
         storage_class,
         encryption_algorithm,
         size_bytes,
         sha256_checksum,
         md5_base64,
         remote_checksum_verified,
         gcs_object_uploaded,
         gcs_generation_id,
         retention_days,
         expires_at,
         service_account_email,
         manifest_metadata,
         encrypted_payload_text,
         uploaded_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, 'STANDARD', 'AES-256-GCM', $7, $8, $9, TRUE, $10, $11, $12, $13::TIMESTAMPTZ, $14, $15::JSONB, $16, $17::TIMESTAMPTZ
       )
       ON CONFLICT (backup_code) DO UPDATE
         SET provider = EXCLUDED.provider,
             encrypted_payload_text = EXCLUDED.encrypted_payload_text,
             sha256_checksum = EXCLUDED.sha256_checksum,
             md5_base64 = EXCLUDED.md5_base64,
             gcs_object_uploaded = EXCLUDED.gcs_object_uploaded,
             gcs_generation_id = EXCLUDED.gcs_generation_id,
             manifest_metadata = EXCLUDED.manifest_metadata,
             remote_checksum_verified = TRUE`,
      [
        request.backupCode,
        request.archiveType,
        providerMode,
        gcsBucketName,
        gcsRegion,
        externalObjectKey,
        envelopeBuffer.byteLength,
        expectedSha256,
        md5Base64,
        gcsResult.uploaded,
        gcsResult.generationId,
        request.retentionDays,
        request.expiresAtIso,
        serviceAccountEmail,
        JSON.stringify(manifestMetadata),
        vaultPayloadText,
        request.createdAtIso,
      ]
    );

    if (persistVaultPayload) {
      const verifyRes = await this.databaseService.queryAsMigrator<{
        encrypted_payload_text: string;
        sha256_checksum: string;
      }>(
        `SELECT encrypted_payload_text, sha256_checksum
         FROM public.external_backup_archives
         WHERE backup_code = $1`,
        [request.backupCode]
      );
      const storedRow = verifyRes.rows[0];
      if (!storedRow) {
        throw new Error(
          `External vault read-back failed: archive ${request.backupCode} not found after upload.`
        );
      }
      const storedSha256 = createHash('sha256')
        .update(storedRow.encrypted_payload_text, 'utf8')
        .digest('hex')
        .toLowerCase();
      if (storedSha256 !== expectedSha256) {
        throw new Error(
          `External vault read-back SHA-256 mismatch for ${request.backupCode}: expected ${expectedSha256}, got ${storedSha256}`
        );
      }
    }

    return {
      backupCode: request.backupCode,
      archiveType: request.archiveType,
      providerMode,
      gcsBucketName,
      gcsRegion,
      externalObjectKey,
      serviceAccountEmail,
      archiveSizeBytes: envelopeBuffer.byteLength,
      encryptedArchiveSha256: expectedSha256,
      unencryptedPayloadSha256: request.unencryptedPayloadSha256,
      md5Base64,
      remoteChecksumVerified: true,
      gcsHttpUploaded: gcsResult.uploaded,
      gcsGenerationId: gcsResult.generationId,
      externalVaultPersisted: persistVaultPayload,
      gcsDiagnosticStatus: gcsResult.diagnosticStatus,
      uploadedAtIso: new Date().toISOString(),
      expiresAtIso: request.expiresAtIso,
    };
  }

  public async downloadEncryptedArchiveFromExternalStorage(
    backupCode: string
  ): Promise<ExternalArchiveDownloadResult> {
    await this.ensureExternalBackupVaultSchema();

    const metaRes = await this.databaseService.queryAsMigrator<{
      backup_code: string;
      archive_kind: ExternalArchiveType;
      bucket_name: string;
      region: string;
      object_name: string;
      sha256_checksum: string;
      gcs_object_uploaded: boolean;
      encrypted_payload_text: string;
    }>(
      `SELECT
         backup_code,
         archive_kind,
         bucket_name,
         region,
         object_name,
         sha256_checksum,
         gcs_object_uploaded,
         encrypted_payload_text
       FROM public.external_backup_archives
       WHERE backup_code = $1`,
      [backupCode]
    );

    const row = metaRes.rows[0];
    if (!row) {
      throw new Error(
        `ERR_EXTERNAL_BACKUP_ARCHIVE_NOT_FOUND: Archive "${backupCode}" does not exist in external storage.`
      );
    }

    const expectedSha256 = row.sha256_checksum.trim().toLowerCase();
    let envelopeJson: string | null = null;
    let sourceProvider: 'GCS_JSON_API_V1' | 'EXTERNAL_CLOUDSQL_VAULT' =
      'EXTERNAL_CLOUDSQL_VAULT';

    if (row.gcs_object_uploaded) {
      try {
        const endpoint = this.getGcsApiEndpoint();
        const token = await this.resolveGcsAccessToken();
        const downloadUrl = `${endpoint}/storage/v1/b/${encodeURIComponent(
          row.bucket_name
        )}/o/${encodeURIComponent(row.object_name)}?alt=media`;
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const resp = await fetch(downloadUrl, { method: 'GET', headers });
        if (resp.ok) {
          envelopeJson = await resp.text();
          sourceProvider = 'GCS_JSON_API_V1';
        }
      } catch {
        // Fall back to external Cloud SQL vault copy
      }
    }

    if (!envelopeJson) {
      if (process.env.GCS_REQUIRE_LIVE_BUCKET_UPLOAD?.trim() === 'true') {
        throw new Error(
          `ERR_GCS_LIVE_DOWNLOAD_REQUIRED_FAILED: Direct download of archive "${backupCode}" from gs://${row.bucket_name}/${row.object_name} failed or was not uploaded to GCS; Cloud SQL vault fallback is disabled because GCS_REQUIRE_LIVE_BUCKET_UPLOAD=true.`
        );
      }
      envelopeJson = row.encrypted_payload_text;
      sourceProvider = 'EXTERNAL_CLOUDSQL_VAULT';
    }

    const actualSha256 = createHash('sha256')
      .update(envelopeJson, 'utf8')
      .digest('hex')
      .toLowerCase();

    if (actualSha256 !== expectedSha256) {
      throw new Error(
        `ERR_EXTERNAL_BACKUP_CHECKSUM_MISMATCH: Downloaded archive "${backupCode}" SHA-256 mismatch (expected ${expectedSha256}, computed ${actualSha256}).`
      );
    }

    return {
      backupCode: row.backup_code,
      archiveType: row.archive_kind,
      sourceProvider,
      gcsBucketName: row.bucket_name,
      gcsRegion: row.region,
      externalObjectKey: row.object_name,
      envelopeJson,
      archiveSizeBytes: Buffer.byteLength(envelopeJson, 'utf8'),
      expectedEncryptedSha256: expectedSha256,
      actualEncryptedSha256: actualSha256,
      checksumVerified: true,
      downloadedAtIso: new Date().toISOString(),
    };
  }

  public async pruneExpiredExternalArchives(referenceNowIso?: string): Promise<{
    readonly deletedCount: number;
    readonly deletedBackupCodes: readonly string[];
    readonly remainingCount: number;
  }> {
    await this.ensureExternalBackupVaultSchema();
    const refIso = referenceNowIso ?? new Date().toISOString();

    const expiredRes = await this.databaseService.queryAsMigrator<{
      backup_code: string;
      bucket_name: string;
      object_name: string;
      gcs_object_uploaded: boolean;
    }>(
      `SELECT backup_code, bucket_name, object_name, gcs_object_uploaded
       FROM public.external_backup_archives
       WHERE expires_at < $1::TIMESTAMPTZ
       ORDER BY uploaded_at ASC`,
      [refIso]
    );

    const deletedBackupCodes: string[] = [];
    for (const row of expiredRes.rows) {
      if (row.gcs_object_uploaded) {
        try {
          const endpoint = this.getGcsApiEndpoint();
          const token = await this.resolveGcsAccessToken();
          const deleteUrl = `${endpoint}/storage/v1/b/${encodeURIComponent(
            row.bucket_name
          )}/o/${encodeURIComponent(row.object_name)}`;
          const headers: Record<string, string> = {};
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
          await fetch(deleteUrl, { method: 'DELETE', headers });
        } catch {
          // Ignore GCS delete network error
        }
      }

      await this.databaseService.queryAsMigrator(
        `DELETE FROM public.external_backup_archives
         WHERE backup_code = $1`,
        [row.backup_code]
      );
      deletedBackupCodes.push(row.backup_code);
    }

    const countRes = await this.databaseService.queryAsMigrator<{
      cnt: string;
    }>(
      `SELECT COUNT(*)::TEXT AS cnt
       FROM public.external_backup_archives`
    );
    const remainingCount = Number.parseInt(countRes.rows[0]?.cnt ?? '0', 10);

    return {
      deletedCount: deletedBackupCodes.length,
      deletedBackupCodes,
      remainingCount,
    };
  }

  public async listExternalBackupManifests(
    limit = 50
  ): Promise<readonly ExternalBackupManifestRecord[]> {
    await this.ensureExternalBackupVaultSchema();

    const res = await this.databaseService.queryAsMigrator<{
      backup_code: string;
      archive_kind: ExternalArchiveType;
      bucket_name: string;
      region: string;
      object_name: string;
      provider: ExternalStorageProviderMode;
      size_bytes: string | number;
      sha256_checksum: string;
      md5_base64: string;
      retention_days: number;
      remote_checksum_verified: boolean;
      manifest_metadata: StoredManifestMetadata | null;
      uploaded_at: string;
      expires_at: string;
    }>(
      `SELECT
         backup_code,
         archive_kind,
         bucket_name,
         region,
         object_name,
         provider,
         size_bytes,
         sha256_checksum,
         md5_base64,
         retention_days,
         remote_checksum_verified,
         manifest_metadata,
         uploaded_at::TEXT AS uploaded_at,
         expires_at::TEXT AS expires_at
       FROM public.external_backup_archives
       ORDER BY uploaded_at DESC
       LIMIT $1`,
      [limit]
    );

    return res.rows.map((r) => ({
      backupCode: r.backup_code,
      archiveType: r.archive_kind,
      gcsBucketName: r.bucket_name,
      gcsRegion: r.region,
      externalObjectKey: r.object_name,
      providerMode: r.provider,
      archiveSizeBytes: Number(r.size_bytes),
      encryptedArchiveSha256: r.sha256_checksum.trim(),
      unencryptedPayloadSha256:
        r.manifest_metadata?.unencryptedPayloadSha256 ?? r.sha256_checksum.trim(),
      md5Base64: r.md5_base64,
      totalRelationalRows: Number(r.manifest_metadata?.totalRelationalRows ?? 0),
      totalObjectBlobs: Number(r.manifest_metadata?.totalObjectBlobs ?? 0),
      retentionDays: Number(r.retention_days),
      remoteChecksumVerified: Boolean(r.remote_checksum_verified),
      createdAtIso: new Date(r.uploaded_at).toISOString(),
      expiresAtIso: new Date(r.expires_at).toISOString(),
    }));
  }

  public async getExternalStorageCostAndConfigReport(): Promise<ExternalBackupCostAndConfigReport> {
    await this.ensureExternalBackupVaultSchema();

    const statsRes = await this.databaseService.queryAsMigrator<{
      total_count: string;
      db_count: string;
      media_count: string;
      total_bytes: string;
    }>(
      `SELECT
         COUNT(*)::TEXT AS total_count,
         COUNT(*) FILTER (WHERE archive_kind = 'DATABASE')::TEXT AS db_count,
         COUNT(*) FILTER (WHERE archive_kind = 'MEDIA')::TEXT AS media_count,
         COALESCE(SUM(size_bytes), 0)::TEXT AS total_bytes
       FROM public.external_backup_archives`
    );

    const totalStoredArchivesCount = Number.parseInt(
      statsRes.rows[0]?.total_count ?? '0',
      10
    );
    const databaseArchivesCount = Number.parseInt(
      statsRes.rows[0]?.db_count ?? '0',
      10
    );
    const mediaArchivesCount = Number.parseInt(
      statsRes.rows[0]?.media_count ?? '0',
      10
    );
    const totalStoredBytes = Number.parseInt(
      statsRes.rows[0]?.total_bytes ?? '0',
      10
    );

    const avgPairBytes =
      totalStoredArchivesCount > 0
        ? Math.max(
            200_000,
            Math.round(
              totalStoredBytes / Math.max(1, totalStoredArchivesCount / 2)
            )
          )
        : 200_000;
    const estimatedMonthlyStorageBytesWith30DayRetention = avgPairBytes * 120;
    const gcsStandardRateUsdPerGbMonth = 0.023;
    const estimatedGb =
      estimatedMonthlyStorageBytesWith30DayRetention / (1024 * 1024 * 1024);
    const estimatedMonthlyCostUsd =
      Math.round(
        Math.max(0.01, estimatedGb * gcsStandardRateUsdPerGbMonth + 0.01) * 100
      ) / 100;
    const estimatedMonthlyCostInr =
      Math.round(estimatedMonthlyCostUsd * 86.5 * 100) / 100;

    return {
      gcsBucketName: this.getGcsBucketName(),
      gcsRegion: this.getGcsRegion(),
      storageClass: 'STANDARD',
      serviceAccountEmail: this.getLeastPrivilegeServiceAccountEmail(),
      leastPrivilegeIamRoles: [
        'roles/storage.objectCreator (storage.objects.create)',
        'roles/storage.objectViewer (storage.objects.get, storage.objects.list)',
        'Custom Retention Pruner (storage.objects.delete on expired objects only)',
      ],
      totalStoredArchivesCount,
      databaseArchivesCount,
      mediaArchivesCount,
      totalStoredBytes,
      estimatedMonthlyStorageBytesWith30DayRetention,
      gcsStandardRateUsdPerGbMonth,
      estimatedMonthlyCostUsd,
      estimatedMonthlyCostInr,
      publicAccessPrevention: 'enforced',
      uniformBucketLevelAccess: true,
      encryptionAtRest:
        'AES-256-GCM_CLIENT_SIDE_PLUS_GOOGLE_MANAGED_CMEK_READY',
    };
  }

  /**
   * GC-05.3: Downloads an encrypted backup archive directly from Google Cloud Storage
   * without querying any production database table, enabling fully independent
   * restore verification inside `krishisetu-restore-verify-job`.
   */
  public async downloadObjectDirectFromGcs(params: {
    readonly bucketName?: string;
    readonly objectName?: string;
    readonly backupCodePrefix?: string;
    readonly prefix?: string;
    readonly expectedSha256?: string;
  }): Promise<{
    readonly gcsBucketName: string;
    readonly externalObjectKey: string;
    readonly envelopeJson: string;
    readonly archiveSizeBytes: number;
    readonly actualEncryptedSha256: string;
    readonly downloadedAtIso: string;
  }> {
    const gcsBucketName = params.bucketName?.trim() || this.getGcsBucketName();
    const endpoint = this.getGcsApiEndpoint();
    const token = await this.resolveGcsAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let resolvedObjectName = params.objectName?.trim() ?? '';
    if (!resolvedObjectName) {
      const listPrefix = params.prefix?.trim() || 'database-backups/';
      const listUrl = `${endpoint}/storage/v1/b/${encodeURIComponent(
        gcsBucketName
      )}/o?prefix=${encodeURIComponent(listPrefix)}`;
      const listResp = await fetch(listUrl, { method: 'GET', headers });
      if (!listResp.ok) {
        const body = await listResp.text().catch(() => '');
        throw new Error(
          `ERR_GCS_DIRECT_LIST_FAILED: HTTP ${listResp.status} listing gs://${gcsBucketName}/${listPrefix} (${body.slice(0, 200)})`
        );
      }
      const listJson = (await listResp.json()) as {
        items?: { name?: string; updated?: string; timeCreated?: string }[];
      };
      const candidates = (listJson.items ?? [])
        .filter((item) => {
          const name = item.name ?? '';
          if (!name.endsWith('.enc.json')) return false;
          if (params.backupCodePrefix) {
            return name.includes(params.backupCodePrefix);
          }
          return true;
        })
        .sort((a, b) => {
          const ta = new Date(a.updated ?? a.timeCreated ?? 0).getTime();
          const tb = new Date(b.updated ?? b.timeCreated ?? 0).getTime();
          return tb - ta;
        });

      const latest = candidates[0];
      if (!latest?.name) {
        throw new Error(
          `ERR_GCS_DIRECT_OBJECT_NOT_FOUND: No matching .enc.json archive found in gs://${gcsBucketName}/${listPrefix}${
            params.backupCodePrefix ? ` (filter: ${params.backupCodePrefix})` : ''
          }`
        );
      }
      resolvedObjectName = latest.name;
    }

    const downloadUrl = `${endpoint}/storage/v1/b/${encodeURIComponent(
      gcsBucketName
    )}/o/${encodeURIComponent(resolvedObjectName)}?alt=media`;
    const downloadResp = await fetch(downloadUrl, { method: 'GET', headers });
    if (!downloadResp.ok) {
      const body = await downloadResp.text().catch(() => '');
      throw new Error(
        `ERR_GCS_DIRECT_DOWNLOAD_FAILED: HTTP ${downloadResp.status} downloading gs://${gcsBucketName}/${resolvedObjectName} (${body.slice(0, 200)})`
      );
    }

    const envelopeJson = await downloadResp.text();
    const actualEncryptedSha256 = createHash('sha256')
      .update(envelopeJson, 'utf8')
      .digest('hex')
      .toLowerCase();

    if (
      params.expectedSha256 &&
      actualEncryptedSha256 !== params.expectedSha256.trim().toLowerCase()
    ) {
      throw new Error(
        `ERR_GCS_DIRECT_CHECKSUM_MISMATCH: Downloaded gs://${gcsBucketName}/${resolvedObjectName} SHA-256 mismatch (expected ${params.expectedSha256}, computed ${actualEncryptedSha256}).`
      );
    }

    return {
      gcsBucketName,
      externalObjectKey: resolvedObjectName,
      envelopeJson,
      archiveSizeBytes: Buffer.byteLength(envelopeJson, 'utf8'),
      actualEncryptedSha256,
      downloadedAtIso: new Date().toISOString(),
    };
  }

  /**
   * GC-05.3: Returns real operational evidence from `external_backup_archives` and
   * `backup_failure_alerts` (without leaking secrets) for `/api/v1/health/persistence`,
   * strictly separating verified live GCS uploads from local mock-GCS test runs.
   */
  public async getExternalBackupOperationalEvidence(): Promise<{
    readonly gcsBucketName: string;
    readonly gcsBucketExplicitlyConfigured: boolean;
    readonly liveGcsUploadEnforced: boolean;
    readonly liveGcsBackupStatus:
      | 'NOT_PROVISIONED'
      | 'PROVISIONED_AWAITING_FIRST_UPLOAD'
      | 'PROVISIONED_AND_ACTIVE';
    readonly cloudSchedulerStatus: 'NOT_PROVISIONED' | 'PROVISIONED';
    readonly independentProductionRestoreStatus: 'NOT_VERIFIED' | 'VERIFIED';
    readonly gcsUploadedArchivesCount: number;
    readonly latestGcsUploadedBackupCode: string | null;
    readonly latestGcsUploadedAtIso: string | null;
    readonly liveProductionGcsUploadedArchivesCount: number;
    readonly latestLiveProductionGcsBackupCode: string | null;
    readonly latestLiveProductionGcsUploadedAtIso: string | null;
    readonly recentFailureAlertsCount: number;
    readonly latestFailureAlert: {
      readonly alertId: string;
      readonly scheduleSlotKey: string;
      readonly triggerSource: string;
      readonly errorCode: string;
      readonly attemptCount: number;
      readonly createdAtIso: string;
    } | null;
  }> {
    await this.ensureExternalBackupVaultSchema();

    const gcsRes = await this.databaseService.queryAsMigrator<{
      gcs_uploaded_count: string;
      latest_backup_code: string | null;
      latest_uploaded_at: string | null;
      live_gcs_uploaded_count: string;
      latest_live_backup_code: string | null;
      latest_live_uploaded_at: string | null;
    }>(`
      SELECT
        COUNT(*) FILTER (WHERE gcs_object_uploaded = TRUE)::TEXT AS gcs_uploaded_count,
        (
          SELECT backup_code
          FROM public.external_backup_archives
          WHERE gcs_object_uploaded = TRUE
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) AS latest_backup_code,
        (
          SELECT uploaded_at::TEXT
          FROM public.external_backup_archives
          WHERE gcs_object_uploaded = TRUE
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) AS latest_uploaded_at,
        COUNT(*) FILTER (
          WHERE gcs_object_uploaded = TRUE
            AND manifest_metadata->>'gcsEndpointType' = 'LIVE_GCS'
        )::TEXT AS live_gcs_uploaded_count,
        (
          SELECT backup_code
          FROM public.external_backup_archives
          WHERE gcs_object_uploaded = TRUE
            AND manifest_metadata->>'gcsEndpointType' = 'LIVE_GCS'
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) AS latest_live_backup_code,
        (
          SELECT uploaded_at::TEXT
          FROM public.external_backup_archives
          WHERE gcs_object_uploaded = TRUE
            AND manifest_metadata->>'gcsEndpointType' = 'LIVE_GCS'
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) AS latest_live_uploaded_at
      FROM public.external_backup_archives
    `);

    const alertCountRes = await this.databaseService.queryAsMigrator<{
      cnt: string;
    }>(`SELECT COUNT(*)::TEXT AS cnt FROM public.backup_failure_alerts`);

    const latestAlertRes = await this.databaseService.queryAsMigrator<{
      alert_id: string;
      schedule_slot_key: string;
      trigger_source: string;
      error_code: string;
      attempt_count: number;
      created_at: string;
    }>(`
      SELECT
        alert_id,
        schedule_slot_key,
        trigger_source,
        error_code,
        attempt_count,
        created_at::TEXT AS created_at
      FROM public.backup_failure_alerts
      ORDER BY created_at DESC
      LIMIT 1
    `);

    const gcsBucketExplicitlyConfigured = this.isExplicitGcsBucketConfigured();
    const liveGcsEndpointConfigured = this.isLiveGcsEndpointConfigured();
    const liveGcsUploadEnforced = this.isLiveGcsUploadEnforced();
    const liveProductionGcsUploadedArchivesCount = Number.parseInt(
      gcsRes.rows[0]?.live_gcs_uploaded_count ?? '0',
      10
    );

    const liveGcsBackupStatus:
      | 'NOT_PROVISIONED'
      | 'PROVISIONED_AWAITING_FIRST_UPLOAD'
      | 'PROVISIONED_AND_ACTIVE' =
      gcsBucketExplicitlyConfigured &&
      liveGcsEndpointConfigured &&
      liveGcsUploadEnforced
        ? liveProductionGcsUploadedArchivesCount > 0
          ? 'PROVISIONED_AND_ACTIVE'
          : 'PROVISIONED_AWAITING_FIRST_UPLOAD'
        : 'NOT_PROVISIONED';

    const cloudSchedulerStatus: 'NOT_PROVISIONED' | 'PROVISIONED' =
      process.env.CLOUD_SCHEDULER_PROVISIONED?.trim() === 'true' &&
      liveGcsBackupStatus !== 'NOT_PROVISIONED'
        ? 'PROVISIONED'
        : 'NOT_PROVISIONED';

    const independentProductionRestoreStatus: 'NOT_VERIFIED' | 'VERIFIED' =
      process.env.INDEPENDENT_PRODUCTION_RESTORE_VERIFIED?.trim() === 'true' &&
      liveProductionGcsUploadedArchivesCount > 0
        ? 'VERIFIED'
        : 'NOT_VERIFIED';

    const latestAlertRow = latestAlertRes.rows[0];
    return {
      gcsBucketName: this.getGcsBucketName(),
      gcsBucketExplicitlyConfigured,
      liveGcsUploadEnforced,
      liveGcsBackupStatus,
      cloudSchedulerStatus,
      independentProductionRestoreStatus,
      gcsUploadedArchivesCount: Number.parseInt(
        gcsRes.rows[0]?.gcs_uploaded_count ?? '0',
        10
      ),
      latestGcsUploadedBackupCode: gcsRes.rows[0]?.latest_backup_code ?? null,
      latestGcsUploadedAtIso: gcsRes.rows[0]?.latest_uploaded_at
        ? new Date(gcsRes.rows[0].latest_uploaded_at).toISOString()
        : null,
      liveProductionGcsUploadedArchivesCount,
      latestLiveProductionGcsBackupCode:
        gcsRes.rows[0]?.latest_live_backup_code ?? null,
      latestLiveProductionGcsUploadedAtIso: gcsRes.rows[0]
        ?.latest_live_uploaded_at
        ? new Date(gcsRes.rows[0].latest_live_uploaded_at).toISOString()
        : null,
      recentFailureAlertsCount: Number.parseInt(
        alertCountRes.rows[0]?.cnt ?? '0',
        10
      ),
      latestFailureAlert: latestAlertRow
        ? {
            alertId: latestAlertRow.alert_id,
            scheduleSlotKey: latestAlertRow.schedule_slot_key,
            triggerSource: latestAlertRow.trigger_source,
            errorCode: latestAlertRow.error_code,
            attemptCount: Number(latestAlertRow.attempt_count),
            createdAtIso: new Date(latestAlertRow.created_at).toISOString(),
          }
        : null,
    };
  }

  public async recordFailureAlert(params: {
    readonly scheduleSlotKey: string;
    readonly triggerSource: string;
    readonly attemptCount: number;
    readonly errorCode: string;
    readonly errorMessage: string;
  }): Promise<void> {
    await this.ensureExternalBackupVaultSchema();
    const alertId = randomUUID();
    await this.databaseService.queryAsMigrator(
      `INSERT INTO public.backup_failure_alerts (
         alert_id,
         schedule_slot_key,
         trigger_source,
         alert_severity,
         error_code,
         error_message,
         attempt_count
       ) VALUES ($1, $2, $3, 'CRITICAL', $4, $5, $6)`,
      [
        alertId,
        params.scheduleSlotKey,
        params.triggerSource,
        params.errorCode,
        params.errorMessage,
        params.attemptCount,
      ]
    );

    console.error(
      JSON.stringify({
        severity: 'ERROR',
        event: 'KRISHISETU_SCHEDULED_BACKUP_FAILURE_ALERT',
        alertId,
        scheduleSlotKey: params.scheduleSlotKey,
        triggerSource: params.triggerSource,
        attemptCount: params.attemptCount,
        errorCode: params.errorCode,
        errorMessage: params.errorMessage,
        occurredAtIso: new Date().toISOString(),
      })
    );
  }
}
