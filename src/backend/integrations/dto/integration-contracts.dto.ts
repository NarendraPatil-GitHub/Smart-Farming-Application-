import {
  CanonicalAdapterPortId,
  IntegrationCategoryId,
  IntegrationErrorCode,
  IntegrationFaultSimulationCode,
} from '../errors/integration-adapter.error';

export type SupportedLocale = 'en' | 'hi' | 'mr';

export interface IntegrationCallOptions {
  readonly correlationId?: string;
  readonly signal?: AbortSignal;
  readonly simulateFault?: IntegrationFaultSimulationCode;
}

export interface IntegrationTelemetryLogEntry {
  readonly event: 'ADAPTER_CALL_START' | 'ADAPTER_CALL_END';
  readonly category: IntegrationCategoryId;
  readonly portId: CanonicalAdapterPortId;
  readonly adapterName: string;
  readonly operation: string;
  readonly tenantId: string;
  readonly correlationId: string;
  readonly providerMode: 'DETERMINISTIC_MOCK';
  readonly liveConnected: false;
  readonly durationMs: number;
  readonly status: 'SUCCESS' | 'ERROR';
  readonly normalizedErrorCode: IntegrationErrorCode | null;
  readonly redactedContext: Record<string, string | number | boolean | null>;
  readonly timestampIso: string;
}

export interface BaseMockResponseMeta {
  readonly isMock: true;
  readonly providerMode: 'DETERMINISTIC_MOCK';
  readonly liveConnected: false;
  readonly correlationId: string;
}

// ============================================================================
// 1. Authentication and OTP (AUTH_OTP / INT-01)
// ============================================================================
export interface IssueOtpChallengeRequest {
  readonly tenantId: string;
  readonly phoneE164: string;
  readonly purpose: 'LOGIN' | 'SENSITIVE_ACTION' | 'ACCOUNT_RECOVERY';
  readonly clientDeviceFingerprint: string;
  readonly idempotencyKey: string;
  readonly nowEpochMs?: number;
}

export interface IssueOtpChallengeResponse extends BaseMockResponseMeta {
  readonly challengeId: string;
  readonly otpDeliveryMode?: 'MOCK' | 'SMS';
  readonly deliveryStatus?: 'MOCK_DISPLAY_ONLY' | 'SMS_ACCEPTED_BY_PROVIDER';
  readonly genericStatus: 'OTP_DISPATCH_ACCEPTED_IF_ELIGIBLE';
  readonly genericMessage: string;
  readonly expiresInSeconds: number;
  readonly resendCooldownSeconds: number;
  readonly demoOtpLabel?: 'Development Demo OTP — Not an SMS';
  readonly demoOtpCode?: string;
  readonly smsDispatchId?: string;
  /**
   * Explicitly isolated deterministic test-only OTP exposure.
   * Never present in SMS mode or live adapters; only populated when MOCK mode is explicitly active.
   */
  readonly testOnlyDeterministicOtp?: string;
}

export interface VerifyOtpChallengeRequest {
  readonly tenantId: string;
  readonly challengeId: string;
  readonly phoneE164: string;
  readonly otpCode: string;
  readonly clientDeviceFingerprint: string;
  readonly nowEpochMs?: number;
}

export interface VerifyOtpChallengeResponse extends BaseMockResponseMeta {
  readonly verified: boolean;
  readonly challengeId: string;
  readonly remainingAttempts: number;
  readonly lockedUntilEpochMs: number | null;
  readonly sessionAssertionToken: string | null;
}

// ============================================================================
// 2. SMS / Notification Delivery (SMS_NOTIFICATION / INT-01 & INT-03)
// ============================================================================
export interface SendTransactionalSmsRequest {
  readonly tenantId: string;
  readonly recipientPhoneE164: string;
  readonly templateId: 'DLT_KRISHI_OTP_01' | 'DLT_KRISHI_ALERT_02' | 'DLT_KRISHI_HARVEST_03';
  readonly templateVariables: Record<string, string>;
  readonly locale: SupportedLocale;
  readonly idempotencyKey: string;
}

