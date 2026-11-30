import { Inject, Injectable } from '@nestjs/common';
import { IntegrationsConfigService } from '../../config/integrations-config.service';
import {
  IntegrationCallOptions,
  LandRecordLookupRequest,
  LandRecordLookupResult,
  OrganicInputCheckRequest,
  OrganicInputCheckResult,
  OrganicStandardVersionId,
  VerifyIdentityKycRequest,
  VerifyIdentityKycResponse,
} from '../../dto/integration-contracts.dto';
import {
  IExternalGovtAgriDataPort,
  IIdentityKycVerificationPort,
} from '../../ports/integration-ports';
import { BaseDeterministicMockAdapter } from './base-deterministic-mock.adapter';

const VALID_ORGANIC_STANDARDS: ReadonlySet<OrganicStandardVersionId> = new Set([
  'NPOP_INDIA_EDITION_8_2024',
  'PGS_INDIA_GREEN_V2_2023',
]);

/**
 * WU-P0-30 Category 13: Identity / KYC Verification Deterministic Mock Adapter (`IDENTITY_KYC_VERIFICATION`)
 * - Deterministic mock verification workflow
 * - Never transmits real identity documents; masks identifiers in responses & logs
 * - Explicit mock status (`MOCK_KYC_VERIFIED`, `MOCK_KYC_NAME_MISMATCH_REVIEW`, `MOCK_KYC_REJECTED`)
 */
@Injectable()
export class MockIdentityKycVerificationAdapter
  extends BaseDeterministicMockAdapter
  implements IIdentityKycVerificationPort
{
  private readonly kycLedger = new Map<string, VerifyIdentityKycResponse>();

  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'IDENTITY_KYC_VERIFICATION',
      'INT-05',
      'MockIdentityKycVerificationAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async verifyIdentityDocument(
    request: VerifyIdentityKycRequest,
    options?: IntegrationCallOptions
  ): Promise<VerifyIdentityKycResponse> {
    const token = (request.syntheticIdentifierToken ?? '').trim();
    const maskedIdentifier =
      token.length >= 4 ? `XXXX-XXXX-${token.slice(-4)}` : 'XXXX-REDACTED';

    return this.executeGovernedCall(
      'verifyIdentityDocument',
      request.tenantId,
      options,
      {
        subjectRefId: request.subjectRefId,
        documentType: request.documentType,
        maskedIdentifier,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.subjectRefId,
          'subjectRefId',
          correlationId
        );
        this.assertNonEmptyString(
          request.declaredHolderName,
          'declaredHolderName',
          correlationId
        );
        this.assertNonEmptyString(
          request.idempotencyKey,
          'idempotencyKey',
          correlationId
        );

        if (token.length < 6 || !/^[A-Z0-9_-]+$/i.test(token)) {
          throw this.createError(
            'ERR_KYC_INVALID_IDENTIFIER_FORMAT',
            'Synthetic KYC identifier token must be at least 6 alphanumeric characters.',
            400,
            false,
            correlationId
          );
        }

        const ledgerKey = `${request.tenantId}:${request.idempotencyKey}`;
        const existing = this.kycLedger.get(ledgerKey);
        if (existing) {
          return {
            ...existing,
            deduplicated: true,
            correlationId,
          };
        }

        let kycStatus: VerifyIdentityKycResponse['kycStatus'] =
          'MOCK_KYC_VERIFIED';
        let nameSimilarityScore = 0.96;

        if (token.toUpperCase().includes('REJECT')) {
          kycStatus = 'MOCK_KYC_REJECTED';
          nameSimilarityScore = 0.15;
        } else if (token.toUpperCase().includes('MISMATCH')) {
          kycStatus = 'MOCK_KYC_NAME_MISMATCH_REVIEW';
          nameSimilarityScore = 0.62;
        }

        const response: VerifyIdentityKycResponse = {
          ...this.buildMockMeta(correlationId),
          verificationId: this.deterministicId('kyc_ver', ledgerKey),
          subjectRefId: request.subjectRefId,
          documentType: request.documentType,
          maskedIdentifier,
          kycStatus,
          nameSimilarityScore,
          noRealPiiTransmittedAssertion:
            'MOCK_SYNTHETIC_KYC_NO_EXTERNAL_TRANSMISSION',
          deduplicated: false,
        };

        this.kycLedger.set(ledgerKey, response);
        return response;
      }
    );
  }
}

/**
 * WU-P0-30 Category 14: External Government / Agricultural Data Deterministic Mock Adapter
 * (`EXTERNAL_GOVT_AGRI_DATA` / `INT-05` Land Record Lookup & `INT-06` Organic Certification Advisory)
 * Enforces Workstream L Semantics (`QA-SEM-001` & `QA-SEM-002`):
 * - Land record lookup never claims legal ownership (`REVENUE_RECORD_MATCH_ONLY_NOT_LEGAL_TITLE_DETERMINATION`)
 * - Organic input evaluation requires a pinned `standardVersionId` and is strictly `advisoryOnly: true`
 */
