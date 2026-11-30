import {
  AiAdvisoryOrExtractionRequest,
  AiAdvisoryOrExtractionResponse,
  CameraMetadataRecord,
  CreatePaymentOrderRequest,
  CreatePresignedUrlRequest,
  CreatePresignedUrlResponse,
  DeleteObjectStorageRequest,
  DeleteObjectStorageResponse,
  GetObjectStorageRequest,
  GetObjectStorageResponse,
  IntegrationCallOptions,
  IssueOtpChallengeRequest,
  IssueOtpChallengeResponse,
  LandRecordLookupRequest,
  LandRecordLookupResult,
  ObjectStorageMetadata,
  OrganicInputCheckRequest,
  OrganicInputCheckResult,
  PaymentOrderRecord,
  PutObjectStorageRequest,
  RefundPaymentOrderRequest,
  RefundPaymentOrderResponse,
  RequestCctvPlaybackSessionRequest,
  RequestCctvPlaybackSessionResponse,
  ReverseGeocodeRequest,
  ReverseGeocodeResponse,
  SendPushNotificationRequest,
  SendPushNotificationResponse,
  SendTransactionalEmailRequest,
  SendTransactionalEmailResponse,
  SendTransactionalSmsRequest,
  SendTransactionalSmsResponse,
  SensorTelemetryIngestRequest,
  SensorTelemetryIngestResponse,
  SpeechToTextTranscribeRequest,
  SpeechToTextTranscribeResponse,
  TextToSpeechSynthesizeRequest,
  TextToSpeechSynthesizeResponse,
  ValidateParcelBoundaryBoxRequest,
  ValidateParcelBoundaryBoxResponse,
  VerifyIdentityKycRequest,
  VerifyIdentityKycResponse,
  VerifyOtpChallengeRequest,
  VerifyOtpChallengeResponse,
  VerifyPaymentWebhookRequest,
  VerifyPaymentWebhookResponse,
  WeatherForecastRequest,
  WeatherForecastResponse,
} from '../dto/integration-contracts.dto';
import {
  CanonicalAdapterPortId,
  IntegrationCategoryId,
} from '../errors/integration-adapter.error';

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface IntegrationPortDescriptor {
  readonly category: IntegrationCategoryId;
  readonly portId: CanonicalAdapterPortId;
  readonly adapterName: string;
  readonly providerMode: 'DETERMINISTIC_MOCK';
  readonly isMock: true;
  readonly liveConnected: false;
}

export interface BaseIntegrationPort {
  getDescriptor(): IntegrationPortDescriptor;
  getCircuitState(): CircuitBreakerState;
  resetCircuitBreaker(): void;
}

// 1. Authentication and OTP
export interface IAuthOtpPort extends BaseIntegrationPort {
  issueOtpChallenge(
    request: IssueOtpChallengeRequest,
    options?: IntegrationCallOptions
  ): Promise<IssueOtpChallengeResponse>;

  verifyOtpChallenge(
    request: VerifyOtpChallengeRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyOtpChallengeResponse>;
}

// 2. SMS / Notification Delivery
export interface ISmsNotificationPort extends BaseIntegrationPort {
  sendTransactionalSms(
    request: SendTransactionalSmsRequest,
    options?: IntegrationCallOptions
  ): Promise<SendTransactionalSmsResponse>;

