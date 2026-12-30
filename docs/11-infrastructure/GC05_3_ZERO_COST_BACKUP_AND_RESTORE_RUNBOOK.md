# KrishiSetu GC-05.3 — Zero-Additional-Subscription Backup & Isolated Restore Runbook

**Status:** Application-layer hardening complete; **GC-05.3 NOT YET ACCEPTED** until the project owner executes the live encrypted export, copies the archive + manifest to independent external storage, and passes an isolated PostgreSQL + PostGIS restore verification.

---

## 1. Authoritative Role & Privilege Architecture

### Why `ai_studio_app_user` Is Rejected for Full Backup Export
`ai_studio_app_user` has `rolsuper = false`, `rolbypassrls = false`, and owns `0` tables in `public`. Under PostgreSQL RLS:
- `public.tenants` and 96 other RLS tables hide rows when `app.current_tenant_id` is unset or does not match.
- `public.marketplace_provider_settlement_reports` enforces `USING (false)` for ordinary roles.
- 15 GC-17/GC-18 tables enforce `FORCE ROW LEVEL SECURITY`.
- The exporter (`exportConsistentFullSnapshotForBackup`) **fails closed** with `ERR_BACKUP_AUTHORITATIVE_ROLE_REQUIRED` if connected as `ai_studio_app_user` or any non-authoritative role.
- `ai_studio_app_user` **must never** be granted `BYPASSRLS`, table ownership, or `EXECUTE` on cross-tenant backup functions.

### Cloud SQL `BYPASSRLS` Constraint vs. Self-Managed PostgreSQL
- On Cloud SQL for PostgreSQL (`eng-xerocopy-tlczw:asia-south1:ai-studio-5ed25c43`), customer roles including `cloudsqlsuperuser` and `ai_studio_admin` have `rolbypassrls = false` and **cannot** grant `BYPASSRLS` (only Google-managed `cloudsqladmin` holds `rolbypassrls = true`).
- Even on self-managed PostgreSQL where `BYPASSRLS` can be granted, granting `BYPASSRLS` to any role reachable by the web application weakens tenant isolation.
- **Recommended Zero-Cost Mechanism:** Provision the dedicated read-only role `krishisetu_backup_reader` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, `default_transaction_read_only = on`) using `/scripts/setup-gc05-3-backup-reader-role.sql`, which installs two `ai_studio_admin`-owned `SECURITY DEFINER` read-only functions locked strictly to `krishisetu_backup_reader` (`REVOKE ALL ... FROM PUBLIC, ai_studio_app_user, argon_app_user`).
- **Alternative (owner break-glass):** Connect directly as `ai_studio_admin` via `DB_BACKUP_URL` / `BACKUP_SQL_*` strictly inside a `REPEATABLE READ READ ONLY` transaction (no writes performed).

---

## 2. Step-by-Step Owner Execution Procedure

### Step 1 — One-Time Provisioning of Dedicated Read-Only Backup Role (Owner Approval)
1. Review `/scripts/setup-gc05-3-backup-reader-role.sql`.
2. Replace `REPLACE_WITH_OWNER_GENERATED_32_CHAR_RANDOM_PASSWORD` with a strong random password stored in your password manager (never commit to git).
3. Execute the SQL as `ai_studio_admin` against `cloud_sql_development_database`.
4. Run the verification queries at the bottom of the script to confirm `app_can_export = false` and `reader_can_export = true`.

### Step 2 — Generate the Live Encrypted Export (Read-Only Single MVCC Snapshot)
Generate or retrieve your independent 32-byte backup encryption key (cryptographically distinct from `FINANCE_PAYOUT_ENCRYPTION_KEY`) and store it in your password manager — never commit or share it.

