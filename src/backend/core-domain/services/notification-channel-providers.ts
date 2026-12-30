import type {
  NotificationCategory,
  NotificationDeliveryStatus,
  NotificationPriority,
} from '../dto/notifications-reminders.dto';

/**
 * GC-19 External Channel Provider Abstraction Interfaces
 *
 * Security & Commercial Policy:
 * - External Email and SMS delivery are DISABLED by default.
 * - Zero paid messaging gateways or third-party subscriptions are activated.
 * - Any future adapter implementation MUST check explicit configuration AND
 *   recipient opt-in consent before dispatching any external message.
 */
export interface ExternalNotificationMessage {
  readonly tenantId: string;
  readonly recipientUserId: string;
  readonly notificationId: string;
  readonly category: NotificationCategory;
  readonly priority: NotificationPriority;
  readonly subject: string;
  readonly safeBody: string;
  readonly locale: 'en' | 'hi' | 'mr';
  readonly idempotencyKey: string;
}

export interface ExternalDeliveryResult {
  readonly providerName: string;
  readonly status: NotificationDeliveryStatus;
  readonly errorCode: string | null;
  readonly errorSummary: string | null;
}

export interface EmailNotificationProvider {
  readonly providerName: string;
  readonly isConfiguredAndEnabled: () => boolean;
  sendEmail(
    message: ExternalNotificationMessage,
    hasExplicitConsent: boolean
  ): Promise<ExternalDeliveryResult>;
}

export interface SmsNotificationProvider {
  readonly providerName: string;
  readonly isConfiguredAndEnabled: () => boolean;
  sendSms(
    message: ExternalNotificationMessage,
    hasExplicitConsent: boolean
  ): Promise<ExternalDeliveryResult>;
}

/**
 * Default safe no-op Email provider. External email delivery remains disabled
 * until an explicitly configured, consented adapter is provisioned.
 */
export class DisabledEmailNotificationProvider
  implements EmailNotificationProvider
{
  public readonly providerName = 'EMAIL_DISABLED_DEFAULT';

  public isConfiguredAndEnabled(): boolean {
    return false;
  }

  public async sendEmail(
    _message: ExternalNotificationMessage,
    hasExplicitConsent: boolean
  ): Promise<ExternalDeliveryResult> {
    if (!hasExplicitConsent) {
      return {
        providerName: this.providerName,
        status: 'SKIPPED_NO_CONSENT',
        errorCode: 'EMAIL_CONSENT_NOT_GRANTED',
        errorSummary: 'Recipient has not opted into email notifications.',
      };
    }
    return {
      providerName: this.providerName,
      status: 'SKIPPED_DISABLED',
      errorCode: 'EMAIL_PROVIDER_DISABLED',
      errorSummary:
        'External email delivery is disabled by default (no paid email gateway configured).',
    };
  }
}

/**
 * Default safe no-op SMS provider. External SMS delivery remains disabled
 * until an explicitly configured, consented adapter is provisioned.
 */
export class DisabledSmsNotificationProvider
  implements SmsNotificationProvider
{
  public readonly providerName = 'SMS_DISABLED_DEFAULT';

  public isConfiguredAndEnabled(): boolean {
    return false;
  }

  public async sendSms(
    _message: ExternalNotificationMessage,
    hasExplicitConsent: boolean
  ): Promise<ExternalDeliveryResult> {
    if (!hasExplicitConsent) {
      return {
        providerName: this.providerName,
        status: 'SKIPPED_NO_CONSENT',
        errorCode: 'SMS_CONSENT_NOT_GRANTED',
        errorSummary: 'Recipient has not opted into SMS notifications.',
      };
    }
    return {
      providerName: this.providerName,
      status: 'SKIPPED_DISABLED',
      errorCode: 'SMS_PROVIDER_DISABLED',
      errorSummary:
        'External SMS delivery is disabled by default (no paid SMS gateway configured).',
    };
  }
}

export interface SanitizedPwaPushPayload {
  readonly title: string;
  readonly body: string;
  readonly category: NotificationCategory;
  readonly priority: NotificationPriority;
  readonly tag: string;
  readonly url: string;
}

const SENSITIVE_PATTERNS: readonly RegExp[] = [
  /\b\d{9,18}\b/g, // bank account numbers / Aadhaar-like long numeric strings
  /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, // IFSC codes
  /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, // email addresses
  /\+91[\s-]?\d{10}\b/g, // Indian E.164 phone numbers
  /\b[6-9]\d{9}\b/g, // 10-digit Indian mobile numbers
  /\b[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}\b/g, // UPI VPAs
  /\bOTP[:\s-]*\d{4,8}\b/gi, // OTP codes
  /\b[A-Z]{5}\d{4}[A-Z]\b/gi, // Indian PAN numbers
  /\b(?:INR|Rs\.?|₹)\s*\d[\d,]*(?:\.\d{1,2})?\b/gi, // exact monetary amounts in push lockscreen previews
];

/**
 * Strips sensitive payment, personal contact, OTP, and exact monetary figures
 * before constructing any browser/PWA push notification payload.
 */
export function sanitizeTextForPushPayload(
  rawText: string,
  maxLength = 140
): string {
  let clean = String(rawText ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  for (const pattern of SENSITIVE_PATTERNS) {
    clean = clean.replace(pattern, '[protected]');
  }
  return clean.slice(0, maxLength);
}

export function buildSafePwaPushPayload(params: {
  readonly notificationId: string;
  readonly category: NotificationCategory;
  readonly priority: NotificationPriority;
  readonly title: string;
  readonly body: string;
  readonly actionUrl?: string | null;
}): SanitizedPwaPushPayload {
  const safeUrl =
    params.actionUrl &&
    params.actionUrl.startsWith('/') &&
    !params.actionUrl.startsWith('//')
      ? params.actionUrl
      : '/#notifications';

  // For payment/refund or account notices, show a non-sensitive lock-screen summary only
  const safeBody =
    params.category === 'PAYMENT_REFUND_STATUS'
      ? 'Open KrishiSetu to review your latest payment or refund status update.'
      : sanitizeTextForPushPayload(params.body, 140);

  return {
    title: sanitizeTextForPushPayload(params.title, 80),
    body: safeBody,
    category: params.category,
    priority: params.priority,
    tag: `krishisetu-${params.category.toLowerCase()}-${params.notificationId.slice(0, 8)}`,
    url: safeUrl,
  };
}
