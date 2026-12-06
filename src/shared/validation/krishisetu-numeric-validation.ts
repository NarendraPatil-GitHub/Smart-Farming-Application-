/**
 * KrishiSetu Systematic Numeric Validation Matrix & Conversion Rules (GC-03)
 *
 * Shared between frontend forms and backend domain services so that every
 * numeric input across the entire application enforces identical minimum,
 * maximum, decimal precision, zero/negative rules, and unit conversions.
 *
 * Principle: Never silently truncate, round, or accept invalid numeric inputs.
 */

export type KrishiSetuNumericFieldKey =
  | 'FARM_AREA_HECTARES'
  | 'PARCEL_AREA_INPUT'
  | 'PARCEL_AREA_HECTARES'
  | 'PLOT_AREA_HECTARES'
  | 'BOUNDARY_DERIVED_AREA_HECTARES'
  | 'OWNERSHIP_SHARE_PCT'
  | 'IRRIGATION_DURATION_MINUTES'
  | 'IRRIGATION_DURATION_HOURS'
  | 'WATER_QUANTITY_LITERS'
  | 'WATER_VOLUME_LITRES'
  | 'WATER_QUANTITY'
  | 'FERTILIZER_QUANTITY'
  | 'FERTILIZER_QUANTITY_KG'
  | 'PESTICIDE_QUANTITY'
  | 'SEED_QUANTITY'
  | 'SEED_PLANTING_QUANTITY'
  | 'LABOUR_COUNT'
  | 'LABOUR_WORKER_COUNT'
  | 'ACTIVITY_COST_INR'
  | 'COST_INR'
  | 'HARVEST_QUANTITY_KG'
  | 'HARVEST_QUANTITY'
  | 'PRODUCE_LOT_QUANTITY_KG'
  | 'PRODUCE_LOT_QUANTITY'
  | 'BAG_OR_CRATE_COUNT'
  | 'BAG_CRATE_COUNT'
  | 'BAG_CRATE_PACKAGE_COUNT'
  | 'MOISTURE_PCT'
  | 'MOISTURE_PERCENTAGE'
  | 'PRODUCE_MOISTURE_PERCENTAGE'
  | 'STORAGE_CAPACITY_KG'
  | 'SENSOR_SOIL_MOISTURE_PCT'
  | 'SENSOR_SOIL_TEMP_C'
  | 'SENSOR_AMBIENT_TEMP_C'
  | 'SENSOR_HUMIDITY_PCT'
  | 'SENSOR_BATTERY_PCT';

export type SupportedAreaUnit = 'HECTARE' | 'ACRE' | 'GUNTHA' | 'SQ_METER';

export interface NumericFieldSpec {
  readonly key: KrishiSetuNumericFieldKey;
  readonly label: string;
  readonly unitLabel: string;
  readonly min: number;
  /** If true, value must be strictly > 0 (or >= min when min > 0). If false, 0 is allowed when min === 0. */
  readonly strictlyPositive: boolean;
  readonly max: number;
  readonly maxDecimals: number;
  readonly integerOnly: boolean;
  readonly htmlStep: string;
  readonly requiredByDefault: boolean;
  readonly errorCode: string;
}

export const KRISHISETU_NUMERIC_VALIDATION_MATRIX: Readonly<
  Record<KrishiSetuNumericFieldKey, NumericFieldSpec>