export interface SendTransactionalSmsResponse extends BaseMockResponseMeta {
  readonly dispatchId: string;
  readonly deliveryStatus: 'SIMULATED_QUEUED' | 'SIMULATED_DELIVERED';
  readonly maskedRecipient: string;
  readonly deduplicated: boolean;
  readonly simulatedCostInr: 0;
}

export interface SendPushNotificationRequest {
  readonly tenantId: string;
  readonly deviceToken: string;
  readonly notificationId: string;
  readonly title: string;
  readonly body: string;
  readonly locale: SupportedLocale;
  readonly dataPayload?: Record<string, string>;
}

export interface SendPushNotificationResponse extends BaseMockResponseMeta {
  readonly notificationId: string;
  readonly deliveryStatus: 'SIMULATED_DELIVERED' | 'TOKEN_UNREGISTERED_PRUNED';
  readonly deviceTokenSha256Prefix: string;
  readonly deduplicated: boolean;
}

// ============================================================================
// 3. Email Delivery (EMAIL_DELIVERY / INT-02)
// ============================================================================
export interface SendTransactionalEmailRequest {
  readonly tenantId: string;
  readonly toAddress: string;
  readonly subject: string;
  readonly templateKey:
    | 'EXPORT_DOSSIER_READY'
    | 'AUDIT_CHECKPOINT_ALERT'
    | 'TENANT_ONBOARDING_WELCOME';
  readonly templateVariables: Record<string, string>;
  readonly locale: SupportedLocale;
  readonly idempotencyKey: string;
}

export interface SendTransactionalEmailResponse extends BaseMockResponseMeta {
  readonly messageId: string;
  readonly deliveryStatus: 'SIMULATED_ACCEPTED';
  readonly maskedToAddress: string;
  readonly deduplicated: boolean;
}

// ============================================================================
// 4. File / Object Storage (FILE_OBJECT_STORAGE / INT-11)
// ============================================================================
export type StorageBucketPurpose = 'MEDIA_EVIDENCE' | 'AUDIT_WORM_WITNESS';

export interface PutObjectStorageRequest {
  readonly tenantId: string;
  readonly bucketPurpose: StorageBucketPurpose;
  readonly objectKey: string;
  readonly content: Uint8Array;
  readonly mimeType: string;
  readonly expectedSha256: string;
  readonly idempotencyKey: string;
  readonly metadata?: Record<string, string>;
  readonly wormRetainUntilEpochMs?: number;
}

export interface ObjectStorageMetadata extends BaseMockResponseMeta {
  readonly tenantId: string;
  readonly bucketName: string;
  readonly bucketPurpose: StorageBucketPurpose;
  readonly scopedObjectKey: string;
  readonly sizeBytes: number;
  readonly mimeType: string;
  readonly sha256Checksum: string;
  readonly eTag: string;
  readonly createdAtIso: string;
  readonly wormComplianceLocked: boolean;
  readonly wormRetainUntilEpochMs: number | null;
  readonly customMetadata: Record<string, string>;
}

export interface GetObjectStorageRequest {
  readonly tenantId: string;
  readonly bucketPurpose: StorageBucketPurpose;
  readonly objectKey: string;
}

export interface GetObjectStorageResponse {
  readonly metadata: ObjectStorageMetadata;
  readonly content: Uint8Array;
}

export interface DeleteObjectStorageRequest {
  readonly tenantId: string;
  readonly bucketPurpose: StorageBucketPurpose;
  readonly objectKey: string;
  readonly nowEpochMs?: number;
}

export interface DeleteObjectStorageResponse extends BaseMockResponseMeta {
  readonly deleted: boolean;
  readonly scopedObjectKey: string;
}

export interface CreatePresignedUrlRequest {
  readonly tenantId: string;
  readonly bucketPurpose: StorageBucketPurpose;
  readonly objectKey: string;
  readonly operation: 'GET' | 'PUT';
  readonly expiresInSeconds: number;
}

