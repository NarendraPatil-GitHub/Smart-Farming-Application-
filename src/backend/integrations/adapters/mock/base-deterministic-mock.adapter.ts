import { createHash } from 'node:crypto';
import {
  BaseMockResponseMeta,
  IntegrationCallOptions,
  IntegrationTelemetryLogEntry,
} from '../../dto/integration-contracts.dto';
import {
  CanonicalAdapterPortId,
  IntegrationAdapterError,
  IntegrationCategoryId,
  IntegrationErrorCode,
} from '../../errors/integration-adapter.error';
import {
  BaseIntegrationPort,
  CircuitBreakerState,
  IntegrationPortDescriptor,
} from '../../ports/integration-ports';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const E164_INDIA_PHONE_REGEX = /^\+91[6-9]\d{9}$/;

/**
 * WU-P0-30 Base Deterministic Mock Adapter (`DOC-INT-001` Universal 20-Dimension Governance)
 * Enforces:
 * - Tenant UUID scoping & validation
 * - Cancellation (`AbortSignal`)
 * - Circuit breaker state machine (`CLOSED -> OPEN -> HALF_OPEN`)
 * - Deterministic fault injection (`TIMEOUT`, `RATE_LIMIT_429`, `VENDOR_503`, `MALFORMED_OUTPUT`)
 * - Structured telemetry log buffering with mandatory PII redaction
 */
export abstract class BaseDeterministicMockAdapter implements BaseIntegrationPort {
  protected readonly descriptor: IntegrationPortDescriptor;
  private circuitState: CircuitBreakerState = 'CLOSED';
  private consecutiveRetryableFailures = 0;
  private circuitOpenedAtEpochMs = 0;
  private readonly failureThreshold: number;
  private readonly openDurationMs: number;
  private readonly telemetryLogs: IntegrationTelemetryLogEntry[] = [];

  protected constructor(
    category: IntegrationCategoryId,
    portId: CanonicalAdapterPortId,
    adapterName: string,
    failureThreshold = 3,
    openDurationMs = 30000
  ) {
    this.descriptor = {
      category,
      portId,
      adapterName,
      providerMode: 'DETERMINISTIC_MOCK',
      isMock: true,
      liveConnected: false,
    };
    this.failureThreshold = failureThreshold;
    this.openDurationMs = openDurationMs;
  }

  public getDescriptor(): IntegrationPortDescriptor {
    return this.descriptor;
  }

  public getCircuitState(): CircuitBreakerState {
    if (
      this.circuitState === 'OPEN' &&
      Date.now() - this.circuitOpenedAtEpochMs >= this.openDurationMs
    ) {
      this.circuitState = 'HALF_OPEN';
    }
    return this.circuitState;
  }

  public resetCircuitBreaker(): void {
    this.circuitState = 'CLOSED';
    this.consecutiveRetryableFailures = 0;
    this.circuitOpenedAtEpochMs = 0;
  }

  public getTelemetryLogs(): ReadonlyArray<IntegrationTelemetryLogEntry> {
    return this.telemetryLogs;
  }

  public clearTelemetryLogs(): void {
    this.telemetryLogs.length = 0;
  }

  protected buildMockMeta(correlationId: string): BaseMockResponseMeta {
    return {
      isMock: true,
      providerMode: 'DETERMINISTIC_MOCK',
      liveConnected: false,
      correlationId,
    };
  }

  protected deterministicId(prefix: string, seedInput: string): string {
    const digest = createHash('sha256')
      .update(`${this.descriptor.portId}:${prefix}:${seedInput}`)
      .digest('hex');
    return `${prefix}_${digest.slice(0, 24)}`;
  }

  protected assertTenantId(tenantId: string, correlationId: string): void {
    if (!tenantId || !UUID_REGEX.test(tenantId.trim())) {
      throw this.createError(
        'ERR_ADAPTER_UNAUTHORIZED_TENANT',
        `Valid tenantId UUID is mandatory for ${this.descriptor.adapterName} calls.`,
        403,
        false,
        correlationId
      );
    }
  }

  protected assertNonEmptyString(
    value: string | undefined | null,
    fieldName: string,
    correlationId: string
  ): void {
    if (!value || typeof value !== 'string' || value.trim().length === 0) {
      throw this.createError(
        'ERR_ADAPTER_INVALID_INPUT',
        `Field "${fieldName}" must be a non-empty string.`,
        400,
        false,
        correlationId
      );
    }
  }

  protected assertE164Phone(phone: string, correlationId: string): void {
    if (!phone || !E164_INDIA_PHONE_REGEX.test(phone.trim())) {
      throw this.createError(
        'ERR_ADAPTER_INVALID_INPUT',
        'Phone number must be a valid Indian E.164 mobile number (+91[6-9]XXXXXXXXX).',
        400,
        false,
        correlationId
      );
    }
  }

  public static maskPhoneE164(phoneE164: string): string {
    const trimmed = phoneE164.trim();
    if (trimmed.length < 7) {
      return '***REDACTED_PHONE***';
    }
    return `${trimmed.slice(0, 3)}******${trimmed.slice(-4)}`;
  }

  public static maskEmailAddress(email: string): string {
    const trimmed = email.trim();
    const atIndex = trimmed.indexOf('@');
    if (atIndex <= 0) {
      return '***REDACTED_EMAIL***';
    }
    const firstChar = trimmed[0];
    const domain = trimmed.slice(atIndex + 1);
    return `${firstChar}***@${domain}`;
  }

