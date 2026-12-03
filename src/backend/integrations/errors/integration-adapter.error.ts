export type IntegrationCategoryId =
  | 'AUTH_OTP'
  | 'SMS_NOTIFICATION'
  | 'EMAIL_DELIVERY'
  | 'FILE_OBJECT_STORAGE'
  | 'GEOLOCATION_MAPPING'
  | 'WEATHER_FORECAST'
  | 'IOT_SENSOR_INGESTION'
  | 'CCTV_VIDEO_PROVIDER'
  | 'AI_LLM_PROVIDER'
  | 'SPEECH_TO_TEXT'
  | 'TEXT_TO_SPEECH'
  | 'PAYMENT_GATEWAY'
  | 'IDENTITY_KYC_VERIFICATION'
  | 'EXTERNAL_GOVT_AGRI_DATA';

export type CanonicalAdapterPortId =
  | 'INT-01'
  | 'INT-02'
  | 'INT-03'
  | 'INT-04'
  | 'INT-05'
  | 'INT-06'
  | 'INT-07'
  | 'INT-08'
  | 'INT-09'
  | 'INT-10'
  | 'INT-11'
  | 'INT-12'
  | 'INT-13'
  | 'INT-14';

export type IntegrationFaultSimulationCode =
  | 'TIMEOUT'
  | 'RATE_LIMIT_429'
  | 'VENDOR_503'
  | 'MALFORMED_OUTPUT';

export type IntegrationErrorCode =
  | 'ERR_ADAPTER_INVALID_INPUT'
  | 'ERR_ADAPTER_MALFORMED_PROVIDER_RESPONSE'
  | 'ERR_ADAPTER_UNAUTHORIZED_TENANT'
  | 'ERR_ADAPTER_RATE_LIMITED'
  | 'ERR_ADAPTER_TIMEOUT'
  | 'ERR_ADAPTER_CIRCUIT_OPEN'
  | 'ERR_ADAPTER_VENDOR_UNAVAILABLE'
  | 'ERR_ADAPTER_UNSUPPORTED_PROVIDER'
  | 'ERR_ADAPTER_LIVE_PROVIDER_NOT_CONNECTED'
  | 'ERR_OTP_COOLDOWN_ACTIVE'
  | 'ERR_OTP_MAX_ATTEMPTS_EXCEEDED'
  | 'ERR_OTP_EXPIRED_OR_INVALID'
  | 'ERR_SMS_PROVIDER_NOT_CONFIGURED'
  | 'ERR_SMS_DELIVERY_FAILED'
  | 'ERR_STORAGE_CHECKSUM_MISMATCH'
  | 'ERR_STORAGE_INVALID_MIME_OR_SIZE'
  | 'ERR_STORAGE_OBJECT_NOT_FOUND'
  | 'ERR_STORAGE_WORM_RETENTION_LOCKED'
  | 'ERR_GEO_OUTSIDE_INDIA_BOUNDS'
  | 'ERR_IOT_PHYSICS_OUT_OF_RANGE'
  | 'ERR_IOT_SENSOR_REVOKED'
  | 'ERR_CCTV_CAMERA_OFFLINE'
  | 'ERR_CCTV_STREAM_LIMIT_EXCEEDED'
  | 'ERR_AI_PROMPT_INJECTION_BLOCKED'
  | 'ERR_STT_AUDIO_INVALID_OR_TOO_LONG'
  | 'ERR_TTS_UNSUPPORTED_LOCALE_OR_TEXT'
  | 'ERR_PAYMENT_WEBHOOK_SIGNATURE_INVALID'
  | 'ERR_PAYMENT_WEBHOOK_TIMESTAMP_EXPIRED'
  | 'ERR_PAYMENT_IDEMPOTENCY_CONFLICT'
  | 'ERR_PAYMENT_REFUND_EXCEEDS_CAPTURED'
  | 'ERR_KYC_INVALID_IDENTIFIER_FORMAT'
  | 'ERR_ORGANIC_STANDARD_VERSION_REQUIRED';

export interface IntegrationErrorDetails {
  readonly category: IntegrationCategoryId;
  readonly portId: CanonicalAdapterPortId;
  readonly errorCode: IntegrationErrorCode;
  readonly message: string;
  readonly httpStatusEquivalent: number;
  readonly isRetryable: boolean;
  readonly correlationId: string;
  readonly vendorStatusCode?: string;
}

/**
 * Canonical Integration Adapter Error (`DOC-INT-001` Section 1.16)
 * Normalized typed exception thrown by all integration ports and adapters.
 */
export class IntegrationAdapterError extends Error {
  public readonly category: IntegrationCategoryId;
  public readonly portId: CanonicalAdapterPortId;
  public readonly errorCode: IntegrationErrorCode;
  public readonly httpStatusEquivalent: number;
  public readonly isRetryable: boolean;
  public readonly correlationId: string;
  public readonly vendorStatusCode?: string;

  constructor(details: IntegrationErrorDetails) {
    super(`[${details.portId}:${details.errorCode}] ${details.message}`);
    this.name = 'IntegrationAdapterError';
    this.category = details.category;
    this.portId = details.portId;
    this.errorCode = details.errorCode;
    this.httpStatusEquivalent = details.httpStatusEquivalent;
    this.isRetryable = details.isRetryable;
    this.correlationId = details.correlationId;
    this.vendorStatusCode = details.vendorStatusCode;
  }
}