> = {
  FARM_AREA_HECTARES: {
    key: 'FARM_AREA_HECTARES',
    label: 'Farm declared total area',
    unitLabel: 'ha',
    min: 0.005,
    strictlyPositive: true,
    max: 50000,
    maxDecimals: 4,
    integerOnly: false,
    htmlStep: '0.0001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_FARM_AREA',
  },
  PARCEL_AREA_INPUT: {
    key: 'PARCEL_AREA_INPUT',
    label: 'Land parcel area',
    unitLabel: 'unit',
    min: 0.001,
    strictlyPositive: true,
    max: 100000000,
    maxDecimals: 4,
    integerOnly: false,
    htmlStep: '0.0001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_PARCEL_AREA',
  },
  PARCEL_AREA_HECTARES: {
    key: 'PARCEL_AREA_HECTARES',
    label: 'Land parcel area',
    unitLabel: 'ha',
    min: 0.001,
    strictlyPositive: true,
    max: 10000,
    maxDecimals: 4,
    integerOnly: false,
    htmlStep: '0.0001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_PARCEL_AREA',
  },
  PLOT_AREA_HECTARES: {
    key: 'PLOT_AREA_HECTARES',
    label: 'Plot declared area',
    unitLabel: 'ha',
    min: 0.001,
    strictlyPositive: true,
    max: 5000,
    maxDecimals: 4,
    integerOnly: false,
    htmlStep: '0.0001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_PLOT_AREA',
  },
  BOUNDARY_DERIVED_AREA_HECTARES: {
    key: 'BOUNDARY_DERIVED_AREA_HECTARES',
    label: 'Boundary-derived area',
    unitLabel: 'ha',
    min: 0.0001,
    strictlyPositive: true,
    max: 50000,
    maxDecimals: 4,
    integerOnly: false,
    htmlStep: '0.0001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_BOUNDARY_AREA',
  },
  OWNERSHIP_SHARE_PCT: {
    key: 'OWNERSHIP_SHARE_PCT',
    label: 'Ownership share percentage',
    unitLabel: '%',
    min: 0.01,
    strictlyPositive: true,
    max: 100,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_OWNERSHIP_SHARE_PCT',
  },
  IRRIGATION_DURATION_MINUTES: {
    key: 'IRRIGATION_DURATION_MINUTES',
    label: 'Irrigation duration (minutes)',
    unitLabel: 'minutes',
    min: 1,
    strictlyPositive: true,
    max: 1440,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_IRRIGATION_DURATION',
  },
  IRRIGATION_DURATION_HOURS: {
    key: 'IRRIGATION_DURATION_HOURS',
    label: 'Irrigation duration (hours)',
    unitLabel: 'hours',
    min: 0.1,
    strictlyPositive: true,
    max: 720,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_IRRIGATION_DURATION',
  },
  WATER_QUANTITY_LITERS: {
    key: 'WATER_QUANTITY_LITERS',
    label: 'Water quantity',
    unitLabel: 'liters',
    min: 1,
    strictlyPositive: true,
    max: 5000000,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_WATER_QUANTITY',
  },
  WATER_VOLUME_LITRES: {
    key: 'WATER_VOLUME_LITRES',
    label: 'Water volume',
    unitLabel: 'litres',
    min: 0.001,
    strictlyPositive: true,
    max: 100000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_WATER_QUANTITY',
  },
  WATER_QUANTITY: {
    key: 'WATER_QUANTITY',
    label: 'Water quantity',
    unitLabel: 'litres',
    min: 0.001,
    strictlyPositive: true,
    max: 100000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_WATER_QUANTITY',
  },
  FERTILIZER_QUANTITY: {
    key: 'FERTILIZER_QUANTITY',
    label: 'Fertilizer / manure quantity',
    unitLabel: 'kg/L',
    min: 0.001,
    strictlyPositive: true,
    max: 500000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_FERTILIZER_QUANTITY',
  },
  FERTILIZER_QUANTITY_KG: {
    key: 'FERTILIZER_QUANTITY_KG',
    label: 'Fertilizer / manure quantity',
    unitLabel: 'kg',
    min: 0.001,
    strictlyPositive: true,
    max: 500000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_FERTILIZER_QUANTITY',
  },
  PESTICIDE_QUANTITY: {
    key: 'PESTICIDE_QUANTITY',
    label: 'Pesticide / spray quantity',
    unitLabel: 'ml/g/L/kg',
    min: 0.001,
    strictlyPositive: true,
    max: 500000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_PESTICIDE_QUANTITY',
  },
  SEED_QUANTITY: {
    key: 'SEED_QUANTITY',
    label: 'Seed / planting material quantity',
    unitLabel: 'kg/packets',
    min: 0.001,
    strictlyPositive: true,
    max: 500000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_SEED_QUANTITY',
  },
  SEED_PLANTING_QUANTITY: {
    key: 'SEED_PLANTING_QUANTITY',
    label: 'Seed / planting material quantity',
    unitLabel: 'kg/packets',
    min: 0.001,
    strictlyPositive: true,
    max: 500000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_SEED_QUANTITY',
  },
  LABOUR_COUNT: {
    key: 'LABOUR_COUNT',
    label: 'Labour / worker count',
    unitLabel: 'workers',
    min: 1,
    strictlyPositive: true,
    max: 1000,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_LABOUR_COUNT',
  },
  LABOUR_WORKER_COUNT: {
    key: 'LABOUR_WORKER_COUNT',
    label: 'Labour / worker count',
    unitLabel: 'workers',
    min: 1,
    strictlyPositive: true,
    max: 1000,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_LABOUR_COUNT',
  },
  ACTIVITY_COST_INR: {
    key: 'ACTIVITY_COST_INR',
    label: 'Cost / expense amount',
    unitLabel: 'INR',
    min: 0,
    strictlyPositive: false,
    max: 10000000,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_COST_INR',
  },
  COST_INR: {
    key: 'COST_INR',
    label: 'Cost / expense amount',
    unitLabel: 'INR',
    min: 0,
    strictlyPositive: false,
    max: 10000000,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_COST_INR',
  },
  HARVEST_QUANTITY_KG: {
    key: 'HARVEST_QUANTITY_KG',
    label: 'Harvest quantity',
    unitLabel: 'kg',
    min: 0.001,
    strictlyPositive: true,
    max: 1000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_HARVEST_QUANTITY',
  },
  HARVEST_QUANTITY: {
    key: 'HARVEST_QUANTITY',
    label: 'Harvest quantity',
    unitLabel: 'unit',
    min: 0.001,
    strictlyPositive: true,
    max: 1000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_HARVEST_QUANTITY',
  },
  PRODUCE_LOT_QUANTITY_KG: {
    key: 'PRODUCE_LOT_QUANTITY_KG',
    label: 'Produce lot quantity',
    unitLabel: 'kg',
    min: 0.001,
    strictlyPositive: true,
    max: 1000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_PRODUCE_LOT_QUANTITY',
  },
  PRODUCE_LOT_QUANTITY: {
    key: 'PRODUCE_LOT_QUANTITY',
    label: 'Produce lot quantity',
    unitLabel: 'unit',
    min: 0.001,
    strictlyPositive: true,
    max: 1000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_PRODUCE_LOT_QUANTITY',
  },
  BAG_OR_CRATE_COUNT: {
    key: 'BAG_OR_CRATE_COUNT',
    label: 'Bag or crate count',
    unitLabel: 'bags/crates',
    min: 1,
    strictlyPositive: true,
    max: 100000,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_BAG_OR_CRATE_COUNT',
  },
  BAG_CRATE_COUNT: {
    key: 'BAG_CRATE_COUNT',
    label: 'Bag or crate count',
    unitLabel: 'bags/crates',
    min: 1,
    strictlyPositive: true,
    max: 100000,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_BAG_OR_CRATE_COUNT',
  },
  BAG_CRATE_PACKAGE_COUNT: {
    key: 'BAG_CRATE_PACKAGE_COUNT',
    label: 'Bag or crate package count',
    unitLabel: 'bags/crates',
    min: 1,
    strictlyPositive: true,
    max: 100000,
    maxDecimals: 0,
    integerOnly: true,
    htmlStep: '1',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_BAG_OR_CRATE_COUNT',
  },
  MOISTURE_PCT: {
    key: 'MOISTURE_PCT',
    label: 'Produce moisture percentage',
    unitLabel: '%',
    min: 0.1,
    strictlyPositive: true,
    max: 95,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_MOISTURE_PCT',
  },
  MOISTURE_PERCENTAGE: {
    key: 'MOISTURE_PERCENTAGE',
    label: 'Produce moisture percentage',
    unitLabel: '%',
    min: 0.1,
    strictlyPositive: true,
    max: 95,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_MOISTURE_PCT',
  },
  PRODUCE_MOISTURE_PERCENTAGE: {
    key: 'PRODUCE_MOISTURE_PERCENTAGE',
    label: 'Produce moisture percentage',
    unitLabel: '%',
    min: 0.1,
    strictlyPositive: true,
    max: 95,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_MOISTURE_PCT',
  },
  STORAGE_CAPACITY_KG: {
    key: 'STORAGE_CAPACITY_KG',
    label: 'Storage capacity',
    unitLabel: 'kg',
    min: 1,
    strictlyPositive: true,
    max: 5000000,
    maxDecimals: 3,
    integerOnly: false,
    htmlStep: '0.001',
    requiredByDefault: false,
    errorCode: 'ERR_INVALID_STORAGE_CAPACITY',
  },
  SENSOR_SOIL_MOISTURE_PCT: {
    key: 'SENSOR_SOIL_MOISTURE_PCT',
    label: 'Sensor soil moisture',
    unitLabel: '%',
    min: 0,
    strictlyPositive: false,
    max: 100,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_SENSOR_READING',
  },
  SENSOR_SOIL_TEMP_C: {
    key: 'SENSOR_SOIL_TEMP_C',
    label: 'Sensor soil temperature',
    unitLabel: '°C',
    min: -10,
    strictlyPositive: false,
    max: 75,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_SENSOR_READING',
  },
  SENSOR_AMBIENT_TEMP_C: {
    key: 'SENSOR_AMBIENT_TEMP_C',
    label: 'Sensor ambient temperature',
    unitLabel: '°C',
    min: -20,
    strictlyPositive: false,
    max: 70,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_SENSOR_READING',
  },
  SENSOR_HUMIDITY_PCT: {
    key: 'SENSOR_HUMIDITY_PCT',
    label: 'Sensor relative humidity',
    unitLabel: '%',
    min: 0,
    strictlyPositive: false,
    max: 100,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_SENSOR_READING',
  },
  SENSOR_BATTERY_PCT: {
    key: 'SENSOR_BATTERY_PCT',
    label: 'Sensor battery level',
    unitLabel: '%',
    min: 0,
    strictlyPositive: false,
    max: 100,
    maxDecimals: 2,
    integerOnly: false,
    htmlStep: '0.01',
    requiredByDefault: true,
    errorCode: 'ERR_INVALID_SENSOR_READING',
  },
};

