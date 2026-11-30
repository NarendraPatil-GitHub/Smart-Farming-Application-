import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  IntegrationCallOptions,
  SendPushNotificationRequest,
  SendPushNotificationResponse,
  SendTransactionalEmailRequest,
  SendTransactionalEmailResponse,
  SendTransactionalSmsRequest,
  SendTransactionalSmsResponse,
} from '../../dto/integration-contracts.dto';
import {
  IEmailDeliveryPort,
  ISmsNotificationPort,
} from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * WU-P0-30 Category 2: SMS & Push Notification Delivery Mock Adapter (`SMS_NOTIFICATION` / `INT-01` & `INT-03`)
 */
@Injectable()
export class MockSmsNotificationAdapter
  extends BaseDeterministicMockAdapter
  implements ISmsNotificationPort
{
  private readonly smsLedger = new Map<string, SendTransactionalSmsResponse>();
  private readonly pushLedger = new Map<string, SendPushNotificationResponse>();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'SMS_NOTIFICATION',
      'INT-03',
      'MockSmsNotificationAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async sendTransactionalSms(
    request: SendTransactionalSmsRequest,
    options?: IntegrationCallOptions
  ): Promise<SendTransactionalSmsResponse> {
    const maskedRecipient = BaseDeterministicMockAdapter.maskPhoneE164(
      request.recipientPhoneE164 ?? ''
    );

    return this.executeGovernedCall(
      'sendTransactionalSms',
      request.tenantId,
      options,
      {
        maskedRecipient,
        templateId: request.templateId,
        locale: request.locale,
      },
      (correlationId) => {
        this.assertE164Phone(request.recipientPhoneE164, correlationId);
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        const ledgerKey = `${request.tenantId}:${request.idempotencyKey}`;
        const existing = this.smsLedger.get(ledgerKey);
        if (existing) {
          return {
            ...existing,
            deduplicated: true,
            correlationId,
          };
        }

        const dispatchId = this.deterministicId(
          'sms_msg',
          `${request.tenantId}:${request.recipientPhoneE164}:${request.idempotencyKey}`
        );

        const response: SendTransactionalSmsResponse = {
          ...this.buildMockMeta(correlationId),
          dispatchId,
          deliveryStatus: 'SIMULATED_DELIVERED',
          maskedRecipient,
          deduplicated: false,
          simulatedCostInr: 0,
        };

        this.smsLedger.set(ledgerKey, response);
        return response;
      }
    );
  }

  public async sendPushNotification(
    request: SendPushNotificationRequest,
    options?: IntegrationCallOptions
  ): Promise<SendPushNotificationResponse> {
    const tokenShaPrefix = createHash('sha256')
      .update(request.deviceToken ?? '')
      .digest('hex')
      .slice(0, 12);

    return this.executeGovernedCall(
      'sendPushNotification',
      request.tenantId,
      options,
      {
        notificationId: request.notificationId,
        deviceTokenSha256Prefix: tokenShaPrefix,
        locale: request.locale,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.deviceToken,
          'deviceToken',
          correlationId
        );
        this.assertNonEmptyString(
          request.notificationId,
          'notificationId',
          correlationId
        );
        this.assertNonEmptyString(request.title, 'title', correlationId);

        const ledgerKey = `${request.tenantId}:${request.notificationId}`;
        const existing = this.pushLedger.get(ledgerKey);
        if (existing) {
          return {
            ...existing,
            deduplicated: true,
            correlationId,
          };
        }

        const isUnregistered = request.deviceToken.startsWith('UNREGISTERED_');
        const response: SendPushNotificationResponse = {
          ...this.buildMockMeta(correlationId),
          notificationId: request.notificationId,
          deliveryStatus: isUnregistered
            ? 'TOKEN_UNREGISTERED_PRUNED'
            : 'SIMULATED_DELIVERED',
          deviceTokenSha256Prefix: tokenShaPrefix,
          deduplicated: false,
        };

        this.pushLedger.set(ledgerKey, response);
        return response;
      }
    );
  }
}

/**
 * WU-P0-30 Category 3: Transactional Email Delivery Mock Adapter (`EMAIL_DELIVERY` / `INT-02`)
 */
@Injectable()
export class MockEmailDeliveryAdapter
  extends BaseDeterministicMockAdapter
  implements IEmailDeliveryPort
{
  private readonly emailLedger = new Map<
    string,
    SendTransactionalEmailResponse
  >();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'EMAIL_DELIVERY',
      'INT-02',
      'MockEmailDeliveryAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async sendTransactionalEmail(
    request: SendTransactionalEmailRequest,
    options?: IntegrationCallOptions
  ): Promise<SendTransactionalEmailResponse> {
    const maskedToAddress = BaseDeterministicMockAdapter.maskEmailAddress(
      request.toAddress ?? ''
    );

    return this.executeGovernedCall(
      'sendTransactionalEmail',
      request.tenantId,
      options,
      {
        maskedToAddress,
        templateKey: request.templateKey,
        locale: request.locale,
      },
      (correlationId) => {
        if (!request.toAddress || !EMAIL_REGEX.test(request.toAddress.trim())) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            'Recipient email address is malformed or invalid.',
            400,
            false,
            correlationId
          );
        }
        this.assertNonEmptyString(request.subject, 'subject', correlationId);
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        const ledgerKey = `${request.tenantId}:${request.idempotencyKey}`;
        const existing = this.emailLedger.get(ledgerKey);
        if (existing) {
          return {
            ...existing,
            deduplicated: true,
            correlationId,
          };
        }

        const messageId = this.deterministicId(
          'email_msg',
          `${request.tenantId}:${request.toAddress}:${request.idempotencyKey}`
        );

        const response: SendTransactionalEmailResponse = {
          ...this.buildMockMeta(correlationId),
          messageId,
          deliveryStatus: 'SIMULATED_ACCEPTED',
          maskedToAddress,
          deduplicated: false,
        };

        this.emailLedger.set(ledgerKey, response);
        return response;
      }
    );
  }
}