export interface CreatePresignedUrlResponse extends BaseMockResponseMeta {
  readonly presignedUrl: string;
  readonly expiresInSeconds: number;
  readonly scopedObjectKey: string;
}

// ============================================================================
// 5. Geolocation and Mapping (GEOLOCATION_MAPPING / INT-09)
// ============================================================================
export interface ReverseGeocodeRequest {
  readonly tenantId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly locale: SupportedLocale;
}

export interface ReverseGeocodeResponse extends BaseMockResponseMeta {
  readonly geohash7: string;
  readonly stateName: string;
  readonly districtName: string;
  readonly talukaName: string;
  readonly villageName: string;
  readonly formattedAddress: string;
  readonly agroClimaticZone: string;
  readonly roundedLat3: number;
  readonly roundedLng3: number;
}

export interface ValidateParcelBoundaryBoxRequest {
  readonly tenantId: string;
  readonly coordinatesLonLat: ReadonlyArray<readonly [number, number]>;
}

export interface ValidateParcelBoundaryBoxResponse extends BaseMockResponseMeta {
  readonly withinIndiaBounds: boolean;
  readonly vertexCount: number;
  readonly ringClosed: boolean;
  readonly approximateAreaHectares: number;
  readonly boundingBox: {
    readonly minLon: number;
    readonly minLat: number;
    readonly maxLon: number;
    readonly maxLat: number;
  };
}

// ============================================================================
// 6. Weather (WEATHER_FORECAST / INT-10)
// ============================================================================
export interface WeatherForecastRequest {
  readonly tenantId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly days: number;
}

export interface DailyWeatherForecastItem {
  readonly dateIso: string;
  readonly tempMinCelsius: number;
  readonly tempMaxCelsius: number;
  readonly relativeHumidityPct: number;
  readonly expectedRainfallMm: number;
  readonly windSpeedKmph: number;
  readonly advisoryCondition:
    | 'CLEAR_FAVORABLE'
    | 'MODERATE_RAIN_EXPECTED'
    | 'HEAVY_RAIN_SPRAY_HOLD_ADVISORY'
    | 'HEAT_STRESS_IRRIGATION_ADVISORY';
}

export interface WeatherForecastResponse extends BaseMockResponseMeta {
  readonly simulatedDataDisclaimer: 'SIMULATED_DETERMINISTIC_WEATHER_DATA_NOT_LIVE_METEOROLOGICAL_FEED';
  readonly locationGeohash5: string;
  readonly currentTemperatureCelsius: number;
  readonly currentHumidityPct: number;
  readonly currentRainfallMmLast24h: number;
  readonly dailyForecasts: ReadonlyArray<DailyWeatherForecastItem>;
}

// ============================================================================
// 7. IoT / Sensor Ingestion (IOT_SENSOR_INGESTION / INT-07)
// ============================================================================
export type SensorOperationalStatus =
  | 'ONLINE_CALIBRATED'
  | 'LOW_BATTERY_WARNING'
  | 'MAINTENANCE_REQUIRED'
  | 'OFFLINE';

export interface SensorTelemetryIngestRequest {
  readonly tenantId: string;
  readonly farmId: string;
  readonly sensorDeviceId: string;
  readonly capturedAtIso: string;
  readonly soilMoisturePct: number;
  readonly soilTemperatureCelsius: number;
  readonly ambientHumidityPct: number;
  readonly rainfallMm: number;
  readonly batteryVoltageMv: number;
  readonly sensorStatus: SensorOperationalStatus;
}

export interface SensorTelemetryIngestResponse extends BaseMockResponseMeta {
  readonly ingestionId: string;
  readonly sensorDeviceId: string;
  readonly capturedAtIso: string;
  readonly deduplicated: boolean;
  readonly physicsValidated: true;
  readonly derivedSoilAdvisory:
    | 'OPTIMAL_MOISTURE'
    | 'IRRIGATION_RECOMMENDED'
    | 'SATURATION_DRAINAGE_ALERT';
}

