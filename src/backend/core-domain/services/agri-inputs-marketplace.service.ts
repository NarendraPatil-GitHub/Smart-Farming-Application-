import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DatabaseFoundationService,
  type QueryResultRow,
  type TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import { throwFarmerDomainError } from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import type {
  AddSellerLicenceRequestDto,
  AdminGovernanceOverviewDto,
  AdminReviewLicenceRequestDto,
  AdminReviewOrganicEligibilityRequestDto,
  AdminReviewProductRequestDto,
  AdminReviewSellerRequestDto,
  AgriInputBulkQuotationDto,
  AgriInputBulkRfqDto,
  AgriInputCartItemDto,
  AgriInputCartSummaryDto,
  AgriInputCategoryDto,
  AgriInputComplaintCategory,
  AgriInputComplaintDto,
  AgriInputComplaintStatus,
  AgriInputComplianceRuleDto,
  AgriInputDocumentDto,
  AgriInputDocumentEntityType,
  AgriInputDocumentType,
  AgriInputLicenceStatus,
  AgriInputLicenceType,
  AgriInputOrderLineItemDto,
  AgriInputOrderSummaryDto,
  AgriInputPackUnit,
  AgriInputProductDto,
  AgriInputProductListingStatus,
  AgriInputSellerLicenceDto,
  AgriInputSellerProfileDto,
  AgriInputSellerType,
  AgriInputSellerVerificationStatus,
  BulkRfqMemberAggregationDto,
  CheckoutInputOrderRequestDto,
  CounterBulkQuotationRequestDto,
  CreateBulkRfqRequestDto,
  CreateProductComplaintRequestDto,
  OrganicSchemeEligibilityStatus,
  RecordOrganicApplicationFromOrderRequestDto,
  SubmitBulkQuotationRequestDto,
  UpdateProductLifecycleRequestDto,
  UploadAgriInputDocumentRequestDto,
  UpsertAgriInputCategoryRequestDto,
  UpsertAgriInputProductRequestDto,
  UpsertComplianceRuleRequestDto,
  UpsertSellerProfileRequestDto,
} from '../dto/agri-inputs.dto';
import type { InAppNotificationType } from '../dto/buyer-marketplace.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type { OrganicInputApplicationDto } from '../dto/organic-certification.dto';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_SELLER_TYPES = new Set<AgriInputSellerType>([
  'MANUFACTURER',
  'AUTHORISED_DEALER_DISTRIBUTOR',
  'AGRI_INPUT_RETAILER',
  'FPO_COOPERATIVE',
  'ELIGIBLE_FARMER_PRODUCER',
]);

const VALID_LICENCE_TYPES = new Set<AgriInputLicenceType>([
  'FERTILISER_LICENCE',
  'SEED_LICENCE',
  'INSECTICIDE_PESTICIDE_LICENCE',
  'BIOINPUT_REGISTRATION',
  'FPO_COOPERATIVE_REGISTRATION',
  'DEALER_AUTHORISATION_LETTER',
  'MANUFACTURING_LICENCE',
  'LAB_QUALITY_CERTIFICATE',
  'OTHER_STATUTORY_LICENCE',
]);

const VALID_DOC_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const VALID_PACK_UNITS = new Set<AgriInputPackUnit>([
  'KG',
  'GRAM',
  'LITRE',
  'MILLILITRE',
  'PIECE_UNIT',
  'QUINTAL',
  'METRIC_TONNE',
]);

const VALID_ELIGIBILITY_STATUSES = new Set<OrganicSchemeEligibilityStatus>([
  'UNKNOWN_UNDER_REVIEW',
  'PERMITTED_VERIFIED',
  'RESTRICTED_VERIFIED',
  'NOT_PERMITTED_VERIFIED',
]);

const VALID_COMPLAINT_CATEGORIES = new Set<AgriInputComplaintCategory>([
  'DAMAGED_PACKAGING',
  'WRONG_PRODUCT',
  'INCORRECT_QUANTITY',
  'EXPIRED_PRODUCT',
  'SUSPECTED_COUNTERFEIT',
  'QUALITY_ISSUE',
  'MISSING_DOCUMENTATION',
]);

const GROUP_PURCHASE_AUTHORISED_ROLES = new Set([
  'FPO_OWNER',
  'CHAIRPERSON',
  'FPO_ADMINISTRATOR',
  'CEO_MANAGER',
  'PROCUREMENT_MANAGER',
  'FARMER_GROUP_LEADER',
  'CERTIFICATION_COORDINATOR',
]);

interface VerifiedActor {
  readonly tenantId: string;
  readonly userId: string;
  readonly displayName: string;
  readonly phoneE164: string | null;
  readonly isAdmin: boolean;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toDateStrOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v)).filter((v) => v.trim().length > 0);
  }
  return [];
}

