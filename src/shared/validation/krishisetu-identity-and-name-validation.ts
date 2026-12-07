export type SupportedValidationLocale = 'en' | 'hi' | 'mr';

export interface FarmNameValidationResult {
  readonly isValid: boolean;
  readonly valid: boolean;
  readonly normalizedName: string;
  readonly errorCode:
    | 'ERR_FARM_NAME_REQUIRED'
    | 'ERR_INVALID_FARM_NAME_LENGTH'
    | 'ERR_FARM_NAME_NUMERIC_ONLY'
    | 'ERR_INVALID_FARM_NAME_FORMAT'
    | null;
  readonly title: string;
  readonly farmerFriendlyMessage: string;
}

export interface PlotNameValidationResult {
  readonly isValid: boolean;
  readonly valid: boolean;
  readonly normalizedName: string;
  readonly canonicalKey: string;
  readonly errorCode:
    | 'ERR_PLOT_NAME_REQUIRED'
    | 'ERR_INVALID_PLOT_NAME_LENGTH'
    | 'ERR_INVALID_PLOT_NAME_FORMAT'
    | null;
  readonly title: string;
  readonly farmerFriendlyMessage: string;
}

export interface IndianMobileValidationResult {
  readonly isValid: boolean;
  readonly valid: boolean;
  readonly phoneE164: string | null;
  readonly subscriber10Digit: string | null;
  readonly errorCode:
    | 'ERR_PHONE_REQUIRED'
    | 'ERR_INVALID_INDIAN_MOBILE_E164'
    | null;
  readonly title: string;
  readonly farmerFriendlyMessage: string;
}

export interface IdentityRowForReconciliation {
  readonly id: string;
  readonly phoneRaw: string;
  readonly displayName?: string | null;
  readonly publicDisplayId?: string | null;
  readonly tenantId?: string | null;
}

export interface DuplicateMobileIdentityGroup {
  readonly canonicalPhoneE164: string;
  readonly conflictingRecords: readonly IdentityRowForReconciliation[];
}

export interface MobileIdentityReconciliationReport {
  readonly totalInspected: number;
  readonly alreadyCanonicalCount: number;
  readonly normalizedUpdateCandidates: readonly {
    readonly id: string;
    readonly previousPhone: string;
    readonly canonicalPhoneE164: string;
  }[];
  readonly invalidFormatRecords: readonly {
    readonly id: string;
    readonly rawPhone: string;
    readonly reason: string;
  }[];
  readonly duplicateIdentityGroups: readonly DuplicateMobileIdentityGroup[];
  readonly canSafelyApplyUniqueConstraint: boolean;
}

const FARM_NAME_MESSAGES: Record<
  NonNullable<FarmNameValidationResult['errorCode']>,
  Record<SupportedValidationLocale, { readonly title: string; readonly detail: string }>
