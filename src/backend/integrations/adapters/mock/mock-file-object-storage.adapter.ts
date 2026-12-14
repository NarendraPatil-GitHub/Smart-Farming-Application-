import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { resolve, sep } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { FoundationConfigService } from '../../../foundation/config/foundation-config.service';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  CreatePresignedUrlRequest,
  CreatePresignedUrlResponse,
  DeleteObjectStorageRequest,
  DeleteObjectStorageResponse,
  GetObjectStorageRequest,
  GetObjectStorageResponse,
  IntegrationCallOptions,
  ObjectStorageMetadata,
  PutObjectStorageRequest,
  StorageBucketPurpose,
} from '../../dto/integration-contracts.dto';
import { IFileObjectStoragePort } from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

interface StoredMockObject {
  readonly metadata: ObjectStorageMetadata;
  readonly content: Uint8Array;
}

const ALLOWED_STORAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'application/json',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'audio/ogg;codecs=opus',
  'audio/wav',
  'text/csv',
]);

const MAX_PRESIGNED_TTL_SECONDS = 15 * 60; // 15 minutes per INT-11

/**
 * WU-P0-30 / GC-01 / GC-03 Category 4: File / Object Storage Deterministic Mock Adapter (`FILE_OBJECT_STORAGE` / `INT-11`)
 * - Upload, retrieve, head, delete, and presigned URL generation compatible with S3/MinIO
 * - Strict SHA-256 content checksum verification
 * - MIME type and max object size validation
 * - Tenant-scoped object paths (`tenantId/objectKey`)
 * - Durable filesystem persistence (`LOCAL_STORAGE_PERSIST_DIR`) + automatic durable workspace
 *   mirroring (`/app/applet/.krishisetu-storage/objects`) with strict path-confinement so
 *   uploaded farmer photographs survive 5-10 minute container scale-to-zero hibernation,
 *   backend restarts, and Cloud Run redeployments.
 * - Never silently falls back to volatile `/tmp`.
 * - WORM compliance retention lock protection for `AUDIT_WORM_WITNESS` bucket objects.
 */
