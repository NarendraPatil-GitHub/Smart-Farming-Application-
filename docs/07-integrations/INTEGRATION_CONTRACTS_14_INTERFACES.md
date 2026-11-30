# External Integration Architecture & All 14 Provider-Neutral Adapter Contracts

- **Document ID**: `DOC-INT-001`
- **Title**: Provider-Neutral Integration Architecture & Complete Interface Specifications for All 14 External Integrations (`INT-01` through `INT-14`)
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 7 — External Integrations & Contract Engineer
- **Reviewer Agent**: Agent 5 — Core Backend & API Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-17`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-INT-001`, `REQ-P0-VOI-001`, `REQ-P0-VOI-002`
- **Related ADRs**: `ADR-0001`, `ADR-0007`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Integration Contracts Baseline)`

---

## 1. Hexagonal Adapter Architecture & Phase 0 Mock Governance

In compliance with Owner Condition #7 (*"Keep all 14 integration contracts provider-neutral. Do not claim any live external integration exists in Phase 0. Provide deterministic mocks for Phase 0 contract testing"*):

1. **Zero Live Connections in Phase 0**: All 14 external integrations have **`Live Integration Status: NOT CONNECTED (Deterministic Mock Adapter Only in Phase 0)`**.
2. **Universal Adapter Envelope**: Every adapter implements a common `IntegrationAdapterHealth` metadata contract reporting `{ adapterId, domainName, providerMode: 'DETERMINISTIC_MOCK', liveConnected: false }` alongside its domain methods.
3. **Standard Resilience Envelope**: Every adapter contract specifies explicit timeout (`timeoutMs`), exponential backoff retry count (`maxRetries`), circuit-breaker threshold (`failureThreshold`), and deterministic error normalization (`IntegrationAdapterError` with `isRetryable: boolean`).

---

## 2. Master Summary of All 14 External Integration Contracts (`INT-01`..`INT-14`)

| Adapter ID | Integration Domain | Candidate Production Providers (India/Global) | Timeout / Retries | Phase 0 Implementation Mode | Live Status |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `INT-01` | **SMS / OTP Gateway** | MSG91, Kaleyra, AWS SNS (India DLT) | `3000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-02` | **Transactional Email** | AWS SES (`ap-south-1`), Postmark, SendGrid | `5000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-03` | **Push Notification** | Firebase Cloud Messaging (FCM), APNs | `3000ms` / `3` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-04` | **Payment Gateway** | Razorpay, Cashfree, PayU India | `8000ms` / `0` (Idempotent Key) | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-05` | **Government Land Record Verification** | Mahabhulekh (7/12 Utara), AgriStack / Bhulekh APIs | `10000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-06` | **Organic Certification Body** | APEDA TraceNet / NPOP, PGS-India | `12000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-07` | **IoT Sensor Telemetry Ingestion** | AWS IoT Core, EMQX MQTT Broker, LoRaWAN Gateway | `2000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-08` | **CCTV Stream & Snapshot Proxy** | MediaMTX RTSP/HLS, AWS Kinesis Video, ONVIF | `5000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-09` | **Map Tile & Reverse Geocoding** | Google Maps Platform, Mapbox, Bhuvan / OpenStreetMap | `4000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-10` | **Hyperlocal Weather & Forecast** | IMD (India Meteorological Dept), OpenWeather, Tomorrow.io | `4000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-11` | **Object Storage (Media & Evidence)** | AWS S3 (`ap-south-1`), Google Cloud Storage, MinIO | `5000ms` / `2` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-12` | **Speech-to-Text (`STT` — `en`/`hi`/`mr`)** | Google Cloud Speech V2 (`Chirp`), Sarvam AI, Azure Speech | `15000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-13` | **Text-to-Speech (`TTS` — `en`/`hi`/`mr`)** | Sarvam AI Bulbul, Google Cloud TTS, Azure Neural TTS | `10000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |
| `INT-14` | **Voice Entity Extraction (NLU -> Draft)** | Gemini Structured Output (via Backend Proxy), Sarvam NLU | `12000ms` / `1` | Contract + Deterministic Mock | `NOT CONNECTED` |

---

## 3. Detailed Interface Specifications (`INT-01` through `INT-14`)

### 3.1 `INT-01`: SMS / OTP Gateway Contract (`ISmsGatewayAdapter`)
- **Purpose**: Deliver India DLT-compliant 6-digit OTPs and security alerts (phone number change warnings) in English, Hindi, and Marathi.
- **Configuration Keys**: `SMS_PROVIDER_DRIVER`, `SMS_API_KEY`, `SMS_DLT_ENTITY_ID`, `SMS_DLT_OTP_TEMPLATE_ID`.
- **Interface Specification**:
```typescript
export interface SmsDispatchRequest {
  tenantId: string;
  recipientPhoneE164: string; // ^\+91[6-9][0-9]{9}$
  templateCode: 'AUTH_OTP' | 'PHONE_CHANGED_ALERT' | 'COOLDOWN_LOCKOUT_ALERT';
  locale: 'en' | 'hi' | 'mr';
  variables: Record<string, string>;
  idempotencyKey: string;
}
export interface SmsDispatchResult {
  messageId: string;
  providerStatus: 'QUEUED' | 'SENT' | 'FAILED';
  dispatchedAtIso: string;
  liveConnected: false;
}
export interface ISmsGatewayAdapter {
  sendTransactionalSms(req: SmsDispatchRequest): Promise<SmsDispatchResult>;
}
```

### 3.2 `INT-02`: Transactional Email Contract (`IEmailGatewayAdapter`)
- **Purpose**: Deliver enterprise invoice receipts, DPDP data export links, and Standalone tenant onboarding summaries.
- **Configuration Keys**: `EMAIL_PROVIDER_DRIVER`, `EMAIL_FROM_ADDRESS`, `EMAIL_SMTP_OR_API_SECRET`.
- **Interface Specification**:
```typescript
export interface EmailDispatchRequest {
  tenantId: string;
  toAddress: string;
  subject: string;
  templateId: 'DPDP_EXPORT_READY' | 'STANDALONE_LICENSE_SUMMARY' | 'SECURITY_AUDIT_ALERT';
  locale: 'en' | 'hi' | 'mr';
  templateVars: Record<string, string>;
  idempotencyKey: string;
}
export interface EmailDispatchResult {
  messageId: string;
  accepted: boolean;
  dispatchedAtIso: string;
  liveConnected: false;
}
export interface IEmailGatewayAdapter {
  sendEmail(req: EmailDispatchRequest): Promise<EmailDispatchResult>;
}
```

### 3.3 `INT-03`: Push Notification Contract (`IPushNotificationAdapter`)
- **Purpose**: Push low-latency offline sync conflict notifications, weather warnings, and sensor alerts to farmer mobile devices.
- **Configuration Keys**: `PUSH_PROVIDER_DRIVER`, `FCM_PROJECT_ID`, `FCM_SERVICE_ACCOUNT_JSON`.
- **Interface Specification**:
```typescript
export interface PushNotificationRequest {
  tenantId: string;
  userId: string;
  deviceToken: string;
  title: string;
  body: string;
  locale: 'en' | 'hi' | 'mr';
  dataPayload: Record<string, string>;
}
export interface PushNotificationResult {
  notificationId: string;
  deliveredToGateway: boolean;
  liveConnected: false;
}
export interface IPushNotificationAdapter {
  sendPush(req: PushNotificationRequest): Promise<PushNotificationResult>;
}
```

### 3.4 `INT-04`: Payment Gateway Contract (`IPaymentGatewayAdapter`)
- **Purpose**: Create SaaS subscription checkout orders, B2B marketplace escrow intents (Phase 1C), and verify HMAC webhook signatures.
- **Configuration Keys**: `PAYMENT_PROVIDER_DRIVER`, `PAYMENT_KEY_ID`, `PAYMENT_KEY_SECRET`, `PAYMENT_WEBHOOK_SECRET`.
- **Interface Specification**:
```typescript
export interface PaymentOrderRequest {
  tenantId: string;
  amountPaise: number; // Integer INR paise (e.g., 49900 = ₹499.00)
  currency: 'INR';
  purpose: 'SAAS_SUBSCRIPTION' | 'STANDALONE_LICENSE' | 'B2B_PRODUCE_LOT_ESCROW';
  referenceEntityId: string;
  idempotencyKey: string;
}
export interface PaymentOrderResult {
  providerOrderId: string;
  amountPaise: number;
  currency: 'INR';
  status: 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED';
  liveConnected: false;
}
export interface IPaymentGatewayAdapter {
  createOrder(req: PaymentOrderRequest): Promise<PaymentOrderResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): Promise<boolean>;
}
```

### 3.5 `INT-05`: Government Land Record Verification Contract (`ILandRecordRegistryAdapter`)
- **Purpose**: Verify Indian State land survey/gat metadata (e.g., Maharashtra 7/12 Utara / AgriStack parcel lookup) when available, with graceful manual fallback when state portals are offline.
- **Configuration Keys**: `LAND_REGISTRY_DRIVER`, `LAND_REGISTRY_ENDPOINT`, `LAND_REGISTRY_API_KEY`.
- **Interface Specification**:
```typescript
export interface LandRecordLookupRequest {
  tenantId: string;
  stateCode: string; // e.g., 'MH'
  districtName: string;
  talukaName: string;
  villageName: string;
  surveyGatNumber: string;
}
export interface LandRecordLookupResult {
  lookupId: string;
  registryAvailable: boolean;
  verifiedAreaHectares: number | null;
  recordedHolderNames: string[];
  verificationMode: 'MOCK_DETERMINISTIC' | 'MANUAL_FALLBACK_REQUIRED';
  liveConnected: false;
}
export interface ILandRecordRegistryAdapter {
  lookupParcelRecord(req: LandRecordLookupRequest): Promise<LandRecordLookupResult>;
}
```

### 3.6 `INT-06`: Organic Certification Body Contract (`IOrganicCertificationAdapter`)
- **Purpose**: Validate input compliance against NPOP / PGS-India permitted organic input lists and prepare dossier submission packages (Phase 1C).
- **Configuration Keys**: `ORGANIC_CERT_DRIVER`, `ORGANIC_CERT_BODY_CODE`.
- **Interface Specification**:
```typescript
export interface OrganicInputCheckRequest {
  tenantId: string;
  standardCode: 'NPOP_INDIA' | 'PGS_INDIA';
  inputProductName: string;
}
export interface OrganicInputCheckResult {
  standardCode: 'NPOP_INDIA' | 'PGS_INDIA';
  complianceStatus: 'PERMITTED_ORGANIC' | 'RESTRICTED_REQUIRES_REVIEW' | 'PROHIBITED_SYNTHETIC';
  reasonCode: string;
  liveConnected: false;
}
export interface IOrganicCertificationAdapter {
  evaluateInputCompliance(req: OrganicInputCheckRequest): Promise<OrganicInputCheckResult>;
}
```

### 3.7 `INT-07`: IoT Sensor Telemetry Ingestion Contract (`ISensorTelemetryAdapter`)
- **Purpose**: Normalize soil moisture, NPK, EC, pH, and ambient temperature/humidity readings from farm IoT gateways (Phase 1D implementation; Phase 0 contract + entitlement check).
- **Configuration Keys**: `IOT_BROKER_DRIVER`, `IOT_MQTT_ENDPOINT`.
- **Interface Specification**:
```typescript
export interface SensorTelemetryPayload {
  tenantId: string;
  farmId: string;
  plotId: string;
  sensorDeviceId: string;
  capturedAtIso: string;
  metrics: {
    soilMoisturePct?: number;
    soilTempCelsius?: number;
    soilPh?: number;
    ambientTempCelsius?: number;
    relativeHumidityPct?: number;
  };
}
export interface SensorIngestionAck {
  ingestionId: string;
  accepted: boolean;
  thresholdAlertTriggered: boolean;
  liveConnected: false;
}
export interface ISensorTelemetryAdapter {
  ingestReading(payload: SensorTelemetryPayload): Promise<SensorIngestionAck>;
}
```

### 3.8 `INT-08`: CCTV Stream & Snapshot Proxy Contract (`ICctvStreamAdapter`)
- **Purpose**: Issue short-lived signed HLS/WebRTC playback tokens and capture timestamped snapshot evidence from farm CCTV streams (Phase 1D implementation; Phase 0 contract).
- **Configuration Keys**: `CCTV_RELAY_DRIVER`, `CCTV_SIGNING_SECRET`.
- **Interface Specification**:
```typescript
export interface CctvStreamSessionRequest {
  tenantId: string;
  farmId: string;
  cameraStreamId: string;
  requestedByUserId: string;
  ttlSeconds: number;
}
export interface CctvStreamSessionResult {
  sessionId: string;
  signedPlaybackUrl: string;
  expiresAtIso: string;
  liveConnected: false;
}
export interface ICctvStreamAdapter {
  createPlaybackSession(req: CctvStreamSessionRequest): Promise<CctvStreamSessionResult>;
}
```

### 3.9 `INT-09`: Map Tile & Reverse Geocoding Contract (`IMapGeocodingAdapter`)
- **Purpose**: Resolve GPS coordinates (`lat`, `lng`) to Indian State, District, Taluka, and Village names and provide satellite tile layer metadata for plot boundary drawing.
- **Configuration Keys**: `MAP_PROVIDER_DRIVER`, `MAP_PROVIDER_API_KEY`.
- **Interface Specification**:
```typescript
export interface ReverseGeocodeRequest {
  tenantId: string;
  latitude: number;
  longitude: number;
  locale: 'en' | 'hi' | 'mr';
}
export interface ReverseGeocodeResult {
  stateCode: string;
  districtName: string;
  talukaName: string;
  villageName: string;
  utmZoneEpsg: 'EPSG:32643' | 'EPSG:32644' | 'EPSG:32645' | 'EPSG:32646';
  liveConnected: false;
}
export interface IMapGeocodingAdapter {
  reverseGeocode(req: ReverseGeocodeRequest): Promise<ReverseGeocodeResult>;
}
```

### 3.10 `INT-10`: Hyperlocal Weather & Forecast Contract (`IWeatherServiceAdapter`)
- **Purpose**: Fetch current weather conditions and 7-day rainfall/wind forecasts for spray/harvest advisories and activity log enrichment.
- **Configuration Keys**: `WEATHER_PROVIDER_DRIVER`, `WEATHER_API_KEY`.
- **Interface Specification**:
```typescript
export interface WeatherLookupRequest {
  tenantId: string;
  latitude: number;
  longitude: number;
}
export interface WeatherSnapshotResult {
  observedAtIso: string;
  tempCelsius: number;
  humidityPct: number;
  windSpeedKmh: number;
  rainProbabilityPct: number;
  advisoryCode: 'SAFE_FOR_FIELD_OPS' | 'HIGH_WIND_SPRAY_WARNING' | 'HEAVY_RAIN_ALERT';
  liveConnected: false;
}
export interface IWeatherServiceAdapter {
  getCurrentWeather(req: WeatherLookupRequest): Promise<WeatherSnapshotResult>;
}
```

### 3.11 `INT-11`: Object Storage Contract (`IObjectStorageAdapter`)
- **Purpose**: Generate tenant-isolated pre-signed upload/download URLs storing photo, video, voice audio, and KYC documents (`tenants/{tenant_id}/...` in `SAAS_SHARED`, or dedicated bucket in `STANDALONE_DEDICATED`) with mandatory SHA-256 checksum binding.
- **Configuration Keys**: `OBJECT_STORAGE_DRIVER`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_REGION`.
- **Interface Specification**:
```typescript
export interface PresignedUploadRequest {
  tenantId: string;
  deploymentTier: 'SAAS_SHARED' | 'STANDALONE_DEDICATED';
  category: 'EVIDENCE_PHOTO' | 'EVIDENCE_VIDEO' | 'VOICE_AUDIO' | 'KYC_DOCUMENT';
  fileName: string;
  contentType: string;
  contentSha256: string;
  fileSizeBytes: number;
}
export interface PresignedUploadResult {
  objectKey: string; // Guaranteed to start with tenants/<tenantId>/ in SAAS_SHARED
  bucketName: string;
  presignedPutUrl: string;
  expiresAtIso: string;
  liveConnected: false;
}
export interface IObjectStorageAdapter {
  createPresignedUploadUrl(req: PresignedUploadRequest): Promise<PresignedUploadResult>;
}
```