> = {
  ERR_FARM_NAME_REQUIRED: {
    en: {
      title: 'Farm Name Required',
      detail: 'Please enter a valid farm name.',
    },
    hi: {
      title: 'खेत का नाम आवश्यक है',
      detail: 'कृपया अपने खेत का नाम दर्ज करें।',
    },
    mr: {
      title: 'शेताचे नाव आवश्यक आहे',
      detail: 'कृपया तुमच्या शेताचे नाव प्रविष्ट करा.',
    },
  },
  ERR_INVALID_FARM_NAME_LENGTH: {
    en: {
      title: 'Invalid Farm Name Length',
      detail:
        'Farm name must be between 2 and 120 characters long after trimming spaces.',
    },
    hi: {
      title: 'खेत के नाम की लंबाई अमान्य है',
      detail: 'खेत का नाम 2 से 120 अक्षरों के बीच होना चाहिए।',
    },
    mr: {
      title: 'शेताच्या नावाची लांबी अवैध आहे',
      detail: 'शेताचे नाव 2 ते 120 अक्षरांदरम्यान असावे.',
    },
  },
  ERR_FARM_NAME_NUMERIC_ONLY: {
    en: {
      title: 'Farm Name Cannot Be Numbers Only',
      detail:
        'Please include at least one letter in the farm name (English, Hindi, or Marathi). Numeric-only names like "123456" are not allowed.',
    },
    hi: {
      title: 'खेत का नाम केवल संख्या नहीं हो सकता',
      detail:
        'कृपया खेत के नाम में कम से कम एक अक्षर शामिल करें (हिंदी, मराठी या अंग्रेज़ी)। केवल अंकों वाले नाम मान्य नहीं हैं।',
    },
    mr: {
      title: 'शेताचे नाव फक्त आकडे असू शकत नाही',
      detail:
        'कृपया शेताच्या नावात किमान एक अक्षर वापरा (मराठी, हिंदी किंवा इंग्रजी). फक्त आकड्यांचे नाव स्वीकारले जात नाही.',
    },
  },
  ERR_INVALID_FARM_NAME_FORMAT: {
    en: {
      title: 'Invalid Characters in Farm Name',
      detail:
        'Farm name may contain letters (English, Hindi, Marathi), numbers, spaces, and common punctuation (- \' . , & / ( )).',
    },
    hi: {
      title: 'खेत के नाम में अमान्य चिह्न',
      detail:
        'खेत के नाम में केवल अक्षर (हिंदी, मराठी, अंग्रेज़ी), अंक, स्पेस और सामान्य विराम चिह्न हो सकते हैं।',
    },
    mr: {
      title: 'शेताच्या नावात अवैध चिन्हे',
      detail:
        'शेताच्या नावात फक्त अक्षरे (मराठी, हिंदी, इंग्रजी), अंक, स्पेस आणि सामान्य विरामचिन्हे वापरता येतात.',
    },
  },
};

const PLOT_NAME_MESSAGES: Record<
  NonNullable<PlotNameValidationResult['errorCode']> | 'ERR_DUPLICATE_PLOT_NAME_IN_PARCEL',
  Record<SupportedValidationLocale, { readonly title: string; readonly detail: string }>
> = {
  ERR_PLOT_NAME_REQUIRED: {
    en: {
      title: 'Plot Name Required',
      detail: 'Please enter a name for this cultivation plot (for example: Plot A or North Onion Block).',
    },
    hi: {
      title: 'प्लॉट का नाम आवश्यक है',
      detail: 'कृपया इस खेती प्लॉट का नाम दर्ज करें (उदाहरण: प्लॉट A)।',
    },
    mr: {
      title: 'प्लॉटचे नाव आवश्यक आहे',
      detail: 'कृपया या लागवड प्लॉटचे नाव प्रविष्ट करा (उदा. प्लॉट A).',
    },
  },
  ERR_INVALID_PLOT_NAME_LENGTH: {
    en: {
      title: 'Invalid Plot Name Length',
      detail: 'Plot name must be between 1 and 120 characters long.',
    },
    hi: {
      title: 'प्लॉट के नाम की लंबाई अमान्य है',
      detail: 'प्लॉट का नाम 1 से 120 अक्षरों के बीच होना चाहिए।',
    },
    mr: {
      title: 'प्लॉटच्या नावाची लांबी अवैध आहे',
      detail: 'प्लॉटचे नाव 1 ते 120 अक्षरांदरम्यान असावे.',
    },
  },
  ERR_INVALID_PLOT_NAME_FORMAT: {
    en: {
      title: 'Invalid Plot Name',
      detail: 'Plot name must include at least one letter or number and cannot contain control characters.',
    },
    hi: {
      title: 'अमान्य प्लॉट नाम',
      detail: 'प्लॉट के नाम में कम से कम एक अक्षर या अंक होना चाहिए।',
    },
    mr: {
      title: 'अवैध प्लॉट नाव',
      detail: 'प्लॉटच्या नावात किमान एक अक्षर किंवा आकडा असावा.',
    },
  },
  ERR_DUPLICATE_PLOT_NAME_IN_PARCEL: {
    en: {
      title: 'Duplicate Plot Name in Parcel',
      detail:
        'A plot with this name already exists in this land parcel. Please choose a distinct plot name within the same parcel.',
    },
    hi: {
      title: 'इस भूमि खंड में यह प्लॉट नाम पहले से मौजूद है',
      detail:
        'इस सर्वे/गट भूमि खंड में इसी नाम का प्लॉट पहले से दर्ज है। कृपया इस खंड के लिए अलग प्लॉट नाम चुनें।',
    },
    mr: {
      title: 'या गट/सर्व्हे नंबरमध्ये हे प्लॉट नाव आधीच अस्तित्वात आहे',
      detail:
        'याच शेत गटात या नावाचा प्लॉट आधीच नोंदवलेला आहे. कृपया या गटातील प्लॉटसाठी वेगळे नाव निवडा.',
    },
  },
};