// ============================================================================
// 8. CCTV / Video Provider (CCTV_VIDEO_PROVIDER / INT-08)
// ============================================================================
export interface CameraMetadataRecord {
  readonly tenantId: string;
  readonly farmId: string;
  readonly cameraId: string;
  readonly label: string;
  readonly zoneName: string;
  readonly status: 'ONLINE' | 'OFFLINE' | 'SLEEP_MODE';
  readonly supportsPtZ: boolean;
  readonly videoStorageSeparated: true;
}

export interface RequestCctvPlaybackSessionRequest {
  readonly tenantId: string;
  readonly farmId: string;
  readonly cameraId: string;
  readonly requestedTtlSeconds: number;
  readonly activeTenantStreamsCount?: number;
  readonly maxAllowedStreams?: number;
}

export interface RequestCctvPlaybackSessionResponse extends BaseMockResponseMeta {
  readonly sessionId: string;
  readonly cameraMetadata: CameraMetadataRecord;
  readonly streamProtocol: 'SIMULATED_HLS_MANIFEST';
  readonly simulatedManifestPath: string;
  readonly signedPlaybackTokenHashPrefix: string;
  readonly expiresInSeconds: number;
  readonly mediaStorageSeparationAssertion: 'CAMERA_METADATA_ONLY_NO_RAW_VIDEO_IN_OLTP_DB';
}

// ============================================================================
// 9. AI / LLM Provider & Voice Entity Extraction (AI_LLM_PROVIDER / INT-14)
// ============================================================================
export interface AiAdvisoryOrExtractionRequest {
  readonly tenantId: string;
  readonly draftId: string;
  readonly locale: SupportedLocale;
  readonly taskType: 'VOICE_ACTIVITY_EXTRACTION' | 'CROP_ADVISORY_SUMMARY';
  readonly sanitizedInputText: string;
}

export interface ExtractedFarmActivityDraft {
  readonly activityType: 'IRRIGATION' | 'FERTILIZER_APPLICATION' | 'PESTICIDE_SPRAY' | 'WEEDING' | 'HARVEST_PREP';
  readonly cropName: string | null;
  readonly inputProductName: string | null;
  readonly quantityValue: number | null;
  readonly quantityUnit: 'KG' | 'LITRE' | 'HOURS' | null;
  readonly confidenceScore: number;
}

export interface AiAdvisoryOrExtractionResponse extends BaseMockResponseMeta {
  readonly draftId: string;
  readonly taskType: 'VOICE_ACTIVITY_EXTRACTION' | 'CROP_ADVISORY_SUMMARY';
  readonly syntheticOutputDisclaimer: 'DETERMINISTIC_MOCK_AI_OUTPUT_NOT_REAL_LLM_INFERENCE';
  readonly requiresHumanConfirmation: true;
  readonly autoExecutionPermitted: false;
  readonly extractedDraft: ExtractedFarmActivityDraft | null;
  readonly advisorySummaryText: string;
}

// ============================================================================
// 10. Speech-to-Text (SPEECH_TO_TEXT / INT-12)
// ============================================================================
export interface SpeechToTextTranscribeRequest {
  readonly tenantId: string;
  readonly locale: SupportedLocale;
  readonly audioCodec: 'audio/ogg;codecs=opus' | 'audio/wav' | 'audio/webm';
  readonly audioDurationSeconds: number;
  readonly audioContent: Uint8Array;
  readonly audioSha256: string;
  readonly deterministicScenarioHint?:
    | 'IRRIGATION_LOG'
    | 'NEEM_SPRAY_LOG'
    | 'LOW_CONFIDENCE_NOISY';
}

export interface SpeechToTextTranscribeResponse extends BaseMockResponseMeta {
  readonly transcriptId: string;
  readonly mockTranscriptDisclaimer: 'SIMULATED_DETERMINISTIC_STT_TRANSCRIPT';
  readonly locale: SupportedLocale;
  readonly transcriptText: string;
  readonly confidenceScore: number;
  readonly requiresFarmerConfirmation: true;
  readonly autoExecutionPermitted: false;
  readonly deduplicated: boolean;
}

