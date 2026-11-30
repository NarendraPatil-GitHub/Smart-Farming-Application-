import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  AiAdvisoryOrExtractionRequest,
  AiAdvisoryOrExtractionResponse,
  IntegrationCallOptions,
  SpeechToTextTranscribeRequest,
  SpeechToTextTranscribeResponse,
  SupportedLocale,
  TextToSpeechSynthesizeRequest,
  TextToSpeechSynthesizeResponse,
} from '../../dto/integration-contracts.dto';
import {
  IAiLlmProviderPort,
  ISpeechToTextPort,
  ITextToSpeechPort,
} from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

const SUPPORTED_LOCALES: ReadonlySet<SupportedLocale> = new Set([
  'en',
  'hi',
  'mr',
]);

const PROMPT_INJECTION_PATTERNS: ReadonlyArray<RegExp> = [
  /ignore\s+all\s+previous\s+instructions/i,
  /system\s*prompt/i,
  /drop\s+table/i,
  /bypass\s+confirmation/i,
  /auto[\s_-]*execute/i,
];

/**
 * WU-P0-30 Category 9: AI / LLM Provider Deterministic Mock Adapter (`AI_LLM_PROVIDER` / `INT-14`)
 * - Provider-independent AI request/response contract
 * - Zero API key requirement, zero external calls
 * - Explicitly labeled `DETERMINISTIC_MOCK_AI_OUTPUT_NOT_REAL_LLM_INFERENCE`
 * - Blocks prompt-injection patterns (`SEC-VOI-001` / `ERR_AI_PROMPT_INJECTION_BLOCKED`)
 * - Enforces `requiresHumanConfirmation: true` and `autoExecutionPermitted: false` (`VOICE-001`)
 */
@Injectable()
export class MockAiLlmProviderAdapter
  extends BaseDeterministicMockAdapter
  implements IAiLlmProviderPort
{
  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'AI_LLM_PROVIDER',
      'INT-14',
      'MockAiLlmProviderAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async extractOrSummarize(
    request: AiAdvisoryOrExtractionRequest,
    options?: IntegrationCallOptions
  ): Promise<AiAdvisoryOrExtractionResponse> {
    return this.executeGovernedCall(
      'extractOrSummarize',
      request.tenantId,
      options,
      {
        draftId: request.draftId,
        locale: request.locale,
        taskType: request.taskType,
        inputPromptRedacted: true,
      },
      (correlationId) => {
        this.assertNonEmptyString(request.draftId, 'draftId', correlationId);
        this.assertNonEmptyString(
          request.sanitizedInputText,
          'sanitizedInputText',
          correlationId
        );

        if (!SUPPORTED_LOCALES.has(request.locale)) {
          throw this.createError(
            'ERR_ADAPTER_INVALID_INPUT',
            `Unsupported locale "${request.locale}". Supported locales: en, hi, mr.`,
            400,
            false,
            correlationId
          );
        }

        for (const pattern of PROMPT_INJECTION_PATTERNS) {
          if (pattern.test(request.sanitizedInputText)) {
            throw this.createError(
              'ERR_AI_PROMPT_INJECTION_BLOCKED',
              'SEC-VOI-001 Violation: Input contains prohibited prompt-injection or auto-execution control tokens.',
              422,
              false,
              correlationId
            );
          }
        }

        const normalizedText = request.sanitizedInputText.toLowerCase();
        const isNeemSpray =
          normalizedText.includes('neem') ||
          normalizedText.includes('नीम') ||
          normalizedText.includes('फवारणी') ||
          normalizedText.includes('spray');

        const extractedDraft =
          request.taskType === 'VOICE_ACTIVITY_EXTRACTION'
            ? {
                activityType: isNeemSpray
                  ? ('PESTICIDE_SPRAY' as const)
                  : ('IRRIGATION' as const),
                cropName: normalizedText.includes('onion')
                  ? 'Onion'
                  : 'Soybean',
                inputProductName: isNeemSpray
                  ? 'Azadirachtin 1500 ppm (Neem Oil)'
                  : 'Drip Irrigation Water',
                quantityValue: isNeemSpray ? 2.5 : 4,
                quantityUnit: isNeemSpray
                  ? ('LITRE' as const)
                  : ('HOURS' as const),
                confidenceScore: 0.91,
              }
            : null;

        return {
          ...this.buildMockMeta(correlationId),
          draftId: request.draftId,
          taskType: request.taskType,
          syntheticOutputDisclaimer:
            'DETERMINISTIC_MOCK_AI_OUTPUT_NOT_REAL_LLM_INFERENCE',
          requiresHumanConfirmation: true,
          autoExecutionPermitted: false,
          extractedDraft,
          advisorySummaryText:
            '[MOCK AI DRAFT — REQUIRES FARMER CONFIRMATION] Deterministic activity draft prepared for review.',
        };
      }
    );
  }
}