const MOBILE_ERROR_MESSAGES: Record<
  NonNullable<IndianMobileValidationResult['errorCode']>,
  Record<SupportedValidationLocale, { readonly title: string; readonly detail: string }>
> = {
  ERR_PHONE_REQUIRED: {
    en: {
      title: 'Mobile Number Required',
      detail: 'Please enter your 10-digit Indian mobile number.',
    },
    hi: {
      title: 'मोबाइल नंबर आवश्यक है',
      detail: 'कृपया अपना 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।',
    },
    mr: {
      title: 'मोबाईल नंबर आवश्यक आहे',
      detail: 'कृपया तुमचा १० अंकी भारतीय मोबाईल नंबर प्रविष्ट करा.',
    },
  },
  ERR_INVALID_INDIAN_MOBILE_E164: {
    en: {
      title: 'Invalid Indian Mobile Number',
      detail:
        'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9 (for example: 9665056381 or +91 9665056381).',
    },
    hi: {
      title: 'अमान्य भारतीय मोबाइल नंबर',
      detail:
        'कृपया 6, 7, 8 या 9 से शुरू होने वाला 10 अंकों का मान्य भारतीय मोबाइल नंबर दर्ज करें (उदाहरण: 9665056381 या +91 9665056381)।',
    },
    mr: {
      title: 'अवैध भारतीय मोबाईल नंबर',
      detail:
        'कृपया 6, 7, 8 किंवा 9 ने सुरू होणारा १० अंकी वैध भारतीय मोबाईल नंबर प्रविष्ट करा (उदा. 9665056381 किंवा +91 9665056381).',
    },
  },
};

// Unicode-aware pattern: at least one Unicode letter (\p{L})
const UNICODE_LETTER_REGEX = /\p{L}/u;

