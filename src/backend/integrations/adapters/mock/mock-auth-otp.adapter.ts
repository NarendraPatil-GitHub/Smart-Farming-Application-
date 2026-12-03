import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  IntegrationCallOptions,
  IssueOtpChallengeRequest,
  IssueOtpChallengeResponse,
  VerifyOtpChallengeRequest,
  VerifyOtpChallengeResponse,
} from '../../dto/integration-contracts.dto';
import { IAuthOtpPort } from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';
import { MockSmsNotificationAdapter } from './mock-messaging.adapters';

interface StoredOtpChallengeState {
  readonly challengeId: string;
  readonly tenantId: string;
  readonly phoneE164: string;
  readonly otpHmacHex: string;
  readonly deterministicOtpPlainForTestOnly: string;
  readonly clientDeviceFingerprint: string;
  readonly createdAtEpochMs: number;
  readonly expiresAtEpochMs: number;
  attemptsUsed: number;
  verified: boolean;
  lockedUntilEpochMs: number | null;
}

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const MAX_VERIFY_ATTEMPTS = 3;
const LOCKOUT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes per WU-P0-09
const HOURLY_ISSUE_LIMIT_PER_PHONE = 5;
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * WU-P0-30 Category 1: Authentication and OTP Deterministic Mock Adapter (`AUTH_OTP` / `INT-01`)
 * - Deterministic 6-digit OTP calculation based on `(tenantId, phoneE164, idempotencyKey)`
 * - Controlled OTP delivery modes:
 *   * `MOCK`: AI Studio development/demo mode — exposes `demoOtpCode` with label `"Development Demo OTP — Not an SMS"`
 *   * `SMS` : Production SMS delivery mode — dispatches via `ISmsNotificationPort`, never exposes OTP in responses or logs, and fails accurately if the SMS provider is not configured or delivery fails
 * - OTP expiry (5m), attempt limits (3 max -> 15m lockout), and hourly rate-limit (5/hr/phone)
 * - Generic anti-enumeration responses (`OTP_DISPATCH_ACCEPTED_IF_ELIGIBLE`)
 * - Zero real SMS charges
 */
