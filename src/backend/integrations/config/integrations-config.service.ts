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
export type OtpDeliveryMode = 'MOCK' | 'SMS';

export interface IntegrationsProviderConfig {
  readonly globalAdapterMode: AdapterMode;
  readonly otpDeliveryMode: OtpDeliveryMode;
  readonly exposeDeterministicTestOtp: boolean;
  readonly smsProviderConfigured: boolean;
  readonly smsSimulateDeliveryFailure: boolean;
  readonly mockPaymentWebhookSecret: string;
  readonly maxStorageObjectBytes: number;
  readonly activityPhotoMaxBytes: number;
  readonly activityVideoMaxBytes: number;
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

    const rawOtpDeliveryMode = rawEnv.OTP_DELIVERY_MODE?.trim().toUpperCase();
    if (
      rawOtpDeliveryMode !== undefined &&
      rawOtpDeliveryMode !== '' &&
      rawOtpDeliveryMode !== 'MOCK' &&
      rawOtpDeliveryMode !== 'SMS'
    ) {
      throw new FoundationConfigError(
        'ERR_INVALID_OTP_DELIVERY_MODE',
        `OTP_DELIVERY_MODE must be "MOCK" or "SMS" (received: "${rawEnv.OTP_DELIVERY_MODE}").`
      );
    }

    const legacyExposeRaw = (
      rawEnv.MOCK_OTP_EXPOSE_IN_RESPONSE ??
      rawEnv.EXPOSE_TEST_OTP ??
      ''
    )
      .trim()
      .toLowerCase();

    // SAFE-01: Production must fail closed if MOCK OTP mode or test OTP exposure is enabled
    if (
      fCfg.nodeEnv === 'production' &&
      (rawOtpDeliveryMode === 'MOCK' || legacyExposeRaw === 'true')
    ) {
      throw new FoundationConfigError(
        'ERR_FATAL_MOCK_ADAPTER_IN_PRODUCTION',
        'SAFE-01 Violation: OTP_DELIVERY_MODE="MOCK", MOCK_OTP_EXPOSE_IN_RESPONSE="true", or EXPOSE_TEST_OTP="true" is strictly prohibited in production.'
      );
    }

    let otpDeliveryMode: OtpDeliveryMode;
    if (rawOtpDeliveryMode === 'MOCK') {
      otpDeliveryMode = 'MOCK';
    } else if (rawOtpDeliveryMode === 'SMS') {
      otpDeliveryMode = 'SMS';
    } else if (legacyExposeRaw === 'true') {
      otpDeliveryMode = 'MOCK';
    } else if (legacyExposeRaw === 'false') {
      otpDeliveryMode = 'SMS';
    } else {
      // MOCK mode must be explicitly enabled in development/production; automated test suites default to MOCK unless overridden
      otpDeliveryMode = fCfg.nodeEnv === 'test' ? 'MOCK' : 'SMS';
    }

    const exposeDeterministicTestOtp = otpDeliveryMode === 'MOCK';

    const smsProviderConfigured =
      (rawEnv.SMS_GATEWAY_PROVIDER_CONFIGURED ?? 'false')
        .trim()
        .toLowerCase() === 'true';

    const smsSimulateDeliveryFailure =
      (rawEnv.SMS_GATEWAY_SIMULATE_FAILURE ?? 'false')
        .trim()
        .toLowerCase() === 'true';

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

    const STORAGE_BLOB_HARD_CEILING_BYTES = 20 * 1024 * 1024; // 20 MiB storage_object_blobs CHECK ceiling
    const parsedPhotoMaxBytes = Number.parseInt(
      rawEnv.ACTIVITY_PHOTO_MAX_BYTES ?? String(10 * 1024 * 1024),
      10
    );
    const activityPhotoMaxBytes =
      Number.isNaN(parsedPhotoMaxBytes) || parsedPhotoMaxBytes <= 0
        ? 10 * 1024 * 1024
        : Math.min(parsedPhotoMaxBytes, STORAGE_BLOB_HARD_CEILING_BYTES);

    const parsedVideoMaxBytes = Number.parseInt(
      rawEnv.ACTIVITY_VIDEO_MAX_BYTES ?? String(STORAGE_BLOB_HARD_CEILING_BYTES),
      10
    );
    const activityVideoMaxBytes =
      Number.isNaN(parsedVideoMaxBytes) || parsedVideoMaxBytes <= 0
        ? STORAGE_BLOB_HARD_CEILING_BYTES
        : Math.min(parsedVideoMaxBytes, STORAGE_BLOB_HARD_CEILING_BYTES);

    const defaultStorageLimitBytes = Math.max(
      STORAGE_BLOB_HARD_CEILING_BYTES,
      activityPhotoMaxBytes,
      activityVideoMaxBytes
    );
    const maxStorageObjectBytes = Number.parseInt(
      rawEnv.MOCK_STORAGE_MAX_OBJECT_BYTES ?? String(defaultStorageLimitBytes),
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
      otpDeliveryMode,
      exposeDeterministicTestOtp,
      smsProviderConfigured,
      smsSimulateDeliveryFailure,
      mockPaymentWebhookSecret,
      maxStorageObjectBytes:
        Number.isNaN(maxStorageObjectBytes) || maxStorageObjectBytes <= 0
          ? defaultStorageLimitBytes
          : maxStorageObjectBytes,
      activityPhotoMaxBytes,
      activityVideoMaxBytes,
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
