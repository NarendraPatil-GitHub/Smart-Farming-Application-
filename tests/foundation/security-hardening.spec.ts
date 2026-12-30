import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractAuthenticatedActorContext } from '../../src/backend/core-domain/common/actor-auth';
import {
  MetNorwayWeatherProvider,
  WeatherProviderError,
} from '../../src/backend/core-domain/services/weather-providers';

describe('Security & Reliability Hardening Regression Tests', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  it('rejects header-only x-tenant-id/x-user-id auth bypass outside NODE_ENV=test', async () => {
    const fakeDomainService = {
      verifySessionBearerToken: vi.fn(),
    };
    const validTenantId = '0195a3d8-1111-7000-8000-000000000001';
    const validUserId = '0195a3d8-2222-7000-8000-000000000002';

    process.env.NODE_ENV = 'production';
    await expect(
      extractAuthenticatedActorContext(fakeDomainService, {
        tenantIdHeader: validTenantId,
        userIdHeader: validUserId,
        localeHeader: 'en',
      })
    ).rejects.toMatchObject({
      status: 401,
    });

    process.env.NODE_ENV = 'development';
    await expect(
      extractAuthenticatedActorContext(fakeDomainService, {
        tenantIdHeader: validTenantId,
        userIdHeader: validUserId,
        localeHeader: 'en',
      })
    ).rejects.toMatchObject({
      status: 401,
    });

    process.env.NODE_ENV = 'test';
    const actor = await extractAuthenticatedActorContext(fakeDomainService, {
      tenantIdHeader: validTenantId,
      userIdHeader: validUserId,
      localeHeader: 'mr',
    });
    expect(actor).toEqual({
      tenantId: validTenantId,
      userId: validUserId,
      locale: 'mr',
    });
    expect(fakeDomainService.verifySessionBearerToken).not.toHaveBeenCalled();
  });

  it('handles HTTP 304 Not Modified cleanly and enforces redirect:error on weather fetch', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 304 }));

    const provider = new MetNorwayWeatherProvider();
    await expect(
      provider.fetchForecastBundle(
        { latitude: 19.9975, longitude: 73.7898, timezone: 'Asia/Kolkata' },
        { ifModifiedSince: 'Wed, 30 Dec 2026 02:00:00 GMT' }
      )
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof WeatherProviderError &&
        err.code === 'ERR_WEATHER_NOT_MODIFIED' &&
        err.httpStatus === 304
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    expect((init as RequestInit | undefined)?.redirect).toBe('error');
  });
});