export interface NumericValidationResult {
  readonly valid: boolean;
  readonly isValid: boolean;
  readonly value: number | null;
  readonly normalizedValue: number | null;
  readonly errorCode?: string;
  readonly message?: string;
  readonly errorMessage?: string;
  readonly farmerFriendlyMessage?: string;
}

const CANONICAL_NUMERIC_STRING_REGEX = /^[+-]?\d+(\.\d+)?$/;

function buildInvalidResult(
  errorCode: string,
  msg: string
): NumericValidationResult {
  return {
    valid: false,
    isValid: false,
    value: null,
    normalizedValue: null,
    errorCode,
    message: msg,
    errorMessage: msg,
    farmerFriendlyMessage: msg,
  };
}

function buildValidResult(value: number | null): NumericValidationResult {
  return {
    valid: true,
    isValid: true,
    value,
    normalizedValue: value,
  };
}

function countDecimalPlacesFromRaw(
  rawInput: unknown,
  numericValue: number
): number {
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    const dotIdx = trimmed.indexOf('.');
    return dotIdx === -1 ? 0 : trimmed.length - dotIdx - 1;
  }
  const str = numericValue.toString();
  if (str.includes('e-') || str.includes('E-')) {
    const [mantissa, expStr] = str.split(/e-/i);
    const exp = parseInt(expStr ?? '0', 10);
    const dotIdx = mantissa.indexOf('.');
    const mantissaDecimals = dotIdx === -1 ? 0 : mantissa.length - dotIdx - 1;
    return mantissaDecimals + exp;
  }
  const dotIdx = str.indexOf('.');
  return dotIdx === -1 ? 0 : str.length - dotIdx - 1;
}

