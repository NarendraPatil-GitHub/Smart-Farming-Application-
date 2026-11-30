# Infrastructure, CI/CD, Observability & Operations Runbook Baseline

- **Document ID**: `DOC-INF-001`
- **Title**: Infrastructure-as-Code (Terraform), Containerization, CI/CD Verification Pipeline, Observability & Operations Runbook Foundation
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 3 (Cloud/DB) & Agent 5 (Core Backend)
- **Reviewer Agent**: Agent 8 (Independent QA) & Agent 10 (Release Governance)
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-20`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-TEN-001`, `REQ-P0-DB-001`..`003`, `REQ-P0-AUD-001`..`003`, `NFR-P0-RPO-001`
- **Related ADRs**: `ADR-0001`, `ADR-0002`, `ADR-0003`, `ADR-0006`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Infrastructure & Operations Baseline; covers /docs/11-infrastructure/ and /docs/14-operations/)`

---

## 1. Infrastructure-as-Code (Terraform) Dual-Tier Topology

To support both commercial deployment tiers (`SAAS_SHARED` and `STANDALONE_DEDICATED`) from a single infrastructure blueprint, production cloud provisioning is parameterized around reusable Terraform modules:

1. **`modules/network-vpc`**: Multi-AZ VPC in primary India region (`ap-south-1` Mumbai or `asia-south1` Mumbai) with public load-balancer subnets, private application container subnets, and isolated private database subnets (zero public IP exposure on PostgreSQL).
2. **`modules/postgres-postgis-rls`**:
   - Provisions managed PostgreSQL 16 with PostGIS 3.4 enabled, automated continuous WAL archiving (5-minute RPO point-in-time recovery), encrypted GP3 storage, and automated snapshot replication to DR (`ap-south-2` Hyderabad / `asia-south2` Delhi).
   - Bootstraps separated roles: `argon_migrator` (stored in deployment pipeline secrets only) and `argon_app_user` (`NOSUPERUSER NOBYPASSRLS`, injected into runtime containers).
3. **`modules/object-storage-evidence`**:
   - In `SAAS_SHARED` mode: Shared encrypted bucket with prefix-scoped access policy (`tenants/{tenant_id}/*`) and lifecycle transition to Instant Archive after 90 days.
   - In `STANDALONE_DEDICATED` mode: Dedicated bucket per enterprise customer with customer-managed KMS CMK and WORM Object Lock for `audit_checkpoints` archives.
4. **`modules/standalone-tenant-stack`**: A single composite module that takes `customer_slug`, `license_tier`, and `entitlement_limits` and provisions an isolated Standalone tenant stack (Dedicated DB + Dedicated Storage Bucket + Dedicated KMS Key + Container Service) in under 15 minutes.

---

## 2. CI/CD Pipeline & Gate 4 Quality/Security Gates

Every commit in Gate 3/4 must pass a 6-stage deterministic verification pipeline before release sign-off:

```mermaid
flowchart LR
    S1["1. Static Analysis\n(TypeScript strict + ESLint)"] --> S2["2. Schema & Migration Check\n(PostgreSQL DDL + Role Separation)"]
    S2 --> S3["3. Real PostgreSQL RLS Suite\n(NOBYPASSRLS + Cross-Tenant Negative Tests)"]
    S3 --> S4["4. Domain, Spatial, Voice & 14 Adapter Suite\n(QA-ID, QA-DOM, QA-GEO, QA-VOI, QA-INT)"]
    S4 --> S5["5. Audit Tamper & Security Suite\n(SEC-AUTH, SEC-AUD, QA-PRV)"]
    S5 --> S6["6. Mutation Testing & Doc Integrity Audit\n(100% Critical Mutant Kill Rate)"]
```

A failure in any stage immediately fails the build and blocks progression to Gate 5.

---

## 3. Observability, Structured Logging & PII Redaction Architecture

1. **Structured JSON Telemetry**: All backend logs emit newline-delimited JSON containing `timestamp`, `level`, `correlationId`, `tenantId`, `deploymentTier`, `actorUserId`, `module`, `eventCode`, and `durationMs`.
2. **Automatic Log Redaction Filter**: A mandatory log serializer strips or masks `phone_e164`, `otpCode`, `accessToken`, `refreshToken`, `aadhaar`, `pan`, and `bankAccount` before writing to `stdout`.
3. **Health & Readiness Probes (`/api/v1/health`)**:
   - Verifies database connectivity as `argon_app_user`.
   - Verifies `rolbypassrls = false` and `relforcerowsecurity = true` on core tables (if RLS is ever disabled on any table, the health probe returns `503 Service Unavailable — CRITICAL_SECURITY_MISCONFIGURATION`).

---

## 4. Operational Runbooks & Disaster Recovery (`/docs/14-operations/` Baseline)

### 4.1 Runbook 1: Audit Chain Integrity or Checkpoint Alert (`ERR_AUDIT_CHAIN_INTEGRITY_FAILURE`)
- **Trigger**: Hourly `audit_checkpoints` job or `/api/v1/audit/verify` detects a SHA-256 hash mismatch on `sequence_no = N` for `tenant_id = T`.
- **Automated Action**: Immediately freeze write operations for `tenant_id = T`, emit P1 security alert, and preserve current WAL snapshot.
- **Forensic Recovery**: Compare `audit_events` row `N` against the immutable WORM object storage export of the preceding 1-hour `audit_checkpoints` record to identify the exact altered column and restore from verified PITR snapshot.

### 4.2 Runbook 2: Primary Region Outage Failover (`Mumbai -> Hyderabad / Delhi`)
- **RPO / RTO Target**: $\text{RPO} \le 5\text{ minutes}$, $\text{RTO} \le 60\text{ minutes}$.
- **Steps**:
  1. Promote cross-region PostgreSQL read-replica / PITR snapshot in DR region (`ap-south-2` Hyderabad).
  2. Point S3 Object Storage adapter to cross-region replicated bucket.
  3. Scale up stateless API container replicas in DR region and switch DNS / CDN origin routing.
  4. Execute `GET /api/v1/health` and `GET /api/v1/audit/verify` to confirm RLS enforcement and audit chain continuity before opening traffic.