### 3.12 `INT-12`: Speech-to-Text Contract (`ISpeechToTextAdapter` — `en`/`hi`/`mr`)
- **Purpose**: Transcribe farmer voice recordings in English (`en-IN`), Hindi (`hi-IN`), and Marathi (`mr-IN`) into raw text transcripts with word/segment confidence scores.
- **Configuration Keys**: `STT_PROVIDER_DRIVER`, `STT_API_KEY`.
- **Interface Specification**:
```typescript
export interface SttTranscribeRequest {
  tenantId: string;
  audioObjectKey: string;
  audioSha256: string;
  locale: 'en' | 'hi' | 'mr';
  durationMs: number;
}
export interface SttTranscribeResult {
  rawTranscript: string;
  detectedLocale: 'en' | 'hi' | 'mr';
  transcriptConfidence: number; // [0.00, 1.00]
  liveConnected: false;
}
export interface ISpeechToTextAdapter {
  transcribeAudio(req: SttTranscribeRequest): Promise<SttTranscribeResult>;
}
```

### 3.13 `INT-13`: Text-to-Speech Contract (`ITextToSpeechAdapter` — `en`/`hi`/`mr`)
- **Purpose**: Synthesize natural vernacular readback audio (`en`, `hi`, `mr`) so farmers with low literacy can listen to a spoken summary of their `VoiceDraft` before confirming it (`VOICE-019`).
- **Configuration Keys**: `TTS_PROVIDER_DRIVER`, `TTS_API_KEY`.
- **Interface Specification**:
```typescript
export interface TtsSynthesizeRequest {
  tenantId: string;
  text: string;
  locale: 'en' | 'hi' | 'mr';
}
export interface TtsSynthesizeResult {
  audioObjectKey: string;
  durationMs: number;
  locale: 'en' | 'hi' | 'mr';
  liveConnected: false;
}
export interface ITextToSpeechAdapter {
  synthesizeReadback(req: TtsSynthesizeRequest): Promise<TtsSynthesizeResult>;
}
```