// Allowed characters in farm names: Unicode letters, combining marks (Devanagari matras/nukta/virama/anusvara),
// Unicode numbers (ASCII & Indic digits), spaces, and standard agricultural punctuation
const ALLOWED_FARM_NAME_CHARS_REGEX =
  /^[\p{L}\p{M}\p{N}\s\-'’.,&/():#–—]+$/u;

// Allowed characters in plot names
const ALLOWED_PLOT_NAME_CHARS_REGEX =
  /^[\p{L}\p{M}\p{N}\s\-'’.,&/():#–—_]+$/u;

/**
 * Normalizes a text string using Unicode NFC, trims leading and trailing whitespace,
 * and collapses consecutive internal whitespace into a single ASCII space.
 */
export function normalizeUnicodeTextNfc(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * GC-04 Requirement 1: Farm Name Validation (Shared Frontend & Backend)
 * - Trims leading/trailing whitespace & collapses internal whitespace runs
 * - Normalizes Unicode to NFC
 * - Rejects empty and whitespace-only names
 * - Enforces length between 2 and 120 characters
 * - Rejects numeric-only names (requires at least one Unicode letter \p{L})
 * - Supports English, Hindi, and Marathi names with numbers, spaces, and common punctuation
 */
export function validateAndNormalizeFarmName(
  rawInput: string | null | undefined,
  locale: SupportedValidationLocale = 'en'
): FarmNameValidationResult {
  const safeLocale: SupportedValidationLocale =
    locale === 'hi' || locale === 'mr' ? locale : 'en';

  if (typeof rawInput !== 'string') {
    const msg = FARM_NAME_MESSAGES.ERR_FARM_NAME_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      errorCode: 'ERR_FARM_NAME_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  const normalized = normalizeUnicodeTextNfc(rawInput);

  if (normalized.length === 0) {
    const msg = FARM_NAME_MESSAGES.ERR_FARM_NAME_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      errorCode: 'ERR_FARM_NAME_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  if (normalized.length < 2 || normalized.length > 120) {
    const msg = FARM_NAME_MESSAGES.ERR_INVALID_FARM_NAME_LENGTH[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      errorCode: 'ERR_INVALID_FARM_NAME_LENGTH',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  if (!UNICODE_LETTER_REGEX.test(normalized)) {
    const msg = FARM_NAME_MESSAGES.ERR_FARM_NAME_NUMERIC_ONLY[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      errorCode: 'ERR_FARM_NAME_NUMERIC_ONLY',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  if (!ALLOWED_FARM_NAME_CHARS_REGEX.test(normalized)) {
    const msg = FARM_NAME_MESSAGES.ERR_INVALID_FARM_NAME_FORMAT[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      errorCode: 'ERR_INVALID_FARM_NAME_FORMAT',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  return {
    isValid: true,
    valid: true,
    normalizedName: normalized,
    errorCode: null,
    title: '',
    farmerFriendlyMessage: '',
  };
}

/**
 * Computes the canonical case-insensitive comparison key for a plot name within a parcel:
 * - Unicode NFC normalization
 * - Trim leading/trailing whitespace
 * - Collapse internal whitespace runs to a single space
 * - Case-insensitive lowercase (`toLowerCase()`)
 */
export function computeCanonicalPlotNameKey(rawPlotName: string): string {
  return normalizeUnicodeTextNfc(rawPlotName).toLowerCase();
}

/**
 * GC-04 Requirement 3: Plot Name Validation & Canonical Normalization
 */
export function validateAndNormalizePlotName(
  rawInput: string | null | undefined,
  locale: SupportedValidationLocale = 'en'
): PlotNameValidationResult {
  const safeLocale: SupportedValidationLocale =
    locale === 'hi' || locale === 'mr' ? locale : 'en';

  if (typeof rawInput !== 'string') {
    const msg = PLOT_NAME_MESSAGES.ERR_PLOT_NAME_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      canonicalKey: '',
      errorCode: 'ERR_PLOT_NAME_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  const normalized = normalizeUnicodeTextNfc(rawInput);

  if (normalized.length === 0) {
    const msg = PLOT_NAME_MESSAGES.ERR_PLOT_NAME_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      canonicalKey: '',
      errorCode: 'ERR_PLOT_NAME_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  if (normalized.length > 120) {
    const msg = PLOT_NAME_MESSAGES.ERR_INVALID_PLOT_NAME_LENGTH[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      canonicalKey: '',
      errorCode: 'ERR_INVALID_PLOT_NAME_LENGTH',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  if (
    !/[\p{L}\p{N}]/u.test(normalized) ||
    !ALLOWED_PLOT_NAME_CHARS_REGEX.test(normalized)
  ) {
    const msg = PLOT_NAME_MESSAGES.ERR_INVALID_PLOT_NAME_FORMAT[safeLocale];
    return {
      isValid: false,
      valid: false,
      normalizedName: '',
      canonicalKey: '',
      errorCode: 'ERR_INVALID_PLOT_NAME_FORMAT',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  return {
    isValid: true,
    valid: true,
    normalizedName: normalized,
    canonicalKey: normalized.toLowerCase(),
    errorCode: null,
    title: '',
    farmerFriendlyMessage: '',
  };
}

export function buildDuplicatePlotNameErrorMessage(
  conflictingPlotName: string,
  locale: SupportedValidationLocale = 'en'
): {
  readonly title: string;
  readonly detail: string;
  readonly farmerFriendlyMessage: string;
} {
  const safeLocale: SupportedValidationLocale =
    locale === 'hi' || locale === 'mr' ? locale : 'en';
  const base = PLOT_NAME_MESSAGES.ERR_DUPLICATE_PLOT_NAME_IN_PARCEL[safeLocale];
  if (safeLocale === 'hi') {
    const detail = `इस भूमि खंड में "${conflictingPlotName}" नाम का प्लॉट पहले से मौजूद है। कृपया इस खंड के भीतर अलग प्लॉट नाम चुनें।`;
    return {
      title: base.title,
      detail,
      farmerFriendlyMessage: detail,
    };
  }
  if (safeLocale === 'mr') {
    const detail = `या शेत गटात "${conflictingPlotName}" नावाचा प्लॉट आधीच अस्तित्वात आहे. कृपया या गटासाठी वेगळे प्लॉट नाव निवडा.`;
    return {
      title: base.title,
      detail,
      farmerFriendlyMessage: detail,
    };
  }
  const detail = `A plot named "${conflictingPlotName}" already exists in this land parcel. Please choose a unique plot name within this parcel.`;
  return {
    title: base.title,
    detail,
    farmerFriendlyMessage: detail,
  };
}

/**
 * GC-04 Requirement 5: Canonical Indian Mobile Number Normalization & Validation
 *
 * Rules:
 * - Valid Indian 10-digit mobile numbers beginning with 6, 7, 8, or 9.
 * - Optional country code `+91`.
 * - Optional single leading `0` for domestic input (only when `+91` is NOT used).
 * - Optional spaces or hyphens between digit groups.
 * - Does NOT strip arbitrary leading digits or accept bare `91` without `+` when ambiguous.
 * - Rejects invalid lengths, repeated country codes (`+91+91...`, `+9191...`), `+910...`,
 *   unsupported country prefixes (`+1...`, `+44...`), landline numbers (starting with 0-5),
 *   and malformed characters.
 *
 * Canonical output: `+91XXXXXXXXXX`
 */
export function normalizeAndValidateIndianMobileE164(
  rawInput: string | null | undefined,
  locale: SupportedValidationLocale = 'en'
): IndianMobileValidationResult {
  const safeLocale: SupportedValidationLocale =
    locale === 'hi' || locale === 'mr' ? locale : 'en';

  if (typeof rawInput !== 'string') {
    const msg = MOBILE_ERROR_MESSAGES.ERR_PHONE_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      phoneE164: null,
      subscriber10Digit: null,
      errorCode: 'ERR_PHONE_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  const trimmed = rawInput.normalize('NFC').trim();
  if (trimmed.length === 0) {
    const msg = MOBILE_ERROR_MESSAGES.ERR_PHONE_REQUIRED[safeLocale];
    return {
      isValid: false,
      valid: false,
      phoneE164: null,
      subscriber10Digit: null,
      errorCode: 'ERR_PHONE_REQUIRED',
      title: msg.title,
      farmerFriendlyMessage: msg.detail,
    };
  }

  const invalidMsg =
    MOBILE_ERROR_MESSAGES.ERR_INVALID_INDIAN_MOBILE_E164[safeLocale];
  const invalidResult: IndianMobileValidationResult = {
    isValid: false,
    valid: false,
    phoneE164: null,
    subscriber10Digit: null,
    errorCode: 'ERR_INVALID_INDIAN_MOBILE_E164',
    title: invalidMsg.title,
    farmerFriendlyMessage: invalidMsg.detail,
  };

  // 1. Only ASCII digits, optional leading '+', single spaces, and single hyphens are allowed.
  if (!/^\+?[0-9][0-9\s-]*[0-9]$/.test(trimmed)) {
    return invalidResult;
  }

  // 2. Reject consecutive hyphens or spaces+hyphens that indicate malformed punctuation
  if (/--/.test(trimmed)) {
    return invalidResult;
  }

  let remainder: string;

  if (trimmed.startsWith('+')) {
    // Must begin with '+91' (not '+9-1' or '+1' or '+44' or '++91')
    if (!trimmed.startsWith('+91')) {
      return invalidResult;
    }
    remainder = trimmed.slice(3).replace(/^[\s-]+/, '');
    // Reject '+910...' (trunk prefix '0' combined with '+91')
    if (remainder.startsWith('0')) {
      return invalidResult;
    }
  } else {
    // Domestic input: allow optional single leading '0' (optionally followed by space/hyphen)
    if (trimmed.startsWith('0')) {
      remainder = trimmed.slice(1).replace(/^[\s-]+/, '');
      // Do not allow multiple leading zeros like '009665056381'
      if (remainder.startsWith('0')) {
        return invalidResult;
      }
    } else {
      remainder = trimmed;
    }
  }

  // Strip remaining spaces and hyphens from the 10-digit subscriber number
  const subscriberDigits = remainder.replace(/[\s-]/g, '');

  // Must be exactly 10 ASCII digits starting with 6, 7, 8, or 9
  if (!/^[6-9][0-9]{9}$/.test(subscriberDigits)) {
    return invalidResult;
  }

  return {
    isValid: true,
    valid: true,
    phoneE164: `+91${subscriberDigits}`,
    subscriber10Digit: subscriberDigits,
    errorCode: null,
    title: '',
    farmerFriendlyMessage: '',
  };
}

/**
 * Audits a set of existing user identity records before applying database normalization
 * or unique constraints. Detects any records that would collide on canonical E.164
 * without silently merging distinct user accounts.
 */
export function reconcileAndAuditMobileIdentities(
  records: readonly IdentityRowForReconciliation[]
): MobileIdentityReconciliationReport {
  let alreadyCanonicalCount = 0;
  const normalizedUpdateCandidates: {
    readonly id: string;
    readonly previousPhone: string;
    readonly canonicalPhoneE164: string;
  }[] = [];
  const invalidFormatRecords: {
    readonly id: string;
    readonly rawPhone: string;
    readonly reason: string;
  }[] = [];

  const byCanonicalPhone = new Map<string, IdentityRowForReconciliation[]>();

  for (const row of records) {
    const res = normalizeAndValidateIndianMobileE164(row.phoneRaw, 'en');
    if (!res.isValid || !res.phoneE164) {
      invalidFormatRecords.push({
        id: row.id,
        rawPhone: row.phoneRaw,
        reason: res.farmerFriendlyMessage ?? 'Invalid Indian mobile number format',
      });
      continue;
    }

    if (row.phoneRaw === res.phoneE164) {
      alreadyCanonicalCount += 1;
    } else {
      normalizedUpdateCandidates.push({
        id: row.id,
        previousPhone: row.phoneRaw,
        canonicalPhoneE164: res.phoneE164,
      });
    }

    const existingList = byCanonicalPhone.get(res.phoneE164) ?? [];
    // Only group distinct user IDs as conflicting duplicate identities
    if (!existingList.some((item) => item.id === row.id)) {
      existingList.push(row);
    }
    byCanonicalPhone.set(res.phoneE164, existingList);
  }

  const duplicateIdentityGroups: DuplicateMobileIdentityGroup[] = [];
  for (const [canonicalPhoneE164, group] of byCanonicalPhone.entries()) {
    if (group.length > 1) {
      duplicateIdentityGroups.push({
        canonicalPhoneE164,
        conflictingRecords: group,
      });
    }
  }

  return {
    totalInspected: records.length,
    alreadyCanonicalCount,
    normalizedUpdateCandidates,
    invalidFormatRecords,
    duplicateIdentityGroups,
    canSafelyApplyUniqueConstraint:
      invalidFormatRecords.length === 0 && duplicateIdentityGroups.length === 0,
  };
}