@Injectable()
export class MockExternalGovtAgriDataAdapter
  extends BaseDeterministicMockAdapter
  implements IExternalGovtAgriDataPort
{
  constructor(
    @Inject(IntegrationsConfigService)
    integrationsConfig: IntegrationsConfigService
  ) {
    super(
      'EXTERNAL_GOVT_AGRI_DATA',
      'INT-06',
      'MockExternalGovtAgriDataAdapter',
      integrationsConfig.config.circuitBreakerFailureThreshold,
      integrationsConfig.config.circuitBreakerOpenDurationMs
    );
  }

  public async lookupLandRecord(
    request: LandRecordLookupRequest,
    options?: IntegrationCallOptions
  ): Promise<LandRecordLookupResult> {
    return this.executeGovernedCall(
      'lookupLandRecord',
      request.tenantId,
      options,
      {
        stateCode: request.stateCode,
        districtCode: request.districtCode,
        talukaCode: request.talukaCode,
        villageCode: request.villageCode,
        surveyOrGatNumber: request.surveyOrGatNumber,
        recordedHolderNamesRedacted: true,
      },
      (correlationId) => {
        this.assertNonEmptyString(
          request.districtCode,
          'districtCode',
          correlationId
        );
        this.assertNonEmptyString(
          request.talukaCode,
          'talukaCode',
          correlationId
        );
        this.assertNonEmptyString(
          request.villageCode,
          'villageCode',
          correlationId
        );
        this.assertNonEmptyString(
          request.surveyOrGatNumber,
          'surveyOrGatNumber',
          correlationId
        );

        const gat = request.surveyOrGatNumber.trim();
        const lookupId = this.deterministicId(
          'land_lkp',
          `${request.stateCode}:${request.districtCode}:${request.talukaCode}:${request.villageCode}:${gat}`
        );

        if (gat.toUpperCase().startsWith('UNMAPPED')) {
          return {
            ...this.buildMockMeta(correlationId),
            lookupId,
            registryAvailable: false,
            surveyOrGatNumber: gat,
            verifiedAreaHectares: null,
            recordedHolderNames: [],
            registryVerificationLevel: 'USER_DECLARED_ONLY',
            platformSemanticStatus: 'REGISTRY_DATA_FETCHED',
            legalTitleDisclaimer:
              'REVENUE_RECORD_MATCH_ONLY_NOT_LEGAL_TITLE_DETERMINATION',
          };
        }

        const isHeuristicOnly = gat.toUpperCase().startsWith('HEURISTIC');

        return {
          ...this.buildMockMeta(correlationId),
          lookupId,
          registryAvailable: true,
          surveyOrGatNumber: gat,
          verifiedAreaHectares: 1.85,
          recordedHolderNames: ['Ramesh Tukaram Patil', 'Sunita Ramesh Patil'],
          registryVerificationLevel: isHeuristicOnly
            ? 'HEURISTIC_NAME_SURVEY_MATCH'
            : 'GOVT_SOURCE_RECORD_MATCHED',
          platformSemanticStatus: isHeuristicOnly
            ? 'HEURISTIC_NAME_SURVEY_MATCH'
            : 'GOVT_SOURCE_RECORD_MATCHED',
          legalTitleDisclaimer:
            'REVENUE_RECORD_MATCH_ONLY_NOT_LEGAL_TITLE_DETERMINATION',
        };
      }
    );
  }

  public async evaluateOrganicInputAdvisory(
    request: OrganicInputCheckRequest,
    options?: IntegrationCallOptions
  ): Promise<OrganicInputCheckResult> {
    return this.executeGovernedCall(
      'evaluateOrganicInputAdvisory',
      request.tenantId,
      options,
      {
        standardVersionId: request.standardVersionId,
        inputProductName: request.inputProductName,
      },
      (correlationId) => {
        if (
          !request.standardVersionId ||
          !VALID_ORGANIC_STANDARDS.has(request.standardVersionId)
        ) {
          throw this.createError(
            'ERR_ORGANIC_STANDARD_VERSION_REQUIRED',
            'Every organic input advisory check must pin an explicit standardVersionId (NPOP_INDIA_EDITION_8_2024 or PGS_INDIA_GREEN_V2_2023) per QA-SEM-002.',
            422,
            false,
            correlationId
          );
        }

        this.assertNonEmptyString(
          request.inputProductName,
          'inputProductName',
          correlationId
        );

        const normalizedProduct = request.inputProductName.trim().toLowerCase();
        let advisoryStatus: OrganicInputCheckResult['advisoryStatus'] =
          'ADVISORY_PERMITTED';
        let reasonCode = 'NPOP_ANNEX_1_BOTANICAL_OR_BIO_INPUT_PERMITTED';

        if (
          normalizedProduct.includes('glyphosate') ||
          normalizedProduct.includes('urea') ||
          normalizedProduct.includes('chlorpyrifos') ||
          normalizedProduct.includes('synthetic')
        ) {
          advisoryStatus = 'ADVISORY_PROHIBITED_SYNTHETIC';
          reasonCode = 'PROHIBITED_SYNTHETIC_AGROCHEMICAL_INPUT';
        } else if (
          normalizedProduct.includes('copper') ||
          normalizedProduct.includes('Bordeaux'.toLowerCase()) ||
          normalizedProduct.includes('sulphur')
        ) {
          advisoryStatus = 'ADVISORY_RESTRICTED_REQUIRES_CB_APPROVAL';
          reasonCode =
            'RESTRICTED_MINERAL_INPUT_REQUIRES_SOIL_DEFICIENCY_OR_CB_PRIOR_APPROVAL';
        }

        const standardEffectiveDate =
          request.standardVersionId === 'NPOP_INDIA_EDITION_8_2024'
            ? '2024-04-01'
            : '2023-01-15';

        return {
          ...this.buildMockMeta(correlationId),
          checkId: this.deterministicId(
            'org_chk',
            `${request.standardVersionId}:${normalizedProduct}`
          ),
          standardVersionId: request.standardVersionId,
          standardEffectiveDate,
          advisoryStatus,
          advisoryOnly: true,
          certificationAuthorityDisclaimer:
            'ADVISORY_CHECK_ONLY_ACCREDITED_CB_SCOPE_CERTIFICATE_REQUIRED_FOR_ORGANIC_STATUS',
          reasonCode,
        };
      }
    );
  }
}
