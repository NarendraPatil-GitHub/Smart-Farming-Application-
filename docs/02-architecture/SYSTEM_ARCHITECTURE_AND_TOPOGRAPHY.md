# System Architecture, Multi-Tenancy & Entitlements Topology

- **Document ID**: `DOC-ARC-002`
- **Title**: Argon (`KrishiSetu`) System Architecture, Dual-Tier Multi-Tenancy, Entitlements & Observability Architecture
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 3 — Cloud, Database & Multi-Tenant Architect
- **Reviewer Agent**: Agent 5 — Core Backend & API Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-05`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-TEN-001`, `REQ-P0-TEN-002`, `REQ-P0-TEN-003`, `REQ-P0-DB-001`
- **Related ADRs**: `ADR-0001`, `ADR-0002`, `ADR-0003`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Architecture Baseline)`

---

## 1. Purpose & Architectural Principles

This document defines the macro system architecture for the Argon (`KrishiSetu`) Smart Farm Platform across its two commercial deployment tiers (**Subscription Shared Cloud SaaS** and **Standalone Enterprise Dedicated Tenant**) built from a **single unified codebase**.

Core architectural principles:
1. **Single Codebase, Dual Topology**: Zero code forking between SaaS and Standalone deployments. Deployment topology is controlled strictly via immutable boot configuration (`DEPLOYMENT_MODE = 'SAAS_SHARED' | 'STANDALONE_DEDICATED'`).
2. **Database-Enforced Multi-Tenancy**: Every tenant-owned record carries `tenant_id UUID NOT NULL` enforced by PostgreSQL `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` using a least-privilege database role (`argon_app_user` with `NOBYPASSRLS`). Even in `STANDALONE_DEDICATED` mode, RLS remains enabled as defense-in-depth alongside physical database and storage bucket isolation.
3. **Offline-First & Voice-Safe by Design**: Mobile clients treat intermittent rural connectivity as normal operation via an encrypted local SQLite/Drift outbox, and voice inputs are architecturally isolated in a `VoiceDraft` quarantine layer requiring explicit farmer confirmation before mutating domain tables.
4. **Hexagonal (Ports & Adapters) External Boundary**: All 14 external integrations (`INT-01`..`INT-14`) sit behind provider-neutral domain ports so vendors can be swapped per region or per Standalone enterprise contract without modifying core domain code.

---

## 2. System Context Diagram (C4 Level 1)

```mermaid
flowchart TB
    subgraph Actors["Platform Actors (English / Hindi / Marathi)"]
        Farmer["Farmer / Land Owner\n(Mobile App & Web)"]
        Manager["Farm Manager / Operator\n(Scoped Temporal Authority)"]
        Worker["Field Worker\n(Activity & Voice Entry)"]
        Buyer["B2B Buyer / Certifier\n(Phase 1C Deferred)"]
        Admin["Platform / Tenant Admin\n(Entitlements & Audit)"]
    end

    subgraph Argon["Argon (KrishiSetu) Smart Farm Platform"]
        CoreAPI["Argon Modular Monolith API\n(Node.js / TypeScript / Express / REST v1)"]
        DB[("PostgreSQL 16 + PostGIS\n(Enforced RLS + Append-Only Audit)")]
        ObjStore[("Object Storage Bucket\n(Photo / Video / Audio / KYC Docs)")]
    end

    subgraph Adapters["14 Provider-Neutral External Integration Ports (Mocked in Phase 0)"]
        Comms["INT-01 SMS / INT-02 Email / INT-03 Push"]
        Speech["INT-12 STT / INT-13 TTS / INT-14 Voice Extraction"]
        AgriGov["INT-05 Land Records / INT-06 Organic Cert / INT-09 Maps / INT-10 Weather"]
        EdgeFin["INT-04 Payments / INT-07 IoT Sensors / INT-08 CCTV / INT-11 Storage"]
    end

    Farmer & Manager & Worker -->|HTTPS / TLS 1.3 + Offline Sync| CoreAPI
    Admin -->|HTTPS / TLS 1.3 + RBAC| CoreAPI
    Buyer -.->|Phase 1C| CoreAPI
    CoreAPI -->|Non-Superuser Role + SET LOCAL tenant_id| DB
    CoreAPI -->|Signed Pre-Auth URLs| ObjStore
    CoreAPI --> Comms & Speech & AgriGov & EdgeFin
