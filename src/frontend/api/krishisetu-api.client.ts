import { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import {
  AddFarmStaffMemberRequestDto,
  AuthenticatedFarmerSessionResponseDto,
  AuthorizedFarmSummaryDto,
  AuthorizedWorkspaceSummaryDto,
  BootstrapFarmerWorkspaceRequestDto,
  CreateAdditionalWorkspaceRequestDto,
  CreateFarmRequestDto,
  CreateLandParcelRequestDto,
  CreatePlotRequestDto,
  DomainRole,
  FarmerWorkspaceBootstrapResponseDto,
  FarmResponseDto,
  FarmStaffMemberResponseDto,
  LandParcelResponseDto,
  PaginatedListResponse,
  PlotResponseDto,
  RequestLoginOtpDto,
  RequestLoginOtpResponseDto,
  UpdateFarmRequestDto,
  UpdateFarmStaffAssignmentRequestDto,
  UpdateLandParcelRequestDto,
  UpdatePlotRequestDto,
  VerifyLoginOtpDto,
  VoiceTranscribeRequestDto,
  VoiceTranscribeResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  ActivityPhotoAttachmentInputDto,
  ActivityPhotoResponseDto,
  CreateCropCycleRequestDto,
  CreateFarmActivityRequestDto,
  CropCycleLifecycleStatus,
  CropCycleResponseDto,
  FarmActivityFilterQueryDto,
  FarmActivityResponseDto,
  UpdateCropCycleRequestDto,
  UpdateFarmActivityRequestDto,
} from '../../backend/core-domain/dto/crop-activity.dto';
import {
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestFilterQueryDto,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotFilterQueryDto,
  ProduceLotResponseDto,
  UpdateHarvestRequestDto,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from '../../backend/core-domain/dto/harvest-produce.dto';

export interface ActiveFarmerSession {
  readonly sessionId?: string;
  readonly sessionToken?: string;
  readonly expiresAtIso?: string;
  readonly tenantId: string;
  readonly tenantCode: string;
  readonly workspaceName: string;
  readonly userId: string;
  readonly publicDisplayId: string;
  readonly displayName: string;
  readonly phoneE164: string;
  readonly primaryRole: DomainRole;
  readonly locale: SupportedFarmerLocale;
  readonly canManageFarms?: boolean;
  readonly canManageParcels?: boolean;
  readonly canManagePlots?: boolean;
  readonly canViewFinancials?: boolean;
  readonly availableWorkspaces?: readonly AuthorizedWorkspaceSummaryDto[];
  readonly authorizedFarms?: readonly AuthorizedFarmSummaryDto[];
  readonly activeFarmId?: string | null;
  readonly requiresFarmSelection?: boolean;
}

export function mapAuthSessionDtoToActiveSession(
  dto: AuthenticatedFarmerSessionResponseDto,
  fallbackLocale?: SupportedFarmerLocale
): ActiveFarmerSession {
  return {
    sessionId: dto.sessionId,
    sessionToken: dto.sessionToken,
    expiresAtIso: dto.expiresAtIso,
    tenantId: dto.activeWorkspace.tenantId,
    tenantCode: dto.activeWorkspace.tenantCode,
    workspaceName: dto.activeWorkspace.workspaceName,
    userId: dto.farmer.userId,
    publicDisplayId: dto.farmer.publicDisplayId,
    displayName: dto.farmer.displayName,
    phoneE164: dto.farmer.phoneE164 ?? '',
    primaryRole: dto.activeWorkspace.primaryRole,
    locale: dto.farmer.preferredLocale ?? fallbackLocale ?? 'en',
    canManageFarms: dto.activeWorkspace.canManageFarms,
    canManageParcels: dto.activeWorkspace.canManageParcels,
    canManagePlots: dto.activeWorkspace.canManagePlots,
    canViewFinancials: dto.activeWorkspace.canViewFinancials,
    availableWorkspaces: dto.availableWorkspaces,
    authorizedFarms: dto.authorizedFarms ?? [],
    activeFarmId: dto.activeFarmId ?? null,
    requiresFarmSelection: dto.requiresFarmSelection ?? false,
  };
}

export interface PendingOfflineActivityItem {
  readonly clientActivityId: string;
  readonly tenantId: string;
  readonly payload: CreateFarmActivityRequestDto;
  readonly queuedAtIso: string;
}

export interface PendingOfflineHarvestItem {
  readonly clientHarvestId: string;
  readonly tenantId: string;
  readonly payload: CreateHarvestRequestDto;
  readonly queuedAtIso: string;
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
const OFFLINE_ACTIVITY_QUEUE_KEY = 'krishisetu_pending_activities_v1';
const OFFLINE_HARVEST_QUEUE_KEY = 'krishisetu_pending_harvests_v1';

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

export function loadPendingOfflineActivities(
  tenantId: string
): readonly PendingOfflineActivityItem[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineActivityItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineActivity(
  tenantId: string,
  payload: CreateFarmActivityRequestDto
): PendingOfflineActivityItem {
  const clientActivityId =
    payload.clientActivityId?.trim() ||
    `offline-act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const item: PendingOfflineActivityItem = {
    clientActivityId,
    tenantId,
    payload: {
      ...payload,
      clientActivityId,
    },
    queuedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
      const existing: PendingOfflineActivityItem[] = raw ? JSON.parse(raw) : [];
      const deduplicated = existing.filter(
        (e) =>
          !(
            e.tenantId === tenantId &&
            e.clientActivityId === item.clientActivityId
          )
      );
      deduplicated.push(item);
      window.localStorage.setItem(
        OFFLINE_ACTIVITY_QUEUE_KEY,
        JSON.stringify(deduplicated)
      );
    } catch {
      // Ignore quota issues
    }
  }

  return item;
}

export function removePendingOfflineActivity(
  tenantId: string,
  clientActivityId: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACTIVITY_QUEUE_KEY);
    if (!raw) return;
    const existing: PendingOfflineActivityItem[] = JSON.parse(raw);
    const remaining = existing.filter(
      (e) =>
        !(e.tenantId === tenantId && e.clientActivityId === clientActivityId)
    );
    window.localStorage.setItem(
      OFFLINE_ACTIVITY_QUEUE_KEY,
      JSON.stringify(remaining)
    );
  } catch {
    // Ignore storage issues
  }
}

export function loadPendingOfflineHarvests(
  tenantId: string
): readonly PendingOfflineHarvestItem[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingOfflineHarvestItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item.tenantId === tenantId);
  } catch {
    return [];
  }
}

export function enqueuePendingOfflineHarvest(
  tenantId: string,
  payload: CreateHarvestRequestDto
): PendingOfflineHarvestItem {
  const clientHarvestId =
    payload.clientHarvestId?.trim() ||
    `offline-hrv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const item: PendingOfflineHarvestItem = {
    clientHarvestId,
    tenantId,
    payload: {
      ...payload,
      clientHarvestId,
    },
    queuedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
      const existing: PendingOfflineHarvestItem[] = raw ? JSON.parse(raw) : [];
      const deduplicated = existing.filter(
        (e) =>
          !(
            e.tenantId === tenantId &&
            e.clientHarvestId === item.clientHarvestId
          )
      );
      deduplicated.push(item);
      window.localStorage.setItem(
        OFFLINE_HARVEST_QUEUE_KEY,
        JSON.stringify(deduplicated)
      );
    } catch {
      // Ignore quota issues
    }
  }

  return item;
}

export function removePendingOfflineHarvest(
  tenantId: string,
  clientHarvestId: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_HARVEST_QUEUE_KEY);
    if (!raw) return;
    const existing: PendingOfflineHarvestItem[] = JSON.parse(raw);
    const remaining = existing.filter(
      (e) =>
        !(e.tenantId === tenantId && e.clientHarvestId === clientHarvestId)
    );
    window.localStorage.setItem(
      OFFLINE_HARVEST_QUEUE_KEY,
      JSON.stringify(remaining)
    );
  } catch {
    // Ignore storage issues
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
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-tenant-id': session.tenantId,
      'x-user-id': session.userId,
      'x-locale': session.locale,
    };
    if (session.sessionToken) {
      headers['Authorization'] = `Bearer ${session.sessionToken}`;
    }
    return headers;
  }

  // ==========================================================================
  // GC-01.1: OTP AUTHENTICATION, SESSION & LOGOUT
  // ==========================================================================
  public async requestLoginOtp(
    dto: RequestLoginOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<RequestLoginOtpResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': locale,
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<RequestLoginOtpResponseDto>(res);
  }

  public async verifyLoginOtp(
    dto: VerifyLoginOtpDto,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/otp/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-locale': locale,
      },
      body: JSON.stringify(dto),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async getAuthenticatedSession(
    sessionOrToken: ActiveFarmerSession | string,
    locale: SupportedFarmerLocale = 'en'
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const token =
      typeof sessionOrToken === 'string'
        ? sessionOrToken
        : (sessionOrToken.sessionToken ?? '');
    const effectiveLocale =
      typeof sessionOrToken === 'string'
        ? locale
        : (sessionOrToken.locale ?? locale);
    const res = await fetch(`${this.baseUrl}/api/v1/auth/session`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-locale': effectiveLocale,
      },
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async logoutSession(session: ActiveFarmerSession): Promise<{
    loggedOut: true;
    revokedSessionId: string;
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      loggedOut: true;
      revokedSessionId: string;
    }>(res);
  }

  // ==========================================================================
  // GC-01.3: AUTHORIZED WORKSPACE LISTING & SWITCHING
  // ==========================================================================
  public async listAuthorizedWorkspaces(
    session: ActiveFarmerSession
  ): Promise<{
    activeTenantId: string;
    workspaces: readonly AuthorizedWorkspaceSummaryDto[];
  }> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/workspaces`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<{
      activeTenantId: string;
      workspaces: readonly AuthorizedWorkspaceSummaryDto[];
    }>(res);
  }

  public async switchWorkspace(
    session: ActiveFarmerSession,
    targetTenantId: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/workspaces/switch`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ targetTenantId }),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async createAdditionalWorkspace(
    session: ActiveFarmerSession,
    dto: CreateAdditionalWorkspaceRequestDto
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/auth/workspaces/create-additional`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  public async listAuthorizedFarms(
    session: ActiveFarmerSession,
    activeFarmId?: string | null
  ): Promise<{
    activeTenantId: string;
    activeFarmId: string | null;
    requiresFarmSelection: boolean;
    authorizedFarms: readonly AuthorizedFarmSummaryDto[];
  }> {
    const query = activeFarmId
      ? `?activeFarmId=${encodeURIComponent(activeFarmId)}`
      : '';
    const res = await fetch(
      `${this.baseUrl}/api/v1/auth/authorized-farms${query}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      activeTenantId: string;
      activeFarmId: string | null;
      requiresFarmSelection: boolean;
      authorizedFarms: readonly AuthorizedFarmSummaryDto[];
    }>(res);
  }

  public async selectActiveFarm(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<AuthenticatedFarmerSessionResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/select-farm`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify({ farmId }),
    });
    return parseApiResponse<AuthenticatedFarmerSessionResponseDto>(res);
  }

  // ==========================================================================
  // GC-01.5: FARMER VOICE INPUT TRANSCRIPTION
  // ==========================================================================
  public async transcribeVoiceDraft(
    session: ActiveFarmerSession,
    dto: VoiceTranscribeRequestDto
  ): Promise<VoiceTranscribeResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/voice/transcribe`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<VoiceTranscribeResponseDto>(res);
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
   * Validates an authenticated Bearer session token against the backend when present,
   * or ensures legacy/test bootstrap workspace exists when no token is attached.
   */
  public async ensureSessionReady(
    session: ActiveFarmerSession
  ): Promise<ActiveFarmerSession> {
    if (session.sessionToken) {
      const verified = await this.getAuthenticatedSession(
        session.sessionToken,
        session.locale
      );
      return mapAuthSessionDtoToActiveSession(verified, session.locale);
    }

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

  // ==========================================================================
  // WU-P0-33: CROP CYCLE & FARM ACTIVITY API CLIENT METHODS
  // ==========================================================================
  public async listCropCycles(
    session: ActiveFarmerSession,
    filters?: {
      farmId?: string;
      plotId?: string;
      status?: CropCycleLifecycleStatus;
    }
  ): Promise<PaginatedListResponse<CropCycleResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.status) params.set('status', filters.status);

    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaginatedListResponse<CropCycleResponseDto>>(res);
  }

  public async getCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async createCropCycle(
    session: ActiveFarmerSession,
    dto: CreateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/crop-cycles`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async updateCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    dto: UpdateCropCycleRequestDto
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async completeCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    actualHarvestDate?: string,
    notes?: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}/complete`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ actualHarvestDate, notes }),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async cancelCropCycle(
    session: ActiveFarmerSession,
    cropCycleId: string,
    notes?: string
  ): Promise<CropCycleResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/crop-cycles/${cropCycleId}/cancel`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify({ notes }),
      }
    );
    return parseApiResponse<CropCycleResponseDto>(res);
  }

  public async listActivities(
    session: ActiveFarmerSession,
    filters?: FarmActivityFilterQueryDto
  ): Promise<PaginatedListResponse<FarmActivityResponseDto>> {
    const params = new URLSearchParams({
      page: String(filters?.page ?? 1),
      pageSize: String(filters?.pageSize ?? 250),
    });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.activityScope)
      params.set('activityScope', filters.activityScope);
    if (filters?.activityType) params.set('activityType', filters.activityType);
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);

    const res = await fetch(
      `${this.baseUrl}/api/v1/activities?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaginatedListResponse<FarmActivityResponseDto>>(res);
  }

  public async recordActivity(
    session: ActiveFarmerSession,
    dto: CreateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/activities`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmActivityResponseDto>(res);
  }

  public async updateActivity(
    session: ActiveFarmerSession,
    activityId: string,
    dto: UpdateFarmActivityRequestDto
  ): Promise<FarmActivityResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmActivityResponseDto>(res);
  }

  // ==========================================================================
  // GC-02.2: MULTI-USER FARM STAFFING & ACCESS MANAGEMENT
  // ==========================================================================
  public async listFarmStaff(
    session: ActiveFarmerSession,
    farmId: string
  ): Promise<readonly FarmStaffMemberResponseDto[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}/staff`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    const data = await parseApiResponse<
      | readonly FarmStaffMemberResponseDto[]
      | {
          farmId: string;
          items: readonly FarmStaffMemberResponseDto[];
        }
    >(res);
    return 'items' in data ? data.items : data;
  }

  public async addFarmStaff(
    session: ActiveFarmerSession,
    farmId: string,
    dto: AddFarmStaffMemberRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/farms/${farmId}/staff`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<FarmStaffMemberResponseDto>(res);
  }

  public async updateFarmStaff(
    session: ActiveFarmerSession,
    farmId: string,
    assignmentId: string,
    dto: UpdateFarmStaffAssignmentRequestDto
  ): Promise<FarmStaffMemberResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/farms/${farmId}/staff/${assignmentId}`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<FarmStaffMemberResponseDto>(res);
  }

  // ==========================================================================
  // GC-02.3: ACTIVITY PHOTO UPLOAD RETRY & AUTHENTICATED CONTENT RETRIEVAL
  // ==========================================================================
  public async uploadActivityPhoto(
    session: ActiveFarmerSession,
    activityId: string,
    dto: ActivityPhotoAttachmentInputDto
  ): Promise<ActivityPhotoResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/photos`,
      {
        method: 'POST',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ActivityPhotoResponseDto>(res);
  }

  public async getActivityPhotoContent(
    session: ActiveFarmerSession,
    activityId: string,
    photoId: string
  ): Promise<{
    photoId: string;
    farmActivityId: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256Checksum: string;
    sha256Verified: boolean;
    base64Content: string;
    dataUrl: string;
  }> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/activities/${activityId}/photos/${photoId}/content?format=json`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<{
      photoId: string;
      farmActivityId: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      sha256Checksum: string;
      sha256Verified: boolean;
      base64Content: string;
      dataUrl: string;
    }>(res);
  }

  // ==========================================================================
  // WU-P0-34: HARVEST & PRODUCE LOT MANAGEMENT API CLIENT METHODS
  // ==========================================================================
  public async listHarvests(
    session: ActiveFarmerSession,
    filters?: HarvestFilterQueryDto
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.fromDate) params.set('fromDate', filters.fromDate);
    if (filters?.toDate) params.set('toDate', filters.toDate);

    const res = await fetch(
      `${this.baseUrl}/api/v1/harvests?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaginatedListResponse<HarvestRecordResponseDto>>(
      res
    );
  }

  public async getHarvest(
    session: ActiveFarmerSession,
    harvestId: string
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests/${harvestId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async createHarvest(
    session: ActiveFarmerSession,
    dto: CreateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async updateHarvest(
    session: ActiveFarmerSession,
    harvestId: string,
    dto: UpdateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/harvests/${harvestId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<HarvestRecordResponseDto>(res);
  }

  public async listProduceLots(
    session: ActiveFarmerSession,
    filters?: ProduceLotFilterQueryDto
  ): Promise<PaginatedListResponse<ProduceLotResponseDto>> {
    const params = new URLSearchParams({ page: '1', pageSize: '100' });
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    if (filters?.harvestId) params.set('harvestId', filters.harvestId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.storageType) params.set('storageType', filters.storageType);
    if (filters?.qualityGrade) params.set('qualityGrade', filters.qualityGrade);

    const res = await fetch(
      `${this.baseUrl}/api/v1/produce-lots?${params.toString()}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<PaginatedListResponse<ProduceLotResponseDto>>(res);
  }

  public async getProduceLot(
    session: ActiveFarmerSession,
    lotId: string
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots/${lotId}`, {
      method: 'GET',
      headers: this.buildHeaders(session),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async createProduceLot(
    session: ActiveFarmerSession,
    dto: CreateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots`, {
      method: 'POST',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async updateProduceLot(
    session: ActiveFarmerSession,
    lotId: string,
    dto: UpdateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(`${this.baseUrl}/api/v1/produce-lots/${lotId}`, {
      method: 'PATCH',
      headers: this.buildHeaders(session),
      body: JSON.stringify(dto),
    });
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async updateProduceLotStorage(
    session: ActiveFarmerSession,
    lotId: string,
    dto: UpdateProduceLotStorageRequestDto
  ): Promise<ProduceLotResponseDto> {
    const res = await fetch(
      `${this.baseUrl}/api/v1/produce-lots/${lotId}/storage`,
      {
        method: 'PATCH',
        headers: this.buildHeaders(session),
        body: JSON.stringify(dto),
      }
    );
    return parseApiResponse<ProduceLotResponseDto>(res);
  }

  public async getProduceInventoryOverview(
    session: ActiveFarmerSession,
    filters?: { farmId?: string; plotId?: string; cropCycleId?: string }
  ): Promise<ProduceInventoryOverviewDto> {
    const params = new URLSearchParams();
    if (filters?.farmId) params.set('farmId', filters.farmId);
    if (filters?.plotId) params.set('plotId', filters.plotId);
    if (filters?.cropCycleId) params.set('cropCycleId', filters.cropCycleId);
    const queryStr = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(
      `${this.baseUrl}/api/v1/produce-inventory/overview${queryStr}`,
      {
        method: 'GET',
        headers: this.buildHeaders(session),
      }
    );
    return parseApiResponse<ProduceInventoryOverviewDto>(res);
  }
}

export const defaultKrishiSetuApi = new KrishiSetuApiClient();