@Injectable()
export class MockAuthOtpAdapter
  extends BaseDeterministicMockAdapter
  implements IAuthOtpPort
{
  private readonly challengesById = new Map<string, StoredOtpChallengeState>();
  private readonly challengesByIdempotency = new Map<
    string,
    IssueOtpChallengeResponse
  >();
  private readonly issueTimestampsByPhone = new Map<string, number[]>();
  private readonly hmacSecret = 'krishisetu_mock_otp_challenge_hmac_key_v1';

  constructor(
    @Inject(IntegrationsConfigService)
    private readonly integrationsConfig: IntegrationsConfigService,
    @Optional()
    @Inject(MockSmsNotificationAdapter)
    private readonly smsNotificationAdapter?: MockSmsNotificationAdapter
  ) {
    super(
      'AUTH_OTP',
      'INT-01',
      'MockAuthOtpAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  private computeDeterministicSixDigitOtp(
    tenantId: string,
    phoneE164: string,
    idempotencyKey: string
  ): string {
    const digest = createHmac('sha256', this.hmacSecret)
      .update(`${tenantId}:${phoneE164}:${idempotencyKey}`)
      .digest();
    const numeric = digest.readUInt32BE(0) % 900000;
    return String(100000 + numeric);
  }

  private computeOtpHmac(challengeId: string, otpCode: string): string {
    return createHmac('sha256', this.hmacSecret)
      .update(`${challengeId}:${otpCode}`)
      .digest('hex');
  }

  public async issueOtpChallenge(
    request: IssueOtpChallengeRequest,
    options?: IntegrationCallOptions
  ): Promise<IssueOtpChallengeResponse> {
    const maskedPhone = BaseDeterministicMockAdapter.maskPhoneE164(
      request.phoneE164 ?? ''
    );
    const otpDeliveryMode = this.integrationsConfig.config.otpDeliveryMode;

    return this.executeGovernedCall(
      'issueOtpChallenge',
      request.tenantId,
      options,
      {
        maskedPhone,
        purpose: request.purpose,
        otpDeliveryMode,
        otpCode: '******',
      },
      async (correlationId) => {
        this.assertE164Phone(request.phoneE164, correlationId);
        this.assertNonEmptyString(
          request.clientDeviceFingerprint,
          'clientDeviceFingerprint',
          correlationId
        );
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        const idempotencyScope = `${request.tenantId}:${request.idempotencyKey}`;
        const existing = this.challengesByIdempotency.get(idempotencyScope);
        if (existing) {
          return {
            ...existing,
            correlationId,
          };
        }

        if (otpDeliveryMode === 'SMS') {
          if (!this.integrationsConfig.config.smsProviderConfigured) {
            throw this.createError(
              'ERR_SMS_PROVIDER_NOT_CONFIGURED',
              'SMS gateway provider is not configured. Unable to send OTP via SMS right now. Please retry later or contact support.',
              503,
              true,
              correlationId
            );
          }

          if (this.integrationsConfig.config.smsSimulateDeliveryFailure) {
            throw this.createError(
              'ERR_SMS_DELIVERY_FAILED',
              'SMS gateway failed to deliver the verification code. Please check your mobile network and retry.',
              503,
              true,
              correlationId
            );
          }
        }

        const nowMs = request.nowEpochMs ?? Date.now();
        const phoneKey = `${request.tenantId}:${request.phoneE164}`;
        const history = (this.issueTimestampsByPhone.get(phoneKey) ?? []).filter(
          (ts) => nowMs - ts < ONE_HOUR_MS
        );

        if (history.length >= HOURLY_ISSUE_LIMIT_PER_PHONE) {
          throw this.createError(
            'ERR_OTP_COOLDOWN_ACTIVE',
            'Hourly OTP issuance rate limit exceeded for this destination (max 5 requests per hour).',
            429,
            false,
            correlationId
          );
        }

        const challengeId = this.deterministicId(
          'otp_chal',
          `${request.tenantId}:${request.phoneE164}:${request.idempotencyKey}`
        );
        const deterministicOtp = this.computeDeterministicSixDigitOtp(
          request.tenantId,
          request.phoneE164,
          request.idempotencyKey
        );

        let smsDispatchId: string | undefined;
        if (otpDeliveryMode === 'SMS') {
          if (this.smsNotificationAdapter) {
            const smsDispatch =
              await this.smsNotificationAdapter.sendTransactionalSms(
                {
                  tenantId: request.tenantId,
                  recipientPhoneE164: request.phoneE164,
                  templateId: 'DLT_KRISHI_OTP_01',
                  templateVariables: {
                    expiryMinutes: '5',
                  },
                  locale: 'en',
                  idempotencyKey: `sms_otp_${challengeId}`,
                },
                { correlationId }
              );
            smsDispatchId = smsDispatch.dispatchId;
          } else {
            smsDispatchId = this.deterministicId('sms_msg', challengeId);
          }
        }

        history.push(nowMs);
        this.issueTimestampsByPhone.set(phoneKey, history);

        const state: StoredOtpChallengeState = {
          challengeId,
          tenantId: request.tenantId,
          phoneE164: request.phoneE164,
          otpHmacHex: this.computeOtpHmac(challengeId, deterministicOtp),
          deterministicOtpPlainForTestOnly: deterministicOtp,
          clientDeviceFingerprint: request.clientDeviceFingerprint,
          createdAtEpochMs: nowMs,
          expiresAtEpochMs: nowMs + OTP_EXPIRY_MS,
          attemptsUsed: 0,
          verified: false,
          lockedUntilEpochMs: null,
        };

        this.challengesById.set(challengeId, state);

        const isMockMode =
          otpDeliveryMode === 'MOCK' &&
          this.integrationsConfig.config.exposeDeterministicTestOtp;

        const response: IssueOtpChallengeResponse = {
          ...this.buildMockMeta(correlationId),
          challengeId,
          otpDeliveryMode,
          deliveryStatus: isMockMode
            ? 'MOCK_DISPLAY_ONLY'
            : 'SMS_ACCEPTED_BY_PROVIDER',
          genericStatus: 'OTP_DISPATCH_ACCEPTED_IF_ELIGIBLE',
          genericMessage:
            'If this phone number is eligible, a verification code has been dispatched.',
          expiresInSeconds: OTP_EXPIRY_MS / 1000,
          resendCooldownSeconds: 30,
          ...(isMockMode
            ? {
                demoOtpLabel: 'Development Demo OTP — Not an SMS' as const,
                demoOtpCode: deterministicOtp,
                testOnlyDeterministicOtp: deterministicOtp,
              }
            : {
                ...(smsDispatchId ? { smsDispatchId } : {}),
              }),
        };

        this.challengesByIdempotency.set(idempotencyScope, response);
        return response;
      }
    );
  }

  public async verifyOtpChallenge(
    request: VerifyOtpChallengeRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyOtpChallengeResponse> {
    const maskedPhone = BaseDeterministicMockAdapter.maskPhoneE164(
      request.phoneE164 ?? ''
    );

    return this.executeGovernedCall(
      'verifyOtpChallenge',
      request.tenantId,
      options,
      {
        challengeId: request.challengeId,
        maskedPhone,
        otpCode: '******',
      },
      (correlationId) => {
        this.assertE164Phone(request.phoneE164, correlationId);
        this.assertNonEmptyString(
          request.challengeId,
          'challengeId',
          correlationId
        );
        this.assertNonEmptyString(request.otpCode, 'otpCode', correlationId);

        const challenge = this.challengesById.get(request.challengeId);
        if (
          !challenge ||
          challenge.tenantId !== request.tenantId ||
          challenge.phoneE164 !== request.phoneE164
        ) {
          throw this.createError(
            'ERR_OTP_EXPIRED_OR_INVALID',
            'The verification code or challenge is invalid or has expired.',
            401,
            false,
            correlationId
          );
        }

        const nowMs = request.nowEpochMs ?? Date.now();

        if (
          challenge.lockedUntilEpochMs !== null &&
          nowMs < challenge.lockedUntilEpochMs
        ) {
          throw this.createError(
            'ERR_OTP_MAX_ATTEMPTS_EXCEEDED',
            'Maximum verification attempts exceeded. Challenge is locked for 15 minutes.',
            429,
            false,
            correlationId
          );
        }

        if (nowMs > challenge.expiresAtEpochMs || challenge.verified) {
          throw this.createError(
            'ERR_OTP_EXPIRED_OR_INVALID',
            'The verification code or challenge is invalid or has expired.',
            401,
            false,
            correlationId
          );
        }

        if (
          challenge.clientDeviceFingerprint !== request.clientDeviceFingerprint
        ) {
          throw this.createError(
            'ERR_OTP_EXPIRED_OR_INVALID',
            'Challenge binding mismatch for client device fingerprint.',
            401,
            false,
            correlationId
          );
        }

        const candidateHmac = Buffer.from(
          this.computeOtpHmac(challenge.challengeId, request.otpCode.trim()),
          'utf8'
        );
        const expectedHmac = Buffer.from(challenge.otpHmacHex, 'utf8');

        const isMatch =
          candidateHmac.length === expectedHmac.length &&
          timingSafeEqual(candidateHmac, expectedHmac);

        if (!isMatch) {
          challenge.attemptsUsed += 1;
          const remaining = Math.max(
            0,
            MAX_VERIFY_ATTEMPTS - challenge.attemptsUsed
          );
          if (challenge.attemptsUsed >= MAX_VERIFY_ATTEMPTS) {
            challenge.lockedUntilEpochMs = nowMs + LOCKOUT_COOLDOWN_MS;
            throw this.createError(
              'ERR_OTP_MAX_ATTEMPTS_EXCEEDED',
              'Maximum verification attempts exceeded. Challenge is locked for 15 minutes.',
              429,
              false,
              correlationId
            );
          }

          return {
            ...this.buildMockMeta(correlationId),
            verified: false,
            challengeId: challenge.challengeId,
            remainingAttempts: remaining,
            lockedUntilEpochMs: challenge.lockedUntilEpochMs,
            sessionAssertionToken: null,
          };
        }

        challenge.verified = true;
        const assertionToken = this.deterministicId(
          'sess_assert',
          `${challenge.challengeId}:${nowMs}`
        );

        return {
          ...this.buildMockMeta(correlationId),
          verified: true,
          challengeId: challenge.challengeId,
          remainingAttempts: MAX_VERIFY_ATTEMPTS - challenge.attemptsUsed,
          lockedUntilEpochMs: null,
          sessionAssertionToken: assertionToken,
        };
      }
    );
  }
}
