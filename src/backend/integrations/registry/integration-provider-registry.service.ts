import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ProductionSafetyGuardService } from '../../foundation/security/production-safety-guard.service';
import { MockAiLlmProviderAdapter } from '../adapters/mock/mock-ai-voice.adapters';
import {
  MockSpeechToTextAdapter,
  MockTextToSpeechAdapter,
} from '../adapters/mock/mock-ai-voice.adapters';
import { MockAuthOtpAdapter } from '../adapters/mock/mock-auth-otp.adapter';
import { MockFileObjectStorageAdapter } from '../adapters/mock/mock-file-object-storage.adapter';
import {
  MockGeolocationMappingAdapter,
  MockWeatherAdapter,
} from '../adapters/mock/mock-geo-weather.adapters';
import {
  MockCctvVideoProviderAdapter,
  MockIotSensorIngestionAdapter,
} from '../adapters/mock/mock-iot-cctv.adapters';
import {
  MockExternalGovtAgriDataAdapter,
  MockIdentityKycVerificationAdapter,
} from '../adapters/mock/mock-kyc-govt-agri.adapters';
import {
  MockEmailDeliveryAdapter,
  MockSmsNotificationAdapter,
} from '../adapters/mock/mock-messaging.adapters';
import { MockPaymentGatewayAdapter } from '../adapters/mock/mock-payment-gateway.adapter';
import {
  ALL_INTEGRATION_CATEGORIES,
  IntegrationsConfigService,
} from '../config/integrations-config.service';
import {
  IntegrationAdapterError,
  IntegrationCategoryId,
} from '../errors/integration-adapter.error';
import {
  BaseIntegrationPort,
  IAiLlmProviderPort,
  IAuthOtpPort,
  ICctvVideoProviderPort,
  IEmailDeliveryPort,
  IExternalGovtAgriDataPort,
  IFileObjectStoragePort,
  IGeolocationMappingPort,
  IIdentityKycVerificationPort,
  IIotSensorIngestionPort,
  IPaymentGatewayPort,
  ISmsNotificationPort,
  ISpeechToTextPort,
  ITextToSpeechPort,
  IWeatherPort,
  IntegrationPortDescriptor,
} from '../ports/integration-ports';

export interface IntegrationPortTypeMap {
  AUTH_OTP: IAuthOtpPort;
  SMS_NOTIFICATION: ISmsNotificationPort;
  EMAIL_DELIVERY: IEmailDeliveryPort;
  FILE_OBJECT_STORAGE: IFileObjectStoragePort;
  GEOLOCATION_MAPPING: IGeolocationMappingPort;
  WEATHER_FORECAST: IWeatherPort;
  IOT_SENSOR_INGESTION: IIotSensorIngestionPort;
  CCTV_VIDEO_PROVIDER: ICctvVideoProviderPort;
  AI_LLM_PROVIDER: IAiLlmProviderPort;
  SPEECH_TO_TEXT: ISpeechToTextPort;
  TEXT_TO_SPEECH: ITextToSpeechPort;
  PAYMENT_GATEWAY: IPaymentGatewayPort;
  IDENTITY_KYC_VERIFICATION: IIdentityKycVerificationPort;
  EXTERNAL_GOVT_AGRI_DATA: IExternalGovtAgriDataPort;
}

/**
 * WU-P0-30 Typed Integration Provider Registry
 * - Resolves all 14 integration categories via domain-facing interfaces
 * - Registers every active adapter with `ProductionSafetyGuardService` (`SAFE-01` fail-closed guard)
 * - Supports runtime adapter replacement for future cloud adapters without altering domain modules
 */
@Injectable()
export class IntegrationProviderRegistryService implements OnModuleInit {
  private readonly ports = new Map<
    IntegrationCategoryId,
    BaseIntegrationPort
  >();

