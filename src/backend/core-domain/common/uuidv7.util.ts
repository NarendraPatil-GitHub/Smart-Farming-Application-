import { randomBytes } from 'node:crypto';

let lastTimestampMs = 0;
let monotonicCounter = 0;

/**
 * Generates an RFC 9562 time-ordered UUIDv7 identifier (`ADR-0004`).
 * Ensures strict lexicographical k-ordering across rapid in-process creations.
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  if (nowMs === lastTimestampMs) {
    monotonicCounter = (monotonicCounter + 1) & 0x0fff;
  } else {
    lastTimestampMs = nowMs;
    monotonicCounter = randomBytes(2).readUInt16BE(0) & 0x0fff;
  }

  const bytes = randomBytes(16);
  const timeBigInt = BigInt(nowMs);

  // 48-bit Unix epoch milliseconds
  bytes[0] = Number((timeBigInt >> 40n) & 0xffn);
  bytes[1] = Number((timeBigInt >> 32n) & 0xffn);
  bytes[2] = Number((timeBigInt >> 24n) & 0xffn);
  bytes[3] = Number((timeBigInt >> 16n) & 0xffn);
  bytes[4] = Number((timeBigInt >> 8n) & 0xffn);
  bytes[5] = Number(timeBigInt & 0xffn);

  // Version 7 (0111) + 12-bit monotonic counter
  bytes[6] = 0x70 | ((monotonicCounter >> 8) & 0x0f);
  bytes[7] = monotonicCounter & 0xff;

  // Variant RFC 4122 / 9562 (10xx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Builds an immutable human-readable public display ID (`ADR-0004`),
 * e.g., `KRS-MH-FRM-000101` or `KRS-MH-PRC-000204`.
 */
export function buildPublicDisplayId(
  tenantCode: string,
  stateCode: string | null | undefined,
  entityPrefix:
    | 'USR'
    | 'FRM'
    | 'PRC'
    | 'PLT'
    | 'CRP'
    | 'ACT'
    | 'HRV'
    | 'LOT'
    | 'MKT'
    | 'BYR'
    | 'ENQ'
    | 'RFQ'
    | 'QTN'
    | 'ORD'
    | 'PAY'
    | 'COM'
    | 'PYB'
    | 'STL'
    | 'RFD'
    | 'PAC'
    | 'TRN'
    | 'VEH'
    | 'SHP'
    | 'EXN'
    | 'TRG'
    | 'WBH'
    | 'RCN'
    | 'RXP'
    | 'PAV'
    | 'PAT'
    | 'PFE'
    | 'GRP'
    | 'CRT'
    | 'CAT'
    | 'SLR'
    | 'INP'
    | 'IRF'
    | 'IQT'
    | 'CMP'
    | 'ASS'
    | 'CTR'
    | 'SCH'
    | 'AGG'
    | 'FST'
    | 'GOV'
    | 'DSP'
    | 'RET',
  uuidV7: string
): string {
  const cleanTenant =
    tenantCode
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 6) || 'KRS';
  const cleanState =
    (stateCode ?? 'UNK')
      .replace(/[^A-Z]/gi, '')
      .toUpperCase()
      .slice(0, 2) || 'UNK';
  const suffix = uuidV7.replace(/-/g, '').slice(-6).toUpperCase();
  return `${cleanTenant}-${cleanState}-${entityPrefix}-${suffix}`;
}