/**
 * Validates any raw numeric value (number or string) against the canonical
 * KrishiSetu numeric validation matrix without silently rounding or truncating.
 */
export function validateKrishiSetuNumericField(
  fieldKey: KrishiSetuNumericFieldKey,
  rawInput: unknown,
  options?: {
    required?: boolean;
    customLabel?: string;
    customErrorCode?: string;
  }
): NumericValidationResult {
  const spec = KRISHISETU_NUMERIC_VALIDATION_MATRIX[fieldKey];
  const label = options?.customLabel ?? spec.label;
  const isRequired = options?.required ?? true;
  const effectiveErrorCode = options?.customErrorCode ?? spec.errorCode;

  if (
    rawInput === undefined ||
    rawInput === null ||
    (typeof rawInput === 'string' && rawInput.trim() === '')
  ) {
    if (!isRequired) {
      return buildValidResult(null);
    }
    return buildInvalidResult(effectiveErrorCode, `${label} is required.`);
  }

  let numericValue: number;

  if (typeof rawInput === 'number') {
    if (!Number.isFinite(rawInput) || Number.isNaN(rawInput)) {
      return buildInvalidResult(
        effectiveErrorCode,
        `${label} must be a valid finite number (NaN and Infinity are not permitted).`
      );
    }
    numericValue = rawInput;
  } else if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!CANONICAL_NUMERIC_STRING_REGEX.test(trimmed)) {
      return buildInvalidResult(
        effectiveErrorCode,
        `${label} contains non-numeric or malformed characters ("${trimmed}"). Enter a plain number.`
      );
    }
    numericValue = Number(trimmed);
    if (!Number.isFinite(numericValue) || Number.isNaN(numericValue)) {
      return buildInvalidResult(
        effectiveErrorCode,
        `${label} must be a valid finite number.`
      );
    }
  } else {
    return buildInvalidResult(effectiveErrorCode, `${label} must be a number.`);
  }

  if (numericValue < 0 && spec.min >= 0) {
    return buildInvalidResult(
      effectiveErrorCode,
      `${label} cannot be negative (received ${numericValue}).`
    );
  }

  if (spec.strictlyPositive && numericValue <= 0) {
    return buildInvalidResult(
      effectiveErrorCode,
      `${label} must be greater than zero (minimum ${spec.min} ${spec.unitLabel}).`
    );
  }

  if (numericValue < spec.min) {
    return buildInvalidResult(
      effectiveErrorCode,
      `${label} must be at least ${spec.min} ${spec.unitLabel} (received ${numericValue}).`
    );
  }

  if (numericValue > spec.max) {
    return buildInvalidResult(
      effectiveErrorCode,
      `${label} cannot exceed ${spec.max} ${spec.unitLabel} (received ${numericValue}).`
    );
  }

  if (spec.integerOnly && !Number.isInteger(numericValue)) {
    return buildInvalidResult(
      effectiveErrorCode,
      `${label} must be a whole integer without decimals (received ${numericValue}).`
    );
  }

  const decimals = countDecimalPlacesFromRaw(rawInput, numericValue);
  if (decimals > spec.maxDecimals) {
    return buildInvalidResult(
      options?.customErrorCode ?? 'ERR_NUMERIC_TOO_MANY_DECIMALS',
      `${label} allows at most ${spec.maxDecimals} decimal place${spec.maxDecimals === 1 ? '' : 's'} (received ${decimals} decimal places).`
    );
  }

  return buildValidResult(numericValue);
}