### 3.14 `INT-14`: Voice Entity Extraction Contract (`IVoiceExtractionAdapter`)
- **Purpose**: Parse a sanitized `en`/`hi`/`mr` farmer transcript into a structured **`VoiceDraft`** candidate payload with per-field confidence scores (`[0.00, 1.00]`) and low-confidence flags (`< 0.60`), strictly prohibited from executing direct DB mutations (`VOICE-001`).
- **Configuration Keys**: `VOICE_EXTRACTOR_DRIVER` (server-side only; never exposed to client).
- **Interface Specification**:
```typescript
export interface ExtractedField<T> {
  value: T | null;
  confidence: number; // [0.00, 1.00]
  confidenceBand: 'HIGH' | 'MEDIUM' | 'LOW';
  requiresManualResolution: boolean; // true whenever confidence < 0.60 or value is null
}
export interface VoiceExtractionRequest {
  tenantId: string;
  locale: 'en' | 'hi' | 'mr';
  sanitizedTranscript: string;
  availablePlotAliases: Array<{ plotId: string; publicDisplayId: string; displayAlias: string }>;
  referenceTimestampIso: string;
}
export interface VoiceExtractionResult {
  targetEntityType: 'ACTIVITY_RECORD' | 'HARVEST_RECORD';
  fields: {
    plotId: ExtractedField<string>;
    activityOrHarvestType: ExtractedField<string>;
    inputOrCropName: ExtractedField<string>;
    quantity: ExtractedField<number>;
    unit: ExtractedField<'KG' | 'LITER' | 'GRAM' | 'HOURS'>;
    occurredAtDate: ExtractedField<string>;
  };
  overallConfidence: number;
  hasUnresolvedLowConfidence: boolean;
  promptInjectionDetected: boolean;
  liveConnected: false;
}
export interface IVoiceExtractionAdapter {
  extractStructuredDraft(req: VoiceExtractionRequest): Promise<VoiceExtractionResult>;
}
```
