import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  AdapterMode,
  FoundationConfigError,
  FoundationConfigService,
} from '../../foundation/config/foundation-config.service';
import {
  IntegrationAdapterError,
  IntegrationCategoryId,
} from '../errors/integration-adapter.error';

export type ProviderSelectionMode = 'deterministic_mock' | 'live_provider';

export interface IntegrationsProviderConfig {
  readonly globalAdapterMode: AdapterMode;
  readonly exposeDeterministicTestOtp: boolean;
  readonly mockPaymentWebhookSecret: string;
  readonly maxStorageObjectBytes: number;
  readonly circuitBreakerFailureThreshold: number;
  readonly circuitBreakerOpenDurationMs: number;
  readonly providersByCategory: Readonly<
    Record<IntegrationCategoryId, ProviderSelectionMode>
  >;
}

export const ALL_INTEGRATION_CATEGORIES: ReadonlyArray<IntegrationCategoryId> = [
  'AUTH_OTP',
  'SMS_NOTIFICATION',
  'EMAIL_DELIVERY',
  'FILE_OBJECT_STORAGE',
  'GEOLOCATION_MAPPING',
  'WEATHER_FORECAST',
  'IOT_SENSOR_INGESTION',
  'CCTV_VIDEO_PROVIDER',
  'AI_LLM_PROVIDER',
  'SPEECH_TO_TEXT',
  'TEXT_TO_SPEECH',
  'PAYMENT_GATEWAY',
  'IDENTITY_KYC_VERIFICATION',
  'EXTERNAL_GOVT_AGRI_DATA',
];

const CATEGORY_ENV_VAR_MAP: Readonly<Record<IntegrationCategoryId, string>> = {
  AUTH_OTP: 'INTEGRATION_PROVIDER_AUTH_OTP',
  SMS_NOTIFICATION: 'INTEGRATION_PROVIDER_SMS_NOTIFICATION',
  EMAIL_DELIVERY: 'INTEGRATION_PROVIDER_EMAIL_DELIVERY',
  FILE_OBJECT_STORAGE: 'INTEGRATION_PROVIDER_FILE_OBJECT_STORAGE',
  GEOLOCATION_MAPPING: 'INTEGRATION_PROVIDER_GEOLOCATION_MAPPING',
  WEATHER_FORECAST: 'INTEGRATION_PROVIDER_WEATHER_FORECAST',
  IOT_SENSOR_INGESTION: 'INTEGRATION_PROVIDER_IOT_SENSOR_INGESTION',
  CCTV_VIDEO_PROVIDER: 'INTEGRATION_PROVIDER_CCTV_VIDEO_PROVIDER',
  AI_LLM_PROVIDER: 'INTEGRATION_PROVIDER_AI_LLM_PROVIDER',
  SPEECH_TO_TEXT: 'INTEGRATION_PROVIDER_SPEECH_TO_TEXT',
  TEXT_TO_SPEECH: 'INTEGRATION_PROVIDER_TEXT_TO_SPEECH',
  PAYMENT_GATEWAY: 'INTEGRATION_PROVIDER_PAYMENT_GATEWAY',
  IDENTITY_KYC_VERIFICATION: 'INTEGRATION_PROVIDER_IDENTITY_KYC_VERIFICATION',
  EXTERNAL_GOVT_AGRI_DATA: 'INTEGRATION_PROVIDER_EXTERNAL_GOVT_AGRI_DATA',
};

export const INTEGRATIONS_RAW_ENV_TOKEN = 'KRISHISETU_INTEGRATIONS_RAW_ENV';

/**
 * WU-P0-30 Integration Provider Configuration & Validation Service
 * Validates provider selection across all 14 integration categories and fails closed
 * on unsupported provider names, production mock leakage, or unconfigured live adapters.
 */
@Injectable()
export class IntegrationsConfigService {
  public readonly config: IntegrationsProviderConfig;

  constructor(
    @Inject(FoundationConfigService)
    private readonly foundationConfig: FoundationConfigService,
    @Optional()
    @Inject(INTEGRATIONS_RAW_ENV_TOKEN)
    rawEnv: Record<string, string | undefined> = process.env
  ) {
    this.config = IntegrationsConfigService.parseAndValidate(
      this.foundationConfig,
      rawEnv
    );
  }