function toNum(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function paiseToInrString(paise: number): string {
  return (Math.round(paise) / 100).toFixed(2);
}

function mapPackUnitToOrderUnit(unit: AgriInputPackUnit): {
  unit: string;
  unitDimension: 'WEIGHT_MASS' | 'VOLUME' | 'COUNT_CONTAINER';
  priceBasis: string;
} {
  if (unit === 'KG' || unit === 'GRAM' || unit === 'QUINTAL' || unit === 'METRIC_TONNE') {
    return { unit: 'PIECE_UNIT', unitDimension: 'COUNT_CONTAINER', priceBasis: 'PER_PIECE_UNIT' };
  }
  if (unit === 'LITRE' || unit === 'MILLILITRE') {
    return { unit: 'PIECE_UNIT', unitDimension: 'COUNT_CONTAINER', priceBasis: 'PER_PIECE_UNIT' };
  }
  return { unit: 'PIECE_UNIT', unitDimension: 'COUNT_CONTAINER', priceBasis: 'PER_PIECE_UNIT' };
}

function mapCategoryCodeToOrganicInputCategory(categoryCode: string): string {
  switch (categoryCode) {
    case 'ORGANIC_MANURE_COMPOST':
    case 'VERMICOMPOST':
      return 'MANURE_COMPOST';
    case 'SEEDS_PLANTING_MATERIAL':
      return 'SEED';
    case 'BIOFERTILISERS':
      return 'BIOFERTILISER';
    case 'FERTILISERS_SOIL_NUTRIENTS':
      return 'FERTILISER';
    case 'BIOPESTICIDES_BIOLOGICAL_CONTROL':
      return 'PEST_DISEASE_MANAGEMENT';
    case 'SOIL_AMENDMENTS':
      return 'SOIL_AMENDMENT';
    default:
      return 'OTHER';
  }
}

@Injectable()
export class AgriInputsMarketplaceService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrations: IntegrationProviderRegistryService
  ) {}

  private assertUuid(value: unknown, field: string): string {
    if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: `Invalid ${field}`,
        farmerFriendlyDetail: `A valid ${field} identifier is required.`,
      });
    }
    return value.trim();
  }

  private assertIsoDate(value: unknown, field: string): string {
    if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE',
        title: `Invalid ${field}`,
        farmerFriendlyDetail: `${field} must be in YYYY-MM-DD format.`,
      });
    }
    return value.trim();
  }

  private isAdminPhone(phoneE164?: string | null): boolean {
    if (!phoneE164) return false;
    const raw = [
      process.env.AGRI_INPUTS_ADMIN_PHONES ?? '',
      process.env.CERTIFICATION_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_FINANCE_ADMIN_PHONES ?? '',
      process.env.MARKETPLACE_MODERATOR_PHONES ?? '',
    ].join(',');
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return list.includes(phoneE164.trim());
  }

  private async verifyActor(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<VerifiedActor> {
    const tenantId = this.assertUuid(actor.tenantId, 'tenant');
    const userId = this.assertUuid(actor.userId, 'user');
    const res = await tx.query<QueryResultRow>(
      `SELECT id, display_name, phone_e164
       FROM public.user_accounts
       WHERE tenant_id = $1::UUID AND id = $2::UUID
       LIMIT 1`,
      [tenantId, userId]
    );
    const row = res.rows[0];
    if (!row) {
      throwFarmerDomainError({
        status: HttpStatus.UNAUTHORIZED,
        errorCode: 'ERR_ACTOR_NOT_FOUND',
        title: 'Session Invalid',
        farmerFriendlyDetail: 'Please sign in again to access the Agricultural Inputs Marketplace.',
      });
    }
    const phoneE164 = (row.phone_e164 as string | null) ?? null;
    return {
      tenantId,
      userId,
      displayName: String(row.display_name ?? 'User'),
      phoneE164,
      isAdmin: this.isAdminPhone(phoneE164),
    };
  }

  private assertAdmin(info: VerifiedActor): void {
    if (!info.isAdmin) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_AGRI_INPUTS_ADMIN_REQUIRED',
        title: 'Administrator Access Required',
        farmerFriendlyDetail: 'Only authorised KrishiSetu marketplace administrators can perform this governance action.',
      });
    }
  }

  private async appendAuditEvent(
    tx: TenantTransactionClient,
    params: {
      readonly tenantId: string;
      readonly actorUserId: string;
      readonly entityType: string;
      readonly entityId: string;
      readonly actionType: string;
      readonly summaryText: string;
      readonly payload: Record<string, unknown>;
    }
  ): Promise<void> {
    const eventId = generateUuidV7();
    const payloadJson = JSON.stringify(params.payload);
    const eventSha256 = createHash('sha256')
      .update(
        `${eventId}|${params.tenantId}|${params.actorUserId}|${params.entityType}|${params.entityId}|${params.actionType}|${payloadJson}`
      )
      .digest('hex');

    await tx.query(
      `INSERT INTO public.domain_audit_events (
         id, tenant_id, entity_type, entity_id, action_type,
         actor_user_id, summary_text, payload_json, event_sha256
       ) VALUES ($1::UUID, $2::UUID, $3, $4::UUID, $5, $6::UUID, $7, $8::JSONB, $9)`,
      [
        eventId,
        params.tenantId,
        params.entityType,
        params.entityId,
        params.actionType,
        params.actorUserId,
        params.summaryText.slice(0, 500),
        payloadJson,
        eventSha256,
      ]
    );
  }

  private async emitNotification(
    tx: TenantTransactionClient,
    params: {
      readonly recipientTenantId: string;
      readonly recipientUserId: string;
      readonly recipientRole: 'FARMER' | 'BUYER' | 'ADMIN';
      readonly notificationType: InAppNotificationType;
      readonly entityType: string;
      readonly entityId: string;
      readonly titleEn: string;
      readonly bodyEn: string;
      readonly restoreTenantId: string;
    }
  ): Promise<void> {
    await tx.query('SAVEPOINT sp_gc15_emit_notification');
    try {
      await tx.query(
        `SELECT public.app_insert_in_app_notification(
           $1::UUID, $2::UUID, $3::UUID, $4::VARCHAR, $5::VARCHAR,
           $6::VARCHAR, $7::UUID, $8::VARCHAR, $9::VARCHAR,
           $10::JSONB, $11::JSONB, $12::VARCHAR, $13::JSONB
         )`,
        [
          generateUuidV7(),
          params.recipientTenantId,
          params.recipientUserId,
          params.recipientRole,
          params.notificationType,
          params.entityType,
          params.entityId,
          `gc15.${params.notificationType.toLowerCase()}.title`,
          `gc15.${params.notificationType.toLowerCase()}.body`,
          JSON.stringify({ en: params.titleEn }),
          JSON.stringify({ en: params.bodyEn }),
          params.bodyEn.slice(0, 250),
          JSON.stringify({ inApp: 'DELIVERED' }),
        ]
      );
      await tx.query('RELEASE SAVEPOINT sp_gc15_emit_notification');
    } catch {
      await tx.query('ROLLBACK TO SAVEPOINT sp_gc15_emit_notification');
      await tx.query('RELEASE SAVEPOINT sp_gc15_emit_notification');
    }
    await tx.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [
      params.restoreTenantId,
    ]);
  }

  // ============================================================================
  // ROW MAPPERS
  // ============================================================================

  private mapCategoryRow(row: QueryResultRow): AgriInputCategoryDto {
    return {
      id: String(row.id),
      categoryCode: String(row.category_code),
      categoryName: String(row.category_name),
      categoryNameHi: String(row.category_name_hi),
      categoryNameMr: String(row.category_name_mr),
      description: String(row.description),
      subcategories: toStringArray(row.subcategories_json),
      mandatoryAttributes: toStringArray(row.mandatory_attributes_json),
      requiredSellerLicenceTypes: toStringArray(row.required_seller_licence_types_json) as AgriInputLicenceType[],
      requiredProductDocTypes: toStringArray(row.required_product_doc_types_json) as AgriInputDocumentType[],
      requiresBatchNumber: Boolean(row.requires_batch_number),
      requiresMfgExpiryDates: Boolean(row.requires_mfg_expiry_dates),
      defaultGstRateBps: toNum(row.default_gst_rate_bps),
      organicSchemeReviewRequired: Boolean(row.organic_scheme_review_required),
      displayOrder: toNum(row.display_order),
      isActive: Boolean(row.is_active),
    };
  }

  private mapComplianceRuleRow(row: QueryResultRow): AgriInputComplianceRuleDto {
    return {
      id: String(row.id),
      ruleCode: String(row.rule_code),
      categoryId: String(row.category_id),
      stateCode: String(row.state_code),
      ruleTitle: String(row.rule_title),
      requiredLicenceTypes: toStringArray(row.required_licence_types_json) as AgriInputLicenceType[],
      requiredProductDocTypes: toStringArray(row.required_product_doc_types_json) as AgriInputDocumentType[],
      mandatoryAttributes: toStringArray(row.mandatory_attributes_json),
      enforceExpiryCheck: Boolean(row.enforce_expiry_check),
      statutoryReferenceNote: (row.statutory_reference_note as string | null) ?? null,
      isActive: Boolean(row.is_active),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  private mapLicenceRow(row: QueryResultRow): AgriInputSellerLicenceDto {
    const validUntil = toDateStrOrNull(row.valid_until) ?? '1970-01-01';
    const today = new Date().toISOString().slice(0, 10);
    return {
      id: String(row.id),
      sellerProfileId: String(row.seller_profile_id),
      licenceType: String(row.licence_type) as AgriInputLicenceType,
      licenceNumber: String(row.licence_number),
      issuingAuthority: String(row.issuing_authority),
      applicableStateCode: String(row.applicable_state_code),
      validFrom: toDateStrOrNull(row.valid_from) ?? today,
      validUntil,
      isCurrentlyExpired: validUntil < today,
      verificationStatus: String(row.verification_status) as AgriInputLicenceStatus,
      verificationNotes: (row.verification_notes as string | null) ?? null,
      verifiedAtIso: toIsoOrNull(row.verified_at),
    };
  }

  private mapDocumentRow(row: QueryResultRow): AgriInputDocumentDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      entityType: String(row.entity_type) as AgriInputDocumentEntityType,
      entityId: String(row.entity_id),
      documentType: String(row.document_type) as AgriInputDocumentType,
      documentTitle: String(row.document_title),
      originalFilename: String(row.original_filename),
      mimeType: String(row.mime_type),
      byteSize: toNum(row.byte_size),
      sha256Checksum: String(row.sha256_checksum),
      verificationStatus: String(row.verification_status) as 'UPLOADED' | 'VERIFIED' | 'REJECTED',
      verificationNotes: (row.verification_notes as string | null) ?? null,
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapSellerRow(
    row: QueryResultRow,
    licences: readonly AgriInputSellerLicenceDto[] = [],
    documents: readonly AgriInputDocumentDto[] = []
  ): AgriInputSellerProfileDto {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      ownerUserId: String(row.owner_user_id),
      publicDisplayId: String(row.public_display_id),
      sellerType: String(row.seller_type) as AgriInputSellerType,
      businessName: String(row.business_name),
      legalEntityName: (row.legal_entity_name as string | null) ?? null,
      contactPersonName: String(row.contact_person_name),
      contactPhoneE164: String(row.contact_phone_e164),
      contactEmail: (row.contact_email as string | null) ?? null,
      gstin: (row.gstin as string | null) ?? null,
      businessAddress: String(row.business_address),
      district: String(row.district),
      stateCode: String(row.state_code),
      pincode: (row.pincode as string | null) ?? null,
      operatingStates: toStringArray(row.operating_states_json),
      verificationStatus: String(row.verification_status) as AgriInputSellerVerificationStatus,
      verificationNotes: (row.verification_notes as string | null) ?? null,
      rejectionOrSuspensionReason: (row.rejection_or_suspension_reason as string | null) ?? null,
      verifiedAtIso: toIsoOrNull(row.verified_at),
      submittedAtIso: toIsoOrNull(row.submitted_at),
      expiresAt: toDateStrOrNull(row.expires_at),
      farmerGroupId: (row.farmer_group_id as string | null) ?? null,
      isActive: Boolean(row.is_active),
      licences,
      documents,
      createdAtIso: toIso(row.created_at),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  private mapProductRow(
    row: QueryResultRow,
    extra?: {
      category?: QueryResultRow;
      seller?: QueryResultRow;
      verifiedLicences?: readonly QueryResultRow[];
      productDocuments?: readonly QueryResultRow[];
    }
  ): AgriInputProductDto {
    const unitPricePaise = toNum(row.unit_price_paise);
    const gstRateBps = toNum(row.gst_rate_bps);
    const deliveryPaise = toNum(row.delivery_charge_per_pack_paise);
    const estGst = Math.round((unitPricePaise * gstRateBps) / 10000);
    const specs =
      row.specifications_json && typeof row.specifications_json === 'object' && !Array.isArray(row.specifications_json)
        ? (row.specifications_json as Record<string, string | number | boolean>)
        : {};

    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      sellerProfileId: String(row.seller_profile_id),
      categoryId: String(row.category_id),
      categoryCode: extra?.category ? String(extra.category.category_code) : undefined,
      categoryName: extra?.category ? String(extra.category.category_name) : undefined,
      subcategoryName: (row.subcategory_name as string | null) ?? null,
      publicDisplayId: String(row.public_display_id),
      skuCode: String(row.sku_code),
      productName: String(row.product_name),
      productNameHi: (row.product_name_hi as string | null) ?? null,
      productNameMr: (row.product_name_mr as string | null) ?? null,
      brandName: String(row.brand_name),
      manufacturerName: String(row.manufacturer_name),
      description: String(row.description),
      specifications: specs,
      compositionText: String(row.composition_text),
      packSizeValue: toNum(row.pack_size_value),
      packSizeUnit: String(row.pack_size_unit) as AgriInputPackUnit,
      packSizeLabel: String(row.pack_size_label),
      unitPricePaise,
      unitPriceInr: Number((unitPricePaise / 100).toFixed(2)),
      gstRateBps,
      deliveryChargePerPackPaise: deliveryPaise,
      estimatedGstPerPackPaise: estGst,
      estimatedTotalPerPackPaise: unitPricePaise + estGst + deliveryPaise,
      minOrderQuantity: toNum(row.min_order_quantity),
      maxOrderQuantity: row.max_order_quantity !== null && row.max_order_quantity !== undefined ? toNum(row.max_order_quantity) : null,
      availableStockUnits: toNum(row.available_stock_units),
      reservedStockUnits: toNum(row.reserved_stock_units),
      batchNumber: (row.batch_number as string | null) ?? null,
      manufacturingDate: toDateStrOrNull(row.manufacturing_date),
      expiryDate: toDateStrOrNull(row.expiry_date),
      storageInstructions: (row.storage_instructions as string | null) ?? null,
      handlingPrecautions: (row.handling_precautions as string | null) ?? null,
      usageInstructions: (row.usage_instructions as string | null) ?? null,
      safetyWarnings: (row.safety_warnings as string | null) ?? null,
      applicableStates: toStringArray(row.applicable_states_json),
      linkedLicenceIds: toStringArray(row.linked_licence_ids_json),
      listingStatus: String(row.listing_status) as AgriInputProductListingStatus,
      reviewNotes: (row.review_notes as string | null) ?? null,
      sellerClaimsOrganicMarketing: Boolean(row.seller_claims_organic_marketing),
      pgsIndiaEligibilityStatus: String(row.pgs_india_eligibility_status) as OrganicSchemeEligibilityStatus,
      npopEligibilityStatus: String(row.npop_eligibility_status) as OrganicSchemeEligibilityStatus,
      organicEligibilitySource: (row.organic_eligibility_source as string | null) ?? null,
      organicEligibilityNotes: (row.organic_eligibility_notes as string | null) ?? null,
      organicEligibilityVerifiedAtIso: toIsoOrNull(row.organic_eligibility_verified_at),
      sellerSummary: extra?.seller
        ? {
            id: String(extra.seller.id),
            publicDisplayId: String(extra.seller.public_display_id),
            sellerType: String(extra.seller.seller_type) as AgriInputSellerType,
            businessName: String(extra.seller.business_name),
            district: String(extra.seller.district),
            stateCode: String(extra.seller.state_code),
            verificationStatus: String(extra.seller.verification_status) as AgriInputSellerVerificationStatus,
            gstinPresent: Boolean(extra.seller.gstin_present ?? (extra.seller.gstin && String(extra.seller.gstin).trim().length > 0)),
          }
        : undefined,
      verifiedLicences: extra?.verifiedLicences?.map((l) => ({
        id: String(l.id),
        licenceType: String(l.licence_type) as AgriInputLicenceType,
        licenceNumber: String(l.licence_number),
        issuingAuthority: String(l.issuing_authority),
        validUntil: toDateStrOrNull(l.valid_until) ?? '',
      })),
      productDocuments: extra?.productDocuments?.map((d) => ({
        id: String(d.id),
        documentType: String(d.document_type) as AgriInputDocumentType,
        documentTitle: String(d.document_title),
        mimeType: String(d.mime_type),
        byteSize: toNum(d.byte_size),
        verificationStatus: String(d.verification_status),
      })),
      createdAtIso: toIso(row.created_at),
      updatedAtIso: toIso(row.updated_at),
    };
  }

  // ============================================================================
  // 1. CATEGORIES & COMPLIANCE RULES
  // ============================================================================

  public async listCategories(includeInactive = false): Promise<AgriInputCategoryDto[]> {
    return this.db.withTenantTransaction('00000000-0000-7000-8000-000000000001', async (tx) => {
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_categories
         WHERE ($1::BOOLEAN = TRUE OR is_active = TRUE)
         ORDER BY display_order ASC, category_name ASC`,
        [includeInactive]
      );
      return res.rows.map((r) => this.mapCategoryRow(r));
    });
  }

  public async adminUpsertCategory(
    actor: RequestActorContext,
    dto: UpsertAgriInputCategoryRequestDto
  ): Promise<AgriInputCategoryDto> {
    const code = (dto.categoryCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const name = (dto.categoryName ?? '').trim();
    if (!code || !name) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CATEGORY',
        title: 'Category Code and Name Required',
        farmerFriendlyDetail: 'Please provide both a valid category code and display name.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const id = dto.id ? this.assertUuid(dto.id, 'category') : generateUuidV7();
      const now = new Date().toISOString();
      const rowPayload = {
        id,
        category_code: code.slice(0, 48),
        category_name: name.slice(0, 160),
        category_name_hi: (dto.categoryNameHi?.trim() || name).slice(0, 160),
        category_name_mr: (dto.categoryNameMr?.trim() || name).slice(0, 160),
        description: (dto.description?.trim() || name).slice(0, 1000),
        subcategories_json: dto.subcategories ?? [],
        mandatory_attributes_json: dto.mandatoryAttributes ?? [],
        required_seller_licence_types_json: dto.requiredSellerLicenceTypes ?? [],
        required_product_doc_types_json: dto.requiredProductDocTypes ?? [],
        requires_batch_number: dto.requiresBatchNumber ?? true,
        requires_mfg_expiry_dates: dto.requiresMfgExpiryDates ?? true,
        default_gst_rate_bps: Math.min(2800, Math.max(0, Math.round(dto.defaultGstRateBps ?? 500))),
        organic_scheme_review_required: dto.organicSchemeReviewRequired ?? true,
        display_order: Math.max(1, Math.round(dto.displayOrder ?? 10)),
        is_active: dto.isActive ?? true,
        created_at: now,
        updated_at: now,
      };

      const res = await tx.query<{ result: QueryResultRow }>(
        `SELECT public.app_gc15_admin_upsert_category($1::JSONB) AS result`,
        [JSON.stringify(rowPayload)]
      );
      const saved = this.mapCategoryRow(res.rows[0].result);

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_CATEGORY',
        entityId: saved.id,
        actionType: 'AGRI_INPUT_CATEGORY_UPSERTED',
        summaryText: `Configured agricultural input category ${saved.categoryCode}`,
        payload: { categoryCode: saved.categoryCode, requiredLicences: saved.requiredSellerLicenceTypes },
      });

      return saved;
    });
  }

  public async listComplianceRules(categoryId?: string): Promise<AgriInputComplianceRuleDto[]> {
    return this.db.withTenantTransaction('00000000-0000-7000-8000-000000000001', async (tx) => {
      const cleanCatId = categoryId && UUID_REGEX.test(categoryId) ? categoryId : null;
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_compliance_rules
         WHERE ($1::UUID IS NULL OR category_id = $1::UUID)
         ORDER BY state_code ASC, rule_code ASC`,
        [cleanCatId]
      );
      return res.rows.map((r) => this.mapComplianceRuleRow(r));
    });
  }

  public async adminUpsertComplianceRule(
    actor: RequestActorContext,
    dto: UpsertComplianceRuleRequestDto
  ): Promise<AgriInputComplianceRuleDto> {
    const categoryId = this.assertUuid(dto.categoryId, 'category');
    const ruleCode = (dto.ruleCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    const ruleTitle = (dto.ruleTitle ?? '').trim();
    if (!ruleCode || !ruleTitle) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_COMPLIANCE_RULE',
        title: 'Rule Code and Title Required',
        farmerFriendlyDetail: 'Please enter a compliance rule code and title.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const id = dto.id ? this.assertUuid(dto.id, 'compliance rule') : generateUuidV7();
      const now = new Date().toISOString();
      const payload = {
        id,
        rule_code: ruleCode.slice(0, 64),
        category_id: categoryId,
        state_code: (dto.stateCode?.trim().toUpperCase() || 'ALL_INDIA').slice(0, 24),
        rule_title: ruleTitle.slice(0, 200),
        required_licence_types_json: dto.requiredLicenceTypes ?? [],
        required_product_doc_types_json: dto.requiredProductDocTypes ?? [],
        mandatory_attributes_json: dto.mandatoryAttributes ?? [],
        enforce_expiry_check: dto.enforceExpiryCheck ?? true,
        statutory_reference_note: dto.statutoryReferenceNote?.trim() || null,
        is_active: dto.isActive ?? true,
        created_by_user_id: info.userId,
        created_at: now,
        updated_at: now,
      };

      const res = await tx.query<{ result: QueryResultRow }>(
        `SELECT public.app_gc15_admin_upsert_compliance_rule($1::JSONB) AS result`,
        [JSON.stringify(payload)]
      );
      const saved = this.mapComplianceRuleRow(res.rows[0].result);

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_COMPLIANCE_RULE',
        entityId: saved.id,
        actionType: 'AGRI_INPUT_COMPLIANCE_RULE_UPSERTED',
        summaryText: `Configured compliance rule ${saved.ruleCode} (${saved.stateCode})`,
        payload: { ruleCode: saved.ruleCode, stateCode: saved.stateCode, categoryId: saved.categoryId },
      });

      return saved;
    });
  }

  // ============================================================================
  // 2. SELLER ONBOARDING, LICENCES, DOCUMENTS & VERIFICATION
  // ============================================================================

  public async upsertSellerProfile(
    actor: RequestActorContext,
    dto: UpsertSellerProfileRequestDto
  ): Promise<AgriInputSellerProfileDto> {
    if (!VALID_SELLER_TYPES.has(dto.sellerType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_SELLER_TYPE',
        title: 'Invalid Seller Type',
        farmerFriendlyDetail: 'Select a valid agricultural input seller category.',
      });
    }
    const businessName = (dto.businessName ?? '').trim();
    const contactPersonName = (dto.contactPersonName ?? '').trim();
    const contactPhone = (dto.contactPhoneE164 ?? '').trim();
    const businessAddress = (dto.businessAddress ?? '').trim();
    const district = (dto.district ?? '').trim();
    const stateCode = (dto.stateCode ?? '').trim().toUpperCase();
    if (!businessName || !contactPersonName || !contactPhone || !businessAddress || !district || !stateCode) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INCOMPLETE_SELLER_PROFILE',
        title: 'Required Seller Details Missing',
        farmerFriendlyDetail: 'Business name, contact person, phone, address, district, and state are required.',
      });
    }

    const cleanGstin = dto.gstin?.trim().toUpperCase() || null;
    if (cleanGstin && !GSTIN_REGEX.test(cleanGstin)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_GSTIN',
        title: 'Invalid GSTIN Format',
        farmerFriendlyDetail: 'GSTIN is optional, but when provided it must be a valid 15-character Indian GSTIN.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      const existingRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_seller_profiles
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC LIMIT 1`,
        [actor.tenantId]
      );
      const existing = existingRes.rows[0];

      const operatingStates =
        dto.operatingStates && dto.operatingStates.length > 0
          ? dto.operatingStates.map((s) => s.trim().toUpperCase()).filter(Boolean)
          : [stateCode];

      const farmerGroupId = dto.farmerGroupId ? this.assertUuid(dto.farmerGroupId, 'farmer group') : null;

      let savedRow: QueryResultRow;
      if (existing) {
        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.agri_input_seller_profiles
           SET seller_type = $1,
               business_name = $2,
               legal_entity_name = $3,
               contact_person_name = $4,
               contact_phone_e164 = $5,
               contact_email = $6,
               gstin = $7,
               business_address = $8,
               district = $9,
               state_code = $10,
               pincode = $11,
               operating_states_json = $12::JSONB,
               farmer_group_id = $13::UUID,
               version = version + 1,
               updated_at = clock_timestamp()
           WHERE id = $14::UUID AND tenant_id = $15::UUID
           RETURNING *`,
          [
            dto.sellerType,
            businessName.slice(0, 180),
            dto.legalEntityName?.trim().slice(0, 200) || null,
            contactPersonName.slice(0, 160),
            contactPhone.slice(0, 32),
            dto.contactEmail?.trim().slice(0, 160) || null,
            cleanGstin,
            businessAddress.slice(0, 600),
            district.slice(0, 120),
            stateCode.slice(0, 24),
            dto.pincode?.trim().slice(0, 12) || null,
            JSON.stringify(operatingStates),
            farmerGroupId,
            String(existing.id),
            actor.tenantId,
          ]
        );
        savedRow = upd.rows[0];
      } else {
        const sellerId = generateUuidV7();
        const publicDisplayId = buildPublicDisplayId('KRS', stateCode, 'SLR', sellerId);
        const ins = await tx.query<QueryResultRow>(
          `INSERT INTO public.agri_input_seller_profiles (
             id, tenant_id, owner_user_id, public_display_id, seller_type,
             business_name, legal_entity_name, contact_person_name,
             contact_phone_e164, contact_email, gstin,
             business_address, district, state_code, pincode,
             operating_states_json, verification_status, farmer_group_id
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4, $5,
             $6, $7, $8,
             $9, $10, $11,
             $12, $13, $14, $15,
             $16::JSONB, 'DRAFT', $17::UUID
           ) RETURNING *`,
          [
            sellerId,
            actor.tenantId,
            info.userId,
            publicDisplayId,
            dto.sellerType,
            businessName.slice(0, 180),
            dto.legalEntityName?.trim().slice(0, 200) || null,
            contactPersonName.slice(0, 160),
            contactPhone.slice(0, 32),
            dto.contactEmail?.trim().slice(0, 160) || null,
            cleanGstin,
            businessAddress.slice(0, 600),
            district.slice(0, 120),
            stateCode.slice(0, 24),
            dto.pincode?.trim().slice(0, 12) || null,
            JSON.stringify(operatingStates),
            farmerGroupId,
          ]
        );
        savedRow = ins.rows[0];
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_SELLER',
        entityId: String(savedRow.id),
        actionType: existing ? 'AGRI_INPUT_SELLER_UPDATED' : 'AGRI_INPUT_SELLER_CREATED',
        summaryText: `Seller profile "${businessName}" (${dto.sellerType}) saved`,
        payload: { sellerType: dto.sellerType, stateCode, gstinProvided: Boolean(cleanGstin) },
      });

      return this.hydrateMySellerProfileInTx(tx, actor.tenantId, savedRow);
    });
  }

  private async hydrateMySellerProfileInTx(
    tx: TenantTransactionClient,
    tenantId: string,
    sellerRow: QueryResultRow
  ): Promise<AgriInputSellerProfileDto> {
    const sellerId = String(sellerRow.id);
    const licRes = await tx.query<QueryResultRow>(
      `SELECT * FROM public.agri_input_seller_licences
       WHERE seller_profile_id = $1::UUID AND tenant_id = $2::UUID
       ORDER BY valid_until DESC`,
      [sellerId, tenantId]
    );
    const licences = licRes.rows.map((r) => this.mapLicenceRow(r));
    const licenceIds = licences.map((l) => l.id);

    const docRes = await tx.query<QueryResultRow>(
      `SELECT * FROM public.agri_input_documents
       WHERE tenant_id = $1::UUID
         AND (
           (entity_type = 'SELLER_PROFILE' AND entity_id = $2::UUID)
           OR (entity_type = 'SELLER_LICENCE' AND entity_id = ANY($3::UUID[]))
         )
       ORDER BY created_at DESC`,
      [tenantId, sellerId, licenceIds.length > 0 ? licenceIds : ['00000000-0000-0000-0000-000000000000']]
    );
    const docs = docRes.rows.map((r) => this.mapDocumentRow(r));

    return this.mapSellerRow(sellerRow, licences, docs);
  }

  public async getMySellerProfile(actor: RequestActorContext): Promise<AgriInputSellerProfileDto | null> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_seller_profiles
         WHERE tenant_id = $1::UUID
         ORDER BY created_at DESC LIMIT 1`,
        [actor.tenantId]
      );
      if (!res.rows[0]) return null;
      return this.hydrateMySellerProfileInTx(tx, actor.tenantId, res.rows[0]);
    });
  }

  public async addSellerLicence(
    actor: RequestActorContext,
    dto: AddSellerLicenceRequestDto
  ): Promise<AgriInputSellerLicenceDto> {
    const sellerProfileId = this.assertUuid(dto.sellerProfileId, 'seller profile');
    if (!VALID_LICENCE_TYPES.has(dto.licenceType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_LICENCE_TYPE',
        title: 'Invalid Licence Type',
        farmerFriendlyDetail: 'Select a valid statutory licence or registration type.',
      });
    }
    const licenceNumber = (dto.licenceNumber ?? '').trim();
    const issuingAuthority = (dto.issuingAuthority ?? '').trim();
    const validFrom = this.assertIsoDate(dto.validFrom, 'validFrom');
    const validUntil = this.assertIsoDate(dto.validUntil, 'validUntil');
    if (!licenceNumber || !issuingAuthority || validUntil < validFrom) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_LICENCE_DETAILS',
        title: 'Invalid Licence Details',
        farmerFriendlyDetail: 'Provide licence number, issuing authority, and valid date range.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const sellerRes = await tx.query<QueryResultRow>(
        `SELECT id FROM public.agri_input_seller_profiles
         WHERE id = $1::UUID AND tenant_id = $2::UUID`,
        [sellerProfileId, actor.tenantId]
      );
      if (!sellerRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SELLER_PROFILE_NOT_FOUND',
          title: 'Seller Profile Not Found',
          farmerFriendlyDetail: 'Create your seller profile before adding licences.',
        });
      }

      const licId = generateUuidV7();
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.agri_input_seller_licences (
           id, seller_profile_id, tenant_id, licence_type, licence_number,
           issuing_authority, applicable_state_code, valid_from, valid_until,
           verification_status
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4, $5,
           $6, $7, $8::DATE, $9::DATE, 'PENDING'
         ) RETURNING *`,
        [
          licId,
          sellerProfileId,
          actor.tenantId,
          dto.licenceType,
          licenceNumber.slice(0, 120),
          issuingAuthority.slice(0, 200),
          (dto.applicableStateCode?.trim().toUpperCase() || 'ALL_INDIA').slice(0, 24),
          validFrom,
          validUntil,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_SELLER_LICENCE',
        entityId: licId,
        actionType: 'AGRI_INPUT_LICENCE_ADDED',
        summaryText: `Added ${dto.licenceType} (${licenceNumber}) issued by ${issuingAuthority}`,
        payload: { sellerProfileId, licenceType: dto.licenceType, validFrom, validUntil },
      });

      return this.mapLicenceRow(ins.rows[0]);
    });
  }

  public async submitSellerForVerification(
    actor: RequestActorContext,
    sellerProfileId: string
  ): Promise<AgriInputSellerProfileDto> {
    const cleanSellerId = this.assertUuid(sellerProfileId, 'seller profile');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_seller_profiles
         WHERE id = $1::UUID AND tenant_id = $2::UUID FOR UPDATE`,
        [cleanSellerId, actor.tenantId]
      );
      const seller = res.rows[0];
      if (!seller) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SELLER_PROFILE_NOT_FOUND',
          title: 'Seller Profile Not Found',
          farmerFriendlyDetail: 'Seller profile could not be found in your workspace.',
        });
      }
      const status = String(seller.verification_status);
      if (!['DRAFT', 'REJECTED', 'EXPIRED'].includes(status)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INVALID_SELLER_TRANSITION',
          title: 'Cannot Submit Profile',
          farmerFriendlyDetail: `Seller profile in status ${status} cannot be re-submitted.`,
        });
      }

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.agri_input_seller_profiles
         SET verification_status = 'SUBMITTED',
             submitted_at = clock_timestamp(),
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE id = $1::UUID AND tenant_id = $2::UUID
         RETURNING *`,
        [cleanSellerId, actor.tenantId]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_SELLER',
        entityId: cleanSellerId,
        actionType: 'AGRI_INPUT_SELLER_SUBMITTED',
        summaryText: `Seller profile "${String(seller.business_name)}" submitted for compliance verification`,
        payload: { fromStatus: status, toStatus: 'SUBMITTED' },
      });

      return this.hydrateMySellerProfileInTx(tx, actor.tenantId, upd.rows[0]);
    });
  }

  public async uploadDocument(
    actor: RequestActorContext,
    dto: UploadAgriInputDocumentRequestDto
  ): Promise<AgriInputDocumentDto> {
    const entityId = this.assertUuid(dto.entityId, 'entity');
    const mime = (dto.mimeType ?? '').trim().toLowerCase();
    if (!VALID_DOC_MIMES.has(mime)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_UNSUPPORTED_DOCUMENT_TYPE',
        title: 'Unsupported File Format',
        farmerFriendlyDetail: 'Only PDF, JPEG, PNG, and WEBP compliance documents are supported.',
      });
    }
    const cleanBase64 = (dto.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    const contentBytes = Buffer.from(cleanBase64, 'base64');
    if (contentBytes.length === 0 || contentBytes.length > 5 * 1024 * 1024) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DOCUMENT_SIZE',
        title: 'Invalid File Size',
        farmerFriendlyDetail: 'Uploaded document must be non-empty and under 5 MB.',
      });
    }

    const title = (dto.documentTitle ?? '').trim() || 'Compliance Document';
    const safeFileName = (dto.fileName || 'document.bin')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      // Verify entity ownership in caller's tenant
      if (dto.entityType === 'SELLER_PROFILE') {
        const chk = await tx.query(`SELECT id FROM public.agri_input_seller_profiles WHERE id = $1::UUID AND tenant_id = $2::UUID`, [entityId, actor.tenantId]);
        if (!chk.rows[0]) {
          throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ENTITY_NOT_FOUND', title: 'Seller Not Found', farmerFriendlyDetail: 'Seller profile not found in your workspace.' });
        }
      } else if (dto.entityType === 'SELLER_LICENCE') {
        const chk = await tx.query(`SELECT id FROM public.agri_input_seller_licences WHERE id = $1::UUID AND tenant_id = $2::UUID`, [entityId, actor.tenantId]);
        if (!chk.rows[0]) {
          throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ENTITY_NOT_FOUND', title: 'Licence Not Found', farmerFriendlyDetail: 'Licence record not found in your workspace.' });
        }
      } else if (dto.entityType === 'PRODUCT') {
        const chk = await tx.query(`SELECT id FROM public.agri_input_products WHERE id = $1::UUID AND tenant_id = $2::UUID`, [entityId, actor.tenantId]);
        if (!chk.rows[0]) {
          throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ENTITY_NOT_FOUND', title: 'Product Not Found', farmerFriendlyDetail: 'Product not found in your workspace.' });
        }
      } else if (dto.entityType === 'COMPLAINT') {
        const chk = await tx.query(
          `SELECT id FROM public.agri_input_product_complaints
           WHERE id = $1::UUID AND (buyer_tenant_id = $2::UUID OR seller_tenant_id = $2::UUID)
           UNION ALL
           SELECT id FROM public.marketplace_orders
           WHERE id = $1::UUID AND marketplace_domain = 'AGRI_INPUTS'
             AND (buyer_tenant_id = $2::UUID OR farmer_tenant_id = $2::UUID)
           LIMIT 1`,
          [entityId, actor.tenantId]
        );
        if (!chk.rows[0]) {
          throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ENTITY_NOT_FOUND', title: 'Order or Complaint Not Found', farmerFriendlyDetail: 'Complaint or agricultural inputs order not found in your workspace.' });
        }
      }

      const docId = generateUuidV7();
      const sha256Checksum = createHash('sha256').update(contentBytes).digest('hex');
      const objectKey = `agri-inputs/${actor.tenantId}/${dto.entityType.toLowerCase()}/${docId}_${safeFileName}`;

      const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
      await storagePort.putObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        content: contentBytes,
        mimeType: mime,
        expectedSha256: sha256Checksum,
        idempotencyKey: `agri-input-doc-${docId}-${sha256Checksum}`,
        metadata: {
          documentId: docId,
          entityType: dto.entityType,
          documentType: dto.documentType,
        },
      });
      await this.db.syncDiskObjectsIntoDatabaseBlobs();

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.agri_input_documents (
           id, tenant_id, entity_type, entity_id, document_type,
           document_title, original_filename, mime_type, byte_size,
           sha256_checksum, storage_object_key, uploaded_by_user_id, verification_status
         ) VALUES (
           $1::UUID, $2::UUID, $3, $4::UUID, $5,
           $6, $7, $8, $9,
           $10, $11, $12::UUID, 'UPLOADED'
         ) RETURNING *`,
        [
          docId,
          actor.tenantId,
          dto.entityType,
          entityId,
          dto.documentType,
          title.slice(0, 200),
          safeFileName,
          mime,
          contentBytes.length,
          sha256Checksum,
          objectKey,
          info.userId,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_DOCUMENT',
        entityId: docId,
        actionType: 'AGRI_INPUT_DOCUMENT_UPLOADED',
        summaryText: `Uploaded private document "${title}" (${dto.documentType}) for ${dto.entityType}`,
        payload: { entityType: dto.entityType, entityId, documentType: dto.documentType, sha256Checksum },
      });

      return this.mapDocumentRow(ins.rows[0]);
    });
  }

  public async downloadDocument(
    actor: RequestActorContext,
    documentId: string
  ): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly fileName: string;
    readonly sha256Checksum: string;
  }> {
    const cleanDocId = this.assertUuid(documentId, 'document');
    const docRow = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      // 1. Try caller's own tenant via RLS
      const ownRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_documents WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
        [cleanDocId, actor.tenantId]
      );
      if (ownRes.rows[0]) return ownRes.rows[0];

      // 2. Authorised admins may inspect private compliance docs via controlled SECURITY DEFINER routine
      if (info.isAdmin) {
        const admRes = await tx.query<{ doc: QueryResultRow | null }>(
          `SELECT public.app_gc15_admin_get_document($1::UUID) AS doc`,
          [cleanDocId]
        );
        if (admRes.rows[0]?.doc) return admRes.rows[0].doc;
      }

      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_AGRI_INPUT_DOCUMENT_NOT_FOUND',
        title: 'Document Not Found',
        farmerFriendlyDetail: 'The requested private document was not found or you do not have permission to access it.',
      });
    });

    const storagePort = this.integrations.getPort('FILE_OBJECT_STORAGE');
    const ownerTenantId = String(docRow.tenant_id);
    const objectKey = String(docRow.storage_object_key);
    const expectedSha = String(docRow.sha256_checksum);

    let buffer: Buffer | null = null;
    try {
      const obj = await storagePort.getObject({
        tenantId: ownerTenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
      });
      buffer = Buffer.from(obj.content);
    } catch {
      const scopedKey = `${ownerTenantId}/media-evidence/${objectKey}`;
      const recovered = await this.db.recoverObjectBinaryIfMissing(scopedKey);
      if (recovered) {
        buffer = Buffer.from(recovered);
      }
    }

    if (!buffer) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_DOCUMENT_BINARY_UNAVAILABLE',
        title: 'Document Unavailable',
        farmerFriendlyDetail: 'The document binary could not be retrieved.',
      });
    }

    return {
      buffer,
      mimeType: String(docRow.mime_type),
      fileName: String(docRow.original_filename),
      sha256Checksum: expectedSha,
    };
  }

  public async adminReviewSeller(
    actor: RequestActorContext,
    sellerProfileId: string,
    dto: AdminReviewSellerRequestDto
  ): Promise<AgriInputSellerProfileDto> {
    const cleanId = this.assertUuid(sellerProfileId, 'seller profile');
    const expiresAt = dto.expiresAt ? this.assertIsoDate(dto.expiresAt, 'expiresAt') : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const res = await tx.query<{ result: QueryResultRow | null }>(
        `SELECT public.app_gc15_admin_review_seller(
           $1::UUID, $2::VARCHAR, $3::TEXT, $4::TEXT, $5::DATE, $6::UUID
         ) AS result`,
        [
          cleanId,
          dto.verificationStatus,
          dto.verificationNotes?.trim() || null,
          dto.rejectionOrSuspensionReason?.trim() || null,
          expiresAt,
          info.userId,
        ]
      );
      const updated = res.rows[0]?.result;
      if (!updated) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SELLER_PROFILE_NOT_FOUND',
          title: 'Seller Not Found',
          farmerFriendlyDetail: 'The specified seller profile does not exist.',
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_SELLER',
        entityId: cleanId,
        actionType: `AGRI_INPUT_SELLER_${dto.verificationStatus}`,
        summaryText: `Admin changed seller "${String(updated.business_name)}" verification status to ${dto.verificationStatus}`,
        payload: { sellerId: cleanId, newStatus: dto.verificationStatus, reason: dto.rejectionOrSuspensionReason ?? null },
      });

      await this.emitNotification(tx, {
        recipientTenantId: String(updated.tenant_id),
        recipientUserId: String(updated.owner_user_id),
        recipientRole: 'FARMER',
        notificationType: 'INPUT_SELLER_VERIFICATION_UPDATED',
        entityType: 'AGRI_INPUT_SELLER',
        entityId: cleanId,
        titleEn: `Seller verification status: ${dto.verificationStatus}`,
        bodyEn: `Your agricultural inputs seller profile "${String(updated.business_name)}" is now ${dto.verificationStatus}.`,
        restoreTenantId: actor.tenantId,
      });

      return this.mapSellerRow(updated);
    });
  }

  public async adminReviewLicence(
    actor: RequestActorContext,
    licenceId: string,
    dto: AdminReviewLicenceRequestDto
  ): Promise<AgriInputSellerLicenceDto> {
    const cleanId = this.assertUuid(licenceId, 'licence');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const res = await tx.query<{ result: QueryResultRow | null }>(
        `SELECT public.app_gc15_admin_review_licence($1::UUID, $2::VARCHAR, $3::TEXT, $4::UUID) AS result`,
        [cleanId, dto.verificationStatus, dto.verificationNotes?.trim() || null, info.userId]
      );
      const updated = res.rows[0]?.result;
      if (!updated) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_LICENCE_NOT_FOUND',
          title: 'Licence Not Found',
          farmerFriendlyDetail: 'The specified seller licence could not be found.',
        });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_SELLER_LICENCE',
        entityId: cleanId,
        actionType: `AGRI_INPUT_LICENCE_${dto.verificationStatus}`,
        summaryText: `Admin marked licence ${String(updated.licence_number)} as ${dto.verificationStatus}`,
        payload: { licenceId: cleanId, newStatus: dto.verificationStatus },
      });

      return this.mapLicenceRow(updated);
    });
  }

  // ============================================================================
  // 3. CATEGORY-AWARE PRODUCT CATALOGUE, COMPLIANCE GATES & LIFECYCLE
  // ============================================================================

  private async evaluateProductComplianceInTx(
    tx: TenantTransactionClient,
    detail: {
      product: QueryResultRow;
      category: QueryResultRow;
      seller: QueryResultRow;
      licences: QueryResultRow[];
      productDocuments: QueryResultRow[];
    }
  ): Promise<{ readonly compliant: boolean; readonly missingRequirements: readonly string[] }> {
    const missing: string[] = [];
    const today = new Date().toISOString().slice(0, 10);
    const { product, category, seller, licences, productDocuments } = detail;

    // 1. Seller verification & expiry check
    if (String(seller.verification_status) !== 'VERIFIED' || !seller.is_active) {
      missing.push(`Seller must be VERIFIED (current status: ${String(seller.verification_status)})`);
    }
    const sellerExp = toDateStrOrNull(seller.expires_at);
    if (sellerExp && sellerExp < today) {
      missing.push(`Seller verification expired on ${sellerExp}`);
    }

    // 2. Collect category + applicable state compliance rules
    const applicableStates = toStringArray(product.applicable_states_json);
    const rulesRes = await tx.query<QueryResultRow>(
      `SELECT * FROM public.agri_input_compliance_rules
       WHERE category_id = $1::UUID AND is_active = TRUE`,
      [String(category.id)]
    );
    const matchingRules = rulesRes.rows.filter((r) => {
      const ruleState = String(r.state_code);
      return (
        ruleState === 'ALL_INDIA' ||
        applicableStates.includes('ALL_INDIA') ||
        applicableStates.includes(ruleState) ||
        String(seller.state_code) === ruleState
      );
    });

    const requiredAttrs = new Set<string>(toStringArray(category.mandatory_attributes_json));
    const requiredLicences = new Set<string>(toStringArray(category.required_seller_licence_types_json));
    const requiredDocs = new Set<string>(toStringArray(category.required_product_doc_types_json));
    for (const rule of matchingRules) {
      for (const a of toStringArray(rule.mandatory_attributes_json)) requiredAttrs.add(a);
      for (const l of toStringArray(rule.required_licence_types_json)) requiredLicences.add(l);
      for (const d of toStringArray(rule.required_product_doc_types_json)) requiredDocs.add(d);
    }

    // 3. Validate mandatory attributes
    const specs =
      product.specifications_json && typeof product.specifications_json === 'object'
        ? (product.specifications_json as Record<string, unknown>)
        : {};
    for (const attr of requiredAttrs) {
      const val = specs[attr];
      if (val === undefined || val === null || String(val).trim() === '') {
        missing.push(`Missing mandatory category attribute: ${attr}`);
      }
    }

    // 4. Validate batch & mfg/expiry dates
    if (Boolean(category.requires_batch_number) && (!product.batch_number || String(product.batch_number).trim() === '')) {
      missing.push('Batch / lot number is mandatory for this category');
    }
    const mfgDate = toDateStrOrNull(product.manufacturing_date);
    const expDate = toDateStrOrNull(product.expiry_date);
    if (Boolean(category.requires_mfg_expiry_dates)) {
      if (!mfgDate) missing.push('Manufacturing date is mandatory for this category');
      if (!expDate) missing.push('Expiry date is mandatory for this category');
    }
    if (expDate && expDate < today) {
      missing.push(`Product batch expired on ${expDate}`);
    }

    // 5. Validate required verified & non-expired seller licences
    for (const licType of requiredLicences) {
      const validLic = licences.find((l) => {
        const validUntil = toDateStrOrNull(l.valid_until) ?? '1970-01-01';
        return (
          String(l.licence_type) === licType &&
          String(l.verification_status) === 'VERIFIED' &&
          validUntil >= today
        );
      });
      if (!validLic) {
        missing.push(`Missing valid, verified, non-expired seller licence: ${licType}`);
      }
    }

    // 6. Validate required product compliance documents (non-rejected)
    for (const docType of requiredDocs) {
      const validDoc = productDocuments.find(
        (d) => String(d.document_type) === docType && String(d.verification_status) !== 'REJECTED'
      );
      if (!validDoc) {
        missing.push(`Missing mandatory product compliance document: ${docType}`);
      }
    }

    return { compliant: missing.length === 0, missingRequirements: missing };
  }

  public async upsertProduct(
    actor: RequestActorContext,
    dto: UpsertAgriInputProductRequestDto
  ): Promise<AgriInputProductDto> {
    const sellerProfileId = this.assertUuid(dto.sellerProfileId, 'seller profile');
    const categoryId = this.assertUuid(dto.categoryId, 'category');
    if (!VALID_PACK_UNITS.has(dto.packSizeUnit)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PACK_UNIT',
        title: 'Invalid Pack Unit',
        farmerFriendlyDetail: 'Select a valid pack size unit.',
      });
    }
    if (!Number.isInteger(dto.unitPricePaise) || dto.unitPricePaise <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_PRICE',
        title: 'Invalid Price',
        farmerFriendlyDetail: 'Product unit price must be greater than zero.',
      });
    }
    if (!Number.isInteger(dto.availableStockUnits) || dto.availableStockUnits < 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_STOCK',
        title: 'Invalid Stock Quantity',
        farmerFriendlyDetail: 'Available stock units must be zero or a positive integer.',
      });
    }

    const mfgDate = dto.manufacturingDate ? this.assertIsoDate(dto.manufacturingDate, 'manufacturingDate') : null;
    const expDate = dto.expiryDate ? this.assertIsoDate(dto.expiryDate, 'expiryDate') : null;
    if (mfgDate && expDate && expDate < mfgDate) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_EXPIRY_DATE',
        title: 'Invalid Expiry Date',
        farmerFriendlyDetail: 'Expiry date cannot be earlier than manufacturing date.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      const sellerRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_seller_profiles
         WHERE id = $1::UUID AND tenant_id = $2::UUID`,
        [sellerProfileId, actor.tenantId]
      );
      const seller = sellerRes.rows[0];
      if (!seller) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_SELLER_PROFILE_NOT_FOUND',
          title: 'Seller Profile Not Found',
          farmerFriendlyDetail: 'You must create a seller profile before listing agricultural inputs.',
        });
      }

      const catRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_categories WHERE id = $1::UUID AND is_active = TRUE`,
        [categoryId]
      );
      const cat = catRes.rows[0];
      if (!cat) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_CATEGORY_NOT_FOUND',
          title: 'Category Not Found',
          farmerFriendlyDetail: 'The selected agricultural input category is invalid or inactive.',
        });
      }

      const gstRateBps = dto.gstRateBps ?? toNum(cat.default_gst_rate_bps);
      const deliveryPaise = Math.max(0, Math.round(dto.deliveryChargePerPackPaise ?? 0));
      const minQty = Math.max(1, Math.round(dto.minOrderQuantity ?? 1));
      const maxQty = dto.maxOrderQuantity ? Math.max(minQty, Math.round(dto.maxOrderQuantity)) : null;
      const applicableStates =
        dto.applicableStates && dto.applicableStates.length > 0
          ? dto.applicableStates.map((s) => s.trim().toUpperCase())
          : ['ALL_INDIA'];

      let saved: QueryResultRow;
      if (dto.id) {
        const cleanProdId = this.assertUuid(dto.id, 'product');
        const upd = await tx.query<QueryResultRow>(
          `UPDATE public.agri_input_products
           SET category_id = $1::UUID,
               subcategory_name = $2,
               sku_code = $3,
               product_name = $4,
               product_name_hi = $5,
               product_name_mr = $6,
               brand_name = $7,
               manufacturer_name = $8,
               description = $9,
               specifications_json = $10::JSONB,
               composition_text = $11,
               pack_size_value = $12,
               pack_size_unit = $13,
               pack_size_label = $14,
               unit_price_paise = $15::BIGINT,
               gst_rate_bps = $16,
               delivery_charge_per_pack_paise = $17::BIGINT,
               min_order_quantity = $18,
               max_order_quantity = $19,
               available_stock_units = $20,
               batch_number = $21,
               manufacturing_date = $22::DATE,
               expiry_date = $23::DATE,
               storage_instructions = $24,
               handling_precautions = $25,
               usage_instructions = $26,
               safety_warnings = $27,
               applicable_states_json = $28::JSONB,
               linked_licence_ids_json = $29::JSONB,
               seller_claims_organic_marketing = $30,
               version = version + 1,
               updated_at = clock_timestamp()
           WHERE id = $31::UUID AND tenant_id = $32::UUID AND seller_profile_id = $33::UUID
           RETURNING *`,
          [
            categoryId,
            dto.subcategoryName?.trim() || null,
            dto.skuCode.trim().slice(0, 64),
            dto.productName.trim().slice(0, 200),
            dto.productNameHi?.trim().slice(0, 200) || null,
            dto.productNameMr?.trim().slice(0, 200) || null,
            dto.brandName.trim().slice(0, 160),
            dto.manufacturerName.trim().slice(0, 180),
            dto.description.trim().slice(0, 2000),
            JSON.stringify(dto.specifications ?? {}),
            dto.compositionText.trim().slice(0, 1200),
            dto.packSizeValue,
            dto.packSizeUnit,
            dto.packSizeLabel.trim().slice(0, 80),
            dto.unitPricePaise,
            gstRateBps,
            deliveryPaise,
            minQty,
            maxQty,
            dto.availableStockUnits,
            dto.batchNumber?.trim().slice(0, 100) || null,
            mfgDate,
            expDate,
            dto.storageInstructions?.trim() || null,
            dto.handlingPrecautions?.trim() || null,
            dto.usageInstructions?.trim() || null,
            dto.safetyWarnings?.trim() || null,
            JSON.stringify(applicableStates),
            JSON.stringify(dto.linkedLicenceIds ?? []),
            Boolean(dto.sellerClaimsOrganicMarketing),
            cleanProdId,
            actor.tenantId,
            sellerProfileId,
          ]
        );
        if (!upd.rows[0]) {
          throwFarmerDomainError({
            status: HttpStatus.NOT_FOUND,
            errorCode: 'ERR_PRODUCT_NOT_FOUND',
            title: 'Product Not Found',
            farmerFriendlyDetail: 'The agricultural input product could not be found in your catalogue.',
          });
        }
        saved = upd.rows[0];
      } else {
        const prodId = generateUuidV7();
        const publicDisplayId = buildPublicDisplayId('KRS', String(seller.state_code), 'INP', prodId);
        // NOTE: pgs_india_eligibility_status & npop_eligibility_status ALWAYS start as UNKNOWN_UNDER_REVIEW
        // regardless of sellerClaimsOrganicMarketing. Never assume organic marketing = scheme-permitted!
        const ins = await tx.query<QueryResultRow>(
          `INSERT INTO public.agri_input_products (
             id, tenant_id, seller_profile_id, category_id, subcategory_name,
             public_display_id, sku_code, product_name, product_name_hi, product_name_mr,
             brand_name, manufacturer_name, description, specifications_json, composition_text,
             pack_size_value, pack_size_unit, pack_size_label,
             unit_price_paise, gst_rate_bps, delivery_charge_per_pack_paise,
             min_order_quantity, max_order_quantity, available_stock_units,
             batch_number, manufacturing_date, expiry_date,
             storage_instructions, handling_precautions, usage_instructions, safety_warnings,
             applicable_states_json, linked_licence_ids_json,
             listing_status, seller_claims_organic_marketing,
             pgs_india_eligibility_status, npop_eligibility_status
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5,
             $6, $7, $8, $9, $10,
             $11, $12, $13, $14::JSONB, $15,
             $16, $17, $18,
             $19::BIGINT, $20, $21::BIGINT,
             $22, $23, $24,
             $25, $26::DATE, $27::DATE,
             $28, $29, $30, $31,
             $32::JSONB, $33::JSONB,
             'DRAFT', $34,
             'UNKNOWN_UNDER_REVIEW', 'UNKNOWN_UNDER_REVIEW'
           ) RETURNING *`,
          [
            prodId,
            actor.tenantId,
            sellerProfileId,
            categoryId,
            dto.subcategoryName?.trim() || null,
            publicDisplayId,
            dto.skuCode.trim().slice(0, 64),
            dto.productName.trim().slice(0, 200),
            dto.productNameHi?.trim().slice(0, 200) || null,
            dto.productNameMr?.trim().slice(0, 200) || null,
            dto.brandName.trim().slice(0, 160),
            dto.manufacturerName.trim().slice(0, 180),
            dto.description.trim().slice(0, 2000),
            JSON.stringify(dto.specifications ?? {}),
            dto.compositionText.trim().slice(0, 1200),
            dto.packSizeValue,
            dto.packSizeUnit,
            dto.packSizeLabel.trim().slice(0, 80),
            dto.unitPricePaise,
            gstRateBps,
            deliveryPaise,
            minQty,
            maxQty,
            dto.availableStockUnits,
            dto.batchNumber?.trim().slice(0, 100) || null,
            mfgDate,
            expDate,
            dto.storageInstructions?.trim() || null,
            dto.handlingPrecautions?.trim() || null,
            dto.usageInstructions?.trim() || null,
            dto.safetyWarnings?.trim() || null,
            JSON.stringify(applicableStates),
            JSON.stringify(dto.linkedLicenceIds ?? []),
            Boolean(dto.sellerClaimsOrganicMarketing),
          ]
        );
        saved = ins.rows[0];
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_PRODUCT',
        entityId: String(saved.id),
        actionType: dto.id ? 'AGRI_INPUT_PRODUCT_UPDATED' : 'AGRI_INPUT_PRODUCT_CREATED',
        summaryText: `Saved agricultural input product "${String(saved.product_name)}" (SKU ${String(saved.sku_code)})`,
        payload: { categoryCode: String(cat.category_code), unitPricePaise: dto.unitPricePaise, availableStockUnits: dto.availableStockUnits },
      });

      return this.mapProductRow(saved, { category: cat, seller });
    });
  }

  public async listMySellerProducts(actor: RequestActorContext): Promise<AgriInputProductDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT p.*, c.category_code AS _cat_code, c.category_name AS _cat_name
         FROM public.agri_input_products p
         INNER JOIN public.agri_input_categories c ON c.id = p.category_id
         WHERE p.tenant_id = $1::UUID
         ORDER BY p.updated_at DESC`,
        [actor.tenantId]
      );
      return res.rows.map((r) =>
        this.mapProductRow(r, {
          category: { category_code: r._cat_code, category_name: r._cat_name },
        })
      );
    });
  }

  public async updateProductLifecycle(
    actor: RequestActorContext,
    productId: string,
    dto: UpdateProductLifecycleRequestDto
  ): Promise<AgriInputProductDto> {
    const cleanId = this.assertUuid(productId, 'product');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const prodRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_products WHERE id = $1::UUID AND tenant_id = $2::UUID FOR UPDATE`,
        [cleanId, actor.tenantId]
      );
      const product = prodRes.rows[0];
      if (!product) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCT_NOT_FOUND',
          title: 'Product Not Found',
          farmerFriendlyDetail: 'The specified product was not found in your seller catalogue.',
        });
      }

      const currentStatus = String(product.listing_status) as AgriInputProductListingStatus;
      const target = dto.targetStatus;

      // Sellers CANNOT self-publish from DRAFT/REJECTED/SUSPENDED directly — must go through PENDING_REVIEW -> Admin approval!
      if (target === 'PUBLISHED' && currentStatus !== 'PAUSED' && currentStatus !== 'OUT_OF_STOCK') {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_ADMIN_APPROVAL_REQUIRED_TO_PUBLISH',
          title: 'Admin Approval Required',
          farmerFriendlyDetail: 'New or rejected products must be submitted for compliance review before publishing.',
        });
      }

      if (target === 'PENDING_REVIEW' || target === 'PUBLISHED') {
        const detailRes = await tx.query<{ detail: Record<string, unknown> | null }>(
          `SELECT public.app_gc15_get_product_detail($1::UUID, TRUE) AS detail`,
          [cleanId]
        );
        const detail = detailRes.rows[0]?.detail;
        if (!detail) {
          throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_PRODUCT_NOT_FOUND', title: 'Product Not Found', farmerFriendlyDetail: 'Product details unavailable.' });
        }
        const compliance = await this.evaluateProductComplianceInTx(tx, {
          product: detail.product as QueryResultRow,
          category: detail.category as QueryResultRow,
          seller: detail.seller as QueryResultRow,
          licences: (detail.licences as QueryResultRow[]) ?? [],
          productDocuments: (detail.productDocuments as QueryResultRow[]) ?? [],
        });
        if (!compliance.compliant) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INPUT_COMPLIANCE_INCOMPLETE',
            title: 'Compliance Requirements Incomplete',
            farmerFriendlyDetail: `Cannot transition to ${target}: ${compliance.missingRequirements.join('; ')}`,
          });
        }
      }

      const nextStock =
        dto.availableStockUnits !== undefined && Number.isInteger(dto.availableStockUnits) && dto.availableStockUnits >= 0
          ? dto.availableStockUnits
          : toNum(product.available_stock_units);

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.agri_input_products
         SET listing_status = $1,
             available_stock_units = $2,
             review_notes = COALESCE($3, review_notes),
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE id = $4::UUID AND tenant_id = $5::UUID
         RETURNING *`,
        [target, nextStock, dto.notes?.trim() || null, cleanId, actor.tenantId]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_PRODUCT',
        entityId: cleanId,
        actionType: `AGRI_INPUT_PRODUCT_${target}`,
        summaryText: `Seller transitioned product "${String(product.product_name)}" from ${currentStatus} to ${target}`,
        payload: { fromStatus: currentStatus, toStatus: target, availableStockUnits: nextStock },
      });

      return this.mapProductRow(upd.rows[0]);
    });
  }

  public async adminReviewProduct(
    actor: RequestActorContext,
    productId: string,
    dto: AdminReviewProductRequestDto
  ): Promise<AgriInputProductDto> {
    const cleanId = this.assertUuid(productId, 'product');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const detailRes = await tx.query<{ detail: Record<string, unknown> | null }>(
        `SELECT public.app_gc15_get_product_detail($1::UUID, TRUE) AS detail`,
        [cleanId]
      );
      const detail = detailRes.rows[0]?.detail;
      if (!detail) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCT_NOT_FOUND',
          title: 'Product Not Found',
          farmerFriendlyDetail: 'The specified product was not found.',
        });
      }

      if (dto.targetStatus === 'PUBLISHED') {
        const compliance = await this.evaluateProductComplianceInTx(tx, {
          product: detail.product as QueryResultRow,
          category: detail.category as QueryResultRow,
          seller: detail.seller as QueryResultRow,
          licences: (detail.licences as QueryResultRow[]) ?? [],
          productDocuments: (detail.productDocuments as QueryResultRow[]) ?? [],
        });
        if (!compliance.compliant) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INPUT_COMPLIANCE_INCOMPLETE',
            title: 'Compliance Verification Failed',
            farmerFriendlyDetail: `Cannot publish product: ${compliance.missingRequirements.join('; ')}`,
          });
        }
      }

      const res = await tx.query<{ result: QueryResultRow | null }>(
        `SELECT public.app_gc15_admin_review_product($1::UUID, $2::VARCHAR, $3::TEXT, $4::UUID) AS result`,
        [cleanId, dto.targetStatus, dto.reviewNotes?.trim() || null, info.userId]
      );
      const updated = res.rows[0]?.result;
      if (!updated) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_PRODUCT_NOT_FOUND', title: 'Product Not Found', farmerFriendlyDetail: 'Product update failed.' });
      }

      const seller = detail.seller as QueryResultRow;
      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_PRODUCT',
        entityId: cleanId,
        actionType: `AGRI_INPUT_PRODUCT_ADMIN_${dto.targetStatus}`,
        summaryText: `Admin marked product "${String(updated.product_name)}" as ${dto.targetStatus}`,
        payload: { productId: cleanId, targetStatus: dto.targetStatus, reviewNotes: dto.reviewNotes ?? null },
      });

      await this.emitNotification(tx, {
        recipientTenantId: String(seller.tenant_id),
        recipientUserId: String(seller.owner_user_id),
        recipientRole: 'FARMER',
        notificationType: 'INPUT_PRODUCT_REVIEW_UPDATED',
        entityType: 'AGRI_INPUT_PRODUCT',
        entityId: cleanId,
        titleEn: `Product review: ${dto.targetStatus}`,
        bodyEn: `Your input product "${String(updated.product_name)}" is now ${dto.targetStatus}.`,
        restoreTenantId: actor.tenantId,
      });

      return this.mapProductRow(updated, {
        category: detail.category as QueryResultRow,
        seller,
      });
    });
  }

  public async adminReviewOrganicEligibility(
    actor: RequestActorContext,
    productId: string,
    dto: AdminReviewOrganicEligibilityRequestDto
  ): Promise<AgriInputProductDto> {
    const cleanId = this.assertUuid(productId, 'product');
    if (
      !VALID_ELIGIBILITY_STATUSES.has(dto.pgsIndiaEligibilityStatus) ||
      !VALID_ELIGIBILITY_STATUSES.has(dto.npopEligibilityStatus)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_ORGANIC_ELIGIBILITY_STATUS',
        title: 'Invalid Eligibility Status',
        farmerFriendlyDetail: 'Provide valid scheme-specific organic eligibility statuses for PGS-India and NPOP.',
      });
    }
    const source = (dto.organicEligibilitySource ?? '').trim();
    if (!source) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_ELIGIBILITY_SOURCE_REQUIRED',
        title: 'Verification Source Required',
        farmerFriendlyDetail: 'A verification source attribution (e.g. NPOP Annex 1 / PGS-India Input Standard) is mandatory.',
      });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const res = await tx.query<{ result: QueryResultRow | null }>(
        `SELECT public.app_gc15_admin_review_organic_eligibility(
           $1::UUID, $2::VARCHAR, $3::VARCHAR, $4::VARCHAR, $5::TEXT, $6::UUID
         ) AS result`,
        [
          cleanId,
          dto.pgsIndiaEligibilityStatus,
          dto.npopEligibilityStatus,
          source.slice(0, 240),
          dto.organicEligibilityNotes?.trim() || null,
          info.userId,
        ]
      );
      const updated = res.rows[0]?.result;
      if (!updated) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_PRODUCT_NOT_FOUND', title: 'Product Not Found', farmerFriendlyDetail: 'Product not found.' });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_PRODUCT',
        entityId: cleanId,
        actionType: 'AGRI_INPUT_ORGANIC_ELIGIBILITY_VERIFIED',
        summaryText: `Verified scheme eligibility for "${String(updated.product_name)}" (PGS: ${dto.pgsIndiaEligibilityStatus}, NPOP: ${dto.npopEligibilityStatus})`,
        payload: {
          pgsIndiaEligibilityStatus: dto.pgsIndiaEligibilityStatus,
          npopEligibilityStatus: dto.npopEligibilityStatus,
          source,
        },
      });

      return this.mapProductRow(updated);
    });
  }

  // ============================================================================
  // 4. FARMER / FPO DISCOVERY, CART & ATOMIC CONCURRENCY-SAFE CHECKOUT
  // ============================================================================

  public async discoverProducts(filters: {
    readonly categoryCode?: string;
    readonly search?: string;
    readonly stateCode?: string;
    readonly sellerType?: string;
    readonly pgsStatus?: string;
    readonly npopStatus?: string;
    readonly minPricePaise?: number;
    readonly maxPricePaise?: number;
    readonly inStockOnly?: boolean;
    readonly limit?: number;
  }): Promise<AgriInputProductDto[]> {
    return this.db.withTenantTransaction('00000000-0000-7000-8000-000000000001', async (tx) => {
      const res = await tx.query<{ rows_json: Array<Record<string, unknown>> }>(
        `SELECT public.app_gc15_discover_products(
           $1::VARCHAR, $2::TEXT, $3::VARCHAR, $4::VARCHAR,
           $5::VARCHAR, $6::VARCHAR, $7::BIGINT, $8::BIGINT,
           $9::BOOLEAN, $10::INTEGER
         ) AS rows_json`,
        [
          filters.categoryCode?.trim() || null,
          filters.search?.trim() || null,
          filters.stateCode?.trim().toUpperCase() || null,
          filters.sellerType?.trim() || null,
          filters.pgsStatus?.trim() || null,
          filters.npopStatus?.trim() || null,
          filters.minPricePaise ?? null,
          filters.maxPricePaise ?? null,
          Boolean(filters.inStockOnly),
          filters.limit ?? 50,
        ]
      );
      const list = Array.isArray(res.rows[0]?.rows_json) ? res.rows[0].rows_json : [];
      return list.map((entry) =>
        this.mapProductRow(entry.product as QueryResultRow, {
          category: entry.category as QueryResultRow,
          seller: entry.seller as QueryResultRow,
          verifiedLicences: (entry.verifiedLicences as QueryResultRow[]) ?? [],
        })
      );
    });
  }

  public async getProductDetail(
    productId: string,
    actor?: RequestActorContext
  ): Promise<AgriInputProductDto> {
    const cleanId = this.assertUuid(productId, 'product');
    return this.db.withTenantTransaction(actor?.tenantId ?? '00000000-0000-7000-8000-000000000001', async (tx) => {
      let includeUnpublished = false;
      if (actor) {
        try {
          const info = await this.verifyActor(tx, actor);
          includeUnpublished = info.isAdmin;
          if (!includeUnpublished) {
            const ownChk = await tx.query(
              `SELECT id FROM public.agri_input_products WHERE id = $1::UUID AND tenant_id = $2::UUID`,
              [cleanId, actor.tenantId]
            );
            includeUnpublished = Boolean(ownChk.rows[0]);
          }
        } catch {
          includeUnpublished = false;
        }
      }

      const res = await tx.query<{ detail: Record<string, unknown> | null }>(
        `SELECT public.app_gc15_get_product_detail($1::UUID, $2::BOOLEAN) AS detail`,
        [cleanId, includeUnpublished]
      );
      const detail = res.rows[0]?.detail;
      if (!detail) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCT_NOT_FOUND',
          title: 'Product Not Found',
          farmerFriendlyDetail: 'This agricultural input product is unavailable or not currently published.',
        });
      }

      const today = new Date().toISOString().slice(0, 10);
      const verifiedLicences = ((detail.licences as QueryResultRow[]) ?? []).filter(
        (l) => String(l.verification_status) === 'VERIFIED' && (toDateStrOrNull(l.valid_until) ?? '1970-01-01') >= today
      );

      return this.mapProductRow(detail.product as QueryResultRow, {
        category: detail.category as QueryResultRow,
        seller: detail.seller as QueryResultRow,
        verifiedLicences,
        productDocuments: (detail.productDocuments as QueryResultRow[]) ?? [],
      });
    });
  }

  public async upsertCartItem(
    actor: RequestActorContext,
    dto: { readonly productId: string; readonly quantityPacks: number; readonly notes?: string }
  ): Promise<AgriInputCartSummaryDto> {
    const productId = this.assertUuid(dto.productId, 'product');
    if (!Number.isInteger(dto.quantityPacks) || dto.quantityPacks <= 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_CART_QUANTITY',
        title: 'Invalid Quantity',
        farmerFriendlyDetail: 'Quantity must be at least 1 pack.',
      });
    }

    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const detailRes = await tx.query<{ detail: Record<string, unknown> | null }>(
        `SELECT public.app_gc15_get_product_detail($1::UUID, FALSE) AS detail`,
        [productId]
      );
      const detail = detailRes.rows[0]?.detail;
      if (!detail) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCT_NOT_AVAILABLE',
          title: 'Product Unavailable',
          farmerFriendlyDetail: 'Only published products from verified sellers can be added to cart.',
        });
      }
      const product = detail.product as QueryResultRow;
      if (dto.quantityPacks < toNum(product.min_order_quantity)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_BELOW_MOQ',
          title: 'Below Minimum Order Quantity',
          farmerFriendlyDetail: `Minimum order quantity is ${toNum(product.min_order_quantity)} packs.`,
        });
      }
      if (dto.quantityPacks > toNum(product.available_stock_units)) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_INSUFFICIENT_STOCK',
          title: 'Insufficient Stock',
          farmerFriendlyDetail: `Only ${toNum(product.available_stock_units)} packs are currently available.`,
        });
      }

      await tx.query(
        `INSERT INTO public.agri_input_cart_items (
           id, tenant_id, user_id, product_id, seller_profile_id, quantity_packs, notes
         ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6, $7)
         ON CONFLICT (tenant_id, user_id, product_id) DO UPDATE SET
           quantity_packs = EXCLUDED.quantity_packs,
           notes = EXCLUDED.notes,
           updated_at = clock_timestamp()`,
        [
          generateUuidV7(),
          actor.tenantId,
          info.userId,
          productId,
          String(product.seller_profile_id),
          dto.quantityPacks,
          dto.notes?.trim().slice(0, 240) || null,
        ]
      );
    });

    return this.getCart(actor);
  }

  public async removeCartItem(actor: RequestActorContext, productId: string): Promise<AgriInputCartSummaryDto> {
    const cleanProdId = this.assertUuid(productId, 'product');
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      await tx.query(
        `DELETE FROM public.agri_input_cart_items
         WHERE tenant_id = $1::UUID AND user_id = $2::UUID AND product_id = $3::UUID`,
        [actor.tenantId, info.userId, cleanProdId]
      );
    });
    return this.getCart(actor);
  }

  public async getCart(actor: RequestActorContext): Promise<AgriInputCartSummaryDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_cart_items
         WHERE tenant_id = $1::UUID AND user_id = $2::UUID
         ORDER BY updated_at DESC`,
        [actor.tenantId, info.userId]
      );

      const items: AgriInputCartItemDto[] = [];
      let subtotalPaise = 0;
      let gstPaise = 0;
      let deliveryPaise = 0;

      for (const row of res.rows) {
        const dRes = await tx.query<{ detail: Record<string, unknown> | null }>(
          `SELECT public.app_gc15_get_product_detail($1::UUID, TRUE) AS detail`,
          [String(row.product_id)]
        );
        const detail = dRes.rows[0]?.detail;
        if (!detail) continue;
        const p = detail.product as QueryResultRow;
        const s = detail.seller as QueryResultRow;
        const qty = toNum(row.quantity_packs);
        const unitPaise = toNum(p.unit_price_paise);
        const gstBps = toNum(p.gst_rate_bps);
        const delPerPack = toNum(p.delivery_charge_per_pack_paise);

        const lineSub = unitPaise * qty;
        const lineGst = Math.round((lineSub * gstBps) / 10000);
        const lineDel = delPerPack * qty;
        const lineTotal = lineSub + lineGst + lineDel;

        subtotalPaise += lineSub;
        gstPaise += lineGst;
        deliveryPaise += lineDel;

        items.push({
          id: String(row.id),
          productId: String(row.product_id),
          sellerProfileId: String(row.seller_profile_id),
          quantityPacks: qty,
          notes: (row.notes as string | null) ?? null,
          productName: String(p.product_name),
          brandName: String(p.brand_name),
          packSizeLabel: String(p.pack_size_label),
          sellerBusinessName: String(s.business_name),
          unitPricePaise: unitPaise,
          gstRateBps: gstBps,
          deliveryChargePerPackPaise: delPerPack,
          lineSubtotalPaise: lineSub,
          lineGstPaise: lineGst,
          lineDeliveryPaise: lineDel,
          lineTotalPaise: lineTotal,
          availableStockUnits: toNum(p.available_stock_units),
          listingStatus: String(p.listing_status) as AgriInputProductListingStatus,
        });
      }

      return {
        items,
        subtotalPaise,
        gstPaise,
        deliveryPaise,
        grandTotalPaise: subtotalPaise + gstPaise + deliveryPaise,
      };
    });
  }

  /**
   * Concurrency-safe direct/cart checkout creating unified GC-09 marketplace_orders
   * (reusing GC-10 payments/commissions/payables/refunds and GC-11 logistics/shipments).
   * NEVER auto-records organic input applications.
   */
  public async checkoutDirectOrder(
    actor: RequestActorContext,
    dto: CheckoutInputOrderRequestDto
  ): Promise<AgriInputOrderSummaryDto[]> {
    if (dto.farmerConfirmedOrder !== true) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EXPLICIT_PURCHASE_CONFIRMATION_REQUIRED',
        title: 'Purchase Confirmation Required',
        farmerFriendlyDetail: 'Please review the item, price, taxes, and delivery charges and explicitly confirm before placing the order.',
      });
    }
    const deliveryLocation = (dto.deliveryLocationLabel ?? '').trim();
    if (!deliveryLocation) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_DELIVERY_LOCATION_REQUIRED',
        title: 'Delivery Address Required',
        farmerFriendlyDetail: 'Please specify a delivery village/address or pickup location.',
      });
    }

    const createdOrders = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      let requestedItems: Array<{ productId: string; quantityPacks: number }> = [];
      if (dto.fromCart) {
        const cartRows = await tx.query<QueryResultRow>(
          `SELECT product_id, quantity_packs FROM public.agri_input_cart_items
           WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
          [actor.tenantId, info.userId]
        );
        requestedItems = cartRows.rows.map((r) => ({
          productId: String(r.product_id),
          quantityPacks: toNum(r.quantity_packs),
        }));
      } else if (Array.isArray(dto.items) && dto.items.length > 0) {
        requestedItems = dto.items.map((it) => ({
          productId: this.assertUuid(it.productId, 'product'),
          quantityPacks: Math.round(it.quantityPacks),
        }));
      }

      if (requestedItems.length === 0) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_EMPTY_ORDER_ITEMS',
          title: 'No Products Selected',
          farmerFriendlyDetail: 'Add at least one agricultural input product before checking out.',
        });
      }

      // Reserve stock atomically in deterministic productId order to prevent deadlocks under concurrency
      requestedItems.sort((a, b) => a.productId.localeCompare(b.productId));

      interface ReservedEntry {
        product: QueryResultRow;
        seller: QueryResultRow;
        category: QueryResultRow;
        quantityPacks: number;
      }

      const bySeller = new Map<string, ReservedEntry[]>();

      for (const reqItem of requestedItems) {
        const resv = await tx.query<{ result: Record<string, unknown> }>(
          `SELECT public.app_gc15_reserve_product_stock($1::UUID, $2::INTEGER) AS result`,
          [reqItem.productId, reqItem.quantityPacks]
        );
        const payload = resv.rows[0]?.result;
        if (!payload || payload.ok !== true) {
          const code = String(payload?.errorCode ?? 'ERR_INSUFFICIENT_STOCK');
          throwFarmerDomainError({
            status: code === 'ERR_INSUFFICIENT_STOCK' ? HttpStatus.CONFLICT : HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: code,
            title: code === 'ERR_INSUFFICIENT_STOCK' ? 'Insufficient Stock Available' : 'Product Unavailable for Purchase',
            farmerFriendlyDetail:
              code === 'ERR_INSUFFICIENT_STOCK'
                ? `Requested ${reqItem.quantityPacks} packs exceeds available stock (${String(payload?.availableStockUnits ?? 0)} remaining).`
                : `Purchase blocked (${code}). Ensure seller and product compliance are active.`,
          });
        }

        const product = payload.product as QueryResultRow;
        const seller = payload.seller as QueryResultRow;
        const category = payload.category as QueryResultRow;
        const sellerId = String(seller.id);
        const bucket = bySeller.get(sellerId) ?? [];
        bucket.push({ product, seller, category, quantityPacks: reqItem.quantityPacks });
        bySeller.set(sellerId, bucket);
      }

      const orderIds: string[] = [];
      const deliveryTerms = dto.deliveryTerms ?? 'LOCAL_DELIVERY_POSSIBLE';
      const expectedDate = dto.expectedFulfilmentDate ? this.assertIsoDate(dto.expectedFulfilmentDate, 'expectedFulfilmentDate') : null;

      let sellerIdx = 0;
      for (const [, entries] of bySeller.entries()) {
        sellerIdx += 1;
        const primary = entries[0];
        const seller = primary.seller;
        const orderId = generateUuidV7();
        const suffix = orderId.replace(/-/g, '').slice(-6).toUpperCase();
        const year = new Date().getUTCFullYear();
        const orderRef = `INP-${year}-${suffix}`;
        const publicDisplayId = buildPublicDisplayId('KRS', String(seller.state_code), 'ORD', orderId);
        const invoiceNumber = `INV-INP-${year}-${suffix}`;
        const clientAcceptanceId = dto.clientOrderKey
          ? `${dto.clientOrderKey.trim().slice(0, 80)}-${sellerIdx}`
          : `inp-ord-${orderId}`;

        let subtotalPaise = 0;
        let gstPaise = 0;
        let deliveryPaise = 0;
        let totalPacks = 0;

        for (const e of entries) {
          const lineSub = toNum(e.product.unit_price_paise) * e.quantityPacks;
          const lineGst = Math.round((lineSub * toNum(e.product.gst_rate_bps)) / 10000);
          const lineDel = toNum(e.product.delivery_charge_per_pack_paise) * e.quantityPacks;
          subtotalPaise += lineSub;
          gstPaise += lineGst;
          deliveryPaise += lineDel;
          totalPacks += e.quantityPacks;
        }
        const totalOrderPaise = subtotalPaise + gstPaise + deliveryPaise;
        const avgUnitPaise = Math.max(1, Math.round(subtotalPaise / Math.max(1, totalPacks)));
        const unitMeta = mapPackUnitToOrderUnit(String(primary.product.pack_size_unit) as AgriInputPackUnit);
        const titleLabel =
          entries.length === 1
            ? String(primary.product.product_name).slice(0, 120)
            : `${String(primary.product.product_name).slice(0, 95)} (+${entries.length - 1} more)`;

        await tx.query(
          `INSERT INTO public.marketplace_orders (
             id, order_reference, public_display_id, client_acceptance_id,
             farmer_tenant_id, farmer_user_id, farmer_display_name, farm_display_alias,
             buyer_tenant_id, buyer_profile_id, buyer_user_id, buyer_public_display_id,
             buyer_display_name,
             crop_name, variety_seed_name, quality_grade,
             quantity, unit, unit_dimension, normalized_base_milli,
             agreed_unit_price_inr, price_basis, currency_code,
             subtotal_inr, delivery_charges_inr, tax_or_other_charges_inr, tax_or_other_charges_label,
             total_order_value_inr,
             delivery_terms, pickup_location_label, delivery_location_label, expected_fulfilment_date,
             commercial_remarks, commercial_snapshot_json,
             order_status, farmer_confirmed_at, financial_status, total_order_paise,
             marketplace_domain, input_seller_profile_id, input_order_type, invoice_number
           ) VALUES (
             $1::UUID, $2, $3, $4,
             $5::UUID, $6::UUID, $7, $8,
             $9::UUID, $10::UUID, $11::UUID, $12,
             $13,
             $14, $15, 'NOT_GRADED',
             $16, $17, $18, $19::BIGINT,
             $20, $21, 'INR',
             $22, $23, $24, 'GST',
             $25,
             $26, $27, $28, $29::DATE,
             $30, $31::JSONB,
             'CONFIRMED', clock_timestamp(), 'ORDER_CONFIRMED', $32::BIGINT,
             'AGRI_INPUTS', $33::UUID, 'DIRECT_CART', $34
           )`,
          [
            orderId,
            orderRef,
            publicDisplayId,
            clientAcceptanceId,
            String(seller.tenant_id),
            String(seller.owner_user_id),
            String(seller.business_name).slice(0, 160),
            String(seller.business_name).slice(0, 160),
            actor.tenantId,
            info.userId,
            info.userId,
            `INP-BUYER-${info.userId.replace(/-/g, '').slice(-6).toUpperCase()}`,
            info.displayName.slice(0, 160),
            titleLabel,
            String(primary.product.brand_name).slice(0, 120),
            totalPacks,
            unitMeta.unit,
            unitMeta.unitDimension,
            totalPacks * 1000,
            paiseToInrString(avgUnitPaise),
            unitMeta.priceBasis,
            paiseToInrString(subtotalPaise),
            paiseToInrString(deliveryPaise),
            paiseToInrString(gstPaise),
            paiseToInrString(totalOrderPaise),
            deliveryTerms,
            `${String(seller.district)}, ${String(seller.state_code)}`.slice(0, 200),
            deliveryLocation.slice(0, 240),
            expectedDate,
            dto.commercialRemarks?.trim().slice(0, 600) || null,
            JSON.stringify({
              marketplaceDomain: 'AGRI_INPUTS',
              inputOrderType: 'DIRECT_CART',
              invoiceNumber,
              sellerProfileId: String(seller.id),
              sellerBusinessName: String(seller.business_name),
              sellerType: String(seller.seller_type),
              itemsCount: entries.length,
              subtotalPaise,
              gstPaise,
              deliveryPaise,
              totalOrderPaise,
            }),
            totalOrderPaise,
            String(seller.id),
            invoiceNumber,
          ]
        );

        let lineNum = 0;
        for (const e of entries) {
          lineNum += 1;
          const lineSubPaise = toNum(e.product.unit_price_paise) * e.quantityPacks;
          const lineGstPaise = Math.round((lineSubPaise * toNum(e.product.gst_rate_bps)) / 10000);
          const lineDelPaise = toNum(e.product.delivery_charge_per_pack_paise) * e.quantityPacks;
          await tx.query(
            `INSERT INTO public.marketplace_order_line_items (
               id, order_id, farmer_tenant_id, buyer_tenant_id, line_number,
               input_product_id, batch_number, tax_rate_bps, tax_amount_inr, delivery_charge_inr, pack_size_label,
               crop_name, variety_seed_name, quality_grade,
               quantity, unit, unit_dimension, normalized_base_milli,
               unit_price_inr, price_basis, line_subtotal_inr
             ) VALUES (
               $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5,
               $6::UUID, $7, $8, $9, $10, $11,
               $12, $13, 'NOT_GRADED',
               $14, 'PIECE_UNIT', 'COUNT_CONTAINER', $15::BIGINT,
               $16, 'PER_PIECE_UNIT', $17
             )`,
            [
              generateUuidV7(),
              orderId,
              String(seller.tenant_id),
              actor.tenantId,
              lineNum,
              String(e.product.id),
              (e.product.batch_number as string | null) ?? null,
              toNum(e.product.gst_rate_bps),
              paiseToInrString(lineGstPaise),
              paiseToInrString(lineDelPaise),
              String(e.product.pack_size_label).slice(0, 80),
              String(e.product.product_name).slice(0, 120),
              String(e.product.brand_name).slice(0, 120),
              e.quantityPacks,
              e.quantityPacks * 1000,
              paiseToInrString(toNum(e.product.unit_price_paise)),
              paiseToInrString(lineSubPaise),
            ]
          );
        }

        await tx.query(
          `INSERT INTO public.marketplace_order_history (
             id, order_id, farmer_tenant_id, buyer_tenant_id,
             from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name,
             reason_text, metadata_json
           ) VALUES (
             $1::UUID, $2::UUID, $3::UUID, $4::UUID,
             NULL, 'CONFIRMED', 'AGRI_INPUT_ORDER_CONFIRMED', 'BUYER', $5::UUID, $6,
             'Agricultural inputs order confirmed by farmer with atomic stock reservation',
             $7::JSONB
           )`,
          [
            generateUuidV7(),
            orderId,
            String(seller.tenant_id),
            actor.tenantId,
            info.userId,
            info.displayName,
            JSON.stringify({ marketplaceDomain: 'AGRI_INPUTS', invoiceNumber, totalOrderPaise }),
          ]
        );

        await this.appendAuditEvent(tx, {
          tenantId: actor.tenantId,
          actorUserId: info.userId,
          entityType: 'AGRI_INPUT_ORDER',
          entityId: orderId,
          actionType: 'AGRI_INPUT_ORDER_PLACED',
          summaryText: `Placed agricultural inputs order ${orderRef} (${invoiceNumber}) for INR ${paiseToInrString(totalOrderPaise)}`,
          payload: { orderRef, invoiceNumber, sellerProfileId: String(seller.id), totalOrderPaise },
        });

        await this.emitNotification(tx, {
          recipientTenantId: String(seller.tenant_id),
          recipientUserId: String(seller.owner_user_id),
          recipientRole: 'FARMER',
          notificationType: 'INPUT_ORDER_PLACED',
          entityType: 'MARKETPLACE_ORDER',
          entityId: orderId,
          titleEn: `New input order ${orderRef}`,
          bodyEn: `${info.displayName} placed agricultural inputs order ${orderRef} worth INR ${paiseToInrString(totalOrderPaise)}.`,
          restoreTenantId: actor.tenantId,
        });

        orderIds.push(orderId);
      }

      if (dto.fromCart) {
        await tx.query(
          `DELETE FROM public.agri_input_cart_items WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
          [actor.tenantId, info.userId]
        );
      }

      return orderIds;
    });

    const allOrders = await this.listInputOrders(actor, 'ALL');
    return allOrders.filter((o) => createdOrders.includes(o.id));
  }

  public async listInputOrders(
    actor: RequestActorContext,
    roleScope: 'BUYER' | 'SELLER' | 'ALL' = 'ALL'
  ): Promise<AgriInputOrderSummaryDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);

      const whereClause =
        roleScope === 'BUYER'
          ? `o.buyer_tenant_id = $1::UUID`
          : roleScope === 'SELLER'
            ? `o.farmer_tenant_id = $1::UUID`
            : `(o.buyer_tenant_id = $1::UUID OR o.farmer_tenant_id = $1::UUID)`;

      const ordersRes = await tx.query<QueryResultRow>(
        `SELECT o.*
         FROM public.marketplace_orders o
         WHERE o.marketplace_domain = 'AGRI_INPUTS'
           AND ${whereClause}
         ORDER BY o.created_at DESC
         LIMIT 100`,
        [actor.tenantId]
      );

      const results: AgriInputOrderSummaryDto[] = [];
      for (const o of ordersRes.rows) {
        const orderId = String(o.id);
        const linesRes = await tx.query<QueryResultRow>(
          `SELECT * FROM public.marketplace_order_line_items
           WHERE order_id = $1::UUID ORDER BY line_number ASC`,
          [orderId]
        );
        const shpRes = await tx.query<QueryResultRow>(
          `SELECT COUNT(*)::INT AS cnt, MAX(shipment_status) AS latest_status
           FROM public.marketplace_shipments WHERE order_id = $1::UUID`,
          [orderId]
        );
        const cmpRes = await tx.query<QueryResultRow>(
          `SELECT COUNT(*)::INT AS cnt FROM public.agri_input_product_complaints WHERE order_id = $1::UUID`,
          [orderId]
        );
        const orgRes = await tx.query<QueryResultRow>(
          `SELECT COUNT(*)::INT AS cnt FROM public.organic_input_applications
           WHERE tenant_id = $1::UUID AND source_order_id = $2::UUID`,
          [actor.tenantId, orderId]
        );

        const lineItems: AgriInputOrderLineItemDto[] = linesRes.rows.map((li) => ({
          id: String(li.id),
          lineNumber: toNum(li.line_number),
          inputProductId: (li.input_product_id as string | null) ?? null,
          productName: String(li.crop_name),
          brandOrVariety: (li.variety_seed_name as string | null) ?? null,
          packSizeLabel: (li.pack_size_label as string | null) ?? null,
          batchNumber: (li.batch_number as string | null) ?? null,
          quantityPacks: toNum(li.quantity),
          unit: String(li.unit),
          unitPriceInr: toNum(li.unit_price_inr),
          lineSubtotalInr: toNum(li.line_subtotal_inr),
          taxRateBps: toNum(li.tax_rate_bps),
          taxAmountInr: toNum(li.tax_amount_inr),
          deliveryChargeInr: toNum(li.delivery_charge_inr),
        }));

        results.push({
          id: orderId,
          orderReference: String(o.order_reference),
          publicDisplayId: String(o.public_display_id),
          invoiceNumber: (o.invoice_number as string | null) ?? null,
          inputOrderType: (String(o.input_order_type ?? 'DIRECT_CART') as 'DIRECT_CART' | 'FPO_BULK_RFQ'),
          farmerGroupId: (o.farmer_group_id as string | null) ?? null,
          sellerProfileId: (o.input_seller_profile_id as string | null) ?? null,
          sellerTenantId: String(o.farmer_tenant_id),
          sellerBusinessName: String(o.farmer_display_name),
          buyerTenantId: String(o.buyer_tenant_id),
          buyerDisplayName: String(o.buyer_display_name),
          orderStatus: String(o.order_status),
          financialStatus: String(o.financial_status),
          subtotalInr: toNum(o.subtotal_inr),
          taxOrOtherChargesInr: toNum(o.tax_or_other_charges_inr),
          deliveryChargesInr: toNum(o.delivery_charges_inr),
          totalOrderValueInr: toNum(o.total_order_value_inr),
          totalOrderPaise: toNum(o.total_order_paise),
          paidAmountPaise: toNum(o.paid_amount_paise),
          deliveryTerms: String(o.delivery_terms),
          pickupLocationLabel: String(o.pickup_location_label),
          deliveryLocationLabel: (o.delivery_location_label as string | null) ?? null,
          lineItems,
          shipmentsCount: toNum(shpRes.rows[0]?.cnt),
          latestShipmentStatus: (shpRes.rows[0]?.latest_status as string | null) ?? null,
          complaintsCount: toNum(cmpRes.rows[0]?.cnt),
          recordedOrganicApplicationsCount: toNum(orgRes.rows[0]?.cnt),
          createdAtIso: toIso(o.created_at),
          updatedAtIso: toIso(o.updated_at),
        });
      }
      return results;
    });
  }

  public async updateInputOrderStatus(
    actor: RequestActorContext,
    orderId: string,
    dto: { readonly targetStatus: 'PROCESSING' | 'READY_FOR_PICKUP' | 'DISPATCHED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED'; readonly reason?: string }
  ): Promise<AgriInputOrderSummaryDto> {
    const cleanOrderId = this.assertUuid(orderId, 'order');
    await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const ordRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_orders
         WHERE id = $1::UUID AND marketplace_domain = 'AGRI_INPUTS' FOR UPDATE`,
        [cleanOrderId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_NOT_FOUND', title: 'Order Not Found', farmerFriendlyDetail: 'Agricultural inputs order not found.' });
      }
      const isSeller = String(order.farmer_tenant_id) === actor.tenantId;
      const isBuyer = String(order.buyer_tenant_id) === actor.tenantId;
      if (!isSeller && !isBuyer) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_ORDER_ACCESS_DENIED', title: 'Access Denied', farmerFriendlyDetail: 'You are not a party to this order.' });
      }

      if (['PROCESSING', 'READY_FOR_PICKUP', 'DISPATCHED'].includes(dto.targetStatus) && !isSeller) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_SELLER_ONLY_TRANSITION', title: 'Seller Action Required', farmerFriendlyDetail: 'Only the seller can mark this order as processing or dispatched.' });
      }
      if (dto.targetStatus === 'COMPLETED' && !isBuyer) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_BUYER_ONLY_TRANSITION', title: 'Buyer Confirmation Required', farmerFriendlyDetail: 'Only the purchasing farmer/FPO can mark this order completed.' });
      }

      const prevStatus = String(order.order_status);
      if (dto.targetStatus === 'CANCELLED' && !['CONFIRMED', 'PROCESSING', 'PENDING_FARMER_CONFIRMATION'].includes(prevStatus)) {
        throwFarmerDomainError({ status: HttpStatus.CONFLICT, errorCode: 'ERR_ORDER_CANNOT_BE_CANCELLED', title: 'Cannot Cancel Order', farmerFriendlyDetail: `Order in status ${prevStatus} cannot be cancelled directly.` });
      }

      await tx.query(
        `UPDATE public.marketplace_orders
         SET order_status = $1::VARCHAR,
             status_reason = COALESCE($2::TEXT, status_reason),
             dispatched_at = CASE WHEN $1::VARCHAR = 'DISPATCHED' THEN clock_timestamp() ELSE dispatched_at END,
             delivered_at = CASE WHEN $1::VARCHAR = 'DELIVERED' THEN clock_timestamp() ELSE delivered_at END,
             completed_at = CASE WHEN $1::VARCHAR = 'COMPLETED' THEN clock_timestamp() ELSE completed_at END,
             cancelled_at = CASE WHEN $1::VARCHAR = 'CANCELLED' THEN clock_timestamp() ELSE cancelled_at END,
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE id = $3::UUID`,
        [dto.targetStatus, dto.reason?.trim() || null, cleanOrderId]
      );

      if (dto.targetStatus === 'CANCELLED') {
        const lines = await tx.query<QueryResultRow>(
          `SELECT input_product_id, quantity FROM public.marketplace_order_line_items WHERE order_id = $1::UUID`,
          [cleanOrderId]
        );
        for (const li of lines.rows) {
          if (li.input_product_id) {
            await tx.query(
              `SELECT public.app_gc15_release_product_stock($1::UUID, $2::INTEGER)`,
              [String(li.input_product_id), Math.round(toNum(li.quantity))]
            );
          }
        }
      }

      await tx.query(
        `INSERT INTO public.marketplace_order_history (
           id, order_id, farmer_tenant_id, buyer_tenant_id,
           from_status, to_status, event_type, actor_role, actor_user_id, actor_display_name, reason_text
         ) VALUES ($1::UUID, $2::UUID, $3::UUID, $4::UUID, $5, $6, $7, $8, $9::UUID, $10, $11)`,
        [
          generateUuidV7(),
          cleanOrderId,
          String(order.farmer_tenant_id),
          String(order.buyer_tenant_id),
          prevStatus,
          dto.targetStatus,
          `AGRI_INPUT_ORDER_${dto.targetStatus}`,
          isSeller ? 'FARMER' : 'BUYER',
          info.userId,
          info.displayName,
          dto.reason?.trim() || `Status updated to ${dto.targetStatus}`,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_ORDER',
        entityId: cleanOrderId,
        actionType: `AGRI_INPUT_ORDER_${dto.targetStatus}`,
        summaryText: `Order ${String(order.order_reference)} moved from ${prevStatus} to ${dto.targetStatus}`,
        payload: { fromStatus: prevStatus, toStatus: dto.targetStatus },
      });
    });

    const list = await this.listInputOrders(actor, 'ALL');
    const found = list.find((o) => o.id === cleanOrderId);
    if (!found) {
      throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_NOT_FOUND', title: 'Order Not Found', farmerFriendlyDetail: 'Order not found after update.' });
    }
    return found;
  }

  // ============================================================================
  // 5. FPO / FARMER GROUP BULK PROCUREMENT & PERMISSION ENFORCEMENT
  // ============================================================================

  private async assertGroupPurchaseAuthorityInTx(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmerGroupId: string
  ): Promise<{ readonly groupName: string }> {
    const grpRes = await tx.query<QueryResultRow>(
      `SELECT id, group_name, owner_tenant_id, leader_user_id
       FROM public.farmer_group_profiles
       WHERE id = $1::UUID AND group_status IN ('FORMING', 'ACTIVE')
       LIMIT 1`,
      [farmerGroupId]
    );
    const group = grpRes.rows[0];
    if (!group) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_FARMER_GROUP_NOT_FOUND',
        title: 'Farmer Group / FPO Not Found',
        farmerFriendlyDetail: 'The selected FPO or farmer group does not exist or you do not have access to it.',
      });
    }

    const memRes = await tx.query<QueryResultRow>(
      `SELECT member_role, membership_status
       FROM public.farmer_group_memberships
       WHERE farmer_group_id = $1::UUID
         AND member_user_id = $2::UUID
         AND membership_status = 'APPROVED'
       LIMIT 1`,
      [farmerGroupId, actor.userId]
    );
    const membership = memRes.rows[0];
    const isOwnerCreator =
      String(group.owner_tenant_id) === actor.tenantId &&
      String(group.leader_user_id) === actor.userId;
    const hasAuthorityRole =
      membership && GROUP_PURCHASE_AUTHORISED_ROLES.has(String(membership.member_role));

    if (!isOwnerCreator && !hasAuthorityRole) {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_GROUP_PURCHASE_AUTHORITY_REQUIRED',
        title: 'Group Purchase Authority Required',
        farmerFriendlyDetail:
          'Only an authorised FPO administrator, group leader, or coordinator can initiate or confirm group bulk purchases.',
      });
    }

    return { groupName: String(group.group_name) };
  }

  public async createBulkRfq(
    actor: RequestActorContext,
    dto: CreateBulkRfqRequestDto
  ): Promise<AgriInputBulkRfqDto> {
    const farmerGroupId = this.assertUuid(dto.farmerGroupId, 'farmer group');
    const productId = this.assertUuid(dto.productId, 'product');
    const deliveryLocation = (dto.deliveryLocationLabel ?? '').trim();
    if (!deliveryLocation) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_DELIVERY_LOCATION_REQUIRED', title: 'Delivery Location Required', farmerFriendlyDetail: 'Provide the FPO/group delivery location.' });
    }
    if (!Array.isArray(dto.memberAggregations) || dto.memberAggregations.length === 0) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_MEMBER_AGGREGATION_REQUIRED', title: 'Member Quantities Required', farmerFriendlyDetail: 'Include at least one member quantity entry with recorded consent.' });
    }

    let totalRequestedPacks = 0;
    for (const m of dto.memberAggregations) {
      if (!m.consentRecorded) {
        throwFarmerDomainError({
          status: HttpStatus.FORBIDDEN,
          errorCode: 'ERR_MEMBER_CONSENT_REQUIRED',
          title: 'Member Consent Required',
          farmerFriendlyDetail: `Explicit member consent must be recorded before committing quantity for "${m.memberName}".`,
        });
      }
      if (!Number.isInteger(m.requestedPacks) || m.requestedPacks <= 0) {
        throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_INVALID_MEMBER_QUANTITY', title: 'Invalid Member Quantity', farmerFriendlyDetail: 'Each member aggregation must request at least 1 pack.' });
      }
      totalRequestedPacks += m.requestedPacks;
    }

    const expectedDelivery = dto.expectedDeliveryDate ? this.assertIsoDate(dto.expectedDeliveryDate, 'expectedDeliveryDate') : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const { groupName } = await this.assertGroupPurchaseAuthorityInTx(tx, actor, farmerGroupId);

      const dRes = await tx.query<{ detail: Record<string, unknown> | null }>(
        `SELECT public.app_gc15_get_product_detail($1::UUID, FALSE) AS detail`,
        [productId]
      );
      const detail = dRes.rows[0]?.detail;
      if (!detail) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_PRODUCT_NOT_AVAILABLE', title: 'Product Unavailable', farmerFriendlyDetail: 'Selected input product is not currently published by a verified seller.' });
      }
      const product = detail.product as QueryResultRow;
      const seller = detail.seller as QueryResultRow;

      const rfqId = generateUuidV7();
      const suffix = rfqId.replace(/-/g, '').slice(-6).toUpperCase();
      const rfqRef = `IRFQ-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', String(seller.state_code), 'IRF', rfqId);

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.agri_input_bulk_rfqs (
           id, rfq_reference, public_display_id, farmer_group_id, buyer_tenant_id,
           requested_by_user_id, authorized_by_user_id, seller_profile_id, seller_tenant_id,
           product_id, total_requested_packs, member_aggregations_json,
           target_unit_price_paise, delivery_location_label, expected_delivery_date,
           rfq_status, notes
         ) VALUES (
           $1::UUID, $2, $3, $4::UUID, $5::UUID,
           $6::UUID, $6::UUID, $7::UUID, $8::UUID,
           $9::UUID, $10, $11::JSONB,
           $12::BIGINT, $13, $14::DATE,
           'OPEN', $15
         ) RETURNING *`,
        [
          rfqId,
          rfqRef,
          publicDisplayId,
          farmerGroupId,
          actor.tenantId,
          info.userId,
          String(seller.id),
          String(seller.tenant_id),
          productId,
          totalRequestedPacks,
          JSON.stringify(dto.memberAggregations),
          dto.targetUnitPricePaise ?? null,
          deliveryLocation.slice(0, 240),
          expectedDelivery,
          dto.notes?.trim() || null,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_BULK_RFQ',
        entityId: rfqId,
        actionType: 'AGRI_INPUT_BULK_RFQ_CREATED',
        summaryText: `FPO "${groupName}" created bulk RFQ ${rfqRef} for ${totalRequestedPacks} packs of "${String(product.product_name)}"`,
        payload: { farmerGroupId, productId, totalRequestedPacks, membersCount: dto.memberAggregations.length },
      });

      await this.emitNotification(tx, {
        recipientTenantId: String(seller.tenant_id),
        recipientUserId: String(seller.owner_user_id),
        recipientRole: 'FARMER',
        notificationType: 'INPUT_BULK_RFQ_RECEIVED',
        entityType: 'AGRI_INPUT_BULK_RFQ',
        entityId: rfqId,
        titleEn: `New FPO bulk RFQ ${rfqRef}`,
        bodyEn: `${groupName} requested a bulk quote for ${totalRequestedPacks} packs of ${String(product.product_name)}.`,
        restoreTenantId: actor.tenantId,
      });

      return this.mapBulkRfqRow(ins.rows[0], [], groupName, String(seller.business_name), String(product.product_name));
    });
  }

  private mapBulkQuotationRow(row: QueryResultRow): AgriInputBulkQuotationDto {
    return {
      id: String(row.id),
      quotationReference: String(row.quotation_reference),
      publicDisplayId: String(row.public_display_id),
      bulkRfqId: String(row.bulk_rfq_id),
      versionNumber: toNum(row.version_number),
      offeredPacks: toNum(row.offered_packs),
      offeredUnitPricePaise: toNum(row.offered_unit_price_paise),
      gstRateBps: toNum(row.gst_rate_bps),
      deliveryChargePaise: toNum(row.delivery_charge_paise),
      totalPayablePaise: toNum(row.total_payable_paise),
      validUntilIso: toIso(row.valid_until),
      quotationStatus: String(row.quotation_status),
      counterUnitPricePaise: row.counter_unit_price_paise !== null && row.counter_unit_price_paise !== undefined ? toNum(row.counter_unit_price_paise) : null,
      counterNotes: (row.counter_notes as string | null) ?? null,
      sellerNotes: (row.seller_notes as string | null) ?? null,
      convertedOrderId: (row.converted_order_id as string | null) ?? null,
      createdAtIso: toIso(row.created_at),
    };
  }

  private mapBulkRfqRow(
    row: QueryResultRow,
    quotations: readonly AgriInputBulkQuotationDto[],
    groupName?: string,
    sellerBusinessName?: string,
    productName?: string
  ): AgriInputBulkRfqDto {
    return {
      id: String(row.id),
      rfqReference: String(row.rfq_reference),
      publicDisplayId: String(row.public_display_id),
      farmerGroupId: String(row.farmer_group_id),
      farmerGroupName: groupName,
      buyerTenantId: String(row.buyer_tenant_id),
      sellerTenantId: String(row.seller_tenant_id),
      sellerProfileId: String(row.seller_profile_id),
      sellerBusinessName,
      productId: String(row.product_id),
      productName,
      totalRequestedPacks: toNum(row.total_requested_packs),
      memberAggregations: Array.isArray(row.member_aggregations_json)
        ? (row.member_aggregations_json as BulkRfqMemberAggregationDto[])
        : [],
      targetUnitPricePaise: row.target_unit_price_paise !== null && row.target_unit_price_paise !== undefined ? toNum(row.target_unit_price_paise) : null,
      deliveryLocationLabel: String(row.delivery_location_label),
      expectedDeliveryDate: toDateStrOrNull(row.expected_delivery_date),
      rfqStatus: String(row.rfq_status),
      notes: (row.notes as string | null) ?? null,
      quotations,
      createdAtIso: toIso(row.created_at),
    };
  }

  public async listBulkRfqs(actor: RequestActorContext): Promise<AgriInputBulkRfqDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const rfqRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_bulk_rfqs
         WHERE buyer_tenant_id = $1::UUID OR seller_tenant_id = $1::UUID
         ORDER BY created_at DESC LIMIT 50`,
        [actor.tenantId]
      );
      const out: AgriInputBulkRfqDto[] = [];
      for (const r of rfqRes.rows) {
        const qRes = await tx.query<QueryResultRow>(
          `SELECT * FROM public.agri_input_bulk_quotations
           WHERE bulk_rfq_id = $1::UUID ORDER BY version_number DESC`,
          [String(r.id)]
        );
        const dRes = await tx.query<{ detail: Record<string, unknown> | null }>(
          `SELECT public.app_gc15_get_product_detail($1::UUID, TRUE) AS detail`,
          [String(r.product_id)]
        );
        const detail = dRes.rows[0]?.detail;
        const sellerName = detail?.seller ? String((detail.seller as QueryResultRow).business_name) : undefined;
        const prodName = detail?.product ? String((detail.product as QueryResultRow).product_name) : undefined;
        out.push(
          this.mapBulkRfqRow(
            r,
            qRes.rows.map((q) => this.mapBulkQuotationRow(q)),
            undefined,
            sellerName,
            prodName
          )
        );
      }
      return out;
    });
  }

  public async submitBulkQuotation(
    actor: RequestActorContext,
    bulkRfqId: string,
    dto: SubmitBulkQuotationRequestDto
  ): Promise<AgriInputBulkQuotationDto> {
    const cleanRfqId = this.assertUuid(bulkRfqId, 'bulk RFQ');
    if (!Number.isInteger(dto.offeredPacks) || dto.offeredPacks <= 0 || !Number.isInteger(dto.offeredUnitPricePaise) || dto.offeredUnitPricePaise <= 0) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_INVALID_QUOTATION', title: 'Invalid Quotation', farmerFriendlyDetail: 'Offered packs and unit price must be positive integers.' });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const rfqRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_bulk_rfqs WHERE id = $1::UUID FOR UPDATE`,
        [cleanRfqId]
      );
      const rfq = rfqRes.rows[0];
      if (!rfq || String(rfq.seller_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_SELLER_QUOTATION_FORBIDDEN', title: 'Not Authorised', farmerFriendlyDetail: 'Only the supplier named in this bulk RFQ can submit a quotation.' });
      }

      const verRes = await tx.query<{ max_ver: number }>(
        `SELECT COALESCE(MAX(version_number), 0)::INT AS max_ver FROM public.agri_input_bulk_quotations WHERE bulk_rfq_id = $1::UUID`,
        [cleanRfqId]
      );
      const nextVersion = toNum(verRes.rows[0]?.max_ver) + 1;
      const gstBps = Math.max(0, Math.min(2800, Math.round(dto.gstRateBps ?? 500)));
      const delPaise = Math.max(0, Math.round(dto.deliveryChargePaise ?? 0));
      const subtotalPaise = dto.offeredPacks * dto.offeredUnitPricePaise;
      const gstPaise = Math.round((subtotalPaise * gstBps) / 10000);
      const totalPayablePaise = subtotalPaise + gstPaise + delPaise;
      const validDays = Math.max(1, Math.min(30, Math.round(dto.validDays ?? 7)));
      const validUntil = new Date(Date.now() + validDays * 86400_000).toISOString();

      const qtnId = generateUuidV7();
      const suffix = qtnId.replace(/-/g, '').slice(-6).toUpperCase();
      const qtnRef = `IQTN-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'IQT', qtnId);

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.agri_input_bulk_quotations (
           id, quotation_reference, public_display_id, bulk_rfq_id,
           buyer_tenant_id, seller_tenant_id, seller_profile_id, product_id,
           version_number, offered_packs, offered_unit_price_paise, gst_rate_bps,
           delivery_charge_paise, total_payable_paise, valid_until,
           quotation_status, seller_notes, created_by_user_id
         ) VALUES (
           $1::UUID, $2, $3, $4::UUID,
           $5::UUID, $6::UUID, $7::UUID, $8::UUID,
           $9, $10, $11::BIGINT, $12,
           $13::BIGINT, $14::BIGINT, $15::TIMESTAMPTZ,
           'SUBMITTED', $16, $17::UUID
         ) RETURNING *`,
        [
          qtnId,
          qtnRef,
          publicDisplayId,
          cleanRfqId,
          String(rfq.buyer_tenant_id),
          actor.tenantId,
          String(rfq.seller_profile_id),
          String(rfq.product_id),
          nextVersion,
          dto.offeredPacks,
          dto.offeredUnitPricePaise,
          gstBps,
          delPaise,
          totalPayablePaise,
          validUntil,
          dto.sellerNotes?.trim() || null,
          info.userId,
        ]
      );

      await tx.query(
        `UPDATE public.agri_input_bulk_rfqs SET rfq_status = 'QUOTED', version = version + 1, updated_at = clock_timestamp() WHERE id = $1::UUID`,
        [cleanRfqId]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_BULK_QUOTATION',
        entityId: qtnId,
        actionType: 'AGRI_INPUT_BULK_QUOTATION_SUBMITTED',
        summaryText: `Submitted bulk quotation ${qtnRef} (v${nextVersion}) for INR ${paiseToInrString(totalPayablePaise)}`,
        payload: { bulkRfqId: cleanRfqId, offeredPacks: dto.offeredPacks, totalPayablePaise },
      });

      await this.emitNotification(tx, {
        recipientTenantId: String(rfq.buyer_tenant_id),
        recipientUserId: String(rfq.authorized_by_user_id),
        recipientRole: 'BUYER',
        notificationType: 'INPUT_BULK_QUOTATION_RECEIVED',
        entityType: 'AGRI_INPUT_BULK_QUOTATION',
        entityId: qtnId,
        titleEn: `Bulk quotation ${qtnRef} received`,
        bodyEn: `Supplier submitted quotation ${qtnRef} for ${dto.offeredPacks} packs totaling INR ${paiseToInrString(totalPayablePaise)}.`,
        restoreTenantId: actor.tenantId,
      });

      return this.mapBulkQuotationRow(ins.rows[0]);
    });
  }

  public async counterBulkQuotation(
    actor: RequestActorContext,
    quotationId: string,
    dto: CounterBulkQuotationRequestDto
  ): Promise<AgriInputBulkQuotationDto> {
    const cleanId = this.assertUuid(quotationId, 'bulk quotation');
    if (!Number.isInteger(dto.counterUnitPricePaise) || dto.counterUnitPricePaise <= 0) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_INVALID_COUNTER_PRICE', title: 'Invalid Counter Price', farmerFriendlyDetail: 'Counter-offer price must be greater than zero.' });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const qRes = await tx.query<QueryResultRow>(
        `SELECT q.*, r.farmer_group_id FROM public.agri_input_bulk_quotations q
         INNER JOIN public.agri_input_bulk_rfqs r ON r.id = q.bulk_rfq_id
         WHERE q.id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const q = qRes.rows[0];
      if (!q || String(q.buyer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_QUOTATION_ACCESS_DENIED', title: 'Access Denied', farmerFriendlyDetail: 'Only the requesting FPO can counter this quotation.' });
      }
      await this.assertGroupPurchaseAuthorityInTx(tx, actor, String(q.farmer_group_id));

      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.agri_input_bulk_quotations
         SET quotation_status = 'COUNTERED',
             counter_unit_price_paise = $1::BIGINT,
             counter_notes = $2,
             updated_at = clock_timestamp()
         WHERE id = $3::UUID
         RETURNING *`,
        [dto.counterUnitPricePaise, dto.counterNotes?.trim() || null, cleanId]
      );
      await tx.query(
        `UPDATE public.agri_input_bulk_rfqs SET rfq_status = 'NEGOTIATING', version = version + 1, updated_at = clock_timestamp() WHERE id = $1::UUID`,
        [String(q.bulk_rfq_id)]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_BULK_QUOTATION',
        entityId: cleanId,
        actionType: 'AGRI_INPUT_BULK_QUOTATION_COUNTERED',
        summaryText: `FPO submitted counter-offer of INR ${paiseToInrString(dto.counterUnitPricePaise)} per pack`,
        payload: { counterUnitPricePaise: dto.counterUnitPricePaise },
      });

      return this.mapBulkQuotationRow(upd.rows[0]);
    });
  }

  public async acceptBulkQuotation(
    actor: RequestActorContext,
    quotationId: string
  ): Promise<AgriInputOrderSummaryDto> {
    const cleanId = this.assertUuid(quotationId, 'bulk quotation');

    const orderId = await this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const qRes = await tx.query<QueryResultRow>(
        `SELECT q.*, r.farmer_group_id, r.delivery_location_label, r.expected_delivery_date
         FROM public.agri_input_bulk_quotations q
         INNER JOIN public.agri_input_bulk_rfqs r ON r.id = q.bulk_rfq_id
         WHERE q.id = $1::UUID FOR UPDATE`,
        [cleanId]
      );
      const q = qRes.rows[0];
      if (!q || String(q.buyer_tenant_id) !== actor.tenantId) {
        throwFarmerDomainError({ status: HttpStatus.FORBIDDEN, errorCode: 'ERR_QUOTATION_ACCESS_DENIED', title: 'Access Denied', farmerFriendlyDetail: 'Only the requesting FPO can accept this quotation.' });
      }
      if (String(q.quotation_status) === 'ACCEPTED' && q.converted_order_id) {
        return String(q.converted_order_id);
      }

      // Enforce FPO purchase authority before converting quotation into order
      const { groupName } = await this.assertGroupPurchaseAuthorityInTx(tx, actor, String(q.farmer_group_id));

      // Atomic stock reservation
      const packs = toNum(q.offered_packs);
      const resv = await tx.query<{ result: Record<string, unknown> }>(
        `SELECT public.app_gc15_reserve_product_stock($1::UUID, $2::INTEGER) AS result`,
        [String(q.product_id), packs]
      );
      const payload = resv.rows[0]?.result;
      if (!payload || payload.ok !== true) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: String(payload?.errorCode ?? 'ERR_INSUFFICIENT_STOCK'),
          title: 'Cannot Convert Bulk Quotation',
          farmerFriendlyDetail: `Stock reservation failed (${String(payload?.errorCode ?? 'ERR_INSUFFICIENT_STOCK')}).`,
        });
      }

      const product = payload.product as QueryResultRow;
      const seller = payload.seller as QueryResultRow;

      const unitPaise = toNum(q.counter_unit_price_paise ?? q.offered_unit_price_paise);
      const subtotalPaise = packs * unitPaise;
      const gstBps = toNum(q.gst_rate_bps);
      const gstPaise = Math.round((subtotalPaise * gstBps) / 10000);
      const deliveryPaise = toNum(q.delivery_charge_paise);
      const totalOrderPaise = subtotalPaise + gstPaise + deliveryPaise;

      const newOrderId = generateUuidV7();
      const suffix = newOrderId.replace(/-/g, '').slice(-6).toUpperCase();
      const year = new Date().getUTCFullYear();
      const orderRef = `FPO-${year}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', String(seller.state_code), 'ORD', newOrderId);
      const invoiceNumber = `INV-FPO-${year}-${suffix}`;

      await tx.query(
        `INSERT INTO public.marketplace_orders (
           id, order_reference, public_display_id, client_acceptance_id,
           farmer_tenant_id, farmer_user_id, farmer_display_name, farm_display_alias,
           buyer_tenant_id, buyer_profile_id, buyer_user_id, buyer_public_display_id,
           buyer_display_name, buyer_business_name,
           crop_name, variety_seed_name, quality_grade,
           quantity, unit, unit_dimension, normalized_base_milli,
           agreed_unit_price_inr, price_basis, currency_code,
           subtotal_inr, delivery_charges_inr, tax_or_other_charges_inr, tax_or_other_charges_label,
           total_order_value_inr,
           delivery_terms, pickup_location_label, delivery_location_label, expected_fulfilment_date,
           commercial_snapshot_json,
           order_status, farmer_confirmed_at, financial_status, total_order_paise,
           marketplace_domain, input_seller_profile_id, input_order_type, farmer_group_id, invoice_number
         ) VALUES (
           $1::UUID, $2, $3, $4,
           $5::UUID, $6::UUID, $7, $8,
           $9::UUID, $10::UUID, $11::UUID, $12,
           $13, $14,
           $15, $16, 'NOT_GRADED',
           $17, 'PIECE_UNIT', 'COUNT_CONTAINER', $18::BIGINT,
           $19, 'PER_PIECE_UNIT', 'INR',
           $20, $21, $22, 'GST',
           $23,
           'LOCAL_DELIVERY_POSSIBLE', $24, $25, $26::DATE,
           $27::JSONB,
           'CONFIRMED', clock_timestamp(), 'ORDER_CONFIRMED', $28::BIGINT,
           'AGRI_INPUTS', $29::UUID, 'FPO_BULK_RFQ', $30::UUID, $31
         )`,
        [
          newOrderId,
          orderRef,
          publicDisplayId,
          `fpo-qtn-${cleanId}`,
          String(seller.tenant_id),
          String(seller.owner_user_id),
          String(seller.business_name).slice(0, 160),
          String(seller.business_name).slice(0, 160),
          actor.tenantId,
          info.userId,
          info.userId,
          `FPO-BUYER-${info.userId.replace(/-/g, '').slice(-6).toUpperCase()}`,
          info.displayName.slice(0, 160),
          groupName.slice(0, 180),
          String(product.product_name).slice(0, 120),
          String(product.brand_name).slice(0, 120),
          packs,
          packs * 1000,
          paiseToInrString(unitPaise),
          paiseToInrString(subtotalPaise),
          paiseToInrString(deliveryPaise),
          paiseToInrString(gstPaise),
          paiseToInrString(totalOrderPaise),
          `${String(seller.district)}, ${String(seller.state_code)}`.slice(0, 200),
          String(q.delivery_location_label).slice(0, 240),
          toDateStrOrNull(q.expected_delivery_date),
          JSON.stringify({
            marketplaceDomain: 'AGRI_INPUTS',
            inputOrderType: 'FPO_BULK_RFQ',
            farmerGroupId: String(q.farmer_group_id),
            farmerGroupName: groupName,
            bulkRfqId: String(q.bulk_rfq_id),
            bulkQuotationId: cleanId,
            invoiceNumber,
            totalOrderPaise,
          }),
          totalOrderPaise,
          String(seller.id),
          String(q.farmer_group_id),
          invoiceNumber,
        ]
      );

      await tx.query(
        `INSERT INTO public.marketplace_order_line_items (
           id, order_id, farmer_tenant_id, buyer_tenant_id, line_number,
           input_product_id, batch_number, tax_rate_bps, tax_amount_inr, delivery_charge_inr, pack_size_label,
           crop_name, variety_seed_name, quality_grade,
           quantity, unit, unit_dimension, normalized_base_milli,
           unit_price_inr, price_basis, line_subtotal_inr
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, 1,
           $5::UUID, $6, $7, $8, $9, $10,
           $11, $12, 'NOT_GRADED',
           $13, 'PIECE_UNIT', 'COUNT_CONTAINER', $14::BIGINT,
           $15, 'PER_PIECE_UNIT', $16
         )`,
        [
          generateUuidV7(),
          newOrderId,
          String(seller.tenant_id),
          actor.tenantId,
          String(product.id),
          (product.batch_number as string | null) ?? null,
          gstBps,
          paiseToInrString(gstPaise),
          paiseToInrString(deliveryPaise),
          String(product.pack_size_label).slice(0, 80),
          String(product.product_name).slice(0, 120),
          String(product.brand_name).slice(0, 120),
          packs,
          packs * 1000,
          paiseToInrString(unitPaise),
          paiseToInrString(subtotalPaise),
        ]
      );

      await tx.query(
        `UPDATE public.agri_input_bulk_quotations
         SET quotation_status = 'ACCEPTED', converted_order_id = $1::UUID, updated_at = clock_timestamp()
         WHERE id = $2::UUID`,
        [newOrderId, cleanId]
      );
      await tx.query(
        `UPDATE public.agri_input_bulk_rfqs
         SET rfq_status = 'ACCEPTED', version = version + 1, updated_at = clock_timestamp()
         WHERE id = $1::UUID`,
        [String(q.bulk_rfq_id)]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_ORDER',
        entityId: newOrderId,
        actionType: 'AGRI_INPUT_FPO_BULK_ORDER_CREATED',
        summaryText: `FPO "${groupName}" accepted bulk quotation ${String(q.quotation_reference)} creating order ${orderRef}`,
        payload: { farmerGroupId: String(q.farmer_group_id), bulkQuotationId: cleanId, totalOrderPaise },
      });

      return newOrderId;
    });

    const orders = await this.listInputOrders(actor, 'BUYER');
    const found = orders.find((o) => o.id === orderId);
    if (!found) {
      throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_NOT_FOUND', title: 'Order Not Found', farmerFriendlyDetail: 'Created FPO order could not be loaded.' });
    }
    return found;
  }

  // ============================================================================
  // 6. GC-14 ORGANIC CERTIFICATION & FARM EVIDENCE INTEGRATION (EXPLICIT ONLY)
  // ============================================================================

  /**
   * Explicitly records an actual field application of a purchased input into GC-14
   * `organic_input_applications` with full order/invoice/batch/supplier traceability.
   * NEVER auto-created on purchase, NEVER alters certification status or produce organic claims.
   */
  public async recordOrganicApplicationFromOrder(
    actor: RequestActorContext,
    orderId: string,
    dto: RecordOrganicApplicationFromOrderRequestDto
  ): Promise<OrganicInputApplicationDto> {
    if (dto.farmerConfirmedApplication !== true) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_EXPLICIT_FARMER_CONFIRMATION_REQUIRED',
        title: 'Farmer Confirmation Required',
        farmerFriendlyDetail:
          'Purchasing an input does not automatically record field application. Please explicitly confirm that you applied this input on your farm.',
      });
    }

    const cleanOrderId = this.assertUuid(orderId, 'order');
    const farmId = this.assertUuid(dto.farmId, 'farm');
    const landParcelId = dto.landParcelId ? this.assertUuid(dto.landParcelId, 'land parcel') : null;
    const plotId = dto.plotId ? this.assertUuid(dto.plotId, 'plot') : null;
    const cropCycleId = dto.cropCycleId ? this.assertUuid(dto.cropCycleId, 'crop cycle') : null;
    const applicationDate = this.assertIsoDate(dto.applicationDate, 'applicationDate');

    if (!Number.isFinite(dto.quantity) || dto.quantity <= 0) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_INVALID_QUANTITY', title: 'Invalid Quantity', farmerFriendlyDetail: 'Applied quantity must be greater than zero.' });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);

      const ordRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_orders
         WHERE id = $1::UUID AND buyer_tenant_id = $2::UUID AND marketplace_domain = 'AGRI_INPUTS'
         LIMIT 1`,
        [cleanOrderId, actor.tenantId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_NOT_FOUND', title: 'Order Not Found', farmerFriendlyDetail: 'Purchased agricultural inputs order not found in your workspace.' });
      }

      // Verify farm belongs to actor's tenant and is active
      const farmRes = await tx.query<QueryResultRow>(
        `SELECT id, display_alias FROM public.farms WHERE id = $1::UUID AND tenant_id = $2::UUID AND archived_at IS NULL`,
        [farmId, actor.tenantId]
      );
      if (!farmRes.rows[0]) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_FARM_NOT_FOUND', title: 'Farm Not Found', farmerFriendlyDetail: 'The selected farm was not found in your account.' });
      }
      const farmDisplayAlias = String(farmRes.rows[0].display_alias);
      let plotDisplayAlias: string | null = null;
      if (plotId) {
        const plotRes = await tx.query<QueryResultRow>(
          `SELECT display_alias FROM public.plots WHERE id = $1::UUID AND tenant_id = $2::UUID LIMIT 1`,
          [plotId, actor.tenantId]
        );
        plotDisplayAlias = plotRes.rows[0]?.display_alias ? String(plotRes.rows[0].display_alias) : null;
      }

      const lineRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_order_line_items
         WHERE order_id = $1::UUID
           AND ($2::UUID IS NULL OR id = $2::UUID)
         ORDER BY line_number ASC LIMIT 1`,
        [cleanOrderId, dto.orderLineItemId ? this.assertUuid(dto.orderLineItemId, 'order line item') : null]
      );
      const line = lineRes.rows[0];
      if (!line) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_LINE_NOT_FOUND', title: 'Order Line Not Found', farmerFriendlyDetail: 'Order line item not found.' });
      }

      let productName = String(line.crop_name);
      let manufacturerName: string | null = (line.variety_seed_name as string | null) ?? String(order.farmer_display_name);
      let batchNumber: string | null = (line.batch_number as string | null) ?? null;
      let organicCategory = 'OTHER';
      let isSchemeVerifiedPermitted = false;
      let schemeEligibilityNote = 'Scheme-specific organic eligibility (PGS-India / NPOP) is NOT auto-assumed from purchase.';

      if (line.input_product_id) {
        const dRes = await tx.query<{ detail: Record<string, unknown> | null }>(
          `SELECT public.app_gc15_get_product_detail($1::UUID, TRUE) AS detail`,
          [String(line.input_product_id)]
        );
        const detail = dRes.rows[0]?.detail;
        if (detail?.product) {
          const p = detail.product as QueryResultRow;
          const c = detail.category as QueryResultRow;
          productName = String(p.product_name);
          manufacturerName = String(p.manufacturer_name);
          batchNumber = batchNumber ?? ((p.batch_number as string | null) ?? null);
          organicCategory = mapCategoryCodeToOrganicInputCategory(String(c?.category_code ?? ''));
          isSchemeVerifiedPermitted =
            String(p.pgs_india_eligibility_status) === 'PERMITTED_VERIFIED' ||
            String(p.npop_eligibility_status) === 'PERMITTED_VERIFIED';
          schemeEligibilityNote = `Linked Purchase ${String(order.order_reference)} (Invoice: ${String(order.invoice_number ?? 'N/A')}) | PGS-India: ${String(p.pgs_india_eligibility_status)} | NPOP: ${String(p.npop_eligibility_status)}`;
        }
      }

      const appId = generateUuidV7();
      const clientInputId = `gc15-ord-${cleanOrderId.slice(-8)}-${appId.slice(-8)}`;
      const combinedNotes = [dto.notes?.trim(), schemeEligibilityNote].filter(Boolean).join(' — ');

      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.organic_input_applications (
           id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
           client_input_id, input_category, product_name, manufacturer_name, batch_number,
           application_date, quantity, unit, application_method,
           is_organic_compliant_declared, notes,
           voice_assisted_entry, voice_confirmed_by_farmer, recorded_by_user_id,
           source_order_id, source_order_line_item_id, input_product_id, seller_profile_id,
           invoice_number, farmer_confirmed_application
         ) VALUES (
           $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
           $7, $8, $9, $10, $11,
           $12::DATE, $13, $14, $15,
           $16, $17,
           $18, $19, $20::UUID,
           $21::UUID, $22::UUID, $23::UUID, $24::UUID,
           $25, TRUE
         ) RETURNING *`,
        [
          appId,
          actor.tenantId,
          farmId,
          landParcelId,
          plotId,
          cropCycleId,
          clientInputId,
          organicCategory,
          productName.slice(0, 200),
          manufacturerName?.slice(0, 180) || null,
          batchNumber?.slice(0, 100) || null,
          applicationDate,
          dto.quantity,
          (dto.unit?.trim() || 'KG').slice(0, 32),
          (dto.applicationMethod?.trim() || 'Soil Application').slice(0, 120),
          isSchemeVerifiedPermitted,
          combinedNotes.slice(0, 1000),
          Boolean(dto.voiceAssistedEntry),
          Boolean(dto.voiceAssistedEntry && dto.farmerConfirmedApplication),
          info.userId,
          cleanOrderId,
          String(line.id),
          (line.input_product_id as string | null) ?? null,
          (order.input_seller_profile_id as string | null) ?? null,
          (order.invoice_number as string | null) ?? null,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'ORGANIC_INPUT_APPLICATION',
        entityId: appId,
        actionType: 'ORGANIC_INPUT_RECORDED_FROM_PURCHASE',
        summaryText: `Farmer explicitly recorded field application of purchased input "${productName}" from order ${String(order.order_reference)}`,
        payload: {
          orderId: cleanOrderId,
          invoiceNumber: order.invoice_number,
          farmId,
          isSchemeVerifiedPermitted,
        },
      });

      const r = ins.rows[0];
      return {
        id: String(r.id),
        farmId: String(r.farm_id),
        farmDisplayAlias,
        landParcelId: (r.land_parcel_id as string | null) ?? null,
        plotId: (r.plot_id as string | null) ?? null,
        plotDisplayAlias,
        cropCycleId: (r.crop_cycle_id as string | null) ?? null,
        clientInputId: String(r.client_input_id),
        inputCategory: String(r.input_category) as OrganicInputApplicationDto['inputCategory'],
        productName: String(r.product_name),
        manufacturerName: (r.manufacturer_name as string | null) ?? null,
        batchNumber: (r.batch_number as string | null) ?? null,
        applicationDate: toDateStrOrNull(r.application_date) ?? applicationDate,
        quantity: toNum(r.quantity),
        unit: String(r.unit) as OrganicInputApplicationDto['unit'],
        applicationMethod: String(r.application_method),
        isOrganicCompliantDeclared: Boolean(r.is_organic_compliant_declared),
        receiptDocumentId: (r.receipt_document_id as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        voiceAssistedEntry: Boolean(r.voice_assisted_entry),
        voiceConfirmedByFarmer: Boolean(r.voice_confirmed_by_farmer),
        createdAt: toIso(r.created_at),
      };
    });
  }

  // ============================================================================
  // 7. SUPPLIER QUALITY, COMPLAINTS & DISPUTE INTEGRATION
  // ============================================================================

  public async createProductComplaint(
    actor: RequestActorContext,
    dto: CreateProductComplaintRequestDto
  ): Promise<AgriInputComplaintDto> {
    const orderId = this.assertUuid(dto.orderId, 'order');
    if (!VALID_COMPLAINT_CATEGORIES.has(dto.complaintCategory)) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_INVALID_COMPLAINT_CATEGORY', title: 'Invalid Complaint Category', farmerFriendlyDetail: 'Select a valid product or delivery complaint category.' });
    }
    const description = (dto.description ?? '').trim();
    if (description.length < 10) {
      throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_COMPLAINT_DESCRIPTION_REQUIRED', title: 'Description Required', farmerFriendlyDetail: 'Please describe the product or delivery issue in at least 10 characters.' });
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const ordRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_orders
         WHERE id = $1::UUID AND buyer_tenant_id = $2::UUID AND marketplace_domain = 'AGRI_INPUTS'
         FOR UPDATE`,
        [orderId, actor.tenantId]
      );
      const order = ordRes.rows[0];
      if (!order) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_ORDER_NOT_FOUND', title: 'Order Not Found', farmerFriendlyDetail: 'The specified order was not found in your purchases.' });
      }

      const lineRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.marketplace_order_line_items
         WHERE order_id = $1::UUID
           AND ($2::UUID IS NULL OR id = $2::UUID)
         ORDER BY line_number ASC LIMIT 1`,
        [orderId, dto.orderLineItemId ? this.assertUuid(dto.orderLineItemId, 'order line item') : null]
      );
      const line = lineRes.rows[0];
      const productId = dto.productId
        ? this.assertUuid(dto.productId, 'product')
        : (line?.input_product_id as string | null);
      if (!productId || !order.input_seller_profile_id) {
        throwFarmerDomainError({ status: HttpStatus.BAD_REQUEST, errorCode: 'ERR_ORDER_PRODUCT_LINK_MISSING', title: 'Product Link Missing', farmerFriendlyDetail: 'Could not identify the product and seller for this order.' });
      }

      // Optionally link existing GC-11 delivery exception if a shipment exists
      let deliveryExceptionId: string | null = null;
      const shpRes = await tx.query<QueryResultRow>(
        `SELECT id FROM public.marketplace_shipments WHERE order_id = $1::UUID ORDER BY created_at DESC LIMIT 1`,
        [orderId]
      );
      if (shpRes.rows[0] && dto.markOrderDisputed) {
        const excId = generateUuidV7();
        const excSuffix = excId.replace(/-/g, '').slice(-6).toUpperCase();
        const excRef = `EXN-${new Date().getUTCFullYear()}-${excSuffix}`;
        const excDisplay = buildPublicDisplayId('KRS', 'IN', 'EXN', excId);
        const mappedExcType =
          dto.complaintCategory === 'INCORRECT_QUANTITY'
            ? 'QUANTITY_MISMATCH'
            : dto.complaintCategory === 'DAMAGED_PACKAGING'
              ? 'DAMAGED_PRODUCE'
              : 'QUALITY_REJECTION';
        await tx.query(
          `INSERT INTO public.marketplace_delivery_exceptions (
             id, exception_reference, public_display_id, shipment_id, order_id,
             farmer_tenant_id, buyer_tenant_id,
             exception_type, exception_status,
             raised_by_role, raised_by_user_id, raised_by_display_name,
             description
           ) VALUES (
             $1::UUID, $2, $3, $4::UUID, $5::UUID,
             $6::UUID, $7::UUID,
             $8, 'OPEN',
             'BUYER', $9::UUID, $10,
             $11
           )`,
          [
            excId,
            excRef,
            excDisplay,
            String(shpRes.rows[0].id),
            orderId,
            String(order.farmer_tenant_id),
            actor.tenantId,
            mappedExcType,
            info.userId,
            info.displayName,
            `[Agri-Input Complaint: ${dto.complaintCategory}] ${description}`.slice(0, 1000),
          ]
        );
        deliveryExceptionId = excId;
      }

      if (dto.markOrderDisputed) {
        await tx.query(
          `UPDATE public.marketplace_orders
           SET order_status = 'DISPUTED', disputed_at = clock_timestamp(),
               status_reason = $1, version = version + 1, updated_at = clock_timestamp()
           WHERE id = $2::UUID`,
          [`Complaint raised: ${dto.complaintCategory}`, orderId]
        );
      }

      const cmpId = generateUuidV7();
      const suffix = cmpId.replace(/-/g, '').slice(-6).toUpperCase();
      const cmpRef = `ICMP-${new Date().getUTCFullYear()}-${suffix}`;
      const publicDisplayId = buildPublicDisplayId('KRS', 'IN', 'CMP', cmpId);

      // CRITICAL: confirmed_counterfeit_by_authority is ALWAYS FALSE on complaint submission.
      // Never auto-label a product counterfeit from a complaint alone.
      const ins = await tx.query<QueryResultRow>(
        `INSERT INTO public.agri_input_product_complaints (
           id, complaint_reference, public_display_id,
           order_id, order_line_item_id, product_id, seller_profile_id,
           buyer_tenant_id, seller_tenant_id, reported_by_user_id,
           complaint_category, batch_number, invoice_number,
           description, evidence_document_ids_json, delivery_exception_id,
           investigation_status, confirmed_counterfeit_by_authority
         ) VALUES (
           $1::UUID, $2, $3,
           $4::UUID, $5::UUID, $6::UUID, $7::UUID,
           $8::UUID, $9::UUID, $10::UUID,
           $11, $12, $13,
           $14, $15::JSONB, $16::UUID,
           'REPORTED', FALSE
         ) RETURNING *`,
        [
          cmpId,
          cmpRef,
          publicDisplayId,
          orderId,
          line ? String(line.id) : null,
          productId,
          String(order.input_seller_profile_id),
          actor.tenantId,
          String(order.farmer_tenant_id),
          info.userId,
          dto.complaintCategory,
          dto.batchNumber?.trim() || ((line?.batch_number as string | null) ?? null),
          (order.invoice_number as string | null) ?? null,
          description.slice(0, 2000),
          JSON.stringify(dto.evidenceDocumentIds ?? []),
          deliveryExceptionId,
        ]
      );

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_COMPLAINT',
        entityId: cmpId,
        actionType: 'AGRI_INPUT_COMPLAINT_REPORTED',
        summaryText: `Reported ${dto.complaintCategory} complaint ${cmpRef} on order ${String(order.order_reference)}`,
        payload: {
          orderId,
          complaintCategory: dto.complaintCategory,
          deliveryExceptionId,
          confirmedCounterfeitByAuthority: false,
        },
      });

      await this.emitNotification(tx, {
        recipientTenantId: String(order.farmer_tenant_id),
        recipientUserId: String(order.farmer_user_id),
        recipientRole: 'FARMER',
        notificationType: 'INPUT_COMPLAINT_UPDATED',
        entityType: 'AGRI_INPUT_COMPLAINT',
        entityId: cmpId,
        titleEn: `Quality complaint ${cmpRef}`,
        bodyEn: `Buyer reported ${dto.complaintCategory} on order ${String(order.order_reference)}. Investigation pending.`,
        restoreTenantId: actor.tenantId,
      });

      return this.mapComplaintRow(ins.rows[0], line ? String(line.crop_name) : undefined, String(order.farmer_display_name));
    });
  }

  private mapComplaintRow(
    row: QueryResultRow,
    productName?: string,
    sellerBusinessName?: string
  ): AgriInputComplaintDto {
    return {
      id: String(row.id),
      complaintReference: String(row.complaint_reference),
      publicDisplayId: String(row.public_display_id),
      orderId: String(row.order_id),
      orderLineItemId: (row.order_line_item_id as string | null) ?? null,
      productId: String(row.product_id),
      productName,
      sellerProfileId: String(row.seller_profile_id),
      sellerBusinessName,
      complaintCategory: String(row.complaint_category) as AgriInputComplaintCategory,
      batchNumber: (row.batch_number as string | null) ?? null,
      invoiceNumber: (row.invoice_number as string | null) ?? null,
      description: String(row.description),
      evidenceDocumentIds: toStringArray(row.evidence_document_ids_json),
      deliveryExceptionId: (row.delivery_exception_id as string | null) ?? null,
      investigationStatus: String(row.investigation_status) as AgriInputComplaintStatus,
      supplierResponseNotes: (row.supplier_response_notes as string | null) ?? null,
      adminInvestigationNotes: (row.admin_investigation_notes as string | null) ?? null,
      confirmedCounterfeitByAuthority: Boolean(row.confirmed_counterfeit_by_authority),
      resolvedAtIso: toIsoOrNull(row.resolved_at),
      createdAtIso: toIso(row.created_at),
    };
  }

  public async listMyComplaints(actor: RequestActorContext): Promise<AgriInputComplaintDto[]> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      await this.verifyActor(tx, actor);
      const res = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_product_complaints
         WHERE buyer_tenant_id = $1::UUID OR seller_tenant_id = $1::UUID
         ORDER BY created_at DESC LIMIT 100`,
        [actor.tenantId]
      );
      return res.rows.map((r) => this.mapComplaintRow(r));
    });
  }

  public async respondToComplaint(
    actor: RequestActorContext,
    complaintId: string,
    supplierResponseNotes: string
  ): Promise<AgriInputComplaintDto> {
    const cleanId = this.assertUuid(complaintId, 'complaint');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      const upd = await tx.query<QueryResultRow>(
        `UPDATE public.agri_input_product_complaints
         SET supplier_response_notes = $1,
             investigation_status = CASE WHEN investigation_status = 'REPORTED' THEN 'UNDER_INVESTIGATION' ELSE investigation_status END,
             version = version + 1,
             updated_at = clock_timestamp()
         WHERE id = $2::UUID AND seller_tenant_id = $3::UUID
         RETURNING *`,
        [supplierResponseNotes.trim().slice(0, 2000), cleanId, actor.tenantId]
      );
      if (!upd.rows[0]) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_COMPLAINT_NOT_FOUND', title: 'Complaint Not Found', farmerFriendlyDetail: 'Complaint not found in your seller queue.' });
      }
      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_COMPLAINT',
        entityId: cleanId,
        actionType: 'AGRI_INPUT_COMPLAINT_SUPPLIER_RESPONDED',
        summaryText: `Supplier submitted response to complaint ${String(upd.rows[0].complaint_reference)}`,
        payload: { complaintId: cleanId },
      });
      return this.mapComplaintRow(upd.rows[0]);
    });
  }

  public async adminUpdateComplaint(
    actor: RequestActorContext,
    complaintId: string,
    dto: {
      readonly investigationStatus: AgriInputComplaintStatus;
      readonly adminInvestigationNotes?: string;
      readonly confirmedCounterfeitByAuthority?: boolean;
    }
  ): Promise<AgriInputComplaintDto> {
    const cleanId = this.assertUuid(complaintId, 'complaint');
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const res = await tx.query<{ result: QueryResultRow | null }>(
        `SELECT public.app_gc15_admin_update_complaint($1::UUID, $2::VARCHAR, $3::TEXT, $4::BOOLEAN, $5::UUID) AS result`,
        [
          cleanId,
          dto.investigationStatus,
          dto.adminInvestigationNotes?.trim() || null,
          dto.confirmedCounterfeitByAuthority ?? null,
          info.userId,
        ]
      );
      const updated = res.rows[0]?.result;
      if (!updated) {
        throwFarmerDomainError({ status: HttpStatus.NOT_FOUND, errorCode: 'ERR_COMPLAINT_NOT_FOUND', title: 'Complaint Not Found', farmerFriendlyDetail: 'Complaint not found.' });
      }

      await this.appendAuditEvent(tx, {
        tenantId: actor.tenantId,
        actorUserId: info.userId,
        entityType: 'AGRI_INPUT_COMPLAINT',
        entityId: cleanId,
        actionType: `AGRI_INPUT_COMPLAINT_${dto.investigationStatus}`,
        summaryText: `Admin updated complaint ${String(updated.complaint_reference)} to ${dto.investigationStatus}`,
        payload: {
          investigationStatus: dto.investigationStatus,
          confirmedCounterfeitByAuthority: Boolean(updated.confirmed_counterfeit_by_authority),
        },
      });

      return this.mapComplaintRow(updated);
    });
  }

  // ============================================================================
  // 8. ADMIN GOVERNANCE OVERVIEW & SUPPLIER QUALITY MONITORING
  // ============================================================================

  public async getAdminGovernanceOverview(
    actor: RequestActorContext
  ): Promise<AdminGovernanceOverviewDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const info = await this.verifyActor(tx, actor);
      this.assertAdmin(info);

      const catRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_categories ORDER BY display_order ASC`
      );
      const ruleRes = await tx.query<QueryResultRow>(
        `SELECT * FROM public.agri_input_compliance_rules ORDER BY state_code ASC, rule_code ASC`
      );
      const sellersRes = await tx.query<{ rows_json: Array<Record<string, unknown>> }>(
        `SELECT public.app_gc15_admin_list_sellers('ALL', 200) AS rows_json`
      );
      const productsRes = await tx.query<{ rows_json: Array<Record<string, unknown>> }>(
        `SELECT public.app_gc15_admin_list_products('ALL', 200) AS rows_json`
      );
      const complaintsRes = await tx.query<{ rows_json: Array<Record<string, unknown>> }>(
        `SELECT public.app_gc15_admin_list_complaints('ALL', 200) AS rows_json`
      );

      const sellers = (sellersRes.rows[0]?.rows_json ?? []).map((entry) =>
        this.mapSellerRow(
          entry.seller as QueryResultRow,
          ((entry.licences as QueryResultRow[]) ?? []).map((l) => this.mapLicenceRow(l)),
          ((entry.documents as QueryResultRow[]) ?? []).map((d) => this.mapDocumentRow(d))
        )
      );

      const products = (productsRes.rows[0]?.rows_json ?? []).map((entry) =>
        this.mapProductRow(entry.product as QueryResultRow, {
          category: entry.category as QueryResultRow,
          seller: entry.seller as QueryResultRow,
          productDocuments: (entry.productDocuments as QueryResultRow[]) ?? [],
        })
      );

      const complaints = (complaintsRes.rows[0]?.rows_json ?? []).map((entry) =>
        this.mapComplaintRow(
          entry.complaint as QueryResultRow,
          entry.product_name ? String(entry.product_name) : undefined,
          entry.seller_business_name ? String(entry.seller_business_name) : undefined
        )
      );

      const supplierQualitySummary = sellers.map((s) => {
        const sComplaints = complaints.filter((c) => c.sellerProfileId === s.id);
        return {
          sellerProfileId: s.id,
          businessName: s.businessName,
          verificationStatus: s.verificationStatus,
          totalComplaints: sComplaints.length,
          openComplaints: sComplaints.filter((c) =>
            ['REPORTED', 'UNDER_INVESTIGATION', 'SUPPLIER_RESPONSE_REQUESTED'].includes(c.investigationStatus)
          ).length,
          verifiedDefects: sComplaints.filter((c) => c.investigationStatus === 'VERIFIED_DEFECT').length,
          expiredLicencesCount: s.licences.filter((l) => l.isCurrentlyExpired).length,
        };
      });

      const paymentLiveModeEnabled = (process.env.PAYMENT_LIVE_MODE_ENABLED ?? 'false').toLowerCase() === 'true';
      const payoutLiveModeEnabled = (process.env.PAYOUT_LIVE_MODE_ENABLED ?? 'false').toLowerCase() === 'true';

      return {
        categories: catRes.rows.map((r) => this.mapCategoryRow(r)),
        complianceRules: ruleRes.rows.map((r) => this.mapComplianceRuleRow(r)),
        sellers,
        products,
        complaints,
        supplierQualitySummary,
        financialSafety: {
          paymentLiveModeEnabled,
          payoutLiveModeEnabled,
          sandboxModeEnforced: !paymentLiveModeEnabled && !payoutLiveModeEnabled,
        },
      };
    });
  }
}
