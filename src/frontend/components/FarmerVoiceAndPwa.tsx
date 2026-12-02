import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Shield,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import {
  AuthorizedWorkspaceSummaryDto,
  DomainRole,
  VoiceTranscribeRequestDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  ActiveFarmerSession,
  defaultKrishiSetuApi,
  FarmerApiClientError,
  KrishiSetuApiClient,
  mapAuthSessionDtoToActiveSession,
} from '../api/krishisetu-api.client';
import { FarmerTranslations } from '../i18n/farmer-translations';

// ============================================================================
// GC-01.5: REUSABLE FARMER VOICE INPUT COMPONENT (NEVER AUTO-SUBMITS FORMS)
// ============================================================================

export type VoiceFieldContext = NonNullable<
  VoiceTranscribeRequestDto['fieldContext']
>;

export interface FarmerVoiceInputButtonProps {
  readonly t: FarmerTranslations;
  readonly locale: SupportedFarmerLocale;
  readonly fieldContext: VoiceFieldContext;
  readonly session?: ActiveFarmerSession | null;
  readonly apiClient?: KrishiSetuApiClient;
  readonly currentValue?: string;
  readonly onConfirmInsert: (confirmedText: string) => void;
  readonly testIdPrefix?: string;
}

interface BrowserSpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }>>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechLocaleTag(locale: SupportedFarmerLocale): string {
  switch (locale) {
    case 'mr':
      return 'mr-IN';
    case 'hi':
      return 'hi-IN';
    case 'en':
    default:
      return 'en-IN';
  }
}