  sendPushNotification(
    request: SendPushNotificationRequest,
    options?: IntegrationCallOptions
  ): Promise<SendPushNotificationResponse>;
}

// 3. Email Delivery
export interface IEmailDeliveryPort extends BaseIntegrationPort {
  sendTransactionalEmail(
    request: SendTransactionalEmailRequest,
    options?: IntegrationCallOptions
  ): Promise<SendTransactionalEmailResponse>;
}

// 4. File / Object Storage
export interface IFileObjectStoragePort extends BaseIntegrationPort {
  putObject(
    request: PutObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<ObjectStorageMetadata>;

  getObject(
    request: GetObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<GetObjectStorageResponse>;

  headObject(
    request: GetObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<ObjectStorageMetadata>;

  deleteObject(
    request: DeleteObjectStorageRequest,
    options?: IntegrationCallOptions
  ): Promise<DeleteObjectStorageResponse>;

  createPresignedUrl(
    request: CreatePresignedUrlRequest,
    options?: IntegrationCallOptions
  ): Promise<CreatePresignedUrlResponse>;
}

// 5. Geolocation and Mapping
export interface IGeolocationMappingPort extends BaseIntegrationPort {
  reverseGeocode(
    request: ReverseGeocodeRequest,
    options?: IntegrationCallOptions
  ): Promise<ReverseGeocodeResponse>;

  validateParcelBoundaryBox(
    request: ValidateParcelBoundaryBoxRequest,
    options?: IntegrationCallOptions
  ): Promise<ValidateParcelBoundaryBoxResponse>;
}

// 6. Weather
export interface IWeatherPort extends BaseIntegrationPort {
  getForecast(
    request: WeatherForecastRequest,
    options?: IntegrationCallOptions
  ): Promise<WeatherForecastResponse>;
}

// 7. IoT / Sensor Ingestion
export interface IIotSensorIngestionPort extends BaseIntegrationPort {
  ingestTelemetry(
    request: SensorTelemetryIngestRequest,
    options?: IntegrationCallOptions
  ): Promise<SensorTelemetryIngestResponse>;
}

// 8. CCTV / Video Provider
export interface ICctvVideoProviderPort extends BaseIntegrationPort {
  getCameraMetadata(
    tenantId: string,
    farmId: string,
    cameraId: string,
    options?: IntegrationCallOptions
  ): Promise<CameraMetadataRecord>;

  requestPlaybackSession(
    request: RequestCctvPlaybackSessionRequest,
    options?: IntegrationCallOptions
  ): Promise<RequestCctvPlaybackSessionResponse>;
}

// 9. AI / LLM Provider
export interface IAiLlmProviderPort extends BaseIntegrationPort {
  extractOrSummarize(
    request: AiAdvisoryOrExtractionRequest,
    options?: IntegrationCallOptions
  ): Promise<AiAdvisoryOrExtractionResponse>;
}

// 10. Speech-to-Text
export interface ISpeechToTextPort extends BaseIntegrationPort {
  transcribeAudio(
    request: SpeechToTextTranscribeRequest,
    options?: IntegrationCallOptions
  ): Promise<SpeechToTextTranscribeResponse>;
}

// 11. Text-to-Speech
export interface ITextToSpeechPort extends BaseIntegrationPort {
  synthesizeSpeech(
    request: TextToSpeechSynthesizeRequest,
    options?: IntegrationCallOptions
  ): Promise<TextToSpeechSynthesizeResponse>;
}

// 12. Payment Gateway
export interface IPaymentGatewayPort extends BaseIntegrationPort {
  createOrder(
    request: CreatePaymentOrderRequest,
    options?: IntegrationCallOptions
  ): Promise<PaymentOrderRecord>;

  fetchAuthoritativeOrderStatus(
    tenantId: string,
    providerOrderId: string,
    options?: IntegrationCallOptions
  ): Promise<PaymentOrderRecord>;

  verifyAndProcessWebhook(
    request: VerifyPaymentWebhookRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyPaymentWebhookResponse>;

  refundOrder(
    request: RefundPaymentOrderRequest,
    options?: IntegrationCallOptions
  ): Promise<RefundPaymentOrderResponse>;
}

// 13. Identity / KYC Verification
export interface IIdentityKycVerificationPort extends BaseIntegrationPort {
  verifyIdentityDocument(
    request: VerifyIdentityKycRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyIdentityKycResponse>;
}

// 14. External Government / Agricultural Data
export interface IExternalGovtAgriDataPort extends BaseIntegrationPort {
  lookupLandRecord(
    request: LandRecordLookupRequest,
    options?: IntegrationCallOptions
  ): Promise<LandRecordLookupResult>;

  evaluateOrganicInputAdvisory(
    request: OrganicInputCheckRequest,
    options?: IntegrationCallOptions
  ): Promise<OrganicInputCheckResult>;
}

export const INTEGRATION_PORT_TOKENS = {
  AUTH_OTP: 'KRISHISETU_PORT_AUTH_OTP',
  SMS_NOTIFICATION: 'KRISHISETU_PORT_SMS_NOTIFICATION',
  EMAIL_DELIVERY: 'KRISHISETU_PORT_EMAIL_DELIVERY',
  FILE_OBJECT_STORAGE: 'KRISHISETU_PORT_FILE_OBJECT_STORAGE',
  GEOLOCATION_MAPPING: 'KRISHISETU_PORT_GEOLOCATION_MAPPING',
  WEATHER_FORECAST: 'KRISHISETU_PORT_WEATHER_FORECAST',
  IOT_SENSOR_INGESTION: 'KRISHISETU_PORT_IOT_SENSOR_INGESTION',
  CCTV_VIDEO_PROVIDER: 'KRISHISETU_PORT_CCTV_VIDEO_PROVIDER',
  AI_LLM_PROVIDER: 'KRISHISETU_PORT_AI_LLM_PROVIDER',
  SPEECH_TO_TEXT: 'KRISHISETU_PORT_SPEECH_TO_TEXT',
  TEXT_TO_SPEECH: 'KRISHISETU_PORT_TEXT_TO_SPEECH',
  PAYMENT_GATEWAY: 'KRISHISETU_PORT_PAYMENT_GATEWAY',
  IDENTITY_KYC_VERIFICATION: 'KRISHISETU_PORT_IDENTITY_KYC_VERIFICATION',
  EXTERNAL_GOVT_AGRI_DATA: 'KRISHISETU_PORT_EXTERNAL_GOVT_AGRI_DATA',
} as const;