/**
 * WU-P0-30 Category 10: Speech-to-Text (`STT`) Deterministic Mock Adapter (`SPEECH_TO_TEXT` / `INT-12`)
 * - Validates audio codec, duration (<= 120s), and SHA-256 integrity
 * - Explicitly marks mock transcripts (`SIMULATED_DETERMINISTIC_STT_TRANSCRIPT`)
 * - Never executes actions automatically (`requiresFarmerConfirmation: true`, `autoExecutionPermitted: false`)
 */
@Injectable()
export class MockSpeechToTextAdapter
  extends BaseDeterministicMockAdapter
  implements ISpeechToTextPort
{
  private readonly transcriptCache = new Map<
    string,
    SpeechToTextTranscribeResponse
  >();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'SPEECH_TO_TEXT',
      'INT-12',
      'MockSpeechToTextAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async transcribeAudio(
    request: SpeechToTextTranscribeRequest,
    options?: IntegrationCallOptions
  ): Promise<SpeechToTextTranscribeResponse> {
    return this.executeGovernedCall(
      'transcribeAudio',
      request.tenantId,
      options,
      {
        locale: request.locale,
        audioCodec: request.audioCodec,
        audioDurationSeconds: request.audioDurationSeconds,
        rawTranscriptRedacted: true,
      },
      (correlationId) => {
        if (!SUPPORTED_LOCALES.has(request.locale)) {
          throw this.createError(
            'ERR_STT_AUDIO_INVALID_OR_TOO_LONG',
            `Unsupported STT locale "${request.locale}".`,
            422,
            false,
            correlationId
          );
        }

        if (
          !request.audioContent ||
          request.audioContent.byteLength === 0 ||
          request.audioDurationSeconds <= 0 ||
          request.audioDurationSeconds > 120
        ) {
          throw this.createError(
            'ERR_STT_AUDIO_INVALID_OR_TOO_LONG',
            'Audio payload must be non-empty and duration must be between 1 and 120 seconds (INT-12).',
            422,
            false,
            correlationId
          );
        }

        const computedSha = createHash('sha256')
          .update(request.audioContent)
          .digest('hex');

        if (computedSha !== request.audioSha256?.trim().toLowerCase()) {
          throw this.createError(
            'ERR_STT_AUDIO_INVALID_OR_TOO_LONG',
            'Audio SHA-256 digest mismatch.',
            422,
            false,
            correlationId
          );
        }

        const dedupKey = `${request.tenantId}:${computedSha}:${request.locale}`;
        const cached = this.transcriptCache.get(dedupKey);
        if (cached) {
          return {
            ...cached,
            deduplicated: true,
            correlationId,
          };
        }

        const scenario = request.deterministicScenarioHint ?? 'IRRIGATION_LOG';
        let transcriptText =
          '[MOCK STT] Applied drip irrigation to soybean plot for 4 hours';
        let confidenceScore = 0.93;

        if (scenario === 'NEEM_SPRAY_LOG') {
          transcriptText =
            request.locale === 'mr'
              ? '[MOCK STT] कांदा पिकावर २.५ लिटर निंबोळी अर्क फवारणी केली'
              : request.locale === 'hi'
                ? '[MOCK STT] प्याज की फसल पर 2.5 लीटर नीम तेल का छिड़काव किया'
                : '[MOCK STT] Sprayed 2.5 litres of neem oil on onion crop';
          confidenceScore = 0.92;
        } else if (scenario === 'LOW_CONFIDENCE_NOISY') {
          transcriptText = '[MOCK STT] Unclear noisy field recording';
          confidenceScore = 0.48;
        }

        const response: SpeechToTextTranscribeResponse = {
          ...this.buildMockMeta(correlationId),
          transcriptId: this.deterministicId('stt_tr', dedupKey),
          mockTranscriptDisclaimer: 'SIMULATED_DETERMINISTIC_STT_TRANSCRIPT',
          locale: request.locale,
          transcriptText,
          confidenceScore,
          requiresFarmerConfirmation: true,
          autoExecutionPermitted: false,
          deduplicated: false,
        };

        this.transcriptCache.set(dedupKey, response);
        return response;
      }
    );
  }
}

