import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Inject, Injectable } from '@nestjs/common';
import { FoundationConfigService } from '../config/foundation-config.service';
import { DatabaseFoundationService } from './database-foundation.service';

export interface EncryptedBackupEnvelope {
  readonly envelopeVersion: 'KRISHISETU_ENCRYPTED_BACKUP_V1';
  readonly backupId: string;
  readonly backupCode: string;
  readonly sourceEngine: string;
  readonly createdAtIso: string;
  readonly encryptionAlgorithm: 'AES-256-GCM';
  readonly keyDerivationId: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly unencryptedPayloadSha256: string;
  readonly compressedCiphertextBase64: string;
  readonly totalRelationalRows: number;
  readonly totalObjectBlobs: number;
  readonly tableRowCounts: Record<string, number>;
}

export interface BackupCreationResult {
  readonly backupId: string;
  readonly backupCode: string;
  readonly sourceEngine: string;
  readonly backupArchivePath: string;
  readonly encryptionAlgorithm: 'AES-256-GCM';
  readonly archiveSizeBytes: number;
  readonly unencryptedPayloadSha256: string;
  readonly encryptedArchiveSha256: string;
  readonly totalRelationalRows: number;
  readonly totalObjectBlobs: number;
  readonly tableRowCounts: Record<string, number>;
  readonly retentionDays: number;
  readonly createdAtIso: string;
}

export interface BackupRestoreVerificationResult {
  readonly backupCode: string;
  readonly backupArchivePath: string;
  readonly targetSchema: string;
  readonly decryptedChecksumVerified: boolean;
  readonly restoredTablesCount: number;
  readonly restoredTotalRows: number;
  readonly tableReconciliation: Record<
    string,
    {
      readonly expectedRows: number;
      readonly restoredRows: number;
      readonly matched: boolean;
    }
  >;
  readonly allTablesMatched: boolean;
  readonly verifiedAtIso: string;
}

const BACKUP_TABLES_IN_FK_ORDER: readonly string[] = [
  'tenants',
  'tenant_entitlements',
  'user_identities',
  'user_accounts',
  'tenant_memberships',
  'auth_sessions',
  'farms',
  'farm_management_assignments',
  'land_parcels',
  'land_relationships',
  'plots',
  'crop_cycles',
  'farm_activities',
  'farm_activity_photos',
  'harvest_records',
  'harvest_record_photos',
  'produce_lots',
  'produce_lot_photos',
  'domain_audit_events',
];

/**
 * GC-04 Independent Encrypted Database & Object Storage Backup & Recovery Service
 * - Protects against Cloud SQL Developer Edition lack of enterprise point-in-time recovery.
 * - Exports all relational tables in strict foreign-key dependency order + object storage metadata/blobs.
 * - Compresses with GZIP and encrypts with AES-256-GCM (authenticated encryption with 96-bit IV + 128-bit auth tag).
 * - Stores backups outside the database instance in an access-controlled backup vault (`0700` dir, `0600` files).
 * - Enforces configurable retention (default 30 days) and supports full non-destructive restoration
 *   verification into an isolated test schema (`krishisetu_restore_verify`).
 */