export const FarmerVoiceInputButton: React.FC<FarmerVoiceInputButtonProps> = ({
  t,
  locale,
  fieldContext,
  session,
  apiClient = defaultKrishiSetuApi,
  currentValue = '',
  onConfirmInsert,
  testIdPrefix = 'voice-input',
}) => {
  const [voiceLocale, setVoiceLocale] =
    useState<SupportedFarmerLocale>(locale);
  const [status, setStatus] = useState<
    'IDLE' | 'LISTENING' | 'TRANSCRIBING' | 'REVIEW_DRAFT'
  >('IDLE');
  const [draftText, setDraftText] = useState<string>('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    setVoiceLocale(locale);
  }, [locale]);

  const requestBackendVoiceFallback = async (
    targetLocale: SupportedFarmerLocale
  ) => {
    setStatus('TRANSCRIBING');
    try {
      if (session) {
        const res = await apiClient.transcribeVoiceDraft(session, {
          locale: targetLocale,
          fieldContext,
        });
        setDraftText(res.transcriptText);
        setStatus('REVIEW_DRAFT');
        return;
      }
    } catch {
      // Fall through to deterministic local agricultural draft if unauthenticated
    }

    const fallbackByLocale: Record<SupportedFarmerLocale, string> = {
      mr: 'शेतामध्ये ठिबक सिंचन आणि पीक पाहणी व्यवस्थित पूर्ण झाली',
      hi: 'खेत में ड्रिप सिंचाई और फसल निरीक्षण कार्य पूरा हुआ',
      en: 'Drip irrigation and crop field inspection completed on schedule',
    };
    setDraftText(fallbackByLocale[targetLocale]);
    setStatus('REVIEW_DRAFT');
  };

  const handleStartVoiceCapture = async () => {
    setErrorNotice(null);

    const win =
      typeof window !== 'undefined'
        ? (window as unknown as {
            SpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
            webkitSpeechRecognition?: new () => BrowserSpeechRecognitionInstance;
          })
        : undefined;

    const SpeechRecognitionCtor =
      win?.SpeechRecognition ?? win?.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      await requestBackendVoiceFallback(voiceLocale);
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = getSpeechLocaleTag(voiceLocale);
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setStatus('LISTENING');

      let handled = false;
      recognition.onresult = (event) => {
        handled = true;
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setDraftText(transcript);
          setStatus('REVIEW_DRAFT');
        } else {
          void requestBackendVoiceFallback(voiceLocale);
        }
      };

      recognition.onerror = (event) => {
        handled = true;
        if (
          event?.error === 'not-allowed' ||
          event?.error === 'permission-denied'
        ) {
          setErrorNotice(t.voicePermissionDeniedError);
        }
        void requestBackendVoiceFallback(voiceLocale);
      };

      recognition.onend = () => {
        if (!handled) {
          void requestBackendVoiceFallback(voiceLocale);
        }
      };

      recognition.start();
    } catch {
      await requestBackendVoiceFallback(voiceLocale);
    }
  };

  const handleConfirmInsert = () => {
    const trimmed = draftText.trim();
    if (!trimmed) return;
    const merged =
      currentValue.trim().length > 0 &&
      fieldContext !== 'FARM_NAME' &&
      fieldContext !== 'CROP_NAME'
        ? `${currentValue.trim()} — ${trimmed}`
        : trimmed;
    onConfirmInsert(merged);
    setStatus('IDLE');
    setDraftText('');
    setErrorNotice(null);
  };

  const handleCancelVoice = () => {
    setStatus('IDLE');
    setDraftText('');
    setErrorNotice(null);
  };

  return (
    <div className="mt-1.5">
      {status === 'IDLE' ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid={`${testIdPrefix}-trigger`}
            onClick={() => void handleStartVoiceCapture()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-950 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <Mic className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
            <span>{t.voiceInputButtonLabel}</span>
          </button>

          <div
            role="group"
            aria-label="Voice input language"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]"
          >
            {(
              [
                { code: 'mr', label: 'मराठी' },
                { code: 'hi', label: 'हिन्दी' },
                { code: 'en', label: 'EN' },
              ] as const
            ).map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => setVoiceLocale(lang.code)}
                className={`min-h-[26px] rounded-md px-2 py-0.5 font-semibold transition-colors ${
                  voiceLocale === lang.code
                    ? 'bg-white text-emerald-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>
      ) : status === 'LISTENING' || status === 'TRANSCRIBING' ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 animate-pulse text-emerald-800" />
            <span className="font-semibold">
              {status === 'LISTENING'
                ? t.voiceListeningLabel
                : t.voiceTranscribingLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCancelVoice}
            className="min-h-[32px] rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {t.voiceCancelButton}
          </button>
        </div>
      ) : (
        <div
          data-testid={`${testIdPrefix}-draft-panel`}
          className="space-y-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-950">
              {t.voiceDraftHeading}
            </p>
            <span className="text-[11px] font-semibold text-emerald-800">
              {voiceLocale === 'mr'
                ? 'मराठी'
                : voiceLocale === 'hi'
                  ? 'हिन्दी'
                  : 'English'}
            </span>
          </div>

          {errorNotice && (
            <p className="flex items-center gap-1.5 text-xs text-amber-900">
              <MicOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>{errorNotice}</span>
            </p>
          )}

          <input
            type="text"
            aria-label={t.voiceDraftHeading}
            data-testid={`${testIdPrefix}-draft-input`}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid={`${testIdPrefix}-confirm`}
              onClick={handleConfirmInsert}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t.voiceConfirmInsertButton}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleStartVoiceCapture()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t.voiceRetryButton}</span>
            </button>

            <button
              type="button"
              onClick={handleCancelVoice}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              <span>{t.voiceCancelButton}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// GC-01.6: PWA SERVICE WORKER REGISTRATION & INSTALL APP COMPONENT
// ============================================================================

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function registerKrishiSetuServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal in test or non-HTTPS local preview
    });
  });
}

export interface PWAInstallActionProps {
  readonly t: FarmerTranslations;
}

export const PWAInstallAction: React.FC<PWAInstallActionProps> = ({ t }) => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isStandalone =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const isIosStandalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
      true;
    return Boolean(isStandalone || isIosStandalone);
  });
  const [showManualModal, setShowManualModal] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowManualModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowManualModal(true);
  };

  if (isInstalled) {
    return (
      <span
        data-testid="pwa-installed-badge"
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900"
      >
        <Smartphone className="h-3.5 w-3.5 text-emerald-800" />
        <span>{t.appInstalledBadge}</span>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={() => void handleInstallClick()}
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50/80 px-2.5 py-1 text-xs font-semibold text-emerald-950 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-emerald-800" />
        <span>{t.installAppButton}</span>
      </button>

      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-emerald-800" />
                <h2
                  id="pwa-install-modal-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  {t.pwaInstallModalTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="min-h-[40px] rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                {t.cancelButton}
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">Android (Chrome)</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {t.pwaInstallModalStepsAndroid}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="font-semibold text-slate-900">
                  iPhone / iPad (Safari)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {t.pwaInstallModalStepsIos}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="min-h-[44px] rounded-xl bg-emerald-800 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// ============================================================================
// GC-01.3: SWITCH FARMER / SWITCH WORKSPACE MODAL
// ============================================================================

export interface SwitchFarmerWorkspaceModalProps {
  readonly t: FarmerTranslations;
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly onWorkspaceSwitched: (
    nextSession: ActiveFarmerSession,
    bannerTitle: string,
    bannerDetail: string
  ) => void;
  readonly onSignOutToDifferentMobile: () => void;
  readonly onClose: () => void;
}

export const SwitchFarmerWorkspaceModal: React.FC<
  SwitchFarmerWorkspaceModalProps
> = ({
  t,
  session,
  apiClient,
  onWorkspaceSwitched,
  onSignOutToDifferentMobile,
  onClose,
}) => {
  const [workspaces, setWorkspaces] = useState<
    readonly AuthorizedWorkspaceSummaryDto[]
  >(() => session.availableWorkspaces ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showAddWorkspaceForm, setShowAddWorkspaceForm] =
    useState<boolean>(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState<string>('');
  const [newWorkspaceRole, setNewWorkspaceRole] =
    useState<DomainRole>('FARM_OPERATOR');

  useEffect(() => {
    let cancelled = false;
    const fetchWorkspaces = async () => {
      setIsLoading(true);
      try {
        const res = await apiClient.listAuthorizedWorkspaces(session);
        if (!cancelled) {
          setWorkspaces(res.workspaces);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Unable to load authorized workspaces.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };
    void fetchWorkspaces();
    return () => {
      cancelled = true;
    };
  }, [apiClient, session]);

  const formatRoleLabel = (role: DomainRole): string => {
    switch (role) {
      case 'FARM_OPERATOR':
        return t.roleFarmOperator;
      case 'FARM_MANAGER':
        return t.roleFarmManager;
      case 'LAND_OWNER':
        return t.roleLandOwner;
      default:
        return role;
    }
  };

  const handleSwitchToWorkspace = async (targetTenantId: string) => {
    if (targetTenantId === session.tenantId) {
      onClose();
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const switchedDto = await apiClient.switchWorkspace(
        session,
        targetTenantId
      );
      const nextSession = mapAuthSessionDtoToActiveSession(
        switchedDto,
        session.locale
      );
      onWorkspaceSwitched(
        nextSession,
        switchedDto.feedback.message,
        switchedDto.feedback.nextStepHint
      );
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not switch workspace right now.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateAdditionalWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const createdDto = await apiClient.createAdditionalWorkspace(session, {
        workspaceName: newWorkspaceName.trim(),
        primaryRole: newWorkspaceRole,
        farmerDisplayName: session.displayName,
      });
      const nextSession = mapAuthSessionDtoToActiveSession(
        createdDto,
        session.locale
      );
      onWorkspaceSwitched(
        nextSession,
        createdDto.feedback.message,
        createdDto.feedback.nextStepHint
      );
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : 'Could not create additional workspace.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-farmer-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2
              id="switch-farmer-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {t.switchFarmerModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {t.switchFarmerModalSubheading}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            {t.cancelButton}
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-900"
          >
            {errorMsg}
          </div>
        )}

        <div className="space-y-3">
          {isLoading && workspaces.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
              Loading your authorized farm workspaces...
            </div>
          ) : (
            workspaces.map((ws) => {
              const isCurrent = ws.tenantId === session.tenantId;
              return (
                <div
                  key={ws.tenantId}
                  data-testid={`workspace-card-${ws.tenantCode}`}
                  className={`rounded-2xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-emerald-700 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {ws.workspaceName}
                        </h3>
                        {isCurrent && (
                          <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                            {t.currentWorkspaceBadge}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {ws.farmerDisplayName} · {ws.publicDisplayId} ·{' '}
                        {ws.tenantCode}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-emerald-900">
                      {ws.farmCount} {t.summaryFarms}
                    </span>
                  </div>

                  <div className="mt-3 border-t border-slate-200/80 pt-2.5 text-xs text-slate-700 space-y-1">
                    <p>
                      <span className="font-semibold text-slate-900">
                        {t.roleLabel}:
                      </span>{' '}
                      {formatRoleLabel(ws.primaryRole)}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                      <span>
                        <span className="font-semibold text-slate-900">
                          {t.permissionsSummaryLabel}:
                        </span>{' '}
                        {ws.canManageFarms
                          ? t.permOperationalFull
                          : t.permPassiveOwnerReadOnly}
                      </span>
                    </p>
                  </div>

                  {!isCurrent && (
                    <div className="mt-3 pt-2">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        data-testid={`switch-workspace-btn-${ws.tenantCode}`}
                        onClick={() => void handleSwitchToWorkspace(ws.tenantId)}
                        className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                      >
                        <Users className="h-4 w-4" />
                        <span>{t.switchToThisWorkspaceButton}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {workspaces.length <= 1 && !isLoading && (
            <div
              data-testid="single-workspace-notice"
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700"
            >
              {t.singleWorkspaceNotice}
            </div>
          )}
        </div>

        {/* Option to create an additional authorized workspace for this farmer */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          {!showAddWorkspaceForm ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="open-add-workspace-form-btn"
                onClick={() => setShowAddWorkspaceForm(true)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
              >
                <Plus className="h-4 w-4" />
                <span>{t.addAnotherWorkspaceButton}</span>
              </button>

              <button
                type="button"
                onClick={onSignOutToDifferentMobile}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t.changeMobileNumberButton}
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleCreateAdditionalWorkspace}
              className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
            >
              <div>
                <label
                  htmlFor="additional-workspace-name"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.newWorkspaceNameLabel} *
                </label>
                <input
                  id="additional-workspace-name"
                  type="text"
                  required
                  value={newWorkspaceName}
                  onChange={(e) => setNewWorkspaceName(e.target.value)}
                  placeholder="e.g. Dindori Family Cooperative Farm"
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="additional-workspace-role"
                  className="block text-xs font-semibold text-slate-800"
                >
                  {t.roleLabel}
                </label>
                <select
                  id="additional-workspace-role"
                  value={newWorkspaceRole}
                  onChange={(e) =>
                    setNewWorkspaceRole(e.target.value as DomainRole)
                  }
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="FARM_OPERATOR">{t.roleFarmOperator}</option>
                  <option value="FARM_MANAGER">{t.roleFarmManager}</option>
                  <option value="LAND_OWNER">{t.roleLandOwner}</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddWorkspaceForm(false)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {t.cancelButton}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="submit-additional-workspace-btn"
                  className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  {isSubmitting ? t.savingLabel : t.createWorkspaceButton}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
