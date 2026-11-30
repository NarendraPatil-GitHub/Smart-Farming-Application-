import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  CameraMetadataRecord,
  IntegrationCallOptions,
  RequestCctvPlaybackSessionRequest,
  RequestCctvPlaybackSessionResponse,
  SensorTelemetryIngestRequest,
  SensorTelemetryIngestResponse,
} from '../../dto/integration-contracts.dto';
import {
  ICctvVideoProviderPort,
  IIotSensorIngestionPort,
} from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

/**
 * WU-P0-30 Category 7: IoT / Sensor Ingestion Deterministic Mock Adapter (`IOT_SENSOR_INGESTION` / `INT-07`)
 * - Simulates soil moisture, temperature, ambient humidity, rainfall, and sensor status
 * - Validates physical bounds and rejects malformed or out-of-range telemetry (`422 ERR_IOT_PHYSICS_OUT_OF_RANGE`)
 * - Deduplicates readings by `(tenantId, sensorDeviceId, capturedAtIso)`
 */
@Injectable()
export class MockIotSensorIngestionAdapter
  extends BaseDeterministicMockAdapter
  implements IIotSensorIngestionPort
{
  private readonly telemetryLedger = new Map<
    string,
    SensorTelemetryIngestResponse
  >();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'IOT_SENSOR_INGESTION',
      'INT-07',
      'MockIotSensorIngestionAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async ingestTelemetry(
    request: SensorTelemetryIngestRequest,
    options?: IntegrationCallOptions
  ): Promise<SensorTelemetryIngestResponse> {
    return this.executeGovernedCall(
      'ingestTelemetry',
      request.tenantId,
      options,
      {
        farmId: request.farmId,
        sensorDeviceId: request.sensorDeviceId,
        capturedAtIso: request.capturedAtIso,
        sensorStatus: request.sensorStatus,
      },
      (correlationId) => {
        this.assertNonEmptyString(request.farmId, 'farmId', correlationId);
        this.assertNonEmptyString(
          request.sensorDeviceId,
          'sensorDeviceId',
          correlationId
        );
        this.assertNonEmptyString(
          request.capturedAtIso,
          'capturedAtIso',
          correlationId
        );

        if (request.sensorDeviceId.startsWith('REVOKED_')) {
          throw this.createError(
            'ERR_IOT_SENSOR_REVOKED',
            `Sensor device certificate "${request.sensorDeviceId}" has been revoked.`,
            401,
            false,
            correlationId
          );
        }

        const parsedTimestamp = Date.parse(request.capturedAtIso);
        if (Number.isNaN(parsedTimestamp)) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `capturedAtIso ("${request.capturedAtIso}") is not a valid ISO-8601 timestamp.`,
            400,
            false,
            correlationId
          );
        }

        // Physical plausibility bounds check (INT-07)
        if (
          !Number.isFinite(request.soilMoisturePct) ||
          request.soilMoisturePct < 0 ||
          request.soilMoisturePct > 100 ||
          !Number.isFinite(request.soilTemperatureCelsius) ||
          request.soilTemperatureCelsius < -15 ||
          request.soilTemperatureCelsius > 75 ||
          !Number.isFinite(request.ambientHumidityPct) ||
          request.ambientHumidityPct < 0 ||
          request.ambientHumidityPct > 100 ||
          !Number.isFinite(request.rainfallMm) ||
          request.rainfallMm < 0 ||
          request.rainfallMm > 1500 ||
          !Number.isFinite(request.batteryVoltageMv) ||
          request.batteryVoltageMv < 1800 ||
          request.batteryVoltageMv > 5500
        ) {
          throw this.createError(
            'ERR_IOT_PHYSICS_OUT_OF_RANGE',
            'Sensor telemetry reading violates physical plausibility bounds (soilMoisture 0..100%, temp -15..75C, humidity 0..100%, rainfall 0..1500mm, battery 1800..5500mV).',
            422,
            false,
            correlationId
          );
        }

        const dedupKey = `${request.tenantId}:${request.sensorDeviceId}:${request.capturedAtIso}`;
        const existing = this.telemetryLedger.get(dedupKey);
        if (existing) {
          return {
            ...existing,
            deduplicated: true,
            correlationId,
          };
        }

        let derivedSoilAdvisory: SensorTelemetryIngestResponse['derivedSoilAdvisory'] =
          'OPTIMAL_MOISTURE';
        if (request.soilMoisturePct < 22) {
          derivedSoilAdvisory = 'IRRIGATION_RECOMMENDED';
        } else if (request.soilMoisturePct > 85) {
          derivedSoilAdvisory = 'SATURATION_DRAINAGE_ALERT';
        }

        const ingestionId = this.deterministicId('iot_ing', dedupKey);
        const response: SensorTelemetryIngestResponse = {
          ...this.buildMockMeta(correlationId),
          ingestionId,
          sensorDeviceId: request.sensorDeviceId,
          capturedAtIso: request.capturedAtIso,
          deduplicated: false,
          physicsValidated: true,
          derivedSoilAdvisory,
        };

        this.telemetryLedger.set(dedupKey, response);
        return response;
      }
    );
  }
}

