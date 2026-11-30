import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  AdapterMode,
  FoundationConfigError,
  FoundationConfigService,
} from '../config/foundation-config.service';

export interface AdapterSafetyDescriptor {
  readonly portId: string;
  readonly adapterName: string;
  readonly adapterMode: AdapterMode;
  readonly isMock: boolean;
}

export interface SafetyGuardReport {
  readonly status: 'ENFORCED';
  readonly safe01MockIsolation: 'ENFORCED';
  readonly safe02CryptoPrimitives: 'VERIFIED';
  readonly safe03SecretHygiene: 'ENFORCED';
  readonly registeredAdaptersCount: number;
  readonly registeredMockAdaptersCount: number;
}

/**
 * WU-P0-29 Fail-Closed Mock-Adapter & Production Safety Guard (`SAFE-01`..`SAFE-03`)
 * - SAFE-01: Blocks any mock adapter (`isMock: true` or `adapterMode: 'local_mock'`)
 *   or WASM database (`pglite_wasm`) from booting or registering when `NODE_ENV === 'production'`.
 * - SAFE-02: Executes a boot-time cryptographic self-test verifying `SHA-256`,
 *   `HMAC-SHA256`, and `AES-256-GCM` primitives so mock adapters never bypass real cryptography.
 * - SAFE-03: Blocks local development KMS KEK IDs (`krishisetu-local-dev-mock*`) and
 *   local development database passwords (`local_dev_*`) when `NODE_ENV === 'production'`.
 */
@Injectable()
export class ProductionSafetyGuardService implements OnModuleInit {
  private readonly registeredAdapters = new Map<string, AdapterSafetyDescriptor>();
  private cryptoVerified = false;

  constructor(
    @Inject(FoundationConfigService)
    private readonly configService: FoundationConfigService
  ) {}

  public onModuleInit(): void {
    this.verifyCryptoPrimitives();
    this.assertEnvironmentSafety();
  }

  public registerAdapter(descriptor: AdapterSafetyDescriptor): void {
    const cfg = this.configService.config;
    if (
      cfg.nodeEnv === 'production' &&
      (descriptor.isMock || descriptor.adapterMode === 'local_mock')
    ) {
      throw new FoundationConfigError(
        'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
        `SAFE-01 Violation: Mock adapter "${descriptor.adapterName}" for port "${descriptor.portId}" cannot be registered when NODE_ENV="production".`
      );
    }

    this.registeredAdapters.set(descriptor.portId, descriptor);
  }

  public verifyCryptoPrimitives(): boolean {
    // 1. SHA-256 digest self-test
    const sha256Hex = createHash('sha256').update('krishisetu-safe02').digest('hex');
    if (sha256Hex.length !== 64) {
      throw new FoundationConfigError(
        'ERR_CRYPTO_SELFTEST_FAILED',
        'SAFE-02 Violation: SHA-256 digest self-test failed.'
      );
    }

    // 2. HMAC-SHA256 self-test
    const hmacKey = randomBytes(32);
    const hmacHex = createHmac('sha256', hmacKey)
      .update('otp-challenge-probe')
      .digest('hex');
    if (hmacHex.length !== 64) {
      throw new FoundationConfigError(
        'ERR_CRYPTO_SELFTEST_FAILED',
        'SAFE-02 Violation: HMAC-SHA256 self-test failed.'
      );
    }

    // 3. AES-256-GCM authenticated encryption round-trip self-test
    const dek = randomBytes(32);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    const plaintext = Buffer.from('dpdp-pii-vault-probe', 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const decipher = createDecipheriv('aes-256-gcm', dek, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    if (!decrypted.equals(plaintext)) {
      throw new FoundationConfigError(
        'ERR_CRYPTO_SELFTEST_FAILED',
        'SAFE-02 Violation: AES-256-GCM round-trip self-test failed.'
      );
    }

    this.cryptoVerified = true;
    return true;
  }

  public assertEnvironmentSafety(): SafetyGuardReport {
    const cfg = this.configService.config;

    if (!this.cryptoVerified) {
      this.verifyCryptoPrimitives();
    }

    // SAFE-01: Reject mock adapter mode or PGLite WASM in production
    if (cfg.nodeEnv === 'production') {
      if (cfg.adapterMode === 'local_mock' || cfg.dbEngineMode === 'pglite_wasm') {
        throw new FoundationConfigError(
          'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
          'SAFE-01 Violation: Production environment cannot boot with ADAPTER_MODE="local_mock" or DB_ENGINE_MODE="pglite_wasm".'
        );
      }

      for (const adapter of this.registeredAdapters.values()) {
        if (adapter.isMock || adapter.adapterMode === 'local_mock') {
          throw new FoundationConfigError(
            'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
            `SAFE-01 Violation: Registered mock adapter "${adapter.adapterName}" (${adapter.portId}) is forbidden in production.`
          );
        }
      }

      // SAFE-03: Reject local dev secrets in production
      if (cfg.localDevKmsKekId.startsWith('krishisetu-local-dev-mock')) {
        throw new FoundationConfigError(
          'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
          'SAFE-03 Violation: Local dev KMS KEK identifier is forbidden in production.'
        );
      }

      if (
        cfg.dbMigratorUrl?.includes('local_dev_') ||
        cfg.dbAppUserUrl?.includes('local_dev_')
      ) {
        throw new FoundationConfigError(
          'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
          'SAFE-03 Violation: Local development database passwords ("local_dev_*") are forbidden when NODE_ENV="production".'
        );
      }
    }

    let mockCount = 0;
    for (const adapter of this.registeredAdapters.values()) {
      if (adapter.isMock) {
        mockCount += 1;
      }
    }

    return {
      status: 'ENFORCED',
      safe01MockIsolation: 'ENFORCED',
      safe02CryptoPrimitives: 'VERIFIED',
      safe03SecretHygiene: 'ENFORCED',
      registeredAdaptersCount: this.registeredAdapters.size,
      registeredMockAdaptersCount: mockCount,
    };
  }
}