  protected createError(
    errorCode: IntegrationErrorCode,
    message: string,
    httpStatusEquivalent: number,
    isRetryable: boolean,
    correlationId: string,
    vendorStatusCode?: string
  ): IntegrationAdapterError {
    return new IntegrationAdapterError({
      category: this.descriptor.category,
      portId: this.descriptor.portId,
      errorCode,
      message,
      httpStatusEquivalent,
      isRetryable,
      correlationId,
      vendorStatusCode,
    });
  }

  protected async executeGovernedCall<T>(
    operation: string,
    tenantId: string,
    options: IntegrationCallOptions | undefined,
    redactedContext: Record<string, string | number | boolean | null>,
    handler: (correlationId: string) => Promise<T> | T
  ): Promise<T> {
    const startTime = Date.now();
    const correlationId =
      options?.correlationId?.trim() ||
      this.deterministicId('corr', `${tenantId}:${operation}:${startTime}`);

    this.telemetryLogs.push({
      event: 'ADAPTER_CALL_START',
      category: this.descriptor.category,
      portId: this.descriptor.portId,
      adapterName: this.descriptor.adapterName,
      operation,
      tenantId: tenantId || 'UNSPECIFIED',
      correlationId,
      providerMode: 'DETERMINISTIC_MOCK',
      liveConnected: false,
      durationMs: 0,
      status: 'SUCCESS',
      normalizedErrorCode: null,
      redactedContext,
      timestampIso: new Date(startTime).toISOString(),
    });

    try {
      if (options?.signal?.aborted) {
        throw this.createError(
          'ERR_ADAPTER_TIMEOUT',
          `Operation "${operation}" aborted via AbortSignal prior to dispatch.`,
          408,
          true,
          correlationId
        );
      }

      const activeCircuit = this.getCircuitState();
      if (activeCircuit === 'OPEN') {
        throw this.createError(
          'ERR_ADAPTER_CIRCUIT_OPEN',
          `Circuit breaker is OPEN for adapter "${this.descriptor.adapterName}" (${this.descriptor.portId}). Failing fast.`,
          503,
          true,
          correlationId
        );
      }

      this.assertTenantId(tenantId, correlationId);

      if (options?.simulateFault) {
        this.applyFaultSimulation(options.simulateFault, correlationId);
      }

      const result = await handler(correlationId);

      // Reset consecutive failures on successful execution
      this.consecutiveRetryableFailures = 0;
      if (this.circuitState === 'HALF_OPEN') {
        this.circuitState = 'CLOSED';
      }

      const durationMs = Date.now() - startTime;
      this.telemetryLogs.push({
        event: 'ADAPTER_CALL_END',
        category: this.descriptor.category,
        portId: this.descriptor.portId,
        adapterName: this.descriptor.adapterName,
        operation,
        tenantId,
        correlationId,
        providerMode: 'DETERMINISTIC_MOCK',
        liveConnected: false,
        durationMs,
        status: 'SUCCESS',
        normalizedErrorCode: null,
        redactedContext,
        timestampIso: new Date().toISOString(),
      });

      return result;
    } catch (err) {
      const normalized =
        err instanceof IntegrationAdapterError
          ? err
          : this.createError(
              'ERR_ADAPTER_VENDOR_UNAVAILABLE',
              err instanceof Error ? err.message : 'Unexpected adapter error',
              503,
              true,
              correlationId
            );

      if (
        normalized.isRetryable &&
        normalized.errorCode !== 'ERR_ADAPTER_CIRCUIT_OPEN'
      ) {
        this.consecutiveRetryableFailures += 1;
        if (this.consecutiveRetryableFailures >= this.failureThreshold) {
          this.circuitState = 'OPEN';
          this.circuitOpenedAtEpochMs = Date.now();
        }
      }

      const durationMs = Date.now() - startTime;
      this.telemetryLogs.push({
        event: 'ADAPTER_CALL_END',
        category: this.descriptor.category,
        portId: this.descriptor.portId,
        adapterName: this.descriptor.adapterName,
        operation,
        tenantId: tenantId || 'UNSPECIFIED',
        correlationId,
        providerMode: 'DETERMINISTIC_MOCK',
        liveConnected: false,
        durationMs,
        status: 'ERROR',
        normalizedErrorCode: normalized.errorCode,
        redactedContext,
        timestampIso: new Date().toISOString(),
      });

      throw normalized;
    }
  }

  private applyFaultSimulation(
    fault: NonNullable<IntegrationCallOptions['simulateFault']>,
    correlationId: string
  ): never {
    switch (fault) {
      case 'TIMEOUT':
        throw this.createError(
          'ERR_ADAPTER_TIMEOUT',
          'Simulated deterministic adapter timeout (ETIMEDOUT).',
          408,
          true,
          correlationId,
          'ETIMEDOUT'
        );
      case 'RATE_LIMIT_429':
        throw this.createError(
          'ERR_ADAPTER_RATE_LIMITED',
          'Simulated vendor rate limit exceeded (HTTP 429).',
          429,
          true,
          correlationId,
          '429'
        );
      case 'VENDOR_503':
        throw this.createError(
          'ERR_ADAPTER_VENDOR_UNAVAILABLE',
          'Simulated upstream vendor outage (HTTP 503).',
          503,
          true,
          correlationId,
          '503'
        );
      case 'MALFORMED_OUTPUT':
        throw this.createError(
          'ERR_ADAPTER_MALFORMED_PROVIDER_RESPONSE',
          'Simulated malformed provider response failed output schema validation.',
          502,
          false,
          correlationId,
          'MALFORMED_JSON'
        );
    }
  }
}