@Injectable()
export class BackupRecoveryService {
  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService,
    @Inject(DatabaseFoundationService)
    private readonly databaseService: DatabaseFoundationService
  ) {}

  public getBackupVaultDir(): string {
    const customDir = process.env.KRISHISETU_BACKUP_VAULT_DIR?.trim();
    const resolvedDir = customDir
      ? resolve(process.cwd(), customDir)
      : resolve(process.cwd(), '.krishisetu-backups', 'vault');
    try {
      mkdirSync(resolvedDir, { recursive: true, mode: 0o700 });
      try {
        chmodSync(resolvedDir, 0o700);
      } catch {
        // Ignore chmod if filesystem does not support POSIX bits
      }
      return resolvedDir;
    } catch {
      const fallbackDir = resolve(tmpdir(), 'krishisetu-backups', 'vault');
      mkdirSync(fallbackDir, { recursive: true, mode: 0o700 });
      return fallbackDir;
    }
  }

  private deriveAes256Key(): { key: Buffer; keyId: string } {
    const secretMaterial =
      process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
      this.configService.config.localDevKmsKekId ||
      'krishisetu-default-backup-kek-v1';
    const key = createHash('sha256')
      .update(`krishisetu-backup-aes256gcm:${secretMaterial}`, 'utf8')
      .digest();
    const keyId = createHash('sha256')
      .update(key)
      .digest('hex')
      .slice(0, 16);
    return { key, keyId };
  }

  public async createEncryptedBackup(options?: {
    readonly backupLabel?: string;
    readonly retentionDays?: number;
  }): Promise<BackupCreationResult> {
    const backupId = randomUUID();
    const now = new Date();
    const timestampSlug = now
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .replace('Z', '');
    const label = (options?.backupLabel ?? 'AUTO')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const backupCode = `KRS-BKP-${label}-${timestampSlug}-${backupId.slice(0, 8).toUpperCase()}`;
    const retentionDays = options?.retentionDays ?? 30;

    const tablesPayload: Record<string, Record<string, unknown>[]> = {};
    const tableRowCounts: Record<string, number> = {};
    let totalRelationalRows = 0;

    for (const tableName of BACKUP_TABLES_IN_FK_ORDER) {
      let rows: Record<string, unknown>[] = [];
      try {
        const res = await this.databaseService.queryAsMigrator<{
          row_json: Record<string, unknown>;
        }>(
          'SELECT row_json FROM public.app_migrator_export_table_rows($1)',
          [tableName]
        );
        rows = res.rows.map((r) => r.row_json);
      } catch {
        const res = await this.databaseService.queryAsMigrator<{
          row_json: Record<string, unknown>;
        }>(`SELECT to_jsonb(t) AS row_json FROM public.${tableName} t`);
        rows = res.rows.map((r) => r.row_json);
      }
      tablesPayload[tableName] = rows;
      tableRowCounts[tableName] = rows.length;
      totalRelationalRows += rows.length;
    }

    const blobRes = await this.databaseService.queryAsMigrator<
      Record<string, unknown>
    >(
      `SELECT
         scoped_object_key,
         tenant_id::TEXT AS tenant_id,
         bucket_name,
         bucket_purpose,
         object_key,
         mime_type,
         size_bytes,
         sha256_checksum,
         etag,
         worm_compliance_locked,
         worm_retain_until_epoch_ms,
         custom_metadata,
         CASE WHEN binary_content IS NULL THEN NULL ELSE encode(binary_content, 'base64') END AS binary_base64,
         created_at::TEXT AS created_at,
         updated_at::TEXT AS updated_at
       FROM public.storage_object_blobs
       ORDER BY created_at ASC`
    );

    const rawBackupPayload = {
      formatVersion: 'KRISHISETU_FULL_BACKUP_PAYLOAD_V1',
      backupId,
      backupCode,
      sourceEngine: this.configService.config.dbEngineMode,
      capturedAtIso: now.toISOString(),
      tables: tablesPayload,
      storageBlobs: blobRes.rows,
    };

    const plaintextJson = JSON.stringify(rawBackupPayload);
    const unencryptedPayloadSha256 = createHash('sha256')
      .update(plaintextJson, 'utf8')
      .digest('hex');

    const compressedBuf = gzipSync(Buffer.from(plaintextJson, 'utf8'));
    const { key, keyId } = this.deriveAes256Key();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encryptedBuf = Buffer.concat([
      cipher.update(compressedBuf),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    const envelope: EncryptedBackupEnvelope = {
      envelopeVersion: 'KRISHISETU_ENCRYPTED_BACKUP_V1',
      backupId,
      backupCode,
      sourceEngine: this.configService.config.dbEngineMode,
      createdAtIso: now.toISOString(),
      encryptionAlgorithm: 'AES-256-GCM',
      keyDerivationId: keyId,
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
      unencryptedPayloadSha256,
      compressedCiphertextBase64: encryptedBuf.toString('base64'),
      totalRelationalRows,
      totalObjectBlobs: blobRes.rows.length,
      tableRowCounts,
    };

    const envelopeJson = JSON.stringify(envelope, null, 2);
    const encryptedArchiveSha256 = createHash('sha256')
      .update(envelopeJson, 'utf8')
      .digest('hex');

    const vaultDir = this.getBackupVaultDir();
    const fileName = `${backupCode}.enc.json`;
    const archivePath = resolve(vaultDir, fileName);
    const tmpPath = `${archivePath}.tmp.${process.pid}`;

    writeFileSync(tmpPath, envelopeJson, { encoding: 'utf8', mode: 0o600 });
    renameSync(tmpPath, archivePath);
    try {
      chmodSync(archivePath, 0o600);
    } catch {
      // Ignore chmod if unsupported
    }

    const archiveSizeBytes = statSync(archivePath).size;

    // Record in system_backup_manifests if table exists
    try {
      await this.databaseService.queryAsMigrator(
        `INSERT INTO public.system_backup_manifests (
           id,
           backup_code,
           source_engine,
           backup_archive_path,
           encryption_algorithm,
           archive_size_bytes,
           unencrypted_payload_sha256,
           encrypted_archive_sha256,
           total_relational_rows,
           total_object_blobs,
           retention_days,
           created_at
         ) VALUES (
           $1::UUID, $2, $3, $4, 'AES-256-GCM', $5, $6, $7, $8, $9, $10, $11::TIMESTAMPTZ
         )
         ON CONFLICT (backup_code) DO NOTHING`,
        [
          backupId,
          backupCode,
          this.configService.config.dbEngineMode,
          archivePath,
          archiveSizeBytes,
          unencryptedPayloadSha256,
          encryptedArchiveSha256,
          totalRelationalRows,
          blobRes.rows.length,
          retentionDays,
          now.toISOString(),
        ]
      );
    } catch {
      // Ignore if manifest table not yet created
    }

    this.enforceRetentionPolicy(retentionDays);

    return {
      backupId,
      backupCode,
      sourceEngine: this.configService.config.dbEngineMode,
      backupArchivePath: archivePath,
      encryptionAlgorithm: 'AES-256-GCM',
      archiveSizeBytes,
      unencryptedPayloadSha256,
      encryptedArchiveSha256,
      totalRelationalRows,
      totalObjectBlobs: blobRes.rows.length,
      tableRowCounts,
      retentionDays,
      createdAtIso: now.toISOString(),
    };
  }

  public decryptAndVerifyArchive(archivePath: string): {
    readonly envelope: EncryptedBackupEnvelope;
    readonly payload: {
      readonly formatVersion: string;
      readonly backupId: string;
      readonly backupCode: string;
      readonly sourceEngine: string;
      readonly capturedAtIso: string;
      readonly tables: Record<string, readonly Record<string, unknown>[]>;
      readonly storageBlobs: readonly Record<string, unknown>[];
    };
  } {
    if (!existsSync(archivePath)) {
      throw new Error(`Backup archive not found at path: ${archivePath}`);
    }

    const envelope = JSON.parse(
      readFileSync(archivePath, 'utf8')
    ) as EncryptedBackupEnvelope;

    const { key } = this.deriveAes256Key();
    const iv = Buffer.from(envelope.ivHex, 'hex');
    const authTag = Buffer.from(envelope.authTagHex, 'hex');
    const ciphertext = Buffer.from(
      envelope.compressedCiphertextBase64,
      'base64'
    );

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const compressedBuf = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const plaintextJson = gunzipSync(compressedBuf).toString('utf8');

    const actualSha256 = createHash('sha256')
      .update(plaintextJson, 'utf8')
      .digest('hex');

    if (actualSha256 !== envelope.unencryptedPayloadSha256) {
      throw new Error(
        `Backup payload SHA-256 mismatch: expected ${envelope.unencryptedPayloadSha256}, computed ${actualSha256}`
      );
    }

    const payload = JSON.parse(plaintextJson);
    return { envelope, payload };
  }

  /**
   * Demonstrates full recovery from an encrypted backup archive into a separate
   * isolated PostgreSQL schema (`krishisetu_restore_verify`) without touching
   * live `public` tables, verifying all table structures and row counts.
   */
  public async verifyRestorationIntoIsolatedSchema(
    archivePath: string,
    targetSchema = 'krishisetu_restore_verify'
  ): Promise<BackupRestoreVerificationResult> {
    if (!/^[a-z_][a-z0-9_]*$/i.test(targetSchema) || targetSchema === 'public') {
      throw new Error(
        `Invalid or forbidden target schema for isolated restore test: "${targetSchema}"`
      );
    }

    const { envelope, payload } = this.decryptAndVerifyArchive(archivePath);

    await this.databaseService.execAsMigrator(
      `DROP SCHEMA IF EXISTS ${targetSchema} CASCADE; CREATE SCHEMA ${targetSchema};`
    );

    const tableReconciliation: Record<
      string,
      {
        readonly expectedRows: number;
        readonly restoredRows: number;
        readonly matched: boolean;
      }
    > = {};
    let restoredTotalRows = 0;
    let allTablesMatched = true;

    for (const tableName of BACKUP_TABLES_IN_FK_ORDER) {
      await this.databaseService.execAsMigrator(
        `CREATE TABLE ${targetSchema}.${tableName} (LIKE public.${tableName} INCLUDING DEFAULTS INCLUDING CONSTRAINTS);`
      );

      const rows = payload.tables?.[tableName] ?? [];
      for (const rowObj of rows) {
        await this.databaseService.queryAsMigrator(
          `INSERT INTO ${targetSchema}.${tableName}
           SELECT * FROM jsonb_populate_record(NULL::${targetSchema}.${tableName}, $1::jsonb)
           ON CONFLICT DO NOTHING`,
          [JSON.stringify(rowObj)]
        );
      }

      const countRes = await this.databaseService.queryAsMigrator<{
        cnt: string;
      }>(`SELECT COUNT(*)::TEXT AS cnt FROM ${targetSchema}.${tableName}`);
      const restoredRows = Number.parseInt(countRes.rows[0]?.cnt ?? '0', 10);
      const expectedRows = rows.length;
      const matched = restoredRows === expectedRows;
      if (!matched) {
        allTablesMatched = false;
      }

      tableReconciliation[tableName] = {
        expectedRows,
        restoredRows,
        matched,
      };
      restoredTotalRows += restoredRows;
    }

    const verifiedAtIso = new Date().toISOString();

    try {
      await this.databaseService.queryAsMigrator(
        `UPDATE public.system_backup_manifests
         SET restore_verified = $1,
             restore_verified_at = $2::TIMESTAMPTZ,
             restore_target_schema = $3
         WHERE backup_code = $4`,
        [allTablesMatched, verifiedAtIso, targetSchema, envelope.backupCode]
      );
    } catch {
      // Ignore if manifest row not present
    }

    return {
      backupCode: envelope.backupCode,
      backupArchivePath: archivePath,
      targetSchema,
      decryptedChecksumVerified: true,
      restoredTablesCount: BACKUP_TABLES_IN_FK_ORDER.length,
      restoredTotalRows,
      tableReconciliation,
      allTablesMatched,
      verifiedAtIso,
    };
  }

  public enforceRetentionPolicy(retentionDays = 30): number {
    const vaultDir = this.getBackupVaultDir();
    if (!existsSync(vaultDir)) {
      return 0;
    }
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    let deletedCount = 0;

    for (const file of readdirSync(vaultDir)) {
      if (!file.endsWith('.enc.json')) continue;
      const fullPath = resolve(vaultDir, file);
      try {
        const stats = statSync(fullPath);
        if (stats.mtimeMs < cutoffMs) {
          unlinkSync(fullPath);
          deletedCount += 1;
        }
      } catch {
        // Ignore stat/unlink errors
      }
    }
    return deletedCount;
  }
}
