import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import {
  DatabaseFoundationService,
  TenantTransactionClient,
} from '../../foundation/database/database-foundation.service';
import { IntegrationAdapterError } from '../../integrations/errors/integration-adapter.error';
import { IntegrationProviderRegistryService } from '../../integrations/registry/integration-provider-registry.service';
import {
  buildFarmerFeedback,
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import { buildPublicDisplayId, generateUuidV7 } from '../common/uuidv7.util';
import { NotificationsRemindersService } from './notifications-reminders.service';
import {
  PaginatedListResponse,
  RequestActorContext,
} from '../dto/core-domain.dto';
import { ActivityPhotoAttachmentInputDto } from '../dto/crop-activity.dto';
import {
  AgriculturalUnitDimension,
  AgriculturalUnitType,
  CreateHarvestRequestDto,
  CreateProduceLotRequestDto,
  HarvestEventType,
  HarvestFilterQueryDto,
  HarvestingMethodType,
  HarvestPhotoResponseDto,
  HarvestQuantityReconciliationDto,
  HarvestRecordResponseDto,
  ProduceInventoryOverviewDto,
  ProduceLotFilterQueryDto,
  ProduceLotLifecycleStatus,
  ProduceLotResponseDto,
  ProduceLotSeparationBasis,
  ProduceQualityGrade,
  ProduceStorageType,
  QualityDeclarationType,
  UpdateHarvestRequestDto,
  UpdateProduceLotRequestDto,
  UpdateProduceLotStorageRequestDto,
} from '../dto/harvest-produce.dto';
import { validateKrishiSetuNumericField } from '../../../shared/validation/krishisetu-numeric-validation';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_UNITS: ReadonlySet<AgriculturalUnitType> = new Set([
  'KG',
  'GRAM',
  'QUINTAL',
  'METRIC_TONNE',
  'PIECE_UNIT',
  'CRATE',
  'OTHER',
]);

const WEIGHT_UNIT_MILLIGRAM_FACTORS: Readonly<
  Record<'GRAM' | 'KG' | 'QUINTAL' | 'METRIC_TONNE', number>
> = {
  GRAM: 1_000, // 1 g = 1,000 mg
  KG: 1_000_000, // 1 kg = 1,000,000 mg
  QUINTAL: 100_000_000, // 1 quintal (100 kg) = 100,000,000 mg
  METRIC_TONNE: 1_000_000_000, // 1 metric tonne (1,000 kg) = 1,000,000,000 mg
};

const VALID_HARVEST_TYPES: ReadonlySet<HarvestEventType> = new Set([
  'MAIN_HARVEST',
  'PARTIAL_HARVEST',
  'SUBSEQUENT_HARVEST',
]);

const VALID_HARVESTING_METHODS: ReadonlySet<HarvestingMethodType> = new Set([
  'MANUAL_HAND',
  'MECHANIZED_HARVESTER',
  'COMBINED',
  'OTHER',
]);

const VALID_QUALITY_GRADES: ReadonlySet<ProduceQualityGrade> = new Set([
  'GRADE_A',
  'GRADE_B',
  'GRADE_C',
  'OTHER',
  'NOT_GRADED',
]);

const VALID_SEPARATION_BASES: ReadonlySet<ProduceLotSeparationBasis> = new Set([
  'QUALITY',
  'SIZE',
  'STORAGE',
  'PACKAGING',
  'INTENDED_DESTINATION',
  'GENERAL',
]);

const VALID_LOT_STATUSES: ReadonlySet<ProduceLotLifecycleStatus> = new Set([
  'HARVESTED',
  'STORED',
  'RESERVED',
  'SOLD',
  'DISPATCHED',
  'CLOSED',
]);

const PERMITTED_WU_P0_34_LOT_STATUSES: ReadonlySet<ProduceLotLifecycleStatus> =
  new Set(['HARVESTED', 'STORED', 'CLOSED']);

const VALID_STORAGE_TYPES: ReadonlySet<ProduceStorageType> = new Set([
  'FARM_STORAGE',
  'WAREHOUSE',
  'COLD_STORAGE',
  'OTHER',
]);

const HARVEST_TYPE_LABELS: Readonly<
  Record<HarvestEventType, Record<SupportedFarmerLocale, string>>
> = {
  MAIN_HARVEST: {
    en: 'Main Harvest',
    hi: 'मुख्य कटाई',
    mr: 'मुख्य काढणी',
  },
  PARTIAL_HARVEST: {
    en: 'Partial Picking / First Lot',
    hi: 'आंशिक तुड़ाई / पहली खेप',
    mr: 'आंशिक तोडणी / पहिला हप्ता',
  },
  SUBSEQUENT_HARVEST: {
    en: 'Subsequent Picking',
    hi: 'अगली तुड़ाई / कटाई',
    mr: 'पुढील तोडणी / काढणी',
  },
};

const QUALITY_GRADE_LABELS: Readonly<
  Record<ProduceQualityGrade, Record<SupportedFarmerLocale, string>>
> = {
  GRADE_A: {
    en: 'Grade A (Best Quality)',
    hi: 'ग्रेड A (उत्तम गुणवत्ता)',
    mr: 'ग्रेड A (उत्तम प्रत)',
  },
  GRADE_B: {
    en: 'Grade B (Standard Quality)',
    hi: 'ग्रेड B (मध्यम गुणवत्ता)',
    mr: 'ग्रेड B (मध्यम प्रत)',
  },
  GRADE_C: {
    en: 'Grade C (Processing / Mixed)',
    hi: 'ग्रेड C (सामान्य / मिश्रित)',
    mr: 'ग्रेड C (साधारण / मिश्र)',
  },
  OTHER: {
    en: 'Custom Farmer Grade',
    hi: 'अन्य श्रेणी',
    mr: 'इतर प्रतवारी',
  },
  NOT_GRADED: {
    en: 'Not Graded Yet',
    hi: 'अभी ग्रेडिंग नहीं हुई',
    mr: 'अजून प्रतवारी नाही',
  },
};

const QUALITY_DECLARATION_LABELS: Readonly<
  Record<QualityDeclarationType, Record<SupportedFarmerLocale, string>>
> = {
  FARMER_SELF_DECLARED: {
    en: 'Farmer Self-Declared Quality (Not Lab Certified)',
    hi: 'किसान द्वारा घोषित गुणवत्ता (लैब प्रमाणित नहीं)',
    mr: 'शेतकरी घोषित प्रतवारी (प्रयोगशाळा प्रमाणित नाही)',
  },
  VERIFIED_CERTIFIED: {
    en: 'Verified / Lab Certified Quality',
    hi: 'सत्यापित / लैब प्रमाणित गुणवत्ता',
    mr: 'पडताळणी केलेली / प्रमाणित प्रतवारी',
  },
};

const LOT_STATUS_LABELS: Readonly<
  Record<ProduceLotLifecycleStatus, Record<SupportedFarmerLocale, string>>
> = {
  HARVESTED: {
    en: 'Freshly Harvested',
    hi: 'कटाई पूर्ण (खेत में)',
    mr: 'काढणी झालेला शेतमाल',
  },
  STORED: {
    en: 'In Storage',
    hi: 'भंडारण (स्टोरेज) में',
    mr: 'साठवणुकीत (स्टोरेज)',
  },
  RESERVED: {
    en: 'Reserved',
    hi: 'आरक्षित',
    mr: 'राखीव',
  },
  SOLD: {
    en: 'Sold',
    hi: 'बिक्री पूर्ण',
    mr: 'विक्री पूर्ण',
  },
  DISPATCHED: {
    en: 'Dispatched',
    hi: 'रवाना किया गया',
    mr: 'पाठवलेले',
  },
  CLOSED: {
    en: 'Lot Closed',
    hi: 'लॉट बंद / पूर्ण',
    mr: 'लॉट बंद / पूर्ण',
  },
};

const STORAGE_TYPE_LABELS: Readonly<
  Record<ProduceStorageType, Record<SupportedFarmerLocale, string>>
> = {
  FARM_STORAGE: {
    en: 'On-Farm Storage / Kanda Chawl / Shed',
    hi: 'खेत गोदाम / प्याज चाल / शेड',
    mr: 'शेत गोदाम / कांदा चाळ / शेड',
  },
  WAREHOUSE: {
    en: 'Dry Warehouse / Godown',
    hi: 'वेयरहाउस / गोदाम',
    mr: 'वखार / गोदाम (Warehouse)',
  },
  COLD_STORAGE: {
    en: 'Cold Storage',
    hi: 'कोल्ड स्टोरेज (शीतगृह)',
    mr: 'कोल्ड स्टोरेज (शीतगृह)',
  },
  OTHER: {
    en: 'Other Storage Location',
    hi: 'अन्य भंडारण स्थान',
    mr: 'इतर साठवणूक ठिकाण',
  },
};

type HarvestRecordRow = {
  id: string;
  tenant_id: string;
  farm_id: string;
  land_parcel_id: string;
  plot_id: string;
  crop_cycle_id: string;
  harvest_code: string;
  public_display_id: string;
  client_harvest_id: string;
  crop_name: string;
  variety_seed_name: string | null;
  harvest_date: Date | string;
  harvest_type: HarvestEventType;
  quantity: string;
  unit: AgriculturalUnitType;
  unit_dimension: AgriculturalUnitDimension;
  normalized_base_milli: string | number;
  allocated_base_milli: string | number;
  estimated_quality_grade: ProduceQualityGrade;
  quality_declaration_type: QualityDeclarationType;
  harvesting_method: HarvestingMethodType | null;
  labour_count: number | null;
  harvest_cost_inr: string | null;
  harvest_notes: string;
  additional_notes: string | null;
  linked_farm_activity_id: string | null;
  sync_status: 'SYNCHRONIZED' | 'PENDING_SYNC';
  created_by_user_id: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type ProduceLotRow = {
  id: string;
  tenant_id: string;
  farm_id: string;
  land_parcel_id: string;
  plot_id: string;
  crop_cycle_id: string;
  harvest_id: string;
  lot_code: string;
  public_display_id: string;
  client_lot_id: string;
  crop_name: string;
  variety_seed_name: string | null;
  harvest_date: Date | string;
  quantity: string;
  unit: AgriculturalUnitType;
  unit_dimension: AgriculturalUnitDimension;
  normalized_base_milli: string | number;
  separation_basis: ProduceLotSeparationBasis;
  quality_grade: ProduceQualityGrade;
  quality_declaration_type: QualityDeclarationType;
  quality_notes: string | null;
  visual_quality_observations: string | null;
  crop_specific_quality_attributes: Record<
    string,
    string | number | boolean
  > | null;
  lot_status: ProduceLotLifecycleStatus;
  storage_type: ProduceStorageType | null;
  storage_location_name: string | null;
  storage_date: Date | string | null;
  packaging_type: string | null;
  bag_or_crate_count: number | null;
  storage_notes: string | null;
  intended_destination: string | null;
  farmer_notes: string | null;
  created_by_user_id: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type PhotoRow = {
  id: string;
  tenant_id: string;
  harvest_id?: string;
  produce_lot_id?: string;
  storage_object_key: string;
  scoped_object_key: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256_checksum: string;
  caption: string | null;
  uploaded_by_user_id: string;
  created_at: Date | string;
};

/**
 * Precision-safe agricultural unit conversion utility.
 * Converts supported mass units (GRAM, KG, QUINTAL, METRIC_TONNE) into exact integer milligrams
 * and count/container units (PIECE_UNIT, CRATE, OTHER) into exact integer milli-counts (`quantity * 1000`).
 */
export function resolveUnitDimension(
  unit: AgriculturalUnitType
): AgriculturalUnitDimension {
  if (
    unit === 'GRAM' ||
    unit === 'KG' ||
    unit === 'QUINTAL' ||
    unit === 'METRIC_TONNE'
  ) {
    return 'WEIGHT_MASS';
  }
  return 'COUNT_CONTAINER';
}

export function toNormalizedBaseMilli(
  quantity: number,
  unit: AgriculturalUnitType
): {
  readonly normalizedQuantity: number;
  readonly unitDimension: AgriculturalUnitDimension;
  readonly normalizedBaseMilli: number;
} {
  const milliQuantity = Math.round(quantity * 1000);
  const normalizedQuantity = milliQuantity / 1000;

  if (
    unit === 'GRAM' ||
    unit === 'KG' ||
    unit === 'QUINTAL' ||
    unit === 'METRIC_TONNE'
  ) {
    // Convert milli-units to milligrams:
    // e.g., 1.000 KG -> milliQuantity = 1000 -> 1000 * (1_000_000 / 1000) = 1_000_000 mg
    const mgPerMilliUnit = WEIGHT_UNIT_MILLIGRAM_FACTORS[unit] / 1000;
    const normalizedBaseMilli = Math.round(milliQuantity * mgPerMilliUnit);
    return {
      normalizedQuantity,
      unitDimension: 'WEIGHT_MASS',
      normalizedBaseMilli,
    };
  }

  return {
    normalizedQuantity,
    unitDimension: 'COUNT_CONTAINER',
    normalizedBaseMilli: milliQuantity,
  };
}

export function fromNormalizedBaseMilli(
  baseMilli: number,
  unit: AgriculturalUnitType
): number {
  if (
    unit === 'GRAM' ||
    unit === 'KG' ||
    unit === 'QUINTAL' ||
    unit === 'METRIC_TONNE'
  ) {
    const factorMg = WEIGHT_UNIT_MILLIGRAM_FACTORS[unit];
    return Number((baseMilli / factorMg).toFixed(3));
  }
  return Number((baseMilli / 1000).toFixed(3));
}

export function toKgEquivalentOrNull(
  baseMilli: number,
  dimension: AgriculturalUnitDimension
): number | null {
  if (dimension !== 'WEIGHT_MASS') {
    return null;
  }
  return Number((baseMilli / WEIGHT_UNIT_MILLIGRAM_FACTORS.KG).toFixed(3));
}

@Injectable()
export class HarvestProduceService {
  constructor(
    @Inject(DatabaseFoundationService)
    private readonly db: DatabaseFoundationService,
    @Inject(IntegrationProviderRegistryService)
    private readonly integrationRegistry: IntegrationProviderRegistryService,
    @Optional()
    @Inject(NotificationsRemindersService)
    private readonly notificationsReminders?: NotificationsRemindersService
  ) {}

  private assertUuid(value: string | undefined | null, label: string): string {
    if (!value || !UUID_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_IDENTIFIER',
        title: 'Invalid Selection',
        farmerFriendlyDetail: `Please select a valid ${label} before continuing.`,
      });
    }
    return value.trim().toLowerCase();
  }

  private assertIsoDate(
    value: string | undefined | null,
    fieldLabel: string
  ): string {
    if (!value || !ISO_DATE_REGEX.test(value.trim())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FORMAT',
        title: 'Invalid Date',
        farmerFriendlyDetail: `Please enter a valid ${fieldLabel} in YYYY-MM-DD format.`,
      });
    }
    const clean = value.trim();
    const parsed = new Date(`${clean}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_DATE_FORMAT',
        title: 'Invalid Date',
        farmerFriendlyDetail: `Please enter a valid calendar date for ${fieldLabel}.`,
      });
    }
    return clean;
  }

  private assertPositiveQuantity(
    value: number | undefined | null,
    fieldLabel: string
  ): number {
    const validation = validateKrishiSetuNumericField(
      'HARVEST_QUANTITY_KG',
      value
    );
    if (!validation.valid || validation.normalizedValue === null) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INVALID_HARVEST_QUANTITY',
        title: 'Invalid Quantity',
        farmerFriendlyDetail:
          validation.farmerFriendlyMessage ??
          `Please enter a valid positive number for ${fieldLabel} (greater than 0).`,
      });
    }
    return validation.normalizedValue;
  }

  private assertValidUnit(
    unit: AgriculturalUnitType | undefined | null
  ): AgriculturalUnitType {
    if (!unit || !VALID_UNITS.has(unit)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_AGRICULTURAL_UNIT',
        title: 'Invalid Unit',
        farmerFriendlyDetail:
          'Please select a valid unit: Kilogram (kg), Gram (g), Quintal, Metric Tonne, Piece/Unit, Crate, or Other.',
      });
    }
    return unit;
  }

  private formatDateString(val: Date | string | null | undefined): string | null {
    if (!val) return null;
    if (typeof val === 'string') {
      return val.slice(0, 10);
    }
    return val.toISOString().slice(0, 10);
  }

  private async assertFarmOperationalAccess(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    farmId: string,
    mode: 'VIEW_OPERATIONAL' | 'MODIFY_OPERATIONAL'
  ): Promise<{ tenantCode: string; stateCode: string }> {
    const memberRes = await tx.query<{ status: string }>(
      `SELECT status FROM public.tenant_memberships
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );
    if (!memberRes.rows[0] || memberRes.rows[0].status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_INACTIVE',
        title: 'Access Not Enabled',
        farmerFriendlyDetail:
          'Your account does not have active access to this farm workspace.',
      });
    }

    const farmRes = await tx.query<{
      id: string;
      state_code: string;
      primary_operator_user_id: string;
      tenant_code: string;
    }>(
      `SELECT f.id, f.state_code, f.primary_operator_user_id, t.tenant_code
       FROM public.farms f
       INNER JOIN public.tenants t ON t.id = f.tenant_id
       WHERE f.tenant_id = $1::UUID AND f.id = $2::UUID`,
      [actor.tenantId, farmId]
    );

    const farm = farmRes.rows[0];
    if (!farm) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_FARM_NOT_FOUND',
        title: 'Farm Not Found',
        farmerFriendlyDetail:
          'The selected farm could not be found in your workspace.',
      });
    }

    const meta = {
      tenantCode: farm.tenant_code,
      stateCode: farm.state_code,
    };

    if (farm.primary_operator_user_id === actor.userId) {
      return meta;
    }

    const assignRes = await tx.query<{
      assignment_role: string;
      can_access_operational_data: boolean;
      can_modify_parcels_and_plots: boolean;
      can_record_activities: boolean | null;
    }>(
      `SELECT assignment_role, can_access_operational_data, can_modify_parcels_and_plots, can_record_activities
       FROM public.farm_management_assignments
       WHERE tenant_id = $1::UUID
         AND farm_id = $2::UUID
         AND assigned_user_id = $3::UUID
         AND status = 'ACTIVE'
         AND revoked_at IS NULL`,
      [actor.tenantId, farmId, actor.userId]
    );

    const assignment = assignRes.rows[0];
    if (assignment) {
      if (
        mode === 'VIEW_OPERATIONAL' &&
        assignment.can_access_operational_data
      ) {
        return meta;
      }
      const canRecord =
        assignment.can_modify_parcels_and_plots ||
        (assignment.can_access_operational_data &&
          assignment.assignment_role !== 'VIEWER' &&
          (assignment.can_record_activities ?? true));
      if (mode === 'MODIFY_OPERATIONAL' && canRecord) {
        return meta;
      }
    }

    const landRelRes = await tx.query<{
      grants_operational_access: boolean;
    }>(
      `SELECT lr.grants_operational_access
       FROM public.land_relationships lr
       INNER JOIN public.land_parcels lp
         ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
       WHERE lr.tenant_id = $1::UUID
         AND lp.farm_id = $2::UUID
         AND lr.holder_user_id = $3::UUID`,
      [actor.tenantId, farmId, actor.userId]
    );

    for (const rel of landRelRes.rows) {
      if (rel.grants_operational_access) {
        return meta;
      }
    }

    throwFarmerDomainError({
      status: HttpStatus.FORBIDDEN,
      errorCode: 'ERR_FARM_OPERATIONAL_ACCESS_DENIED',
      title: 'Operational Access Required',
      farmerFriendlyDetail:
        'Your landholder account has view-only record ownership and does not have operational permission to modify harvests or produce lots.',
    });
  }

  private async resolveAuthorizedOperationalFarmIds(
    tx: TenantTransactionClient,
    actor: RequestActorContext
  ): Promise<string[]> {
    const memberRes = await tx.query<{ status: string }>(
      `SELECT status FROM public.tenant_memberships
       WHERE tenant_id = $1::UUID AND user_id = $2::UUID`,
      [actor.tenantId, actor.userId]
    );
    if (!memberRes.rows[0] || memberRes.rows[0].status !== 'ACTIVE') {
      throwFarmerDomainError({
        status: HttpStatus.FORBIDDEN,
        errorCode: 'ERR_TENANT_MEMBERSHIP_INACTIVE',
        title: 'Access Not Enabled',
        farmerFriendlyDetail:
          'Your account does not have active access to this farm workspace.',
      });
    }

    const res = await tx.query<{ id: string }>(
      `SELECT DISTINCT f.id
       FROM public.farms f
       WHERE f.tenant_id = $1::UUID
         AND (
           f.primary_operator_user_id = $2::UUID
           OR EXISTS (
             SELECT 1 FROM public.farm_management_assignments fma
             WHERE fma.tenant_id = f.tenant_id
               AND fma.farm_id = f.id
               AND fma.assigned_user_id = $2::UUID
               AND fma.status = 'ACTIVE'
               AND fma.revoked_at IS NULL
               AND fma.can_access_operational_data = TRUE
           )
           OR EXISTS (
             SELECT 1 FROM public.land_relationships lr
             INNER JOIN public.land_parcels lp
               ON lp.tenant_id = lr.tenant_id AND lp.id = lr.land_parcel_id
             WHERE lr.tenant_id = f.tenant_id
               AND lp.farm_id = f.id
               AND lr.holder_user_id = $2::UUID
               AND lr.grants_operational_access = TRUE
           )
         )`,
      [actor.tenantId, actor.userId]
    );
    return res.rows.map((r) => r.id);
  }

  private async verifyPlotAndCropCycleBelongToTenant(
    tx: TenantTransactionClient,
    tenantId: string,
    plotId: string,
    cropCycleId: string
  ): Promise<{
    farmId: string;
    parcelId: string;
    plotId: string;
    cropCycleId: string;
    cropName: string;
    varietySeedName: string | null;
    sowingDate: string;
    lifecycleStatus: string;
  }> {
    const res = await tx.query<{
      id: string;
      farm_id: string;
      land_parcel_id: string;
      plot_id: string;
      crop_name: string;
      variety_seed_name: string | null;
      sowing_date: Date | string;
      lifecycle_status: string;
    }>(
      `SELECT id, farm_id, land_parcel_id, plot_id, crop_name, variety_seed_name, sowing_date, lifecycle_status
       FROM public.crop_cycles
       WHERE tenant_id = $1::UUID AND id = $2::UUID`,
      [tenantId, cropCycleId]
    );

    if (res.rows.length === 0) {
      throwFarmerDomainError({
        status: HttpStatus.NOT_FOUND,
        errorCode: 'ERR_CROP_CYCLE_NOT_FOUND',
        title: 'Crop Cycle Not Found',
        farmerFriendlyDetail:
          'The selected crop cycle could not be found in your workspace.',
      });
    }

    const cycle = res.rows[0];
    if (cycle.plot_id !== plotId) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CROP_CYCLE_PLOT_MISMATCH',
        title: 'Plot and Crop Mismatch',
        farmerFriendlyDetail:
          'The selected crop cycle belongs to a different cultivation plot. Please select the matching plot.',
      });
    }

    if (cycle.lifecycle_status === 'CANCELLED') {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_CROP_CYCLE_CANCELLED_NO_HARVEST',
        title: 'Crop Cycle Cancelled',
        farmerFriendlyDetail:
          'Cannot record a harvest on a cancelled crop cycle.',
      });
    }

    return {
      farmId: cycle.farm_id,
      parcelId: cycle.land_parcel_id,
      plotId: cycle.plot_id,
      cropCycleId: cycle.id,
      cropName: cycle.crop_name,
      varietySeedName: cycle.variety_seed_name,
      sowingDate: this.formatDateString(cycle.sowing_date) ?? '',
      lifecycleStatus: cycle.lifecycle_status,
    };
  }

  private async storeAndPersistPhoto(
    tx: TenantTransactionClient,
    actor: RequestActorContext,
    parentType: 'HARVEST' | 'PRODUCE_LOT',
    parentId: string,
    photoInput: ActivityPhotoAttachmentInputDto
  ): Promise<HarvestPhotoResponseDto> {
    if (!photoInput.fileName || !photoInput.fileName.trim()) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHOTO_FILENAME_REQUIRED',
        title: 'Photo File Name Required',
        farmerFriendlyDetail: 'Please provide a file name for the attached photo.',
      });
    }

    const rawBase64 = (photoInput.base64Content ?? '')
      .trim()
      .replace(/^data:[^;]+;base64,/, '');

    if (!rawBase64) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHOTO_CONTENT_EMPTY',
        title: 'Empty Photo File',
        farmerFriendlyDetail:
          'The attached photo file is empty. Please select a valid image.',
      });
    }

    const contentBuffer = Buffer.from(rawBase64, 'base64');
    if (contentBuffer.byteLength === 0) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_PHOTO_CONTENT_EMPTY',
        title: 'Invalid Photo Content',
        farmerFriendlyDetail:
          'The attached photo could not be read. Please select a valid JPEG, PNG, or WebP photo.',
      });
    }

    const sha256Checksum = createHash('sha256')
      .update(contentBuffer)
      .digest('hex');

    const storagePort =
      this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');

    // GC-03 Idempotency / Deduplication Check: prevent duplicate photo rows on the same harvest or produce lot
    const existingPhotoRes =
      parentType === 'HARVEST'
        ? await tx.query<PhotoRow>(
            `SELECT * FROM public.harvest_record_photos
             WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID AND sha256_checksum = $3
             LIMIT 1`,
            [actor.tenantId, parentId, sha256Checksum]
          )
        : await tx.query<PhotoRow>(
            `SELECT * FROM public.produce_lot_photos
             WHERE tenant_id = $1::UUID AND produce_lot_id = $2::UUID AND sha256_checksum = $3
             LIMIT 1`,
            [actor.tenantId, parentId, sha256Checksum]
          );

    if (existingPhotoRes.rows[0]) {
      const existingRow = existingPhotoRes.rows[0];
      const presigned = await storagePort.createPresignedUrl({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: existingRow.storage_object_key,
        operation: 'GET',
        expiresInSeconds: 900,
      });
      return {
        photoId: existingRow.id,
        parentId,
        fileName: existingRow.file_name,
        mimeType: existingRow.mime_type,
        sizeBytes: Number(existingRow.size_bytes),
        sha256Checksum: existingRow.sha256_checksum,
        caption: existingRow.caption,
        presignedDownloadUrl: presigned.presignedUrl,
        presignedExpiresInSeconds: presigned.expiresInSeconds,
        createdAtIso: new Date(existingRow.created_at).toISOString(),
      };
    }

    const photoId = generateUuidV7();
    const safeFileName = photoInput.fileName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const folder = parentType === 'HARVEST' ? 'harvests' : 'produce-lots';
    const objectKey = `${folder}/${parentId}/${photoId}_${safeFileName}`;

    try {
      const storageMeta = await storagePort.putObject({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        mimeType: photoInput.mimeType,
        content: new Uint8Array(contentBuffer),
        expectedSha256: sha256Checksum,
        idempotencyKey: `photo-${parentType.toLowerCase()}-${parentId}-${photoId}`,
        metadata: {
          parentType,
          parentId,
          uploadedByUserId: actor.userId,
        },
      });

      const presigned = await storagePort.createPresignedUrl({
        tenantId: actor.tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey,
        operation: 'GET',
        expiresInSeconds: 900,
      });

      if (parentType === 'HARVEST') {
        const insertRes = await tx.query<PhotoRow>(
          `INSERT INTO public.harvest_record_photos (
            id, tenant_id, harvest_id, storage_object_key, scoped_object_key,
            file_name, mime_type, size_bytes, sha256_checksum, caption, uploaded_by_user_id
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4, $5,
            $6, $7, $8, $9, $10, $11::UUID
          ) RETURNING *`,
          [
            photoId,
            actor.tenantId,
            parentId,
            objectKey,
            storageMeta.scopedObjectKey,
            safeFileName,
            photoInput.mimeType,
            storageMeta.sizeBytes,
            sha256Checksum,
            photoInput.caption?.trim() || null,
            actor.userId,
          ]
        );

        return {
          photoId,
          parentId,
          fileName: safeFileName,
          mimeType: photoInput.mimeType,
          sizeBytes: storageMeta.sizeBytes,
          sha256Checksum,
          caption: photoInput.caption?.trim() || null,
          presignedDownloadUrl: presigned.presignedUrl,
          presignedExpiresInSeconds: presigned.expiresInSeconds,
          createdAtIso: new Date(insertRes.rows[0].created_at).toISOString(),
        };
      } else {
        const insertRes = await tx.query<PhotoRow>(
          `INSERT INTO public.produce_lot_photos (
            id, tenant_id, produce_lot_id, storage_object_key, scoped_object_key,
            file_name, mime_type, size_bytes, sha256_checksum, caption, uploaded_by_user_id
          ) VALUES (
            $1::UUID, $2::UUID, $3::UUID, $4, $5,
            $6, $7, $8, $9, $10, $11::UUID
          ) RETURNING *`,
          [
            photoId,
            actor.tenantId,
            parentId,
            objectKey,
            storageMeta.scopedObjectKey,
            safeFileName,
            photoInput.mimeType,
            storageMeta.sizeBytes,
            sha256Checksum,
            photoInput.caption?.trim() || null,
            actor.userId,
          ]
        );

        return {
          photoId,
          parentId,
          fileName: safeFileName,
          mimeType: photoInput.mimeType,
          sizeBytes: storageMeta.sizeBytes,
          sha256Checksum,
          caption: photoInput.caption?.trim() || null,
          presignedDownloadUrl: presigned.presignedUrl,
          presignedExpiresInSeconds: presigned.expiresInSeconds,
          createdAtIso: new Date(insertRes.rows[0].created_at).toISOString(),
        };
      }
    } catch (err) {
      if (err instanceof IntegrationAdapterError) {
        throwFarmerDomainError({
          status:
            err.httpStatusEquivalent === 415
              ? HttpStatus.UNSUPPORTED_MEDIA_TYPE
              : HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: err.errorCode,
          title: 'Photo Upload Rejected',
          farmerFriendlyDetail:
            'Please attach a valid JPEG, PNG, or WebP photo within the permitted file size limit.',
        });
      }
      throw err;
    }
  }

  private async loadPhotos(
    tx: TenantTransactionClient,
    tenantId: string,
    parentType: 'HARVEST' | 'PRODUCE_LOT',
    parentId: string
  ): Promise<HarvestPhotoResponseDto[]> {
    const res =
      parentType === 'HARVEST'
        ? await tx.query<PhotoRow>(
            `SELECT * FROM public.harvest_record_photos
             WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID
             ORDER BY created_at ASC`,
            [tenantId, parentId]
          )
        : await tx.query<PhotoRow>(
            `SELECT * FROM public.produce_lot_photos
             WHERE tenant_id = $1::UUID AND produce_lot_id = $2::UUID
             ORDER BY created_at ASC`,
            [tenantId, parentId]
          );

    if (res.rows.length === 0) {
      return [];
    }

    const storagePort =
      this.integrationRegistry.getPort('FILE_OBJECT_STORAGE');
    const items: HarvestPhotoResponseDto[] = [];

    for (const r of res.rows) {
      const presigned = await storagePort.createPresignedUrl({
        tenantId,
        bucketPurpose: 'MEDIA_EVIDENCE',
        objectKey: r.storage_object_key,
        operation: 'GET',
        expiresInSeconds: 900,
      });

      items.push({
        photoId: r.id,
        parentId:
          parentType === 'HARVEST'
            ? (r.harvest_id ?? parentId)
            : (r.produce_lot_id ?? parentId),
        fileName: r.file_name,
        mimeType: r.mime_type,
        sizeBytes: Number(r.size_bytes),
        sha256Checksum: r.sha256_checksum,
        caption: r.caption,
        presignedDownloadUrl: presigned.presignedUrl,
        presignedExpiresInSeconds: presigned.expiresInSeconds,
        createdAtIso: new Date(r.created_at).toISOString(),
      });
    }

    return items;
  }

  private buildHarvestReconciliation(
    row: HarvestRecordRow,
    lotCount: number
  ): HarvestQuantityReconciliationDto {
    const totalBaseMilli = Number(row.normalized_base_milli);
    const allocatedBaseMilli = Number(row.allocated_base_milli);
    const availableBaseMilli = Math.max(0, totalBaseMilli - allocatedBaseMilli);

    const totalHarvestedQuantity = fromNormalizedBaseMilli(
      totalBaseMilli,
      row.unit
    );
    const allocatedToLotsQuantity = fromNormalizedBaseMilli(
      allocatedBaseMilli,
      row.unit
    );
    const availableForLotQuantity = fromNormalizedBaseMilli(
      availableBaseMilli,
      row.unit
    );

    return {
      unit: row.unit,
      unitDimension: row.unit_dimension,
      totalHarvestedQuantity,
      allocatedToLotsQuantity,
      availableForLotQuantity,
      totalHarvestedKgEquivalent: toKgEquivalentOrNull(
        totalBaseMilli,
        row.unit_dimension
      ),
      allocatedToLotsKgEquivalent: toKgEquivalentOrNull(
        allocatedBaseMilli,
        row.unit_dimension
      ),
      availableForLotKgEquivalent: toKgEquivalentOrNull(
        availableBaseMilli,
        row.unit_dimension
      ),
      lotCount,
    };
  }

  private mapHarvestRowToDto(
    row: HarvestRecordRow,
    lotCount: number,
    photos: readonly HarvestPhotoResponseDto[],
    locale: SupportedFarmerLocale,
    deduplicatedRetry: boolean,
    feedbackCode?:
      | 'HARVEST_RECORDED_SUCCESS'
      | 'HARVEST_UPDATED_SUCCESS'
  ): HarvestRecordResponseDto {
    const harvestDate = this.formatDateString(row.harvest_date) ?? '';
    return {
      harvestId: row.id,
      tenantId: row.tenant_id,
      farmId: row.farm_id,
      parcelId: row.land_parcel_id,
      plotId: row.plot_id,
      cropCycleId: row.crop_cycle_id,
      harvestCode: row.harvest_code,
      publicDisplayId: row.public_display_id,
      clientHarvestId: row.client_harvest_id,
      cropName: row.crop_name,
      varietyOrSeedName: row.variety_seed_name,
      harvestDate,
      harvestType: row.harvest_type,
      farmerFriendlyHarvestTypeLabel:
        HARVEST_TYPE_LABELS[row.harvest_type]?.[locale] ??
        HARVEST_TYPE_LABELS[row.harvest_type]?.en ??
        row.harvest_type,
      quantity: Number(row.quantity),
      unit: row.unit,
      unitDimension: row.unit_dimension,
      estimatedQualityGrade: row.estimated_quality_grade,
      farmerFriendlyQualityLabel:
        QUALITY_GRADE_LABELS[row.estimated_quality_grade]?.[locale] ??
        QUALITY_GRADE_LABELS.NOT_GRADED.en,
      qualityDeclarationType: row.quality_declaration_type,
      farmerFriendlyQualityDeclarationLabel:
        QUALITY_DECLARATION_LABELS[row.quality_declaration_type]?.[locale] ??
        QUALITY_DECLARATION_LABELS.FARMER_SELF_DECLARED.en,
      harvestingMethod: row.harvesting_method,
      labourCount: row.labour_count !== null ? Number(row.labour_count) : null,
      harvestCostInr:
        row.harvest_cost_inr !== null ? Number(row.harvest_cost_inr) : null,
      harvestNotes: row.harvest_notes,
      additionalNotes: row.additional_notes,
      linkedFarmActivityId: row.linked_farm_activity_id,
      reconciliation: this.buildHarvestReconciliation(row, lotCount),
      photos,
      syncStatus: row.sync_status,
      deduplicatedRetry,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
      feedback: feedbackCode
        ? buildFarmerFeedback(feedbackCode, locale)
        : undefined,
    };
  }

  private mapProduceLotRowToDto(
    row: ProduceLotRow,
    photos: readonly HarvestPhotoResponseDto[],
    locale: SupportedFarmerLocale,
    deduplicatedRetry: boolean,
    feedbackCode?:
      | 'PRODUCE_LOT_CREATED_SUCCESS'
      | 'PRODUCE_LOT_UPDATED_SUCCESS'
      | 'PRODUCE_LOT_STORAGE_UPDATED_SUCCESS'
  ): ProduceLotResponseDto {
    const harvestDate = this.formatDateString(row.harvest_date) ?? '';
    const storageDate = this.formatDateString(row.storage_date);
    const baseMilli = Number(row.normalized_base_milli);

    return {
      lotId: row.id,
      tenantId: row.tenant_id,
      farmId: row.farm_id,
      parcelId: row.land_parcel_id,
      plotId: row.plot_id,
      cropCycleId: row.crop_cycle_id,
      harvestId: row.harvest_id,
      lotCode: row.lot_code,
      publicDisplayId: row.public_display_id,
      clientLotId: row.client_lot_id,
      cropName: row.crop_name,
      varietyOrSeedName: row.variety_seed_name,
      harvestDate,
      quantity: Number(row.quantity),
      unit: row.unit,
      unitDimension: row.unit_dimension,
      quantityKgEquivalent: toKgEquivalentOrNull(baseMilli, row.unit_dimension),
      separationBasis: row.separation_basis,
      qualityGrade: row.quality_grade,
      farmerFriendlyQualityLabel:
        QUALITY_GRADE_LABELS[row.quality_grade]?.[locale] ??
        QUALITY_GRADE_LABELS.NOT_GRADED.en,
      qualityDeclarationType: row.quality_declaration_type,
      farmerFriendlyQualityDeclarationLabel:
        QUALITY_DECLARATION_LABELS[row.quality_declaration_type]?.[locale] ??
        QUALITY_DECLARATION_LABELS.FARMER_SELF_DECLARED.en,
      qualityNotes: row.quality_notes,
      visualQualityObservations: row.visual_quality_observations,
      cropSpecificQualityAttributes:
        row.crop_specific_quality_attributes ?? {},
      lotStatus: row.lot_status,
      farmerFriendlyStatusLabel:
        LOT_STATUS_LABELS[row.lot_status]?.[locale] ??
        LOT_STATUS_LABELS.HARVESTED.en,
      storageType: row.storage_type,
      farmerFriendlyStorageTypeLabel: row.storage_type
        ? (STORAGE_TYPE_LABELS[row.storage_type]?.[locale] ??
          STORAGE_TYPE_LABELS[row.storage_type]?.en ??
          row.storage_type)
        : null,
      storageLocationName: row.storage_location_name,
      storageDate,
      packagingType: row.packaging_type,
      bagOrCrateCount:
        row.bag_or_crate_count !== null ? Number(row.bag_or_crate_count) : null,
      storageNotes: row.storage_notes,
      intendedDestination: row.intended_destination,
      farmerNotes: row.farmer_notes,
      photos,
      deduplicatedRetry,
      createdAtIso: new Date(row.created_at).toISOString(),
      updatedAtIso: new Date(row.updated_at).toISOString(),
      feedback: feedbackCode
        ? buildFarmerFeedback(feedbackCode, locale)
        : undefined,
    };
  }

  // ==========================================================================
  // 1. HARVEST RECORDS CRUD & MULTIPLE HARVEST EVENTS PER CROP CYCLE
  // ==========================================================================
  public async createHarvest(
    actor: RequestActorContext,
    dto: CreateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const plotId = this.assertUuid(dto.plotId, 'cultivation plot');
    const cropCycleId = this.assertUuid(dto.cropCycleId, 'crop cycle');
    const harvestDate = this.assertIsoDate(dto.harvestDate, 'harvest date');
    const unit = this.assertValidUnit(dto.unit);
    const validQuantity = this.assertPositiveQuantity(
      dto.quantity,
      'harvest quantity'
    );

    if (
      !dto.harvestNotes ||
      typeof dto.harvestNotes !== 'string' ||
      dto.harvestNotes.trim().length < 2
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_HARVEST_NOTES_REQUIRED',
        title: 'Harvest Notes Required',
        farmerFriendlyDetail:
          'Please enter a short note about this harvest (for example: first picking, main harvest, or field condition).',
      });
    }

    const harvestType: HarvestEventType = dto.harvestType ?? 'MAIN_HARVEST';
    if (!VALID_HARVEST_TYPES.has(harvestType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_HARVEST_TYPE',
        title: 'Invalid Harvest Type',
        farmerFriendlyDetail:
          'Please select Main Harvest, Partial Harvest, or Subsequent Harvest.',
      });
    }

    const estimatedQualityGrade: ProduceQualityGrade =
      dto.estimatedQualityGrade ?? 'NOT_GRADED';
    if (!VALID_QUALITY_GRADES.has(estimatedQualityGrade)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_QUALITY_GRADE',
        title: 'Invalid Quality Grade',
        farmerFriendlyDetail:
          'Please select Grade A, Grade B, Grade C, Other, or Not Graded.',
      });
    }

    const harvestingMethod = dto.harvestingMethod ?? null;
    if (
      harvestingMethod !== null &&
      !VALID_HARVESTING_METHODS.has(harvestingMethod)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_HARVESTING_METHOD',
        title: 'Invalid Harvesting Method',
        farmerFriendlyDetail:
          'Please choose Manual Hand Harvesting, Mechanized Harvester, Combined, or Other.',
      });
    }

    if (dto.labourCount !== undefined && dto.labourCount !== null) {
      const labourValidation = validateKrishiSetuNumericField(
        'LABOUR_WORKER_COUNT',
        dto.labourCount
      );
      if (!labourValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_LABOUR_COUNT',
          title: 'Invalid Worker Count',
          farmerFriendlyDetail:
            labourValidation.farmerFriendlyMessage ??
            'Number of workers must be a whole number between 1 and 1,000.',
        });
      }
    }

    if (dto.harvestCostInr !== undefined && dto.harvestCostInr !== null) {
      const costValidation = validateKrishiSetuNumericField(
        'ACTIVITY_COST_INR',
        dto.harvestCostInr
      );
      if (!costValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_HARVEST_COST',
          title: 'Invalid Harvest Cost',
          farmerFriendlyDetail:
            costValidation.farmerFriendlyMessage ??
            'Harvest cost must be between ₹0 and ₹1,00,00,000 with at most 2 decimal places.',
        });
      }
    }

    const { normalizedQuantity, unitDimension, normalizedBaseMilli } =
      toNormalizedBaseMilli(validQuantity, unit);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const cycleInfo = await this.verifyPlotAndCropCycleBelongToTenant(
        tx,
        actor.tenantId,
        plotId,
        cropCycleId
      );

      if (dto.farmId) {
        const cleanFarmId = this.assertUuid(dto.farmId, 'farm');
        if (cleanFarmId !== cycleInfo.farmId) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_HARVEST_FARM_MISMATCH',
            title: 'Farm and Plot Mismatch',
            farmerFriendlyDetail:
              'The selected plot belongs to a different farm.',
          });
        }
      }

      const { tenantCode, stateCode } = await this.assertFarmOperationalAccess(
        tx,
        actor,
        cycleInfo.farmId,
        'MODIFY_OPERATIONAL'
      );

      if (harvestDate < cycleInfo.sowingDate) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_HARVEST_DATE_BEFORE_SOWING',
          title: 'Harvest Date Before Sowing Date',
          farmerFriendlyDetail: `Harvest date (${harvestDate}) cannot be earlier than the crop sowing date (${cycleInfo.sowingDate}).`,
        });
      }

      const clientHarvestId =
        dto.clientHarvestId && dto.clientHarvestId.trim().length > 0
          ? dto.clientHarvestId.trim().slice(0, 96)
          : `hrv-${generateUuidV7()}`;

      // Offline-first idempotency check
      const existingRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         WHERE tenant_id = $1::UUID AND client_harvest_id = $2`,
        [actor.tenantId, clientHarvestId]
      );

      if (existingRes.rows.length > 0) {
        const existingRow = existingRes.rows[0];
        const lotCountRes = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.produce_lots
           WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID`,
          [actor.tenantId, existingRow.id]
        );
        const photos = await this.loadPhotos(
          tx,
          actor.tenantId,
          'HARVEST',
          existingRow.id
        );
        return this.mapHarvestRowToDto(
          existingRow,
          Number(lotCountRes.rows[0]?.cnt ?? 0),
          photos,
          actor.locale,
          true,
          'HARVEST_RECORDED_SUCCESS'
        );
      }

      // GC-03 Rapid Duplicate Harvest Submission Guard (within 60 seconds with identical payload)
      const rapidDupHarvestRes = await tx.query<{ id: string }>(
        `SELECT id
         FROM public.harvest_records
         WHERE tenant_id = $1::UUID
           AND plot_id = $2::UUID
           AND crop_cycle_id = $3::UUID
           AND harvest_date = $4::DATE
           AND harvest_type = $5
           AND normalized_base_milli = $6::BIGINT
           AND unit = $7
           AND UPPER(BTRIM(harvest_notes)) = UPPER(BTRIM($8))
           AND created_at >= clock_timestamp() - INTERVAL '60 seconds'
         LIMIT 1`,
        [
          actor.tenantId,
          cycleInfo.plotId,
          cycleInfo.cropCycleId,
          harvestDate,
          harvestType,
          normalizedBaseMilli,
          unit,
          dto.harvestNotes.trim(),
        ]
      );
      if (rapidDupHarvestRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_HARVEST_SUBMISSION',
          title: 'Duplicate Harvest Already Recorded',
          farmerFriendlyDetail:
            'This exact harvest entry was just recorded moments ago on this plot and crop cycle. Duplicate submission prevented.',
        });
      }

      const harvestId = generateUuidV7();
      const harvestCode = `HRV-${harvestId.slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        stateCode,
        'HRV',
        harvestId
      );

      // Automatically record a linked HARVEST activity in public.farm_activities
      // so the plot & crop cycle activity timeline stays unified without duplicate entry.
      const linkedActivityId = generateUuidV7();
      const linkedClientActivityId = `hrv-act-${clientHarvestId}`.slice(0, 96);
      await tx.query(
        `INSERT INTO public.farm_activities (
          id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
          client_activity_id, activity_type, activity_at, activity_date,
          description_notes, quantity, unit, labour_count, cost_inr,
          sync_status, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
          $7, 'HARVEST', $8::TIMESTAMPTZ, $9::DATE,
          $10, $11, $12, $13, $14,
          'SYNCHRONIZED', $15::UUID
        ) ON CONFLICT (tenant_id, client_activity_id) DO NOTHING`,
        [
          linkedActivityId,
          actor.tenantId,
          cycleInfo.farmId,
          cycleInfo.parcelId,
          cycleInfo.plotId,
          cycleInfo.cropCycleId,
          linkedClientActivityId,
          `${harvestDate}T10:00:00.000Z`,
          harvestDate,
          dto.harvestNotes.trim(),
          normalizedQuantity,
          unit,
          dto.labourCount ?? null,
          dto.harvestCostInr ?? null,
          actor.userId,
        ]
      );

      const cropName =
        dto.cropName && dto.cropName.trim().length > 0
          ? dto.cropName.trim()
          : cycleInfo.cropName;
      const varietySeedName =
        dto.varietyOrSeedName !== undefined
          ? dto.varietyOrSeedName?.trim() || null
          : cycleInfo.varietySeedName;

      const insertRes = await tx.query<HarvestRecordRow>(
        `INSERT INTO public.harvest_records (
          id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id,
          harvest_code, public_display_id, client_harvest_id,
          crop_name, variety_seed_name, harvest_date, harvest_type,
          quantity, unit, unit_dimension, normalized_base_milli, allocated_base_milli,
          estimated_quality_grade, quality_declaration_type,
          harvesting_method, labour_count, harvest_cost_inr,
          harvest_notes, additional_notes, linked_farm_activity_id,
          sync_status, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID,
          $7, $8, $9,
          $10, $11, $12::DATE, $13,
          $14, $15, $16, $17::BIGINT, 0,
          $18, 'FARMER_SELF_DECLARED',
          $19, $20, $21,
          $22, $23, $24::UUID,
          'SYNCHRONIZED', $25::UUID
        ) RETURNING *`,
        [
          harvestId,
          actor.tenantId,
          cycleInfo.farmId,
          cycleInfo.parcelId,
          cycleInfo.plotId,
          cycleInfo.cropCycleId,
          harvestCode,
          publicDisplayId,
          clientHarvestId,
          cropName,
          varietySeedName,
          harvestDate,
          harvestType,
          normalizedQuantity,
          unit,
          unitDimension,
          normalizedBaseMilli,
          estimatedQualityGrade,
          harvestingMethod,
          dto.labourCount ?? null,
          dto.harvestCostInr ?? null,
          dto.harvestNotes.trim(),
          dto.additionalNotes?.trim() || null,
          linkedActivityId,
          actor.userId,
        ]
      );

      const savedPhotos: HarvestPhotoResponseDto[] = [];
      if (Array.isArray(dto.photos) && dto.photos.length > 0) {
        for (const photoInput of dto.photos.slice(0, 5)) {
          const saved = await this.storeAndPersistPhoto(
            tx,
            actor,
            'HARVEST',
            harvestId,
            photoInput
          );
          if (!savedPhotos.some((p) => p.photoId === saved.photoId)) {
            savedPhotos.push(saved);
          }
        }
      }

      if (this.notificationsReminders) {
        try {
          await this.notificationsReminders.emitBusinessEventNotificationInTx(
            tx,
            {
              recipientTenantId: actor.tenantId,
              recipientUserId: actor.userId,
              recipientRole: 'FARMER',
              notificationType: 'HARVEST_RECORDED',
              category: 'HARVEST_READINESS_REMINDER',
              priority: 'HIGH',
              entityType: 'HARVEST_RECORD',
              entityId: harvestId,
              sourceEventType: 'HARVEST_RECORDED',
              titleKey: 'gc19.harvest.recorded.title',
              bodyKey: 'gc19.harvest.recorded.body',
              localizedTitle: {
                en: `Harvest recorded: ${cropName} (${normalizedQuantity} ${unit})`,
                hi: `कटाई दर्ज हुई: ${cropName} (${normalizedQuantity} ${unit})`,
                mr: `काढणी नोंदवली: ${cropName} (${normalizedQuantity} ${unit})`,
              },
              localizedBody: {
                en: `Harvest ${harvestCode} for ${cropName} (${normalizedQuantity} ${unit}) on ${harvestDate} is ready for produce lot tracking.`,
                hi: `${harvestDate} को ${cropName} (${normalizedQuantity} ${unit}) की कटाई ${harvestCode} दर्ज की गई है।`,
                mr: `${harvestDate} रोजी ${cropName} (${normalizedQuantity} ${unit}) ची काढणी ${harvestCode} नोंदवली गेली आहे.`,
              },
              previewText: `Harvest ${harvestCode}: ${cropName} (${normalizedQuantity} ${unit}) on ${harvestDate}.`,
              dedupKey: `gc19:harvest_recorded:${harvestId}`,
              farmId: cycleInfo.farmId,
              plotId: cycleInfo.plotId,
              cropCycleId: cycleInfo.cropCycleId,
              actionUrl: '/#notifications',
            }
          );
        } catch {
          // Non-fatal
        }
      }

      return this.mapHarvestRowToDto(
        insertRes.rows[0],
        0,
        savedPhotos,
        actor.locale,
        false,
        'HARVEST_RECORDED_SUCCESS'
      );
    });
  }

  public async getHarvestById(
    actor: RequestActorContext,
    harvestId: string
  ): Promise<HarvestRecordResponseDto> {
    const cleanId = this.assertUuid(harvestId, 'harvest record');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_HARVEST_NOT_FOUND',
          title: 'Harvest Record Not Found',
          farmerFriendlyDetail:
            'The requested harvest record could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

      const lotCountRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const photos = await this.loadPhotos(tx, actor.tenantId, 'HARVEST', cleanId);

      return this.mapHarvestRowToDto(
        row,
        Number(lotCountRes.rows[0]?.cnt ?? 0),
        photos,
        actor.locale,
        false
      );
    });
  }

  public async listHarvests(
    actor: RequestActorContext,
    filters: HarvestFilterQueryDto = {}
  ): Promise<PaginatedListResponse<HarvestRecordResponseDto>> {
    const safePage = Math.max(1, filters.page ?? 1);
    const safePageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';

      if (filters.farmId) {
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else {
        const authorizedFarmIds =
          await this.resolveAuthorizedOperationalFarmIds(tx, actor);
        if (authorizedFarmIds.length === 0) {
          return {
            items: [],
            totalCount: 0,
            page: safePage,
            pageSize: safePageSize,
          };
        }
        const placeholders = authorizedFarmIds.map((fId) => {
          params.push(fId);
          return `$${params.length}::UUID`;
        });
        filterSql += ` AND farm_id IN (${placeholders.join(', ')})`;
      }

      if (filters.plotId) {
        const cleanPlotId = this.assertUuid(filters.plotId, 'plot');
        params.push(cleanPlotId);
        filterSql += ` AND plot_id = $${params.length}::UUID`;
      }

      if (filters.cropCycleId) {
        const cleanCycleId = this.assertUuid(filters.cropCycleId, 'crop cycle');
        params.push(cleanCycleId);
        filterSql += ` AND crop_cycle_id = $${params.length}::UUID`;
      }

      if (filters.fromDate) {
        const cleanFrom = this.assertIsoDate(filters.fromDate, 'from date');
        params.push(cleanFrom);
        filterSql += ` AND harvest_date >= $${params.length}::DATE`;
      }

      if (filters.toDate) {
        const cleanTo = this.assertIsoDate(filters.toDate, 'to date');
        params.push(cleanTo);
        filterSql += ` AND harvest_date <= $${params.length}::DATE`;
      }

      const countRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM public.harvest_records ${filterSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.cnt ?? 0);

      const listParams = [...params, safePageSize, offset];
      const rowsRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         ${filterSql}
         ORDER BY harvest_date DESC, created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      const items: HarvestRecordResponseDto[] = [];
      for (const row of rowsRes.rows) {
        const lotCountRes = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::TEXT AS cnt FROM public.produce_lots
           WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID`,
          [actor.tenantId, row.id]
        );
        const photos = await this.loadPhotos(
          tx,
          actor.tenantId,
          'HARVEST',
          row.id
        );
        items.push(
          this.mapHarvestRowToDto(
            row,
            Number(lotCountRes.rows[0]?.cnt ?? 0),
            photos,
            actor.locale,
            false
          )
        );
      }

      return {
        items,
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateHarvest(
    actor: RequestActorContext,
    harvestId: string,
    dto: UpdateHarvestRequestDto
  ): Promise<HarvestRecordResponseDto> {
    const cleanId = this.assertUuid(harvestId, 'harvest record');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_HARVEST_NOT_FOUND',
          title: 'Harvest Record Not Found',
          farmerFriendlyDetail:
            'The requested harvest record could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        existing.farm_id,
        'MODIFY_OPERATIONAL'
      );

      const cycleInfo = await this.verifyPlotAndCropCycleBelongToTenant(
        tx,
        actor.tenantId,
        existing.plot_id,
        existing.crop_cycle_id
      );

      const nextDate =
        dto.harvestDate !== undefined
          ? this.assertIsoDate(dto.harvestDate, 'harvest date')
          : (this.formatDateString(existing.harvest_date) ?? '');

      if (nextDate < cycleInfo.sowingDate) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_HARVEST_DATE_BEFORE_SOWING',
          title: 'Harvest Date Before Sowing Date',
          farmerFriendlyDetail: `Harvest date (${nextDate}) cannot be earlier than the crop sowing date (${cycleInfo.sowingDate}).`,
        });
      }

      const nextType = dto.harvestType ?? existing.harvest_type;
      if (!VALID_HARVEST_TYPES.has(nextType)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_HARVEST_TYPE',
          title: 'Invalid Harvest Type',
          farmerFriendlyDetail:
            'Please select Main Harvest, Partial Harvest, or Subsequent Harvest.',
        });
      }

      const nextUnit =
        dto.unit !== undefined
          ? this.assertValidUnit(dto.unit)
          : existing.unit;

      const nextQuantityInput =
        dto.quantity !== undefined
          ? this.assertPositiveQuantity(dto.quantity, 'harvest quantity')
          : Number(existing.quantity);

      const { normalizedQuantity, unitDimension, normalizedBaseMilli } =
        toNormalizedBaseMilli(nextQuantityInput, nextUnit);

      const allocatedBaseMilli = Number(existing.allocated_base_milli);

      if (allocatedBaseMilli > 0) {
        if (unitDimension !== existing.unit_dimension) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_HARVEST_UNIT_DIMENSION_LOCKED_BY_LOTS',
            title: 'Unit Family Cannot Change After Lots Created',
            farmerFriendlyDetail:
              'Produce lots have already been created from this harvest. You can only change between compatible units (for example kg and quintal).',
          });
        }
        if (
          unitDimension === 'COUNT_CONTAINER' &&
          nextUnit !== existing.unit
        ) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_HARVEST_UNIT_DIMENSION_LOCKED_BY_LOTS',
            title: 'Container Unit Cannot Change After Lots Created',
            farmerFriendlyDetail:
              'Produce lots have already been created in this container unit.',
          });
        }
        if (normalizedBaseMilli < allocatedBaseMilli) {
          const minRequiredInNextUnit = fromNormalizedBaseMilli(
            allocatedBaseMilli,
            nextUnit
          );
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_HARVEST_BELOW_ALLOCATED_LOTS',
            title: 'Harvest Quantity Below Allocated Produce Lots',
            farmerFriendlyDetail: `Cannot reduce harvest quantity below ${minRequiredInNextUnit} ${nextUnit} because produce lots totaling ${minRequiredInNextUnit} ${nextUnit} have already been created from this harvest.`,
          });
        }
      }

      const nextGrade =
        dto.estimatedQualityGrade ?? existing.estimated_quality_grade;
      if (!VALID_QUALITY_GRADES.has(nextGrade)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_QUALITY_GRADE',
          title: 'Invalid Quality Grade',
          farmerFriendlyDetail:
            'Please select Grade A, Grade B, Grade C, Other, or Not Graded.',
        });
      }

      const nextMethod =
        dto.harvestingMethod !== undefined
          ? dto.harvestingMethod
          : existing.harvesting_method;

      const nextLabour =
        dto.labourCount !== undefined ? dto.labourCount : existing.labour_count;
      const nextCost =
        dto.harvestCostInr !== undefined
          ? dto.harvestCostInr
          : existing.harvest_cost_inr !== null
            ? Number(existing.harvest_cost_inr)
            : null;
      const nextNotes =
        dto.harvestNotes !== undefined
          ? dto.harvestNotes.trim() || existing.harvest_notes
          : existing.harvest_notes;
      const nextAdditionalNotes =
        dto.additionalNotes !== undefined
          ? dto.additionalNotes?.trim() || null
          : existing.additional_notes;

      const updateRes = await tx.query<HarvestRecordRow>(
        `UPDATE public.harvest_records
         SET harvest_date = $3::DATE,
             harvest_type = $4,
             quantity = $5,
             unit = $6,
             unit_dimension = $7,
             normalized_base_milli = $8::BIGINT,
             estimated_quality_grade = $9,
             harvesting_method = $10,
             labour_count = $11,
             harvest_cost_inr = $12,
             harvest_notes = $13,
             additional_notes = $14,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanId,
          nextDate,
          nextType,
          normalizedQuantity,
          nextUnit,
          unitDimension,
          normalizedBaseMilli,
          nextGrade,
          nextMethod,
          nextLabour,
          nextCost,
          nextNotes,
          nextAdditionalNotes,
        ]
      );

      if (Array.isArray(dto.photos) && dto.photos.length > 0) {
        for (const photoInput of dto.photos.slice(0, 5)) {
          await this.storeAndPersistPhoto(
            tx,
            actor,
            'HARVEST',
            cleanId,
            photoInput
          );
        }
      }

      const lotCountRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND harvest_id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const photos = await this.loadPhotos(tx, actor.tenantId, 'HARVEST', cleanId);

      return this.mapHarvestRowToDto(
        updateRes.rows[0],
        Number(lotCountRes.rows[0]?.cnt ?? 0),
        photos,
        actor.locale,
        false,
        'HARVEST_UPDATED_SUCCESS'
      );
    });
  }

  // ==========================================================================
  // 2. PRODUCE LOT CREATION, QUANTITY RECONCILIATION, QUALITY & STORAGE
  // ==========================================================================
  private assertCompatibleLotUnit(
    harvestUnit: AgriculturalUnitType,
    harvestDimension: AgriculturalUnitDimension,
    lotUnit: AgriculturalUnitType,
    lotDimension: AgriculturalUnitDimension
  ): void {
    if (harvestDimension !== lotDimension) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INCOMPATIBLE_PRODUCE_UNIT',
        title: 'Incompatible Unit Selected',
        farmerFriendlyDetail: `This harvest was recorded in ${harvestUnit}. Please select a compatible unit (${harvestDimension === 'WEIGHT_MASS' ? 'kg, gram, quintal, or metric tonne' : harvestUnit}) for the produce lot.`,
      });
    }

    if (
      harvestDimension === 'COUNT_CONTAINER' &&
      harvestUnit !== lotUnit
    ) {
      throwFarmerDomainError({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errorCode: 'ERR_INCOMPATIBLE_PRODUCE_UNIT',
        title: 'Container Unit Must Match Harvest',
        farmerFriendlyDetail: `This harvest was recorded in ${harvestUnit}. Produce lots from this harvest must also use ${harvestUnit}.`,
      });
    }
  }

  public async createProduceLot(
    actor: RequestActorContext,
    dto: CreateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const harvestId = this.assertUuid(dto.harvestId, 'harvest record');
    const unit = this.assertValidUnit(dto.unit);
    const validQuantity = this.assertPositiveQuantity(
      dto.quantity,
      'produce lot quantity'
    );

    const separationBasis: ProduceLotSeparationBasis =
      dto.separationBasis ?? 'QUALITY';
    if (!VALID_SEPARATION_BASES.has(separationBasis)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_LOT_SEPARATION_BASIS',
        title: 'Invalid Lot Separation Type',
        farmerFriendlyDetail:
          'Please select Quality, Size, Storage, Packaging, Intended Destination, or General.',
      });
    }

    const qualityGrade: ProduceQualityGrade =
      dto.qualityGrade ?? 'NOT_GRADED';
    if (!VALID_QUALITY_GRADES.has(qualityGrade)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_QUALITY_GRADE',
        title: 'Invalid Quality Grade',
        farmerFriendlyDetail:
          'Please select Grade A, Grade B, Grade C, Other, or Not Graded.',
      });
    }

    const storageType = dto.storageType ?? null;
    if (storageType !== null && !VALID_STORAGE_TYPES.has(storageType)) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_STORAGE_TYPE',
        title: 'Invalid Storage Type',
        farmerFriendlyDetail:
          'Please choose Farm Storage, Warehouse, Cold Storage, or Other.',
      });
    }

    const storageDate =
      dto.storageDate !== undefined && dto.storageDate !== null && dto.storageDate.trim() !== ''
        ? this.assertIsoDate(dto.storageDate, 'storage date')
        : null;

    if (dto.bagOrCrateCount !== undefined && dto.bagOrCrateCount !== null) {
      const bagValidation = validateKrishiSetuNumericField(
        'BAG_CRATE_COUNT',
        dto.bagOrCrateCount
      );
      if (!bagValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_BAG_OR_CRATE_COUNT',
          title: 'Invalid Bag or Crate Count',
          farmerFriendlyDetail:
            bagValidation.farmerFriendlyMessage ??
            'Number of bags or crates must be a whole number between 1 and 1,00,000.',
        });
      }
    }

    if (dto.cropSpecificQualityAttributes) {
      const rawMoisture =
        dto.cropSpecificQualityAttributes.moisturePercentage ??
        dto.cropSpecificQualityAttributes.moisturePercent;
      if (rawMoisture !== undefined && rawMoisture !== null && rawMoisture !== '') {
        const moistureValidation = validateKrishiSetuNumericField(
          'PRODUCE_MOISTURE_PERCENTAGE',
          rawMoisture
        );
        if (!moistureValidation.valid) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_INVALID_PRODUCE_MOISTURE_PERCENTAGE',
            title: 'Invalid Moisture Percentage',
            farmerFriendlyDetail:
              moistureValidation.farmerFriendlyMessage ??
              'Moisture percentage must be between 0% and 100% with at most 2 decimal places.',
          });
        }
      }
    }

    const { normalizedQuantity, unitDimension, normalizedBaseMilli } =
      toNormalizedBaseMilli(validQuantity, unit);

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const harvestRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, harvestId]
      );
      const harvest = harvestRes.rows[0];
      if (!harvest) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_HARVEST_NOT_FOUND',
          title: 'Harvest Record Not Found',
          farmerFriendlyDetail:
            'The selected harvest record could not be found in your workspace.',
        });
      }

      const { tenantCode, stateCode } = await this.assertFarmOperationalAccess(
        tx,
        actor,
        harvest.farm_id,
        'MODIFY_OPERATIONAL'
      );

      const clientLotId =
        dto.clientLotId && dto.clientLotId.trim().length > 0
          ? dto.clientLotId.trim().slice(0, 96)
          : `lot-${generateUuidV7()}`;

      // Idempotency check
      const existingLotRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND client_lot_id = $2`,
        [actor.tenantId, clientLotId]
      );
      if (existingLotRes.rows.length > 0) {
        const existingLot = existingLotRes.rows[0];
        const photos = await this.loadPhotos(
          tx,
          actor.tenantId,
          'PRODUCE_LOT',
          existingLot.id
        );
        return this.mapProduceLotRowToDto(
          existingLot,
          photos,
          actor.locale,
          true,
          'PRODUCE_LOT_CREATED_SUCCESS'
        );
      }

      // GC-03 Rapid Duplicate Produce Lot Submission Guard (within 60 seconds with identical payload)
      const rapidDupLotRes = await tx.query<{ id: string }>(
        `SELECT id
         FROM public.produce_lots
         WHERE tenant_id = $1::UUID
           AND harvest_id = $2::UUID
           AND normalized_base_milli = $3::BIGINT
           AND unit = $4
           AND separation_basis = $5
           AND quality_grade = $6
           AND UPPER(BTRIM(COALESCE(quality_notes, ''))) = UPPER(BTRIM($7))
           AND created_at >= clock_timestamp() - INTERVAL '60 seconds'
         LIMIT 1`,
        [
          actor.tenantId,
          harvest.id,
          normalizedBaseMilli,
          unit,
          separationBasis,
          qualityGrade,
          dto.qualityNotes?.trim() || '',
        ]
      );
      if (rapidDupLotRes.rows[0]) {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_DUPLICATE_PRODUCE_LOT_SUBMISSION',
          title: 'Duplicate Produce Lot Already Created',
          farmerFriendlyDetail:
            'This exact produce lot was just created moments ago from this harvest. Duplicate submission prevented.',
        });
      }

      this.assertCompatibleLotUnit(
        harvest.unit,
        harvest.unit_dimension,
        unit,
        unitDimension
      );

      const harvestTotalMilli = Number(harvest.normalized_base_milli);
      const currentAllocatedMilli = Number(harvest.allocated_base_milli);
      const remainingAvailableMilli = Math.max(
        0,
        harvestTotalMilli - currentAllocatedMilli
      );

      if (normalizedBaseMilli > remainingAvailableMilli) {
        const availableInHarvestUnit = fromNormalizedBaseMilli(
          remainingAvailableMilli,
          harvest.unit
        );
        const availableInRequestedUnit = fromNormalizedBaseMilli(
          remainingAvailableMilli,
          unit
        );
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PRODUCE_LOT_EXCEEDS_AVAILABLE_HARVEST',
          title: 'Lot Quantity Exceeds Remaining Harvest',
          farmerFriendlyDetail: `You entered ${normalizedQuantity} ${unit}, which is more than the remaining unassigned harvest quantity (${availableInRequestedUnit} ${unit} / ${availableInHarvestUnit} ${harvest.unit} available).`,
        });
      }

      const harvestDateStr = this.formatDateString(harvest.harvest_date) ?? '';
      if (storageDate && storageDate < harvestDateStr) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_STORAGE_DATE_BEFORE_HARVEST',
          title: 'Storage Date Before Harvest Date',
          farmerFriendlyDetail: `Storage date (${storageDate}) cannot be earlier than the harvest date (${harvestDateStr}).`,
        });
      }

      const lotId = generateUuidV7();
      const lotCode = `LOT-${lotId.slice(-6).toUpperCase()}`;
      const publicDisplayId = buildPublicDisplayId(
        tenantCode,
        stateCode,
        'LOT',
        lotId
      );

      const initialLotStatus: ProduceLotLifecycleStatus = storageType
        ? 'STORED'
        : 'HARVESTED';

      const cropAttributes = dto.cropSpecificQualityAttributes ?? {};

      const insertLotRes = await tx.query<ProduceLotRow>(
        `INSERT INTO public.produce_lots (
          id, tenant_id, farm_id, land_parcel_id, plot_id, crop_cycle_id, harvest_id,
          lot_code, public_display_id, client_lot_id,
          crop_name, variety_seed_name, harvest_date,
          quantity, unit, unit_dimension, normalized_base_milli,
          separation_basis, quality_grade, quality_declaration_type,
          quality_notes, visual_quality_observations, crop_specific_quality_attributes,
          lot_status, storage_type, storage_location_name, storage_date,
          packaging_type, bag_or_crate_count, storage_notes,
          intended_destination, farmer_notes, created_by_user_id
        ) VALUES (
          $1::UUID, $2::UUID, $3::UUID, $4::UUID, $5::UUID, $6::UUID, $7::UUID,
          $8, $9, $10,
          $11, $12, $13::DATE,
          $14, $15, $16, $17::BIGINT,
          $18, $19, 'FARMER_SELF_DECLARED',
          $20, $21, $22::JSONB,
          $23, $24, $25, $26::DATE,
          $27, $28, $29,
          $30, $31, $32::UUID
        ) RETURNING *`,
        [
          lotId,
          actor.tenantId,
          harvest.farm_id,
          harvest.land_parcel_id,
          harvest.plot_id,
          harvest.crop_cycle_id,
          harvest.id,
          lotCode,
          publicDisplayId,
          clientLotId,
          harvest.crop_name,
          harvest.variety_seed_name,
          harvestDateStr,
          normalizedQuantity,
          unit,
          unitDimension,
          normalizedBaseMilli,
          separationBasis,
          qualityGrade,
          dto.qualityNotes?.trim() || null,
          dto.visualQualityObservations?.trim() || null,
          JSON.stringify(cropAttributes),
          initialLotStatus,
          storageType,
          dto.storageLocationName?.trim() || null,
          storageDate,
          dto.packagingType?.trim() || null,
          dto.bagOrCrateCount ?? null,
          dto.storageNotes?.trim() || null,
          dto.intendedDestination?.trim() || null,
          dto.farmerNotes?.trim() || null,
          actor.userId,
        ]
      );

      // Update parent harvest's allocated_base_milli
      const nextAllocatedMilli = currentAllocatedMilli + normalizedBaseMilli;
      await tx.query(
        `UPDATE public.harvest_records
         SET allocated_base_milli = $3::BIGINT,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, harvest.id, nextAllocatedMilli]
      );

      const savedPhotos: HarvestPhotoResponseDto[] = [];
      if (Array.isArray(dto.photos) && dto.photos.length > 0) {
        for (const photoInput of dto.photos.slice(0, 5)) {
          const saved = await this.storeAndPersistPhoto(
            tx,
            actor,
            'PRODUCE_LOT',
            lotId,
            photoInput
          );
          if (!savedPhotos.some((p) => p.photoId === saved.photoId)) {
            savedPhotos.push(saved);
          }
        }
      }

      return this.mapProduceLotRowToDto(
        insertLotRes.rows[0],
        savedPhotos,
        actor.locale,
        false,
        'PRODUCE_LOT_CREATED_SUCCESS'
      );
    });
  }

  public async getProduceLotById(
    actor: RequestActorContext,
    lotId: string
  ): Promise<ProduceLotResponseDto> {
    const cleanId = this.assertUuid(lotId, 'produce lot');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const res = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, cleanId]
      );
      const row = res.rows[0];
      if (!row) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Produce Lot Not Found',
          farmerFriendlyDetail:
            'The requested produce lot could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        row.farm_id,
        'VIEW_OPERATIONAL'
      );

      const photos = await this.loadPhotos(
        tx,
        actor.tenantId,
        'PRODUCE_LOT',
        cleanId
      );

      return this.mapProduceLotRowToDto(row, photos, actor.locale, false);
    });
  }

  public async listProduceLots(
    actor: RequestActorContext,
    filters: ProduceLotFilterQueryDto = {}
  ): Promise<PaginatedListResponse<ProduceLotResponseDto>> {
    const safePage = Math.max(1, filters.page ?? 1);
    const safePageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50));
    const offset = (safePage - 1) * safePageSize;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';

      if (filters.farmId) {
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else {
        const authorizedFarmIds =
          await this.resolveAuthorizedOperationalFarmIds(tx, actor);
        if (authorizedFarmIds.length === 0) {
          return {
            items: [],
            totalCount: 0,
            page: safePage,
            pageSize: safePageSize,
          };
        }
        const placeholders = authorizedFarmIds.map((fId) => {
          params.push(fId);
          return `$${params.length}::UUID`;
        });
        filterSql += ` AND farm_id IN (${placeholders.join(', ')})`;
      }

      if (filters.plotId) {
        const cleanPlotId = this.assertUuid(filters.plotId, 'plot');
        params.push(cleanPlotId);
        filterSql += ` AND plot_id = $${params.length}::UUID`;
      }

      if (filters.cropCycleId) {
        const cleanCycleId = this.assertUuid(filters.cropCycleId, 'crop cycle');
        params.push(cleanCycleId);
        filterSql += ` AND crop_cycle_id = $${params.length}::UUID`;
      }

      if (filters.harvestId) {
        const cleanHarvestId = this.assertUuid(filters.harvestId, 'harvest');
        params.push(cleanHarvestId);
        filterSql += ` AND harvest_id = $${params.length}::UUID`;
      }

      if (filters.status) {
        if (!VALID_LOT_STATUSES.has(filters.status)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_LOT_STATUS',
            title: 'Invalid Produce Lot Status',
            farmerFriendlyDetail: 'Please select a valid produce lot status.',
          });
        }
        params.push(filters.status);
        filterSql += ` AND lot_status = $${params.length}`;
      }

      if (filters.storageType) {
        if (!VALID_STORAGE_TYPES.has(filters.storageType)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_STORAGE_TYPE',
            title: 'Invalid Storage Type',
            farmerFriendlyDetail: 'Please select a valid storage type.',
          });
        }
        params.push(filters.storageType);
        filterSql += ` AND storage_type = $${params.length}`;
      }

      if (filters.qualityGrade) {
        if (!VALID_QUALITY_GRADES.has(filters.qualityGrade)) {
          throwFarmerDomainError({
            status: HttpStatus.BAD_REQUEST,
            errorCode: 'ERR_INVALID_QUALITY_GRADE',
            title: 'Invalid Quality Grade',
            farmerFriendlyDetail: 'Please select a valid quality grade.',
          });
        }
        params.push(filters.qualityGrade);
        filterSql += ` AND quality_grade = $${params.length}`;
      }

      const countRes = await tx.query<{ cnt: string }>(
        `SELECT COUNT(*)::TEXT AS cnt FROM public.produce_lots ${filterSql}`,
        params
      );
      const totalCount = Number(countRes.rows[0]?.cnt ?? 0);

      const listParams = [...params, safePageSize, offset];
      const rowsRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         ${filterSql}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      );

      const items: ProduceLotResponseDto[] = [];
      for (const row of rowsRes.rows) {
        const photos = await this.loadPhotos(
          tx,
          actor.tenantId,
          'PRODUCE_LOT',
          row.id
        );
        items.push(this.mapProduceLotRowToDto(row, photos, actor.locale, false));
      }

      return {
        items,
        totalCount,
        page: safePage,
        pageSize: safePageSize,
      };
    });
  }

  public async updateProduceLot(
    actor: RequestActorContext,
    lotId: string,
    dto: UpdateProduceLotRequestDto
  ): Promise<ProduceLotResponseDto> {
    const cleanId = this.assertUuid(lotId, 'produce lot');

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Produce Lot Not Found',
          farmerFriendlyDetail:
            'The requested produce lot could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        existing.farm_id,
        'MODIFY_OPERATIONAL'
      );

      const harvestRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, existing.harvest_id]
      );
      const harvest = harvestRes.rows[0];
      if (!harvest) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_HARVEST_NOT_FOUND',
          title: 'Parent Harvest Not Found',
          farmerFriendlyDetail:
            'The parent harvest record for this produce lot could not be found.',
        });
      }

      const nextUnit =
        dto.unit !== undefined
          ? this.assertValidUnit(dto.unit)
          : existing.unit;
      const nextQuantityInput =
        dto.quantity !== undefined
          ? this.assertPositiveQuantity(dto.quantity, 'produce lot quantity')
          : Number(existing.quantity);

      const { normalizedQuantity, unitDimension, normalizedBaseMilli } =
        toNormalizedBaseMilli(nextQuantityInput, nextUnit);

      this.assertCompatibleLotUnit(
        harvest.unit,
        harvest.unit_dimension,
        nextUnit,
        unitDimension
      );

      const oldLotBaseMilli = Number(existing.normalized_base_milli);
      const harvestTotalMilli = Number(harvest.normalized_base_milli);
      const otherLotsAllocatedMilli = Math.max(
        0,
        Number(harvest.allocated_base_milli) - oldLotBaseMilli
      );
      const maxPermittedForThisLotMilli = Math.max(
        0,
        harvestTotalMilli - otherLotsAllocatedMilli
      );

      if (normalizedBaseMilli > maxPermittedForThisLotMilli) {
        const maxInRequestedUnit = fromNormalizedBaseMilli(
          maxPermittedForThisLotMilli,
          nextUnit
        );
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_PRODUCE_LOT_EXCEEDS_AVAILABLE_HARVEST',
          title: 'Lot Quantity Exceeds Remaining Harvest',
          farmerFriendlyDetail: `You entered ${normalizedQuantity} ${nextUnit}, which exceeds the maximum available quantity from this harvest (${maxInRequestedUnit} ${nextUnit}).`,
        });
      }

      const nextSeparation = dto.separationBasis ?? existing.separation_basis;
      if (!VALID_SEPARATION_BASES.has(nextSeparation)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_LOT_SEPARATION_BASIS',
          title: 'Invalid Lot Separation Type',
          farmerFriendlyDetail:
            'Please select Quality, Size, Storage, Packaging, Intended Destination, or General.',
        });
      }

      const nextGrade = dto.qualityGrade ?? existing.quality_grade;
      if (!VALID_QUALITY_GRADES.has(nextGrade)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_QUALITY_GRADE',
          title: 'Invalid Quality Grade',
          farmerFriendlyDetail:
            'Please select Grade A, Grade B, Grade C, Other, or Not Graded.',
        });
      }

      const nextStatus = dto.lotStatus ?? existing.lot_status;
      if (!VALID_LOT_STATUSES.has(nextStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.BAD_REQUEST,
          errorCode: 'ERR_INVALID_LOT_STATUS',
          title: 'Invalid Produce Lot Status',
          farmerFriendlyDetail: 'Please select a valid produce lot status.',
        });
      }
      if (!PERMITTED_WU_P0_34_LOT_STATUSES.has(nextStatus)) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_LOT_COMMERCIAL_STATUS_REQUIRES_MARKETPLACE',
          title: 'Commercial Sale & Dispatch Not Active Yet',
          farmerFriendlyDetail:
            'Reserved, Sold, and Dispatched statuses require a verified marketplace order and cannot be manually marked without a transaction.',
        });
      }

      const nextQualityNotes =
        dto.qualityNotes !== undefined
          ? dto.qualityNotes?.trim() || null
          : existing.quality_notes;
      const nextVisualObs =
        dto.visualQualityObservations !== undefined
          ? dto.visualQualityObservations?.trim() || null
          : existing.visual_quality_observations;
      const nextCropAttrs =
        dto.cropSpecificQualityAttributes !== undefined
          ? (dto.cropSpecificQualityAttributes ?? {})
          : (existing.crop_specific_quality_attributes ?? {});
      const nextDestination =
        dto.intendedDestination !== undefined
          ? dto.intendedDestination?.trim() || null
          : existing.intended_destination;
      const nextFarmerNotes =
        dto.farmerNotes !== undefined
          ? dto.farmerNotes?.trim() || null
          : existing.farmer_notes;

      const updateRes = await tx.query<ProduceLotRow>(
        `UPDATE public.produce_lots
         SET quantity = $3,
             unit = $4,
             unit_dimension = $5,
             normalized_base_milli = $6::BIGINT,
             separation_basis = $7,
             quality_grade = $8,
             quality_notes = $9,
             visual_quality_observations = $10,
             crop_specific_quality_attributes = $11::JSONB,
             lot_status = $12,
             intended_destination = $13,
             farmer_notes = $14,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanId,
          normalizedQuantity,
          nextUnit,
          unitDimension,
          normalizedBaseMilli,
          nextSeparation,
          nextGrade,
          nextQualityNotes,
          nextVisualObs,
          JSON.stringify(nextCropAttrs),
          nextStatus,
          nextDestination,
          nextFarmerNotes,
        ]
      );

      const nextHarvestAllocatedMilli =
        otherLotsAllocatedMilli + normalizedBaseMilli;
      await tx.query(
        `UPDATE public.harvest_records
         SET allocated_base_milli = $3::BIGINT,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID`,
        [actor.tenantId, harvest.id, nextHarvestAllocatedMilli]
      );

      if (Array.isArray(dto.photos) && dto.photos.length > 0) {
        for (const photoInput of dto.photos.slice(0, 5)) {
          await this.storeAndPersistPhoto(
            tx,
            actor,
            'PRODUCE_LOT',
            cleanId,
            photoInput
          );
        }
      }

      const photos = await this.loadPhotos(
        tx,
        actor.tenantId,
        'PRODUCE_LOT',
        cleanId
      );

      return this.mapProduceLotRowToDto(
        updateRes.rows[0],
        photos,
        actor.locale,
        false,
        'PRODUCE_LOT_UPDATED_SUCCESS'
      );
    });
  }

  /**
   * GC-06.1: Closes a produce lot as a lifecycle closure (CLOSED) without breaking
   * parent harvest quantity reconciliation. Blocks closing RESERVED lots.
   * Writes an immutable PRODUCE_LOT_CLOSED audit event. Idempotent if already CLOSED.
   */
  public async closeProduceLot(
    actor: RequestActorContext,
    lotId: string,
    reason?: string
  ): Promise<ProduceLotResponseDto & { readonly alreadyClosed: boolean }> {
    const cleanId = this.assertUuid(lotId, 'produce lot');
    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 240)
        : null;

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Produce Lot Not Found',
          farmerFriendlyDetail:
            'The requested produce lot could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        existing.farm_id,
        'MODIFY_OPERATIONAL'
      );

      if (existing.lot_status === 'CLOSED') {
        const photos = await this.loadPhotos(
          tx,
          actor.tenantId,
          'PRODUCE_LOT',
          cleanId
        );
        return {
          ...this.mapProduceLotRowToDto(
            existing,
            photos,
            actor.locale,
            false,
            'PRODUCE_LOT_UPDATED_SUCCESS'
          ),
          alreadyClosed: true,
        };
      }

      if (existing.lot_status === 'RESERVED') {
        throwFarmerDomainError({
          status: HttpStatus.CONFLICT,
          errorCode: 'ERR_PRODUCE_LOT_RESERVED_CANNOT_CLOSE',
          title: 'Reserved Produce Lot Cannot Be Closed',
          farmerFriendlyDetail:
            'This produce lot is currently reserved and cannot be closed until the reservation is released or completed.',
        });
      }

      const closedAtIso = new Date().toISOString();
      const updateRes = await tx.query<ProduceLotRow>(
        `UPDATE public.produce_lots
         SET lot_status = 'CLOSED',
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [actor.tenantId, cleanId]
      );

      const auditId = generateUuidV7();
      const payload = {
        lotId: existing.id,
        lotCode: existing.lot_code,
        harvestId: existing.harvest_id,
        farmId: existing.farm_id,
        plotId: existing.plot_id,
        previousStatus: existing.lot_status,
        nextStatus: 'CLOSED',
        quantity: Number(existing.quantity),
        unit: existing.unit,
        closedAtIso,
        reason: cleanReason,
      };
      const payloadJson = JSON.stringify(payload);
      const eventSha256 = createHash('sha256')
        .update(
          `${actor.tenantId}:${actor.userId}:PRODUCE_LOT:${existing.id}:PRODUCE_LOT_CLOSED:${payloadJson}`
        )
        .digest('hex');

      await tx.query(
        `INSERT INTO public.domain_audit_events (
          id, tenant_id, actor_user_id, entity_type, entity_id, action_type, summary_text, payload_json, event_sha256
        ) VALUES ($1::UUID, $2::UUID, $3::UUID, 'PRODUCE_LOT', $4::UUID, 'PRODUCE_LOT_CLOSED', $5, $6::JSONB, $7)`,
        [
          auditId,
          actor.tenantId,
          actor.userId,
          existing.id,
          `Closed produce lot "${existing.lot_code}"`,
          payloadJson,
          eventSha256,
        ]
      );

      const photos = await this.loadPhotos(
        tx,
        actor.tenantId,
        'PRODUCE_LOT',
        cleanId
      );

      return {
        ...this.mapProduceLotRowToDto(
          updateRes.rows[0],
          photos,
          actor.locale,
          false,
          'PRODUCE_LOT_UPDATED_SUCCESS'
        ),
        alreadyClosed: false,
      };
    });
  }

  public async updateProduceLotStorage(
    actor: RequestActorContext,
    lotId: string,
    dto: UpdateProduceLotStorageRequestDto
  ): Promise<ProduceLotResponseDto> {
    const cleanId = this.assertUuid(lotId, 'produce lot');

    if (
      dto.storageType !== null &&
      dto.storageType !== undefined &&
      !VALID_STORAGE_TYPES.has(dto.storageType)
    ) {
      throwFarmerDomainError({
        status: HttpStatus.BAD_REQUEST,
        errorCode: 'ERR_INVALID_STORAGE_TYPE',
        title: 'Invalid Storage Type',
        farmerFriendlyDetail:
          'Please choose Farm Storage, Warehouse, Cold Storage, or Other.',
      });
    }

    if (dto.bagOrCrateCount !== undefined && dto.bagOrCrateCount !== null) {
      const bagValidation = validateKrishiSetuNumericField(
        'BAG_CRATE_COUNT',
        dto.bagOrCrateCount
      );
      if (!bagValidation.valid) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_INVALID_BAG_OR_CRATE_COUNT',
          title: 'Invalid Bag or Crate Count',
          farmerFriendlyDetail:
            bagValidation.farmerFriendlyMessage ??
            'Number of bags or crates must be a whole number between 1 and 1,00,000.',
        });
      }
    }

    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const existingRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         FOR UPDATE`,
        [actor.tenantId, cleanId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throwFarmerDomainError({
          status: HttpStatus.NOT_FOUND,
          errorCode: 'ERR_PRODUCE_LOT_NOT_FOUND',
          title: 'Produce Lot Not Found',
          farmerFriendlyDetail:
            'The requested produce lot could not be found in your workspace.',
        });
      }

      await this.assertFarmOperationalAccess(
        tx,
        actor,
        existing.farm_id,
        'MODIFY_OPERATIONAL'
      );

      const harvestDateStr = this.formatDateString(existing.harvest_date) ?? '';
      const nextStorageDate =
        dto.storageDate !== undefined
          ? dto.storageDate && dto.storageDate.trim() !== ''
            ? this.assertIsoDate(dto.storageDate, 'storage date')
            : null
          : this.formatDateString(existing.storage_date);

      if (nextStorageDate && nextStorageDate < harvestDateStr) {
        throwFarmerDomainError({
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          errorCode: 'ERR_STORAGE_DATE_BEFORE_HARVEST',
          title: 'Storage Date Before Harvest Date',
          farmerFriendlyDetail: `Storage date (${nextStorageDate}) cannot be earlier than the harvest date (${harvestDateStr}).`,
        });
      }

      let nextStatus: ProduceLotLifecycleStatus = existing.lot_status;
      if (dto.lotStatus !== undefined) {
        if (!PERMITTED_WU_P0_34_LOT_STATUSES.has(dto.lotStatus)) {
          throwFarmerDomainError({
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            errorCode: 'ERR_LOT_COMMERCIAL_STATUS_REQUIRES_MARKETPLACE',
            title: 'Commercial Sale & Dispatch Not Active Yet',
            farmerFriendlyDetail:
              'Reserved, Sold, and Dispatched statuses require a verified marketplace order.',
          });
        }
        nextStatus = dto.lotStatus;
      } else if (dto.storageType && existing.lot_status === 'HARVESTED') {
        nextStatus = 'STORED';
      }

      const nextLocation =
        dto.storageLocationName !== undefined
          ? dto.storageLocationName?.trim() || null
          : existing.storage_location_name;
      const nextPackaging =
        dto.packagingType !== undefined
          ? dto.packagingType?.trim() || null
          : existing.packaging_type;
      const nextBagCount =
        dto.bagOrCrateCount !== undefined
          ? dto.bagOrCrateCount
          : existing.bag_or_crate_count;
      const nextNotes =
        dto.storageNotes !== undefined
          ? dto.storageNotes?.trim() || null
          : existing.storage_notes;

      const updateRes = await tx.query<ProduceLotRow>(
        `UPDATE public.produce_lots
         SET storage_type = $3,
             storage_location_name = $4,
             storage_date = $5::DATE,
             packaging_type = $6,
             bag_or_crate_count = $7,
             storage_notes = $8,
             lot_status = $9,
             updated_at = clock_timestamp(),
             version = version + 1
         WHERE tenant_id = $1::UUID AND id = $2::UUID
         RETURNING *`,
        [
          actor.tenantId,
          cleanId,
          dto.storageType,
          nextLocation,
          nextStorageDate,
          nextPackaging,
          nextBagCount,
          nextNotes,
          nextStatus,
        ]
      );

      const photos = await this.loadPhotos(
        tx,
        actor.tenantId,
        'PRODUCE_LOT',
        cleanId
      );

      return this.mapProduceLotRowToDto(
        updateRes.rows[0],
        photos,
        actor.locale,
        false,
        'PRODUCE_LOT_STORAGE_UPDATED_SUCCESS'
      );
    });
  }

  public async getInventoryOverview(
    actor: RequestActorContext,
    filters: { farmId?: string; plotId?: string; cropCycleId?: string } = {}
  ): Promise<ProduceInventoryOverviewDto> {
    return this.db.withTenantTransaction(actor.tenantId, async (tx) => {
      const params: unknown[] = [actor.tenantId];
      let filterSql = 'WHERE tenant_id = $1::UUID';

      if (filters.farmId) {
        const cleanFarmId = this.assertUuid(filters.farmId, 'farm');
        await this.assertFarmOperationalAccess(
          tx,
          actor,
          cleanFarmId,
          'VIEW_OPERATIONAL'
        );
        params.push(cleanFarmId);
        filterSql += ` AND farm_id = $${params.length}::UUID`;
      } else {
        const authorizedFarmIds =
          await this.resolveAuthorizedOperationalFarmIds(tx, actor);
        if (authorizedFarmIds.length === 0) {
          return {
            totalHarvestCount: 0,
            totalProduceLotCount: 0,
            totalHarvestedWeightKg: 0,
            totalAllocatedToLotsWeightKg: 0,
            totalAvailableForLotsWeightKg: 0,
            totalStoredWeightKg: 0,
            totalRemainingActiveLotWeightKg: 0,
            totalHarvestedContainerCount: 0,
            totalAllocatedToLotsContainerCount: 0,
            totalAvailableForLotsContainerCount: 0,
            totalStoredContainerCount: 0,
            totalRemainingActiveLotContainerCount: 0,
          };
        }
        const placeholders = authorizedFarmIds.map((fId) => {
          params.push(fId);
          return `$${params.length}::UUID`;
        });
        filterSql += ` AND farm_id IN (${placeholders.join(', ')})`;
      }
      if (filters.plotId) {
        const cleanPlotId = this.assertUuid(filters.plotId, 'plot');
        params.push(cleanPlotId);
        filterSql += ` AND plot_id = $${params.length}::UUID`;
      }
      if (filters.cropCycleId) {
        const cleanCycleId = this.assertUuid(filters.cropCycleId, 'crop cycle');
        params.push(cleanCycleId);
        filterSql += ` AND crop_cycle_id = $${params.length}::UUID`;
      }

      const harvestsRes = await tx.query<HarvestRecordRow>(
        `SELECT * FROM public.harvest_records ${filterSql}`,
        params
      );
      const lotsRes = await tx.query<ProduceLotRow>(
        `SELECT * FROM public.produce_lots ${filterSql}`,
        params
      );

      let totalHarvestedWeightMg = 0;
      let totalAllocatedWeightMg = 0;
      let totalHarvestedContainerMilli = 0;
      let totalAllocatedContainerMilli = 0;

      for (const h of harvestsRes.rows) {
        const tot = Number(h.normalized_base_milli);
        const alloc = Number(h.allocated_base_milli);
        if (h.unit_dimension === 'WEIGHT_MASS') {
          totalHarvestedWeightMg += tot;
          totalAllocatedWeightMg += alloc;
        } else {
          totalHarvestedContainerMilli += tot;
          totalAllocatedContainerMilli += alloc;
        }
      }

      let totalStoredWeightMg = 0;
      let totalRemainingActiveWeightMg = 0;
      let totalStoredContainerMilli = 0;
      let totalRemainingActiveContainerMilli = 0;

      for (const l of lotsRes.rows) {
        const lotMilli = Number(l.normalized_base_milli);
        const isStored = l.lot_status === 'STORED' || l.storage_type !== null;
        const isActive =
          l.lot_status === 'HARVESTED' || l.lot_status === 'STORED';

        if (l.unit_dimension === 'WEIGHT_MASS') {
          if (isStored && isActive) {
            totalStoredWeightMg += lotMilli;
          }
          if (isActive) {
            totalRemainingActiveWeightMg += lotMilli;
          }
        } else {
          if (isStored && isActive) {
            totalStoredContainerMilli += lotMilli;
          }
          if (isActive) {
            totalRemainingActiveContainerMilli += lotMilli;
          }
        }
      }

      const availableWeightMg = Math.max(
        0,
        totalHarvestedWeightMg - totalAllocatedWeightMg
      );
      const availableContainerMilli = Math.max(
        0,
        totalHarvestedContainerMilli - totalAllocatedContainerMilli
      );

      return {
        totalHarvestCount: harvestsRes.rows.length,
        totalProduceLotCount: lotsRes.rows.length,
        totalHarvestedWeightKg:
          toKgEquivalentOrNull(totalHarvestedWeightMg, 'WEIGHT_MASS') ?? 0,
        totalAllocatedToLotsWeightKg:
          toKgEquivalentOrNull(totalAllocatedWeightMg, 'WEIGHT_MASS') ?? 0,
        totalAvailableForLotsWeightKg:
          toKgEquivalentOrNull(availableWeightMg, 'WEIGHT_MASS') ?? 0,
        totalStoredWeightKg:
          toKgEquivalentOrNull(totalStoredWeightMg, 'WEIGHT_MASS') ?? 0,
        totalRemainingActiveLotWeightKg:
          toKgEquivalentOrNull(
            totalRemainingActiveWeightMg + availableWeightMg,
            'WEIGHT_MASS'
          ) ?? 0,
        totalHarvestedContainerCount: fromNormalizedBaseMilli(
          totalHarvestedContainerMilli,
          'CRATE'
        ),
        totalAllocatedToLotsContainerCount: fromNormalizedBaseMilli(
          totalAllocatedContainerMilli,
          'CRATE'
        ),
        totalAvailableForLotsContainerCount: fromNormalizedBaseMilli(
          availableContainerMilli,
          'CRATE'
        ),
        totalStoredContainerCount: fromNormalizedBaseMilli(
          totalStoredContainerMilli,
          'CRATE'
        ),
        totalRemainingActiveLotContainerCount: fromNormalizedBaseMilli(
          totalRemainingActiveContainerMilli + availableContainerMilli,
          'CRATE'
        ),
      };
    });
  }
}