```bash
export BACKUP_ENCRYPTION_KEY="hex:<64-hex-chars-generated-by-owner>"
export BACKUP_SQL_HOST="<cloud-sql-proxy-host-or-unix-socket>"
export BACKUP_SQL_PORT="5432"
export BACKUP_SQL_DB_NAME="cloud_sql_development_database"
export BACKUP_SQL_USER="krishisetu_backup_reader"
export BACKUP_SQL_PASSWORD="<krishisetu_backup_reader-password>"
export LOCAL_BACKUP_OUTPUT_DIR="$HOME/krishisetu-backups"

npm run backup:local-export
```

What the hardened exporter guarantees:
- **Single `REPEATABLE READ READ ONLY` transaction on ONE pinned `PoolClient`** for schema DDL, `schema_migrations`, all 118 GC-01..GC-18 business tables, authoritative row-count reconciliation, and `storage_object_blobs` binary payloads.
- **Zero ephemeral container disk fallback** (`diskFallbackUsed: false`).
- **Pre-encryption SHA-256 verification** of every non-null binary payload (fails closed on mismatch).
- **Atomic writes + read-back decryption verification** before final file rename (`*.enc.json` and `*.manifest.json`); cleans up temp files on any failure.
- **Honest V2 manifest (`KRISHISETU_ZERO_COST_BACKUP_MANIFEST_V2`)**:
  - `durableIndependentStorageVerified: false`
  - `restoreVerificationStatus: "NOT_YET_VERIFIED_INDEPENDENTLY"`
  - Explicit 5-way media counts (`totalBlobMetadataRows`, `blobsWithNonNullBinaryPayload`, `blobsWithMissingBinaryPayload`, `blobsRecoveredFromAnotherSource`, `blobsPermanentlyUnavailable`, `backedUpMediaCount`, `mediaBackupComplete`) + 9-table media/document reference summary.
  - Explicit `integrityExceptions` report listing the 2 pre-existing historical orphan `farm_activities` records verbatim.

### Step 3 — Copy to Independent External Storage (Off-Container / Off-Laptop)
1. Copy BOTH `<backupCode>.enc.json` AND `<backupCode>.manifest.json` to independent durable media (encrypted external USB/SSD drive and/or private encrypted cloud drive in a separate account).
2. Recompute SHA-256 on the independent copy and confirm exact match against `manifest.relationalIntegrity.encryptedArchiveSha256`:
   ```bash
   sha256sum <backupCode>.enc.json
   ```
3. Store `BACKUP_ENCRYPTION_KEY` separately from the backup archive.

### Step 4 — Isolated PostgreSQL + PostGIS Restore Verification
Provision a **completely separate** empty PostgreSQL + PostGIS database (for example, local Docker `postgis/postgis:16-3.4` or a separate isolated recovery database — **never** `cloud_sql_development_database` or `cloud_sql_production_database`):

```sql
-- Run once as PostgreSQL admin in the isolated recovery instance:
CREATE ROLE krishisetu_restore_verifier_user LOGIN PASSWORD '<verifier-pass>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE krishisetu_restore_rls_probe_user LOGIN PASSWORD '<rls-probe-pass>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE krishisetu_recovery_verify_db OWNER krishisetu_restore_verifier_user;
\c krishisetu_recovery_verify_db
CREATE EXTENSION IF NOT EXISTS postgis SCHEMA public;
```

Run the hardened isolated restore verifier against the independent archive copy:

```bash
export BACKUP_ENCRYPTION_KEY="hex:<same-64-hex-chars>"
export RESTORE_ARCHIVE_PATH="/path/to/independent-copy/<backupCode>.enc.json"
export RESTORE_SQL_HOST="127.0.0.1"
export RESTORE_SQL_PORT="5432"
export RESTORE_SQL_DB_NAME="krishisetu_recovery_verify_db"
export RESTORE_SQL_USER="krishisetu_restore_verifier_user"
export RESTORE_SQL_PASSWORD="<verifier-pass>"
export RESTORE_RLS_TEST_USER="krishisetu_restore_rls_probe_user"
export RESTORE_RLS_TEST_PASSWORD="<rls-probe-pass>"

npm run backup:verify-isolated-restore
```

