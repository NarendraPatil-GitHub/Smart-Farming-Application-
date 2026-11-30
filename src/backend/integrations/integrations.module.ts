import { DynamicModule, Module } from '@nestjs/common';
import {
  MockAiLlmProviderAdapter,
  MockSpeechToTextAdapter,
  MockTextToSpeechAdapter,
} from './adapters/mock/mock-ai-voice.adapters';
import { MockAuthOtpAdapter } from './adapters/mock/mock-auth-otp.adapter';
import { MockFileObjectStorageAdapter } from './adapters/mock/mock-file-object-storage.adapter';
import {
  MockGeolocationMappingAdapter,
  MockWeatherAdapter,
} from './adapters/mock/mock-geo-weather.adapters';
import {
  MockCctvVideoProviderAdapter,
  MockIotSensorIngestionAdapter,
} from './adapters/mock/mock-iot-cctv.adapters';
import {
  MockExternalGovtAgriDataAdapter,
  MockIdentityKycVerificationAdapter,
} from './adapters/mock/mock-kyc-govt-agri.adapters';
import {
  MockEmailDeliveryAdapter,
  MockSmsNotificationAdapter,
} from './adapters/mock/mock-messaging.adapters';
import { MockPaymentGatewayAdapter } from './adapters/mock/mock-payment-gateway.adapter';
import {
  INTEGRATIONS_RAW_ENV_TOKEN,
  IntegrationsConfigService,
} from './config/integrations-config.service';
import { INTEGRATION_PORT_TOKENS } from './ports/integration-ports';
import { IntegrationProviderRegistryService } from './registry/integration-provider-registry.service';

const MOCK_ADAPTER_PROVIDERS = [
  MockAuthOtpAdapter,
  MockSmsNotificationAdapter,
  MockEmailDeliveryAdapter,
  MockFileObjectStorageAdapter,
  MockGeolocationMappingAdapter,
  MockWeatherAdapter,
  MockIotSensorIngestionAdapter,
  MockCctvVideoProviderAdapter,
  MockAiLlmProviderAdapter,
  MockSpeechToTextAdapter,
  MockTextToSpeechAdapter,
  MockPaymentGatewayAdapter,
  MockIdentityKycVerificationAdapter,
  MockExternalGovtAgriDataAdapter,
];

const PORT_TOKEN_PROVIDERS = [
  {
    provide: INTEGRATION_PORT_TOKENS.AUTH_OTP,
    useExisting: MockAuthOtpAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.SMS_NOTIFICATION,
    useExisting: MockSmsNotificationAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.EMAIL_DELIVERY,
    useExisting: MockEmailDeliveryAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.FILE_OBJECT_STORAGE,
    useExisting: MockFileObjectStorageAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.GEOLOCATION_MAPPING,
    useExisting: MockGeolocationMappingAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.WEATHER_FORECAST,
    useExisting: MockWeatherAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.IOT_SENSOR_INGESTION,
    useExisting: MockIotSensorIngestionAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.CCTV_VIDEO_PROVIDER,
    useExisting: MockCctvVideoProviderAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.AI_LLM_PROVIDER,
    useExisting: MockAiLlmProviderAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.SPEECH_TO_TEXT,
    useExisting: MockSpeechToTextAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.TEXT_TO_SPEECH,
    useExisting: MockTextToSpeechAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.PAYMENT_GATEWAY,
    useExisting: MockPaymentGatewayAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.IDENTITY_KYC_VERIFICATION,
    useExisting: MockIdentityKycVerificationAdapter,
  },
  {
    provide: INTEGRATION_PORT_TOKENS.EXTERNAL_GOVT_AGRI_DATA,
    useExisting: MockExternalGovtAgriDataAdapter,
  },
];

/**
 * WU-P0-30 NestJS Integrations Module
 * Provides typed integration ports, deterministic local mock adapters, configuration
 * validation, and `IntegrationProviderRegistryService` across all 14 integration categories.
 */
@Module({})
export class IntegrationsModule {
  public static register(
    envOverrides?: Record<string, string | undefined>
  ): DynamicModule {
    const envSource = envOverrides
      ? { ...process.env, ...envOverrides }
      : process.env;

    return {
      module: IntegrationsModule,
      providers: [
        {
          provide: INTEGRATIONS_RAW_ENV_TOKEN,
          useValue: envSource,
        },
        IntegrationsConfigService,
        ...MOCK_ADAPTER_PROVIDERS,
        ...PORT_TOKEN_PROVIDERS,
        IntegrationProviderRegistryService,
      ],
      exports: [
        IntegrationsConfigService,
        IntegrationProviderRegistryService,
        ...MOCK_ADAPTER_PROVIDERS,
        ...PORT_TOKEN_PROVIDERS.map((p) => p.provide),
      ],
    };
  }
}