```

---

## 3. Container & Modular Backend Component Architecture (C4 Level 2)

Phase 0 adopts a **Modular Monolith** architecture with clean hexagonal module boundaries inside `/src/server/` (to be implemented in Gate 3 after Gate 2 Owner sign-off):

```mermaid
flowchart TB
    subgraph ClientTier["Client Tier (Mobile & Web Contracts)"]
        MobileClient["Flutter Mobile Client Contract\n(Encrypted Drift/SQLite + Offline Outbox)"]
        WebClient["React Web Portal & Minimal Admin Separation\n(Phase 1 UI / Phase 0 Health Only)"]
    end

    subgraph APIGateway["API & Security Middleware Layer"]
        RateLimiter["Rate Limiter & Request Correlation ID"]
        AuthGuard["JWT Auth Guard & Token Family Verifier"]
        CooldownGuard["15m Phone-Change & 30m OTP Lockout Guard"]
        TenantBinder["Tenant Context Binder\n(SET LOCAL app.current_tenant_id)"]
        Idempotency["Idempotency-Key Interceptor"]
    end

    subgraph DomainModules["Core Domain Modules (Hexagonal Core)"]
        ModTenant["Tenant & Entitlement Engine"]
        ModIdentity["Identity, RBAC & Temporal Assignment Engine"]
        ModLand["Land Parcel, Farm, Plot & Spatial Validator"]
        ModCrop["Crop Cycle, Activity, Harvest & Produce Lot Engine"]
        ModVoice["Voice Draft Quarantine & Confidence Gate"]
        ModSync["Offline Sync Delta & Conflict Quarantine Engine"]
        ModPrivacy["PII/KYC Masking & DPDP Compliance Engine"]
        ModAudit["Append-Only SHA-256 Hash-Chained Audit & 1h Checkpoint Engine"]
    end

    subgraph DataAndPorts["Persistence & 14 Integration Ports"]
        PGPool["PostgreSQL Connection Pool\n(Role: argon_app_user NOBYPASSRLS)"]
        AdapterRegistry["14 Provider-Neutral Adapter Ports\n(Phase 0 Deterministic Mocks)"]
    end

    MobileClient & WebClient --> RateLimiter --> AuthGuard --> CooldownGuard --> TenantBinder --> Idempotency
    Idempotency --> ModTenant & ModIdentity & ModLand & ModCrop & ModVoice & ModSync & ModPrivacy
    ModTenant & ModIdentity & ModLand & ModCrop & ModVoice & ModSync & ModPrivacy --> ModAudit
    ModTenant & ModIdentity & ModLand & ModCrop & ModVoice & ModSync & ModPrivacy & ModAudit --> PGPool
    ModIdentity & ModLand & ModCrop & ModVoice --> AdapterRegistry
