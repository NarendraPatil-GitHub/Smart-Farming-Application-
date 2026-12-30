import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

const isMinioWormEnabled = process.env.MINIO_WORM_VERIFY_ENABLED === 'true';

interface S3SignedRequestOptions {
  readonly method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  readonly endpoint: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly pathWithQuery: string;
  readonly body?: string;
  readonly extraHeaders?: Record<string, string>;
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

/**
 * Pure Node.js AWS Signature Version 4 (SigV4) request executor for verifying
 * MinIO S3 Object Lock (WORM COMPLIANCE 2555-day retention) without external SDK overhead.
 */
async function executeS3V4Request(
  opts: S3SignedRequestOptions
): Promise<Response> {
  const url = new URL(opts.pathWithQuery, opts.endpoint);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = opts.body ?? '';
  const payloadHash = sha256Hex(payload);

  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...(opts.extraHeaders ?? {}),
  };

  if (payload.length > 0 && !headers['content-md5']) {
    headers['content-md5'] = createHash('md5')
      .update(payload, 'utf8')
      .digest('base64');
  }

  const sortedHeaderKeys = Object.keys(headers)
    .map((k) => k.toLowerCase())
    .sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headers[k].trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  // Canonical query string sorted by key
  const queryParams = Array.from(url.searchParams.entries()).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  const canonicalQuery = queryParams
    .map(
      ([k, v]) =>
        `${encodeURIComponent(k)}=${encodeURIComponent(v)}`
    )
    .join('&');

  const canonicalRequest = [
    opts.method,
    url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${opts.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${opts.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, opts.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(url.toString(), {
    method: opts.method,
    headers,
    body: opts.method === 'PUT' ? payload : undefined,
  });
}

/**
 * WU-P0-29 [VERIFICATION-01 — MinIO WORM Object Lock Runtime Suite]
 *
 * GOVERNANCE & HONESTY BOUNDARY:
 * - Requires a live MinIO server initialized via `infrastructure/docker/minio/init-worm-buckets.sh`
 *   with `MINIO_WORM_VERIFY_ENABLED=true`.
 * - In the AI Studio gVisor sandbox (where no Docker daemon or MinIO server runs),
 *   these tests are explicitly SKIPPED and reported as PENDING rather than claiming
 *   runtime verification based solely on the shell script.
 */
describe.skipIf(!isMinioWormEnabled)(
  'WU-P0-29 [VERIFICATION-01 — MinIO WORM Object Lock Runtime Verification] (Requires MINIO_WORM_VERIFY_ENABLED=true)',
  () => {
    const endpoint = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
    const region = process.env.S3_REGION ?? 'ap-south-1';
    const accessKeyId =
      process.env.MINIO_ROOT_USER ?? 'krishisetu_minio_admin';
    const secretAccessKey =
      process.env.MINIO_ROOT_PASSWORD ?? 'local_dev_minio_admin_only';
    const wormBucket =
      process.env.S3_AUDIT_WORM_BUCKET ?? 'krishisetu-audit-worm';
    const objectKey = `worm-verify-checkpoint-${Date.now()}.json`;
    let protectedVersionId = '';

    it('1. [VERIFICATION-01] verifies krishisetu-audit-worm bucket has ObjectLockEnabled with COMPLIANCE 2555-day default retention', async () => {
      const res = await executeS3V4Request({
        method: 'GET',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}?object-lock=`,
      });

      expect(res.status).toBe(200);
      const xml = await res.text();
      expect(xml).toContain('<ObjectLockEnabled>Enabled</ObjectLockEnabled>');
      expect(xml).toContain('<Mode>COMPLIANCE</Mode>');
      expect(xml).toContain('<Days>2555</Days>');
    });

    it('2. [VERIFICATION-01] writes an audit checkpoint object and verifies COMPLIANCE retention metadata (>= 2554 days remaining)', async () => {
      const payload = JSON.stringify({
        checkpointId: '00000000-0000-4000-8000-000000000001',
        merkleRootSha256:
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        createdAt: new Date().toISOString(),
      });

      const putRes = await executeS3V4Request({
        method: 'PUT',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}/${objectKey}`,
        body: payload,
      });

      expect(putRes.status).toBe(200);
      protectedVersionId = putRes.headers.get('x-amz-version-id') ?? '';
      expect(protectedVersionId.length).toBeGreaterThan(0);

      const headRes = await executeS3V4Request({
        method: 'HEAD',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}/${objectKey}?versionId=${encodeURIComponent(protectedVersionId)}`,
      });

      expect(headRes.status).toBe(200);
      expect(headRes.headers.get('x-amz-object-lock-mode')).toBe('COMPLIANCE');

      const retainUntilRaw =
        headRes.headers.get('x-amz-object-lock-retain-until-date') ?? '';
      const retainUntilMs = Date.parse(retainUntilRaw);
      const minExpectedMs = Date.now() + 2554 * 24 * 60 * 60 * 1000;
      expect(retainUntilMs).toBeGreaterThanOrEqual(minExpectedMs);
    });

    it('3. [VERIFICATION-01] rejects versioned deletion of COMPLIANCE-locked object (even with x-amz-bypass-governance-retention) and preserves original version intact', async () => {
      expect(protectedVersionId.length).toBeGreaterThan(0);

      // 1. Standard versioned DELETE attempt must be rejected (403 AccessDenied on AWS S3, 400 WORM/ObjectLocked on MinIO/Silo)
      const delRes = await executeS3V4Request({
        method: 'DELETE',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}/${objectKey}?versionId=${encodeURIComponent(protectedVersionId)}`,
      });
      const delBody = await delRes.text();
      expect([400, 403]).toContain(delRes.status);
      expect(delBody).toMatch(/AccessDenied|ObjectLocked|InvalidRequest|WORM|locked/i);

      // 2. Governance-bypass versioned DELETE attempt must also be rejected in COMPLIANCE mode
      const bypassDelRes = await executeS3V4Request({
        method: 'DELETE',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}/${objectKey}?versionId=${encodeURIComponent(protectedVersionId)}`,
        extraHeaders: {
          'x-amz-bypass-governance-retention': 'true',
        },
      });
      const bypassDelBody = await bypassDelRes.text();
      expect([400, 403]).toContain(bypassDelRes.status);
      expect(bypassDelBody).toMatch(
        /AccessDenied|ObjectLocked|InvalidRequest|WORM|locked/i
      );

      // 3. Original protected version must remain readable and unaltered
      const getRes = await executeS3V4Request({
        method: 'GET',
        endpoint,
        region,
        accessKeyId,
        secretAccessKey,
        pathWithQuery: `/${wormBucket}/${objectKey}?versionId=${encodeURIComponent(protectedVersionId)}`,
      });
      expect(getRes.status).toBe(200);
      const bodyJson = (await getRes.json()) as { checkpointId: string };
      expect(bodyJson.checkpointId).toBe(
        '00000000-0000-4000-8000-000000000001'
      );
    });
  }
);