/**
 * WU-P0-30 Category 8: CCTV / Video Provider Deterministic Mock Adapter (`CCTV_VIDEO_PROVIDER` / `INT-08`)
 * - Provider-independent camera metadata and ephemeral playback session interface
 * - Explicit separation of camera metadata from raw video storage
 * - Enforces max TTL (300s) and `max_cctv_streams` entitlement guard
 * - Never logs signed playback token query parameters
 */
@Injectable()
export class MockCctvVideoProviderAdapter
  extends BaseDeterministicMockAdapter
  implements ICctvVideoProviderPort
{
  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'CCTV_VIDEO_PROVIDER',
      'INT-08',
      'MockCctvVideoProviderAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async getCameraMetadata(
    tenantId: string,
    farmId: string,
    cameraId: string,
    options?: IntegrationCallOptions
  ): Promise<CameraMetadataRecord> {
    return this.executeGovernedCall(
      'getCameraMetadata',
      tenantId,
      options,
      {
        farmId,
        cameraId,
      },
      (correlationId) => {
        this.assertNonEmptyString(farmId, 'farmId', correlationId);
        this.assertNonEmptyString(cameraId, 'cameraId', correlationId);

        const isOffline = cameraId.toUpperCase().includes('OFFLINE');
        return {
          tenantId,
          farmId,
          cameraId,
          label: `KrishiSetu Perimeter Camera (${cameraId})`,
          zoneName: 'Storage Shed & North Gate',
          status: isOffline ? 'OFFLINE' : 'ONLINE',
          supportsPtZ: true,
          videoStorageSeparated: true,
        };
      }
    );
  }

  public async requestPlaybackSession(
    request: RequestCctvPlaybackSessionRequest,
    options?: IntegrationCallOptions
  ): Promise<RequestCctvPlaybackSessionResponse> {
    return this.executeGovernedCall(
      'requestPlaybackSession',
      request.tenantId,
      options,
      {
        farmId: request.farmId,
        cameraId: request.cameraId,
        requestedTtlSeconds: request.requestedTtlSeconds,
        signedPlaybackTokenRedacted: true,
      },
      async (correlationId) => {
        if (
          request.requestedTtlSeconds <= 0 ||
          request.requestedTtlSeconds > 300
        ) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'CCTV ephemeral playback session TTL must be between 1 and 300 seconds (INT-08).',
            400,
            false,
            correlationId
          );
        }

        const maxAllowed = request.maxAllowedStreams ?? 2;
        const activeCount = request.activeTenantStreamsCount ?? 0;
        if (activeCount >= maxAllowed) {
          throw this.createError(
            'ERR_CCTV_STREAM_LIMIT_EXCEEDED',
            `Tenant active CCTV streams (${activeCount}) reached maximum entitlement limit (${maxAllowed}).`,
            403,
            false,
            correlationId
          );
        }

        const metadata = await this.getCameraMetadata(
          request.tenantId,
          request.farmId,
          request.cameraId,
          options
        );

        if (metadata.status === 'OFFLINE') {
          throw this.createError(
            'ERR_CCTV_CAMERA_OFFLINE',
            `Camera "${request.cameraId}" is currently OFFLINE.`,
            404,
            false,
            correlationId
          );
        }

        const sessionId = this.deterministicId(
          'cctv_sess',
          `${request.tenantId}:${request.farmId}:${request.cameraId}:${request.requestedTtlSeconds}`
        );

        const tokenDigestPrefix = createHmac(
          'sha256',
          'krishisetu_mock_cctv_relay_secret'
        )
          .update(sessionId)
          .digest('hex')
          .slice(0, 12);

        return {
          ...this.buildMockMeta(correlationId),
          sessionId,
          cameraMetadata: metadata,
          streamProtocol: 'SIMULATED_HLS_MANIFEST',
          simulatedManifestPath: `/mock-media-relay/${request.tenantId}/${request.cameraId}/${sessionId}/index.m3u8`,
          signedPlaybackTokenHashPrefix: tokenDigestPrefix,
          expiresInSeconds: request.requestedTtlSeconds,
          mediaStorageSeparationAssertion:
            'CAMERA_METADATA_ONLY_NO_RAW_VIDEO_IN_OLTP_DB',
        };
      }
    );
  }
}