@Injectable()
export class MockFileObjectStorageAdapter
  extends BaseDeterministicMockAdapter
  implements IFileObjectStoragePort
{
  private readonly objectsByKey = new Map<string, StoredMockObject>();

  constructor(
    @Inject(FoundationConfigService)
    private readonly foundationConfig: FoundationConfigService,
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'FILE_OBJECT_STORAGE',
      'INT-11',
      'MockFileObjectStorageAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
    this.getPersistBaseDir();
  }

  public getPersistBaseDir(): string | null {
    const raw =
      this.foundationConfig.config.localStoragePersistDir?.trim() || 'memory://';
    if (raw === 'memory://') {
      return null;
    }
    const baseDir = resolve(process.cwd(), raw);
    try {
      mkdirSync(baseDir, { recursive: true });
      return baseDir;
    } catch {
      const fallbackDir = resolve(
        process.cwd(),
        '.krishisetu-storage',
        'objects'
      );
      try {
        mkdirSync(fallbackDir, { recursive: true });
        return fallbackDir;
      } catch {
        return null;
      }
    }
  }

  public getDurableMirrorObjectsDir(): string | null {
    const explicitMirror = process.env.KRISHISETU_DURABLE_MIRROR_DIR?.trim();
    if (explicitMirror) {
      if (explicitMirror === 'disabled' || explicitMirror === 'memory://') {
        return null;
      }
      const dir = resolve(process.cwd(), explicitMirror, 'objects');
      try {
        mkdirSync(dir, { recursive: true });
        return dir;
      } catch {
        return null;
      }
    }

    const baseDir = this.getPersistBaseDir();
    if (!baseDir || baseDir.startsWith('/tmp/')) {
      return null;
    }
    const mirrorDir = resolve(process.cwd(), '.krishisetu-storage', 'objects');
    try {
      mkdirSync(mirrorDir, { recursive: true });
      return mirrorDir;
    } catch {
      return null;
    }
  }

  private resolvePathsInDir(
    dir: string | null,
    scopedObjectKey: string
  ): { metaPath: string; binPath: string } | null {
    if (!dir) {
      return null;
    }
    const keyHash = createHash('sha256')
      .update(scopedObjectKey, 'utf8')
      .digest('hex');
    const metaPath = resolve(dir, `${keyHash}.meta.json`);
    const binPath = resolve(dir, `${keyHash}.bin`);
    if (!metaPath.startsWith(dir + sep) || !binPath.startsWith(dir + sep)) {
      return null;
    }
    return { metaPath, binPath };
  }

  private resolvePersistedPaths(scopedObjectKey: string): {
    metaPath: string;
    binPath: string;
  } | null {
    return this.resolvePathsInDir(this.getPersistBaseDir(), scopedObjectKey);
  }

  private resolveMirrorPaths(scopedObjectKey: string): {
    metaPath: string;
    binPath: string;
  } | null {
    return this.resolvePathsInDir(
      this.getDurableMirrorObjectsDir(),
      scopedObjectKey
    );
  }

  private loadStoredObject(scopedObjectKey: string): StoredMockObject | undefined {
    const primaryPaths = this.resolvePersistedPaths(scopedObjectKey);
    const mirrorPaths = this.resolveMirrorPaths(scopedObjectKey);

    const inMemory = this.objectsByKey.get(scopedObjectKey);
    if (inMemory) {
      // Ensure primary disk still has the object if primary dir is configured
      if (
        primaryPaths &&
        (!existsSync(primaryPaths.metaPath) || !existsSync(primaryPaths.binPath))
      ) {
        try {
          writeFileSync(
            primaryPaths.metaPath,
            JSON.stringify(inMemory.metadata, null, 2),
            'utf8'
          );
          writeFileSync(primaryPaths.binPath, Buffer.from(inMemory.content));
        } catch {
          // Ignore re-materialization error
        }
      }
      return inMemory;
    }

    if (
      primaryPaths &&
      existsSync(primaryPaths.metaPath) &&
      existsSync(primaryPaths.binPath)
    ) {
      try {
        const metadata = JSON.parse(
          readFileSync(primaryPaths.metaPath, 'utf8')
        ) as ObjectStorageMetadata;
        const content = new Uint8Array(readFileSync(primaryPaths.binPath));
        const loaded: StoredMockObject = { metadata, content };
        this.objectsByKey.set(scopedObjectKey, loaded);
        return loaded;
      } catch {
        // Fall through to durable workspace mirror
      }
    }

    if (
      mirrorPaths &&
      existsSync(mirrorPaths.metaPath) &&
      existsSync(mirrorPaths.binPath)
    ) {
      try {
        const metadata = JSON.parse(
          readFileSync(mirrorPaths.metaPath, 'utf8')
        ) as ObjectStorageMetadata;
        const content = new Uint8Array(readFileSync(mirrorPaths.binPath));
        if (primaryPaths) {
          cpSync(mirrorPaths.metaPath, primaryPaths.metaPath, { force: true });
          cpSync(mirrorPaths.binPath, primaryPaths.binPath, { force: true });
        }
        const loaded: StoredMockObject = { metadata, content };
        this.objectsByKey.set(scopedObjectKey, loaded);
        return loaded;
      } catch {
        return undefined;
      }
    }

    return undefined;
  }

  private persistStoredObject(
    scopedObjectKey: string,
    obj: StoredMockObject
  ): void {
    this.objectsByKey.set(scopedObjectKey, obj);
    const metaJson = JSON.stringify(obj.metadata, null, 2);
    const binaryBuf = Buffer.from(obj.content);

    const primaryPaths = this.resolvePersistedPaths(scopedObjectKey);
    if (primaryPaths) {
      writeFileSync(primaryPaths.metaPath, metaJson, 'utf8');
      writeFileSync(primaryPaths.binPath, binaryBuf);
    }

    const mirrorPaths = this.resolveMirrorPaths(scopedObjectKey);
    if (
      mirrorPaths &&
      (!primaryPaths || mirrorPaths.binPath !== primaryPaths.binPath)
    ) {
      writeFileSync(mirrorPaths.metaPath, metaJson, 'utf8');
      writeFileSync(mirrorPaths.binPath, binaryBuf);
    }
  }

  private removeStoredObject(scopedObjectKey: string): void {
    this.objectsByKey.delete(scopedObjectKey);
    for (const paths of [
      this.resolvePersistedPaths(scopedObjectKey),
      this.resolveMirrorPaths(scopedObjectKey),
    ]) {
      if (!paths) continue;
      try {
        if (existsSync(paths.metaPath)) unlinkSync(paths.metaPath);
        if (existsSync(paths.binPath)) unlinkSync(paths.binPath);
      } catch {
        // Ignore file removal issues
      }
    }
  }

  private resolveBucketName(purpose: StorageBucketPurpose): string {
    return purpose === 'AUDIT_WORM_WITNESS'
      ? this.foundationConfig.config.s3AuditWormBucket
      : this.foundationConfig.config.s3MediaBucket;
  }

  private buildScopedKey(
    tenantId: string,
    purpose: StorageBucketPurpose,
    objectKey: string
  ): string {
    const cleanKey = objectKey.trim().replace(/^\/+/, '');
    return `${this.resolveBucketName(purpose)}/${tenantId}/${cleanKey}`;
  }

  public async putObject(
    request: PutObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<ObjectStorageMetadata> {
    return this.executeGovernedCall(
      'putObject',
      request.tenantId,
      options,
      {
        bucketPurpose: request.bucketPurpose,
        objectKey: request.objectKey,
        mimeType: request.mimeType,
        sizeBytes: request.content?.byteLength ?? 0,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.objectKey,
          'objectKey',
          correlationId
        );
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        if (
          !request.content ||
          request.content.byteLength === 0 ||
          request.content.byteLength >
            this.integrationsConfig.config.maxStorageObjectBytes
        ) {
          throw this.createError(
            'ERR_STORAGE_INVALID_MIME_OR_SIZE',
            `Object size (${request.content?.byteLength ?? 0} bytes) must be between 1 and ${this.integrationsConfig.config.maxStorageObjectBytes} bytes.`,
            413,
            false,
            correlationId
          );
        }

        if (!ALLOWED_STORAGE_MIME_TYPES.has(request.mimeType)) {
          throw this.createError(
            'ERR_STORAGE_INVALID_MIME_OR_SIZE',
            `MIME type "${request.mimeType}" is not permitted by storage policy.`,
            415,
            false,
            correlationId
          );
        }

        const actualSha256 = createHash('sha256')
          .update(request.content)
          .digest('hex');

        if (
          !request.expectedSha256 ||
          request.expectedSha256.trim().toLowerCase() !== actualSha256
        ) {
          throw this.createError(
            'ERR_STORAGE_CHECKSUM_MISMATCH',
            `SHA-256 checksum mismatch: expected "${request.expectedSha256}", computed "${actualSha256}".`,
            422,
            false,
            correlationId
          );
        }

        const scopedObjectKey = this.buildScopedKey(
          request.tenantId,
          request.bucketPurpose,
          request.objectKey
        );

        const existing = this.loadStoredObject(scopedObjectKey);
        if (existing && existing.metadata.wormComplianceLocked) {
          throw this.createError(
            'ERR_STORAGE_WORM_RETENTION_LOCKED',
            `Object "${scopedObjectKey}" is protected by WORM COMPLIANCE lock and cannot be overwritten.`,
            403,
            false,
            correlationId
          );
        }

        const isWorm = request.bucketPurpose === 'AUDIT_WORM_WITNESS';
        const defaultRetainUntil = isWorm
          ? Date.now() +
            this.foundationConfig.config.s3AuditWormRetentionDays *
              24 *
              60 *
              60 *
              1000
          : null;

        const metadata: ObjectStorageMetadata = {
          ...this.buildMockMeta(correlationId),
          tenantId: request.tenantId,
          bucketName: this.resolveBucketName(request.bucketPurpose),
          bucketPurpose: request.bucketPurpose,
          scopedObjectKey,
          sizeBytes: request.content.byteLength,
          mimeType: request.mimeType,
          sha256Checksum: actualSha256,
          eTag: `"${actualSha256.slice(0, 32)}"`,
          createdAtIso: new Date().toISOString(),
          wormComplianceLocked: isWorm,
          wormRetainUntilEpochMs:
            request.wormRetainUntilEpochMs ?? defaultRetainUntil,
          customMetadata: { ...(request.metadata ?? {}) },
        };

        this.persistStoredObject(scopedObjectKey, {
          metadata,
          content: new Uint8Array(request.content),
        });

        return metadata;
      }
    );
  }

  public async getObject(
    request: GetObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<GetObjectStorageResponse> {
    return this.executeGovernedCall(
      'getObject',
      request.tenantId,
      options,
      {
        bucketPurpose: request.bucketPurpose,
        objectKey: request.objectKey,
      },
      (correlationId) => {
        const scopedObjectKey = this.buildScopedKey(
          request.tenantId,
          request.bucketPurpose,
          request.objectKey
        );
        const stored = this.loadStoredObject(scopedObjectKey);
        if (!stored) {
          throw this.createError(
            'ERR_STORAGE_OBJECT_NOT_FOUND',
            `Object "${scopedObjectKey}" does not exist.`,
            404,
            false,
            correlationId
          );
        }

        return {
          metadata: {
            ...stored.metadata,
            correlationId,
          },
          content: new Uint8Array(stored.content),
        };
      }
    );
  }

  public async headObject(
    request: GetObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<ObjectStorageMetadata> {
    return this.executeGovernedCall(
      'headObject',
      request.tenantId,
      options,
      {
        bucketPurpose: request.bucketPurpose,
        objectKey: request.objectKey,
      },
      (correlationId) => {
        const scopedObjectKey = this.buildScopedKey(
          request.tenantId,
          request.bucketPurpose,
          request.objectKey
        );
        const stored = this.loadStoredObject(scopedObjectKey);
        if (!stored) {
          throw this.createError(
            'ERR_STORAGE_OBJECT_NOT_FOUND',
            `Object "${scopedObjectKey}" does not exist.`,
            404,
            false,
            correlationId
          );
        }

        return {
          ...stored.metadata,
          correlationId,
        };
      }
    );
  }

  public async deleteObject(
    request: DeleteObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<DeleteObjectStorageResponse> {
    return this.executeGovernedCall(
      'deleteObject',
      request.tenantId,
      options,
      {
        bucketPurpose: request.bucketPurpose,
        objectKey: request.objectKey,
      },
      (correlationId) => {
        const scopedObjectKey = this.buildScopedKey(
          request.tenantId,
          request.bucketPurpose,
          request.objectKey
        );
        const stored = this.loadStoredObject(scopedObjectKey);
        if (!stored) {
          throw this.createError(
            'ERR_STORAGE_OBJECT_NOT_FOUND',
            `Object "${scopedObjectKey}" does not exist.`,
            404,
            false,
            correlationId
          );
        }

        const nowMs = request.nowEpochMs ?? Date.now();
        if (
          stored.metadata.wormComplianceLocked &&
          stored.metadata.wormRetainUntilEpochMs !== null &&
          nowMs < stored.metadata.wormRetainUntilEpochMs
        ) {
          throw this.createError(
            'ERR_STORAGE_WORM_RETENTION_LOCKED',
            `Object "${scopedObjectKey}" is locked under WORM COMPLIANCE mode until ${new Date(stored.metadata.wormRetainUntilEpochMs).toISOString()}.`,
            403,
            false,
            correlationId
          );
        }

        this.removeStoredObject(scopedObjectKey);
        return {
          ...this.buildMockMeta(correlationId),
          deleted: true,
          scopedObjectKey,
        };
      }
    );
  }

  public async createPresignedUrl(
    request: CreatePresignedUrlRequest,
    options?: IntegrationCallOptions
  ): Promise<CreatePresignedUrlResponse> {
    return this.executeGovernedCall(
      'createPresignedUrl',
      request.tenantId,
      options,
      {
        bucketPurpose: request.bucketPurpose,
        objectKey: request.objectKey,
        operation: request.operation,
        expiresInSeconds: request.expiresInSeconds,
        presignedSignatureRedacted: true,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.objectKey,
          'objectKey',
          correlationId
        );
        if (
          request.expiresInSeconds <= 0 ||
          request.expiresInSeconds > MAX_PRESIGNED_TTL_SECONDS
        ) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `Presigned URL TTL must be between 1 and ${MAX_PRESIGNED_TTL_SECONDS} seconds (15 minutes max per INT-11).`,
            400,
            false,
            correlationId
          );
        }

        const scopedObjectKey = this.buildScopedKey(
          request.tenantId,
          request.bucketPurpose,
          request.objectKey
        );
        const endpoint = this.foundationConfig.config.s3Endpoint.replace(
          /\/+$/,
          ''
        );
        const tokenId = this.deterministicId(
          'presign',
          `${scopedObjectKey}:${request.operation}:${request.expiresInSeconds}`
        );

        return {
          ...this.buildMockMeta(correlationId),
          presignedUrl: `${endpoint}/${scopedObjectKey}?X-Mock-Operation=${request.operation}&X-Mock-Expires=${request.expiresInSeconds}&X-Mock-Token=${tokenId}`,
          expiresInSeconds: request.expiresInSeconds,
          scopedObjectKey,
        };
      }
    );
  }
}