  public static parseAndValidate(
    foundationConfigService: FoundationConfigService,
    rawEnv: Record<string, string | undefined> = process.env
  ): IntegrationsProviderConfig {
    const fCfg = foundationConfigService.config;
    const defaultProvider: ProviderSelectionMode =
      fCfg.adapterMode === 'local_mock' ? 'deterministic_mock' : 'live_provider';

    const providersByCategory = {} as Record<
      IntegrationCategoryId,
      ProviderSelectionMode
    >;

    for (const category of ALL_INTEGRATION_CATEGORIES) {
      const envKey = CATEGORY_ENV_VAR_MAP[category];
      const rawProvider = (rawEnv[envKey] ?? defaultProvider).trim();

      if (
        rawProvider !== 'deterministic_mock' &&
        rawProvider !== 'live_provider'
      ) {
        throw new IntegrationAdapterError({
          category,
          portId: 'INT-01',
          errorCode: 'ERR_ADAPTER_UNSUPPORTED_PROVIDER',
          message: `Unsupported provider selection "${rawProvider}" for ${envKey}. Allowed values: "deterministic_mock" | "live_provider".`,
          httpStatusEquivalent: 500,
          isRetryable: false,
          correlationId: 'boot-config-validation',
        });
      }

      if (fCfg.nodeEnv === 'production' && rawProvider === 'deterministic_mock') {
        throw new FoundationConfigError(
          'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
          `SAFE-01 Violation: ${envKey}="deterministic_mock" cannot be active when NODE_ENV="production".`
        );
      }

      if (rawProvider === 'live_provider') {
        throw new IntegrationAdapterError({
          category,
          portId: 'INT-01',
          errorCode: 'ERR_ADAPTER_LIVE_PROVIDER_NOT_CONNECTED',
          message: `Provider "${rawProvider}" for category "${category}" (${envKey}) is marked NOT CONNECTED in Phase 0 zero-cost local development mode.`,
          httpStatusEquivalent: 503,
          isRetryable: false,
          correlationId: 'boot-config-validation',
        });
      }

      providersByCategory[category] = rawProvider;
    }

    const exposeDeterministicTestOtpRaw = (
      rawEnv.MOCK_OTP_EXPOSE_IN_RESPONSE ??
      (fCfg.nodeEnv === 'production' ? 'false' : 'true')
    )
      .trim()
      .toLowerCase();

    const exposeDeterministicTestOtp = exposeDeterministicTestOtpRaw === 'true';
    if (fCfg.nodeEnv === 'production' && exposeDeterministicTestOtp) {
      throw new FoundationConfigError(
        'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
        'SAFE-01 Violation: MOCK_OTP_EXPOSE_IN_RESPONSE="true" is strictly prohibited in production.'
      );
    }

    const mockPaymentWebhookSecret = (
      rawEnv.MOCK_PAYMENT_WEBHOOK_SECRET ??
      'krishisetu_local_mock_webhook_hmac_secret_2026'
    ).trim();

    if (
      fCfg.nodeEnv === 'production' &&
      mockPaymentWebhookSecret.includes('local_mock')
    ) {
      throw new FoundationConfigError(
        'ERR_FATAL_DEV_SECRET_IN_PRODUCTION',
        'SAFE-03 Violation: Local mock payment webhook secret cannot be used in production.'
      );
    }

    const maxStorageObjectBytes = Number.parseInt(
      rawEnv.MOCK_STORAGE_MAX_OBJECT_BYTES ?? String(10 * 1024 * 1024),
      10
    );

    const circuitBreakerFailureThreshold = Number.parseInt(
      rawEnv.ADAPTER_CB_FAILURE_THRESHOLD ?? '3',
      10
    );

    const circuitBreakerOpenDurationMs = Number.parseInt(
      rawEnv.ADAPTER_CB_OPEN_DURATION_MS ?? '30000',
      10
    );

    return {
      globalAdapterMode: fCfg.adapterMode,
      exposeDeterministicTestOtp,
      mockPaymentWebhookSecret,
      maxStorageObjectBytes:
        Number.isNaN(maxStorageObjectBytes) || maxStorageObjectBytes <= 0
          ? 10 * 1024 * 1024
          : maxStorageObjectBytes,
      circuitBreakerFailureThreshold:
        Number.isNaN(circuitBreakerFailureThreshold) ||
        circuitBreakerFailureThreshold <= 0
          ? 3
          : circuitBreakerFailureThreshold,
      circuitBreakerOpenDurationMs:
        Number.isNaN(circuitBreakerOpenDurationMs) ||
        circuitBreakerOpenDurationMs <= 0
          ? 30000
          : circuitBreakerOpenDurationMs,
      providersByCategory,
    };
  }
}