// ============================================================================
// 11. Text-to-Speech (TEXT_TO_SPEECH / INT-13)
// ============================================================================
export interface TextToSpeechSynthesizeRequest {
  readonly tenantId: string;
  readonly locale: SupportedLocale;
  readonly text: string;
  readonly voiceProfile: 'KRISHI_FEMALE_STANDARD' | 'KRISHI_MALE_STANDARD';
}

export interface TextToSpeechSynthesizeResponse extends BaseMockResponseMeta {
  readonly synthesisId: string;
  readonly mockAudioDisclaimer: 'SIMULATED_DETERMINISTIC_TTS_AUDIO_BUFFER';
  readonly locale: SupportedLocale;
  readonly contentCacheKeySha256: string;
  readonly audioMimeType: 'audio/wav';
  readonly simulatedAudioBytes: Uint8Array;
  readonly durationEstimateMs: number;
  readonly cacheHit: boolean;
}

// ============================================================================
// 12. Payment Gateway (PAYMENT_GATEWAY / INT-04)
// ============================================================================
export type PaymentOrderState =
  | 'CREATED'
  | 'AUTHORIZED'
  | 'FAILED'
  | 'CAPTURED'
  | 'SETTLED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type PaymentStateRank = 10 | 20 | 25 | 30 | 40 | 50 | 60;

export interface CreatePaymentOrderRequest {
  readonly tenantId: string;
  readonly amountPaise: number;
  readonly currency: 'INR';
  readonly purpose: 'SAAS_SUBSCRIPTION' | 'B2B_LOT_ESCROW';
  readonly idempotencyKey: string;
  readonly simulatedScenario?: 'AUTO_CAPTURE' | 'PENDING_AUTHORIZATION' | 'DECLINED_FAILURE';
}

export interface PaymentOrderRecord extends BaseMockResponseMeta {
  readonly providerOrderId: string;
  readonly tenantId: string;
  readonly amountPaise: number;
  readonly capturedAmountPaise: number;
  readonly refundedAmountPaise: number;
  readonly currency: 'INR';
  readonly state: PaymentOrderState;
  readonly stateRank: PaymentStateRank;
  readonly idempotencyKey: string;
  readonly deduplicated: boolean;
  readonly noRealChargeAssertion: 'SIMULATED_PAYMENT_NO_FINANCIAL_CHARGE';
}

export interface VerifyPaymentWebhookRequest {
  readonly tenantId: string;
  readonly rawBodyBuffer: Uint8Array;
  readonly signatureHeader: string;
  readonly timestampHeader: string;
  readonly serverNowEpochSeconds: number;
}

export interface VerifyPaymentWebhookResponse extends BaseMockResponseMeta {
  readonly providerEventId: string;
  readonly providerOrderId: string;
  readonly eventType:
    | 'ORDER_CREATED'
    | 'PAYMENT_AUTHORIZED'
    | 'PAYMENT_CAPTURED'
    | 'PAYMENT_FAILED'
    | 'REFUND_PROCESSED';
  readonly deduplicated: boolean;
  readonly processingStatus:
    | 'APPLIED_STATE_TRANSITION'
    | 'DEDUPLICATED_NOOP'
    | 'IGNORED_SUPERSEDED_STATE';
  readonly authoritativeOrderState: PaymentOrderState;
  readonly authoritativeStateRank: PaymentStateRank;
  readonly rawPayloadSha256: string;
}

export interface RefundPaymentOrderRequest {
  readonly tenantId: string;
  readonly providerOrderId: string;
  readonly refundAmountPaise: number;
  readonly refundIdempotencyKey: string;
  readonly reason: string;
}

export interface RefundPaymentOrderResponse extends BaseMockResponseMeta {
  readonly refundId: string;
  readonly providerOrderId: string;
  readonly refundAmountPaise: number;
  readonly totalRefundedPaise: number;
  readonly orderState: PaymentOrderState;
  readonly deduplicated: boolean;
}

