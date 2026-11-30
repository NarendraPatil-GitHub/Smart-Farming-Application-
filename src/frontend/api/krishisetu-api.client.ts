import { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import {
  BootstrapFarmerWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  DomainRole,
  FarmerWorkspaceBootstrapResponseDto,
  FarmResponseDto,
  LandParcelResponseDto,
  PaginatedListResponse,
  PlotResponseDto,
  UpdateFarmRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
} from '../../backend/core-domain/dto/core-domain.dto';

export interface ActiveFarmerSession {
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly primaryRole: DomainRole;
  readonly locale: SupportedFarmerLocale;
}

export class FarmerApiClientError extends Error {
  public readonly status: number;
  public readonly errorCode: string;
  public readonly title: string;
  public readonly farmerFriendlyMessage: string;

  constructor(params: {
    status: number;
    errorCode: string;
    title: string;
    farmerFriendlyMessage: string;
  }) {
    super(params.farmerFriendlyMessage);
    this.name = 'FarmerApiClientError';
    this.status = params.status;
    this.errorCode = params.errorCode;
    this.title = params.title;
    this.farmerFriendlyMessage = params.farmerFriendlyMessage;
  }
}

const SESSION_STORAGE_KEY = 'krishisetu_farmer_session_v1';

export function loadSavedFarmerSession(): ActiveFarmerSession | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveFarmerSession;
    if (parsed && parsed.tenantId && parsed.userId && parsed.displayName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveFarmerSession(session: ActiveFarmerSession | null): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota issues
  }
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = {};
    }
  }

  if (!res.ok) {
    const farmerFriendlyMessage =
      (typeof body.farmerFriendlyDetail === 'string' &&
        body.farmerFriendlyDetail) ||
      (typeof body.detail === 'string' && body.detail) ||
      'Unable to complete this action right now. Please check the information entered and try again.';

    const title =
      (typeof body.title === 'string' && body.title) || 'Please Check Details';
    const errorCode =
      (typeof body.errorCode === 'string' && body.errorCode) ||
      'ERR_API_REQUEST';

    throw new FarmerApiClientError({
      status: res.status,
      errorCode,
      title,
      farmerFriendlyMessage,
    });
  }

  return body as unknown as T;
}

export class KrishiSetuApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  private buildHeaders(session: ActiveFarmerSession): HeadersInit {
    return {
      'Content-Type': 'application/json',
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
    };
  }

  public async bootstrapWorkspace(
    dto: BootstrapFarmerWorkspaceRequestDto
  ): Promise<FarmerWorkspaceBootstrapResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/workspaces/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmerWorkspaceBootstrapResponseDto>(res);
  }

  /**
   * Ensures the saved farmer session exists in the active backend database
   * (especially helpful when PGLite in-memory restarts during dev sessions).
   */
  public async ensureSessionReady(
    session: ActiveFarmerSession
  ): Promise<ActiveFarmerSession> {
    await this.bootstrapWorkspace({
      tenantId: session.tenantId,
      userId: session.userId,
      farmerName: session.displayName,
      phoneE164: session.phoneE164,
      primaryRole: session.primaryRole,
      preferredLocale: session.locale,
      villageOrFarmGroupName: session.workspaceName,
    });
    return session;
  }

  public async listFarms(
    session: ActiveFarmerSession
  ): Promise<PaginatedListResponse<FarmResponseDto>> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms?page=1&pageSize=50`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<PaginatedListResponse<FarmResponseDto>>(res);
  }

  public async getFarm(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async createFarm(
    session: ActiveFarmerSession,
    dto: CreateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async updateFarm(
    session: ActiveFarmerSession,
    farmId: string,
    dto: UpdateFarmRequestDto
  ): Promise<FarmResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmResponseDto>(res);
  }

  public async listParcels(
    session: ActiveFarmerSession,
    farmId?: string
  ): Promise<PaginatedListResponse<LandParcelResponseDto>> {
    const query = farmId
      ? `?farmId=${encodeURIComponent(farmId)}&page=1&pageSize=50`
      : '?page=1&pageSize=50';
    const res = await fetch(`${this.baseUrl}/api/v1/parcels${query}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<PaginatedListResponse<LandParcelResponseDto>>(res);
  }

  public async getParcel(
    session: ActiveFarmerSession,
    parcelId: string
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels/${parcelId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async createParcel(
    session: ActiveFarmerSession,
    dto: CreateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async updateParcel(
    session: ActiveFarmerSession,
    parcelId: string,
    dto: UpdateLandParcelRequestDto
  ): Promise<LandParcelResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/parcels/${parcelId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<LandParcelResponseDto>(res);
  }

  public async checkParcelWorkflowEligibility(
    session: ActiveFarmerSession,
    parcelId: string,
    workflow:
      | 'MARKETPLACE_LISTING'
      | 'ORGANIC_CERTIFICATION'
      | 'STANDALONE_ESTATE_ACTIVATION'
  ): Promise<{ eligible: true; parcelId: string; lifecycleStatus: 'VERIFIED' }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/parcels/${parcelId}/check-eligibility`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ workflow }),
      }
    );
    return parseApiResponse<{
      eligible: true;
      parcelId: string;
      lifecycleStatus: 'VERIFIED';
    }>(res);
  }

  public async listPlots(
    session: ActiveFarmerSession,
    filters?: { farmId?: string; parcelId?: string }
  ): Promise<PaginatedListResponse<PlotResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '50' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.parcelId) params.set('parcelId', filters.parcelId);
    const res = await fetch(
      `${this.baseUrl}/api/v1/plots?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaginatedListResponse<PlotResponseDto>>(res);
  }

  public async createPlot(
    session: ActiveFarmerSession,
    dto: CreatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/plots`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<PlotResponseDto>(res);
  }

  public async updatePlot(
    session: ActiveFarmerSession,
    plotId: string,
    dto: UpdatePlotRequestDto
  ): Promise<PlotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/plots/${plotId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<PlotResponseDto>(res);
  }
}

export const defaultKrishiSetuApi = new KrishiSetuApiClient();