```

---

## 4. Dual-Tier Multi-Tenancy Architecture (`SAAS_SHARED` vs. `STANDALONE_DEDICATED`)

| Architectural Dimension | Subscription Tier (`SAAS_SHARED`) | Standalone Enterprise Tier (`STANDALONE_DEDICATED`) |
| :--- | :--- | :--- |
| **Target Customer** | Individual farmers & small-to-medium landholders | Large landowners, estates, FPOs, agribusinesses |
| **Codebase & Build Artifact** | Unified Argon container image | Identical unified Argon container image |
| **Compute Isolation** | Shared auto-scaling container service | Dedicated container service / VPC namespace per enterprise tenant |
| **Database Isolation** | Shared PostgreSQL cluster; logical isolation via `tenant_id` + `FORCE ROW LEVEL SECURITY` | **Dedicated PostgreSQL database instance** per customer; `tenant_id` + `FORCE ROW LEVEL SECURITY` retained as defense-in-depth |
| **Object Storage Isolation** | Shared S3/GCS bucket with strict IAM prefix policy: `s3://argon-saas-prod/tenants/{tenant_id}/...` | **Dedicated S3/GCS bucket** per customer (`s3://argon-ent-{customer_slug}-prod/...`) with customer-managed KMS key option |
| **Encryption Keys (KMS)** | Shared platform CMK with per-tenant HKDF derived data keys | Dedicated customer-specific KMS Customer Master Key (CMK) |
| **Entitlement & Licensing** | Tiered monthly/annual SaaS plan quotas (e.g., 1–2 farms, 10 plots, 5 GB media) | Licensed per farm or per year with high/unlimited plot, sensor, and CCTV ceilings + custom onboarding |

---

## 5. Configurable Entitlement Enforcement Architecture (`REQ-P0-TEN-003`)

Every tenant has a single authoritative `tenant_entitlements` row evaluated synchronously inside the write transaction before creating capped resources:

| Quota / Flag Column | SaaS Starter Default | SaaS Pro Default | Standalone Enterprise Default | Enforcement Hook |
| :--- | ---: | ---: | :--- | :--- |
| `max_farms` | `2` | `10` | `500` (or Unlimited `-1`) | Checked on `POST /api/v1/farms` |
| `max_plots` | `10` | `100` | `5000` (or Unlimited `-1`) | Checked on `POST /api/v1/plots` |
| `max_land_area_hectares` | `10.00` | `100.00` | `50000.00` | Checked on `LandParcel` / `Plot` geometry registration |
| `max_active_users` | `3` | `25` | `1000` | Checked on user invite / `FarmManagementAssignment` |
| `max_sensors` | `0` | `25` | `5000` | Checked on IoT sensor registration |
| `max_cctv_streams` | `0` | `4` | `500` | Checked on CCTV stream registration |
| `storage_quota_gb` | `5` | `50` | `5000` | Checked on `EvidenceAttachment` pre-signed upload request |
| `voice_input_enabled` | `true` | `true` | `true` | Checked on `POST /api/v1/voice/drafts` |
| `organic_cert_enabled` | `false` | `true` | `true` | Checked on organic compliance workflow endpoints |

---

## 6. Transaction & Tenant Context Propagation Lifecycle

Every authenticated API request executes the following deterministic database transaction lifecycle:

```mermaid
sequenceDiagram
    participant Client
    participant API as Auth & Tenant Middleware
    participant Pool as PG Connection Pool (argon_app_user)
    participant DB as PostgreSQL 16 (FORCE RLS)

    Client->>API: HTTP Request + Bearer JWT
    API->>API: Verify JWT Signature, Expiry, Token Family & Cooldowns
    API->>API: Extract verified tenant_id & user_id from JWT claims
    API->>Pool: Acquire client connection & BEGIN TRANSACTION
    API->>DB: SET LOCAL app.current_tenant_id = '<tenant_uuid>';
    API->>DB: SET LOCAL app.current_user_id = '<user_uuid>';
    API->>DB: Execute Domain SQL (RLS policies evaluate current_setting)
    API->>DB: INSERT INTO audit_events (prev_hash, event_hash, ...)
    API->>Pool: COMMIT TRANSACTION (automatically resets SET LOCAL)
    API-->>Client: HTTP Response (PII Masked)
```

If any request bypasses the middleware or fails to set `app.current_tenant_id` to a valid UUID, the PostgreSQL RLS policy expression `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid` evaluates to `NULL` (`false`), returning **zero rows** on read and throwing an RLS violation on write.