  constructor(
    @Inject(ProductionSafetyGuardService)
    private readonly safetyGuard: ProductionSafetyGuardService,
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig: IntegrationsConfigService,
    @Inject(MockAuthOtpAdapter)
    authOtpAdapter: MockAuthOtpAdapter,
    @Inject(MockSmsNotificationAdapter)
    smsNotificationAdapter: MockSmsNotificationAdapter,
    @Inject(MockEmailDeliveryAdapter)
    emailDeliveryAdapter: MockEmailDeliveryAdapter,
    @Inject(MockFileObjectStorageAdapter)
    fileObjectStorageAdapter: MockFileObjectStorageAdapter,
    @Inject(MockGeolocationMappingAdapter)
    geolocationMappingAdapter: MockGeolocationMappingAdapter,
    @Inject(MockWeatherAdapter)
    weatherAdapter: MockWeatherAdapter,
    @Inject(MockIotSensorIngestionAdapter)
    iotSensorIngestionAdapter: MockIotSensorIngestionAdapter,
    @Inject(MockCctvVideoProviderAdapter)
    cctvVideoProviderAdapter: MockCctvVideoProviderAdapter,
    @Inject(MockAiLlmProviderAdapter)
    aiLlmProviderAdapter: MockAiLlmProviderAdapter,
    @Inject(MockSpeechToTextAdapter)
    speechToTextAdapter: MockSpeechToTextAdapter,
    @Inject(MockTextToSpeechAdapter)
    textToSpeechAdapter: MockTextToSpeechAdapter,
    @Inject(MockPaymentGatewayAdapter)
    paymentGatewayAdapter: MockPaymentGatewayAdapter,
    @Inject(MockIdentityKycVerificationAdapter)
    identityKycVerificationAdapter: MockIdentityKycVerificationAdapter,
    @Inject(MockExternalGovtAgriDataAdapter)
    externalGovtAgriDataAdapter: MockExternalGovtAgriDataAdapter
  ) {
    this.registerPort('AUTH_OTP', authOtpAdapter);
    this.registerPort('SMS_NOTIFICATION', smsNotificationAdapter);
    this.registerPort('EMAIL_DELIVERY', emailDeliveryAdapter);
    this.registerPort('FILE_OBJECT_STORAGE', fileObjectStorageAdapter);
    this.registerPort('GEOLOCATION_MAPPING', geolocationMappingAdapter);
    this.registerPort('WEATHER_FORECAST', weatherAdapter);
    this.registerPort('IOT_SENSOR_INGESTION', iotSensorIngestionAdapter);
    this.registerPort('CCTV_VIDEO_PROVIDER', cctvVideoProviderAdapter);
    this.registerPort('AI_LLM_PROVIDER', aiLlmProviderAdapter);
    this.registerPort('SPEECH_TO_TEXT', speechToTextAdapter);
    this.registerPort('TEXT_TO_SPEECH', textToSpeechAdapter);
    this.registerPort('PAYMENT_GATEWAY', paymentGatewayAdapter);
    this.registerPort(
      'IDENTITY_KYC_VERIFICATION',
      identityKycVerificationAdapter
    );
    this.registerPort('EXTERNAL_GOVT_AGRI_DATA', externalGovtAgriDataAdapter);
  }

  public onModuleInit(): void {
    this.assertAllCategoriesRegistered();
  }

  public registerPort<K extends IntegrationCategoryId>(
    category: K,
    adapter: IntegrationPortTypeMap[K]
  ): void {
    const descriptor = adapter.getDescriptor();
    // Register with WU-P0-29 ProductionSafetyGuardService (enforces SAFE-01 fail-closed check)
    this.safetyGuard.registerAdapter({
      portId: `${category}:${descriptor.portId}`,
      adapterName: descriptor.adapterName,
      adapterMode: this.integrationsConfig.config.globalAdapterMode,
      isMock: descriptor.isMock,
    });

    this.ports.set(category, adapter);
  }

  public getPort<K extends IntegrationCategoryId>(
    category: K
  ): IntegrationPortTypeMap[K] {
    const port = this.ports.get(category);
    if (!port) {
      throw new IntegrationAdapterError({
        category,
        portId: 'INT-01',
        errorCode: 'ERR_ADAPTER_UNSUPPORTED_PROVIDER',
        message: `No integration adapter registered for category "${category}".`,
        httpStatusEquivalent: 500,
        isRetryable: false,
        correlationId: 'registry-lookup',
      });
    }
    return port as IntegrationPortTypeMap[K];
  }

  public listRegisteredDescriptors(): ReadonlyArray<IntegrationPortDescriptor> {
    return ALL_INTEGRATION_CATEGORIES.map((category) =>
      this.getPort(category).getDescriptor()
    );
  }

  public resetAllCircuitBreakers(): void {
    for (const port of this.ports.values()) {
      port.resetCircuitBreaker();
    }
  }

  private assertAllCategoriesRegistered(): void {
    for (const category of ALL_INTEGRATION_CATEGORIES) {
      if (!this.ports.has(category)) {
        throw new IntegrationAdapterError({
          category,
          portId: 'INT-01',
          errorCode: 'ERR_ADAPTER_UNSUPPORTED_PROVIDER',
          message: `Mandatory integration category "${category}" is missing from IntegrationProviderRegistryService.`,
          httpStatusEquivalent: 500,
          isRetryable: false,
          correlationId: 'registry-boot-check',
        });
      }
    }
  }
}