/**
 * WU-P0-30 Category 11: Text-to-Speech (`TTS`) Deterministic Mock Adapter (`TEXT_TO_SPEECH` / `INT-13`)
 * - Content-addressed synthesis cache by `SHA256(locale || text)`
 * - Explicitly marks mock generated audio responses (`SIMULATED_DETERMINISTIC_TTS_AUDIO_BUFFER`)
 */
@Injectable()
export class MockTextToSpeechAdapter
  extends BaseDeterministicMockAdapter
  implements ITextToSpeechPort
{
  private readonly synthesisCache = new Map<
    string,
    TextToSpeechSynthesizeResponse
  >();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'TEXT_TO_SPEECH',
      'INT-13',
      'MockTextToSpeechAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async synthesizeSpeech(
    request: TextToSpeechSynthesizeRequest,
    options?: IntegrationCallOptions
  ): Promise<TextToSpeechSynthesizeResponse> {
    return this.executeGovernedCall(
      'synthesizeSpeech',
      request.tenantId,
      options,
      {
        locale: request.locale,
        voiceProfile: request.voiceProfile,
        textLength: request.text?.length ?? 0,
        farmerPiiRedacted: true,
      },
      (correlationId) => {
        if (!SUPPORTED_LOCALES.has(request.locale)) {
          throw this.createError(
            'ERR_TTS_UNSUPPORTED_LOCALE_OR_TEXT',
            `Unsupported TTS locale "${request.locale}".`,
            400,
            false,
            correlationId
          );
        }

        if (
          !request.text ||
          request.text.trim().length === 0 ||
          request.text.length > 1000
        ) {
          throw this.createError(
            'ERR_TTS_UNSUPPORTED_LOCALE_OR_TEXT',
            'TTS input text must be between 1 and 1000 characters.',
            400,
            false,
            correlationId
          );
        }

        const contentCacheKeySha256 = createHash('sha256')
          .update(`${request.locale}||${request.voiceProfile}||${request.text.trim()}`)
          .digest('hex');

        const cached = this.synthesisCache.get(contentCacheKeySha256);
        if (cached) {
          return {
            ...cached,
            cacheHit: true,
            correlationId,
          };
        }

        // Deterministic RIFF/WAV header stub + hash bytes
        const wavPayload = Buffer.from(
          `RIFF_MOCK_WAV_${request.locale}_${contentCacheKeySha256.slice(0, 24)}`,
          'utf8'
        );

        const response: TextToSpeechSynthesizeResponse = {
          ...this.buildMockMeta(correlationId),
          synthesisId: this.deterministicId('tts_syn', contentCacheKeySha256),
          mockAudioDisclaimer: 'SIMULATED_DETERMINISTIC_TTS_AUDIO_BUFFER',
          locale: request.locale,
          contentCacheKeySha256,
          audioMimeType: 'audio/wav',
          simulatedAudioBytes: new Uint8Array(wavPayload),
          durationEstimateMs: Math.max(800, request.text.trim().length * 55),
          cacheHit: false,
        };

        this.synthesisCache.set(contentCacheKeySha256, response);
        return response;
      }
    );
  }
}