/**
 * Canonical Area Conversion Table:
 * - 1 HECTARE  = 1.0000 ha (10,000 sq m)
 * - 1 ACRE     = 0.40468564224 ha
 * - 1 GUNTHA   = 0.010117141056 ha (1/40th of an acre)
 * - 1 SQ_METER = 0.0001 ha
 */
export const AREA_UNIT_TO_HECTARES_FACTOR: Readonly<
  Record<SupportedAreaUnit, number>
> = {
  HECTARE: 1,
  ACRE: 0.40468564224,
  GUNTHA: 0.010117141056,
  SQ_METER: 0.0001,
};

export const AREA_UNIT_BOUNDS: Readonly<
  Record<
    SupportedAreaUnit,
    { min: number; max: number; maxDecimals: number; unitLabel: string }
  >
> = {
  HECTARE: { min: 0.01, max: 10000, maxDecimals: 4, unitLabel: 'ha' },
  ACRE: { min: 0.02, max: 24710, maxDecimals: 4, unitLabel: 'acres' },
  GUNTHA: { min: 0.5, max: 988420, maxDecimals: 2, unitLabel: 'gunthas' },
  SQ_METER: { min: 100, max: 100000000, maxDecimals: 2, unitLabel: 'sq.m' },
};

export function validateAndConvertParcelAreaToHectares(
  rawAreaValue: unknown,
  rawUnit: string
): NumericValidationResult & {
  readonly areaInHectares?: number;
  readonly unit?: SupportedAreaUnit;
} {
  const unit = rawUnit as SupportedAreaUnit;
  if (!unit || !(unit in AREA_UNIT_TO_HECTARES_FACTOR)) {
    return buildInvalidResult(
      'ERR_INVALID_AREA_UNIT',
      `Unsupported area unit "${rawUnit}". Allowed units: HECTARE, ACRE, GUNTHA, SQ_METER.`
    );
  }

  const baseCheck = validateKrishiSetuNumericField(
    'PARCEL_AREA_INPUT',
    rawAreaValue,
    {
      required: true,
      customLabel: `Land parcel area (${AREA_UNIT_BOUNDS[unit].unitLabel})`,
    }
  );
  if (!baseCheck.valid || baseCheck.value === null) {
    return baseCheck;
  }

  const unitBound = AREA_UNIT_BOUNDS[unit];
  const value = baseCheck.value;
  if (value < unitBound.min || value > unitBound.max) {
    return buildInvalidResult(
      'ERR_INVALID_PARCEL_AREA',
      `Land parcel area in ${unitBound.unitLabel} must be between ${unitBound.min} and ${unitBound.max} ${unitBound.unitLabel} (received ${value}).`
    );
  }

  const decimals = countDecimalPlacesFromRaw(rawAreaValue, value);
  if (decimals > unitBound.maxDecimals) {
    return buildInvalidResult(
      'ERR_INVALID_PARCEL_AREA',
      `Land parcel area in ${unitBound.unitLabel} allows at most ${unitBound.maxDecimals} decimal places.`
    );
  }

  const areaInHectares = Number(
    (value * AREA_UNIT_TO_HECTARES_FACTOR[unit]).toFixed(4)
  );
  if (areaInHectares < 0.005 || areaInHectares > 10000) {
    return buildInvalidResult(
      'ERR_INVALID_PARCEL_AREA',
      `Converted parcel area (${areaInHectares} ha) must be between 0.005 ha and 10000 ha.`
    );
  }

  return {
    ...buildValidResult(value),
    areaInHectares,
    unit,
  };
}