// ============================================================================
// 13. Identity / KYC Verification (IDENTITY_KYC_VERIFICATION)
// ============================================================================
export type KycDocumentType = 'FARMER_ID_TOKEN' | 'FPO_REGISTRATION_CIN' | 'PAN_BUSINESS_TOKEN';

export interface VerifyIdentityKycRequest {
  readonly tenantId: string;
  readonly subjectRefId: string;
  readonly documentType: KycDocumentType;
  /**
   * Synthetic test identifier token (no real identity documents transmitted).
   */
  readonly syntheticIdentifierToken: string;
  readonly declaredHolderName: string;
  readonly idempotencyKey: string;
}

export interface VerifyIdentityKycResponse extends BaseMockResponseMeta {
  readonly verificationId: string;
  readonly subjectRefId: string;
  readonly documentType: KycDocumentType;
  readonly maskedIdentifier: string;
  readonly kycStatus:
    | 'MOCK_KYC_VERIFIED'
    | 'MOCK_KYC_NAME_MISMATCH_REVIEW'
    | 'MOCK_KYC_REJECTED';
  readonly nameSimilarityScore: number;
  readonly noRealPiiTransmittedAssertion: 'MOCK_SYNTHETIC_KYC_NO_EXTERNAL_TRANSMISSION';
  readonly deduplicated: boolean;
}

// ============================================================================
// 14. External Government / Agricultural Data (EXTERNAL_GOVT_AGRI_DATA / INT-05 & INT-06)
// ============================================================================
export interface LandRecordLookupRequest {
  readonly tenantId: string;
  readonly stateCode: 'MH' | 'MP' | 'GJ' | 'KA' | 'UP';
  readonly districtCode: string;
  readonly talukaCode: string;
  readonly villageCode: string;
  readonly surveyOrGatNumber: string;
  readonly declaredHolderName?: string;
}

export interface LandRecordLookupResult extends BaseMockResponseMeta {
  readonly lookupId: string;
  readonly registryAvailable: boolean;
  readonly surveyOrGatNumber: string;
  readonly verifiedAreaHectares: number | null;
  readonly recordedHolderNames: ReadonlyArray<string>;
  /**
   * Workstream L Invariant (`QA-SEM-001`): Never 'LEGALLY_VERIFIED_OWNERSHIP'.
   */
  readonly registryVerificationLevel:
    | 'USER_DECLARED_ONLY'
    | 'HEURISTIC_NAME_SURVEY_MATCH'
    | 'GOVT_SOURCE_RECORD_MATCHED';
  readonly platformSemanticStatus:
    | 'REGISTRY_DATA_FETCHED'
    | 'HEURISTIC_NAME_SURVEY_MATCH'
    | 'GOVT_SOURCE_RECORD_MATCHED';
  readonly legalTitleDisclaimer: 'REVENUE_RECORD_MATCH_ONLY_NOT_LEGAL_TITLE_DETERMINATION';
}

export type OrganicStandardVersionId =
  | 'NPOP_INDIA_EDITION_8_2024'
  | 'PGS_INDIA_GREEN_V2_2023';

export interface OrganicInputCheckRequest {
  readonly tenantId: string;
  readonly standardVersionId: OrganicStandardVersionId;
  readonly inputProductName: string;
  readonly activeIngredientCode?: string;
}

export interface OrganicInputCheckResult extends BaseMockResponseMeta {
  readonly checkId: string;
  readonly standardVersionId: OrganicStandardVersionId;
  readonly standardEffectiveDate: string;
  readonly advisoryStatus:
    | 'ADVISORY_PERMITTED'
    | 'ADVISORY_RESTRICTED_REQUIRES_CB_APPROVAL'
    | 'ADVISORY_PROHIBITED_SYNTHETIC';
  /**
   * Workstream L Invariant (`QA-SEM-002`): Advisory checks never self-certify a farm or produce lot.
   */
  readonly advisoryOnly: true;
  readonly certificationAuthorityDisclaimer: 'ADVISORY_CHECK_ONLY_ACCREDITED_CB_SCOPE_CERTIFICATE_REQUIRED_FOR_ORGANIC_STATUS';
  readonly reasonCode: string;
}