What the hardened verifier checks:
1. Single pinned `PoolClient` for `SET search_path` and all restore operations (`pinnedSingleClientUsed: true`).
2. Non-superuser, DB-owner execution (`roleIsSuperuser: false`, `roleOwnsTargetDatabase: true`).
3. PostGIS extension availability & SRID 4326 `ST_IsValid(geom)` verification (`postgisGeometryVerified: true`).
4. Exact row-count parity across all 118 GC-01..GC-18 tables (`allTablesMatched: true`) and all 119 tenants.
5. `storage_object_blobs` binary restoration + read-back SHA-256 verification of every non-null blob + 9-table media reference cross-check.
6. Foreign key validation with honest separation of `validatedForeignKeysCount`, `notValidForeignKeys`, `documentedHistoricalOrphans`, `unexpectedOrphanCount === 0`, and `allForeignKeysValidated`.
7. Live non-owner, non-superuser, `NOBYPASSRLS` cross-tenant RLS denial test (`crossTenantRlsDenialTest.passed: true`: 0 rows without context, own tenant visible, 0 cross-tenant rows, `marketplace_provider_settlement_reports` denied).

---

## 3. Known Historical Data Exceptions (Preserve Verbatim; Owner Remediation Optional)

### A. Two Pre-Existing Historical Orphan `farm_activities` Rows
Both rows exist in live `cloud_sql_development_database` without matching `tenants`, `farms`, `plots`, or `crop_cycles` parents (`photo_count = 0`):
- `01a26f3a-2d24-71bc-af91-45c4c2ad79c9` (`HARVEST`, `2026-11-22`, created `2026-12-13T11:46:52.603563Z`)
- `01a27a33-979f-7428-83dd-41bde9f3aee0` (`HARVEST`, `2026-04-10`, created `2026-12-15T14:55:30.508811Z`)

**Policy:** Never deleted or modified automatically. Preserved verbatim in backups and restores, explicitly listed in `manifest.integrityExceptions` and restore output (`allForeignKeysValidated: false` whenever present).

### B. Media Binary Availability & Prior Archive Lead
In live `cloud_sql_development_database`:
- `storage_object_blobs` contains `329` metadata rows: `277` with verified non-null binary payloads and `52` with `binary_content = NULL` (GC-04 test rows sharing SHA-256 `431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460`).
- `7` referenced photos (`6` in `farm_activity_photos`, `1` in `harvest_record_photos`) lack binary payloads in `storage_object_blobs`:
  - `3` test PNGs (`68` bytes each) have `storage_object_blobs` rows with `binary_content = NULL`.
  - `4` uploads from `2026-12-12` (`1000415015.jpg`, `1_all_18102.jpg`, `gc061_verify_zl6j1.png`, `gc061_clip_zl6j1.mp4`) have no `storage_object_blobs` row.
- **Concrete Owner Recovery Lead:** `public.external_backup_archives` contains prior encrypted archive `KRS-BKP-GC04_CLOUDSQL_VERIFIED-2026-12-12_05-45-48-990-AAA99259` (`4,469,381` bytes, `58` blobs, `keyDerivationId = 38361f4cbec23b70`, uploaded `2026-12-12T05:45:48Z` — 4 minutes after those uploads). If the owner holds the matching key for `keyDerivationId = 38361f4cbec23b70`, offline inspection of that archive can check whether those 4 original binaries were captured.

---

## 4. Acceptance Criteria Checklist (Owner Sign-Off)
GC-05.3 may be marked **ACCEPTED** only after all 4 steps are completed with real evidence:
- [ ] Dedicated read-only `krishisetu_backup_reader` provisioned via owner-approved SQL (or owner-executed read-only export as `ai_studio_admin`).
- [ ] Live `npm run backup:local-export` succeeded with `allTablesReconciled: true` across all 118 tables and all 119 tenants.
- [ ] Encrypted archive + manifest copied to independent external storage and verified with `sha256sum`.
- [ ] `npm run backup:verify-isolated-restore` passed against a separate PostgreSQL + PostGIS database with non-superuser restore verifier + non-owner RLS probe role.
