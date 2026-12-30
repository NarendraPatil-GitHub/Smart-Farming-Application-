import { HttpStatus } from '@nestjs/common';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from './farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeFarmerLocale(
  localeHeader?: string
): SupportedFarmerLocale {
  const rawLocale = (localeHeader ?? 'en').trim().toLowerCase();
  return rawLocale === 'hi' || rawLocale === 'mr' ? rawLocale : 'en';
}

/**
 * Centralized actor authentication extractor for all KrishiSetu API controllers.
 *
 * Security invariants:
 * - Always verifies `Authorization: Bearer <token>` against `public.auth_sessions`
 *   when an Authorization header is present.
 * - Header-only `x-tenant-id` + `x-user-id` fallback is strictly limited to
 *   `NODE_ENV === 'test'` for automated integration suites and is NEVER permitted
 *   in development or production environments.
 */
export async function extractAuthenticatedActorContext(
  domainService: Pick<CoreDomainService, 'verifySessionBearerToken'>,
  headers: {
    readonly tenantIdHeader?: string;
    readonly userIdHeader?: string;
    readonly localeHeader?: string;
    readonly authorizationHeader?: string;
  }
): Promise<RequestActorContext> {
  const {
    tenantIdHeader,
    userIdHeader,
    localeHeader,
    authorizationHeader,
  } = headers;

  if (authorizationHeader && authorizationHeader.trim().length > 0) {
    return domainService.verifySessionBearerToken(
      authorizationHeader,
      localeHeader
    );
  }

  if (
    process.env.NODE_ENV === 'test' &&
    tenantIdHeader &&
    userIdHeader &&
    UUID_REGEX.test(tenantIdHeader.trim()) &&
    UUID_REGEX.test(userIdHeader.trim())
  ) {
    return {
      tenantId: tenantIdHeader.trim(),
      userId: userIdHeader.trim(),
      locale: normalizeFarmerLocale(localeHeader),
    };
  }

  throwFarmerDomainError({
    status: HttpStatus.UNAUTHORIZED,
    errorCode: 'ERR_AUTH_CONTEXT_MISSING',
    title: 'Sign-In Required',
    farmerFriendlyDetail:
      'Please sign in to your KrishiSetu account to continue.',
  });
}
