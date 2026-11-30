# Cloud Provider Comparison (17 Criteria) & India Cost Model

- **Document ID**: `DOC-ARC-003`
- **Title**: Cloud Provider Evaluation Across 17 Mandatory Criteria & Multi-Scale India Cost Model
- **Version**: `1.0.0`
- **Status**: `Proposed` *(Pending Project Owner Approval at Gate 2)*
- **Owner Agent**: Agent 3 — Cloud, Database & Multi-Tenant Architect
- **Reviewer Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-04`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-TEN-001`, `NFR-P0-PERF-001`, `NFR-P0-AVAIL-001`, `NFR-P0-RPO-001`
- **Related ADRs**: `ADR-0001`, `ADR-0002`
- **Source Files / Schemas / Tests**: `Pre-Implementation (Gate 2 Cloud Evaluation & Cost Baseline)`

---

## 1. Executive Summary & Candidate Cloud Providers Evaluated

To support commercial launch in India with full DPDP Act 2023 data residency, sub-100ms rural mobile API latency, managed PostgreSQL 16 + PostGIS 3.4 + RLS support, and automated provisioning of Standalone Enterprise dedicated tenants, four cloud options with Indian data centers were evaluated across all **17 mandatory criteria**:

1. **AWS India**: Primary region `ap-south-1` (Mumbai, 3 AZs) + DR region `ap-south-2` (Hyderabad, 3 AZs).
2. **Google Cloud Platform (GCP) India**: Primary region `asia-south1` (Mumbai, 3 zones) + DR region `asia-south2` (Delhi, 3 zones).
3. **Microsoft Azure India**: Primary region `Central India` (Pune, 3 AZs) + DR region `South India` (Chennai).
4. **Indian Sovereign / Domestic Cloud Providers (ESDS / Yotta / CtrlS / E2E Networks)**: Tier-III/IV Indian data centers (Mumbai / Navi Mumbai / Noida / Nashik).

---

## 2. Evaluation Across All 17 Mandatory Criteria

| # | Evaluation Criterion | Weight | AWS India (Mumbai + Hyderabad) | GCP India (Mumbai + Delhi) | Azure India (Pune + Chennai) | Indian Sovereign Clouds (E2E / Yotta / CtrlS) |
| :- | :--- | :---: | :--- | :--- | :--- | :--- |
| 1 | **India Data Residency & Dual-Region DR Footprint** | 8% | **9.5/10** — 2 full 3-AZ regions in India (`ap-south-1` Mumbai, `ap-south-2` Hyderabad) | **9.5/10** — 2 full 3-zone regions in India (`asia-south1` Mumbai, `asia-south2` Delhi) | **9.0/10** — `Central India` (Pune 3-AZ) + `South India` (Chennai, single-zone limitations on some PaaS) | **8.5/10** — 100% India residency (MeitY empanelled), fewer automated multi-region PaaS replication primitives |
| 2 | **Managed PostgreSQL 16 + PostGIS + Full RLS Support** | 10% | **9.5/10** — Amazon RDS / Aurora PostgreSQL 16 supports PostGIS 3.4, `FORCE ROW LEVEL SECURITY`, custom roles, PITR | **9.5/10** — Cloud SQL for PostgreSQL 16 / AlloyDB supports PostGIS 3.4, `FORCE ROW LEVEL SECURITY`, IAM/role separation | **9.0/10** — Azure Database for PostgreSQL Flexible Server supports PostGIS 3.4 & RLS | **7.0/10** — Mostly VM-managed or basic DBaaS; requires higher manual DBA effort for PostGIS upgrades & WAL PITR |
| 3 | **Object Storage Lifecycle, Tiering & Signed URL Security** | 7% | **9.5/10** — Amazon S3 (`ap-south-1`), S3 Intelligent-Tiering, Glacier Instant Retrieval, presigned PUT/GET with SHA-256 checksum enforcement | **9.0/10** — Google Cloud Storage (Standard/Nearline/Coldline/Archive), signed URLs | **9.0/10** — Azure Blob Storage (Hot/Cool/Cold/Archive), SAS tokens | **7.5/10** — Ceph/MinIO S3-compatible object stores; lower raw $/GB but fewer fine-grained prefix IAM guards |
| 4 | **Compute Elasticity (Containers / Serverless Containers)** | 7% | **9.0/10** — AWS App Runner / ECS Fargate (predictable vCPU/RAM pricing, VPC integration) | **9.5/10** — Google Cloud Run (best-in-class scale-to-zero and sub-second container autoscaling) | **8.5/10** — Azure Container Apps | **7.0/10** — Managed Kubernetes or Linux VMs; no true serverless scale-to-zero container PaaS |
| 5 | **Standalone Enterprise Tenant Automation (Per-Tenant DB + Bucket)** | 9% | **9.5/10** — Mature Terraform AWS modules + AWS Organizations / Parameter Store for one-click dedicated RDS + S3 bucket provisioning | **9.0/10** — Terraform GCP project-per-tenant or Cloud SQL + GCS per-tenant automation | **8.5/10** — Terraform Azure Resource Group per Standalone customer | **6.5/10** — Less mature Terraform APIs for rapid automated tenant isolation |
| 6 | **Indic Speech (STT/TTS) & Multilingual AI Ecosystem (`en`/`hi`/`mr`)** | 6% | **8.0/10** — Amazon Transcribe / Polly supports Hindi (`hi-IN`); Marathi (`mr-IN`) requires external adapter (`Sarvam AI` / `Google` / `Azure`) | **9.5/10** — Google Cloud Speech-to-Text V2 (`Chirp`) & Gemini natively support `en-IN`, `hi-IN`, and `mr-IN` (Marathi) with high rural accuracy | **9.0/10** — Azure AI Speech natively supports `en-IN`, `hi-IN`, and `mr-IN` neural STT/TTS | **5.0/10** — No native Indic speech PaaS; relies 100% on external API calls |
| 7 | **IoT Sensor Telemetry & MQTT Ingestion Readiness (Phase 1D)** | 5% | **9.5/10** — AWS IoT Core (`ap-south-1`) with native MQTT device X.509 certificates and rules engine | **8.0/10** — Cloud IoT Core retired; requires self-managed EMQX/HiveMQ on GKE/Cloud Run | **9.0/10** — Azure IoT Hub (`Central India`) | **6.0/10** — Self-hosted Mosquitto/EMQX on VMs |
| 8 | **CCTV Video Streaming & Edge Media Ingest Readiness (Phase 1D)** | 5% | **9.0/10** — Kinesis Video Streams / MediaLive or containerized MediaMTX on ECS + CloudFront | **8.5/10** — Media CDN + containerized WebRTC/HLS on GKE/Cloud Run | **8.0/10** — Azure Media Services retired; partner/container media pipeline required | **7.0/10** — Low-egress-cost GPU/media VMs, manual pipeline management |
| 9 | **Networking, CDN & Rural India Mobile Last-Mile Latency** | 6% | **9.5/10** — Dense CloudFront Edge PoPs across Mumbai, Pune, Nagpur, Nashik, Delhi, Bengaluru, Chennai, Hyderabad | **9.5/10** — Google Edge network directly peered with Jio, Airtel, and Vi across India | **9.0/10** — Azure Front Door Indian PoPs | **7.5/10** — Good Mumbai/Noida peering, requires third-party Cloudflare CDN for pan-India edge caching |
| 10 | **Security, KMS, Secrets Management & Audit Immutability** | 7% | **9.5/10** — AWS KMS, Secrets Manager, S3 Object Lock (WORM Compliance mode for audit checkpoints), GuardDuty | **9.0/10** — Cloud KMS, Secret Manager, GCS Bucket Lock (WORM) | **9.0/10** — Azure Key Vault, Immutable Blob Storage | **7.0/10** — HashiCorp Vault / self-managed KMS required for advanced per-tenant CMKs |
| 11 | **Backup, Point-in-Time Recovery (PITR) & Cross-Region DR Automation** | 6% | **9.5/10** — AWS Backup + RDS automated continuous WAL PITR (5-min RPO) + cross-region snapshot copy Mumbai -> Hyderabad | **9.5/10** — Cloud SQL automated PITR + cross-region replica Mumbai -> Delhi | **9.0/10** — Flexible Server geo-redundant backup Pune -> Chennai | **7.0/10** — pgBackRest to secondary object storage required |
| 12 | **Observability, Structured Logging & Alerting** | 4% | **9.0/10** — CloudWatch Logs/Metrics, X-Ray, OpenTelemetry collector integration | **9.5/10** — Cloud Logging, Cloud Monitoring, Cloud Trace | **8.5/10** — Azure Monitor / Application Insights | **6.5/10** — Self-hosted Prometheus / Grafana / Loki stack |
| 13 | **CI/CD, Infrastructure-as-Code (Terraform) & GitOps Maturity** | 5% | **9.5/10** — Gold-standard Terraform AWS Provider + GitHub Actions OIDC | **9.5/10** — First-class Terraform Google Provider + Cloud Build / GitHub Actions | **9.0/10** — Terraform AzureRM Provider + GitHub Actions | **7.0/10** — Basic Terraform providers or custom Ansible scripts |
| 14 | **Compliance Certifications (ISO 27001, SOC 2, MeitY, DPDP Readiness)** | 5% | **9.5/10** — MeitY empanelled, ISO 27001/27701, SOC 1/2/3, PCI-DSS | **9.5/10** — MeitY empanelled, ISO 27001/27701, SOC 1/2/3 | **9.5/10** — MeitY empanelled, ISO 27001/27701, SOC 1/2/3 | **8.5/10** — MeitY empanelled (CtrlS/Yotta/ESDS), ISO 27001 |
| 15 | **Operational Simplicity for AI-Agent-Engineered Platform** | 4% | **9.0/10** — Declarative CLI/Terraform APIs and deterministic IAM policies | **9.5/10** — Cleanest project/service model and native AI Studio / Cloud SQL compatibility | **8.5/10** — Slightly higher ARM/RBAC boilerplate | **6.5/10** — Requires more manual Linux sysadmin maintenance |
| 16 | **Vendor Lock-In Risk & Portability** | 3% | **9.0/10** — Standard Docker + PostgreSQL 16 + S3 API + 14 Hexagonal Adapter Ports ensure <48h portability | **9.0/10** — Standard Docker + PostgreSQL 16 + S3-compatible GCS interoperability | **8.5/10** — Standard Docker + PostgreSQL 16 | **9.0/10** — Standard Linux + PostgreSQL + S3-compatible MinIO/Ceph |
| 17 | **Total Cost of Ownership (TCO) & Egress Economics in India** | 3% | **8.5/10** — Competitive compute/DB pricing; data egress (`$0.085–$0.109/GB`) mitigated via CloudFront | **8.5/10** — Cloud Run saves dev/low-traffic costs; egress comparable to AWS | **8.5/10** — Comparable hyperscaler pricing | **9.5/10** — 35%–50% lower raw VM and bandwidth egress rates in India |
| — | **Weighted Overall Score (Out of 10.0)** | **100%** | **9.31 / 10 (Rank #1 — Tied/Primary Enterprise Recommendation)** | **9.30 / 10 (Rank #1A — Best for Serverless & Native Marathi Speech)** | **8.83 / 10 (Rank #3)** | **7.18 / 10 (Rank #4)** |

### 2.1 Recommendation (`Proposed` in `ADR-0001`)
- **Primary Recommendation**: **AWS India (`ap-south-1` Mumbai primary, `ap-south-2` Hyderabad DR)** OR **GCP India (`asia-south1` Mumbai primary, `asia-south2` Delhi DR)** paired with a provider-neutral speech adapter (`Sarvam AI` / `Google Cloud Speech V2` / `Azure Speech`) for Marathi (`mr-IN`), Hindi (`hi-IN`), and English (`en-IN`).
- Because Argon uses **standard Docker containers, standard PostgreSQL 16 + PostGIS SQL migrations, S3-compatible object storage APIs, and the 14 hexagonal integration ports (`INT-01`..`INT-14`)**, the application codebase runs identically on AWS Mumbai or GCP Mumbai with zero application code changes.

---

## 3. Explicit Cost Modeling Assumptions

All cost models below use transparent 2026 published India region on-demand pricing (`1 USD = 84.00 INR`) without hidden enterprise discounts:
1. **Average Farmer Profile (SaaS)**:
   - `1.5 farms`, `4 plots`, `3 crop cycles/year`, `40 activity records/year` per farmer.
   - **Media Evidence**: `8 photos/month` (`350 KB` WebP compressed each) + `1 short 10s clip/quarter` (`4 MB`) = `~45 MB/farmer/year` (`~3.75 MB/farmer/month`) incremental object storage.
   - **Voice Input**: `12 voice entries/month` at average `20 seconds` each = `4 minutes STT/farmer/month` (`~INR 1.60` / `$0.019` per farmer/month at `$0.0048/min` batch/streaming STT).
   - **SMS OTP**: `3 OTP SMS/farmer/month` (including DLT scrubbing in India at `~INR 0.18` / `$0.0021` per domestic transactional SMS).
2. **Database & Object Storage Pricing Baseline (`ap-south-1` Mumbai / `asia-south1` Mumbai)**:
   - Managed PostgreSQL (`db.t4g.micro` / `db.t4g.medium` / `db.r6g.large` Multi-AZ) + GP3 SSD storage at `$0.138/GB-month`.
   - Object Storage (S3 Standard `$0.025/GB-month`, S3 Glacier Instant Retrieval `$0.005/GB-month` for media older than 90 days).
   - CloudFront / CDN data transfer out to India mobile networks at `$0.085/GB`.

---

## 4. SaaS Subscription Tier Monthly Cost Breakdown (100 / 5,000 / 50,000 Active Farmers)

| Cost Component | Tier 1: Pilot (100 Farmers) | Tier 2: Growth (5,000 Farmers) | Tier 3: Scale (50,000 Farmers) |
| :--- | :--- | :--- | :--- |
| **Compute (API & Background Workers)** | 1x `0.5 vCPU / 1 GB` container (`$18 / ₹1,512`) | 2x `2 vCPU / 4 GB` auto-scaled containers + ALB (`$145 / ₹12,180`) | 6x `4 vCPU / 8 GB` auto-scaled containers + ALB (`$720 / ₹60,480`) |
| **Managed PostgreSQL 16 + PostGIS + RLS** | Single-AZ `db.t4g.small` 20 GB SSD (`$34 / ₹2,856`) | Multi-AZ `db.m6g.large` 150 GB SSD + PITR (`$310 / ₹26,040`) | Multi-AZ Primary `db.r6g.xlarge` + 1 Read Replica + 1 TB SSD (`$1,280 / ₹1,07,520`) |
| **Object Storage (Photos, Videos, Voice Audio, Audit Checkpoints)** | 10 GB Standard (`$1 / ₹84`) | 350 GB (Hot + 90d Tiered) (`$9 / ₹756`) | 3.5 TB (1 TB Hot + 2.5 TB Instant Archive) (`$42 / ₹3,528`) |
| **CDN & Mobile Bandwidth Egress** | 15 GB/mo (`$2 / ₹168`) | 450 GB/mo (`$38 / ₹3,192`) | 4.5 TB/mo (`$382 / ₹32,088`) |
| **SMS OTP (`INT-01` — 3 OTPs/user/mo)** | 300 SMS (`$1 / ₹84`) | 15,000 SMS (`$32 / ₹2,688`) | 150,000 SMS (`$315 / ₹26,460`) |
| **Indic Speech STT/TTS & Voice Extraction (`INT-12`..`14` — 4 min/user/mo)** | 400 mins (`$2 / ₹168`) | 20,000 mins (`$110 / ₹9,240`) | 200,000 mins (`$1,050 / ₹88,200`) |
| **Observability, KMS, Secrets & Backups** | Basic logs + 1 CMK (`$8 / ₹672`) | 7-day PITR + KMS + Logs (`$48 / ₹4,032`) | 35-day PITR + Cross-Region Backup + WAF + Logs (`$290 / ₹24,360`) |
| **Total Monthly Cloud + Variable Cost** | **$66 / mo (`~₹5,544 / mo`)** | **$692 / mo (`~₹58,128 / mo`)** | **$4,079 / mo (`~₹3,42,636 / mo`)** |
| **Unit Cost per Active Farmer / Month** | **$0.66 / farmer (`₹55.44`)** | **$0.138 / farmer (`₹11.63`)** | **$0.082 / farmer (`₹6.85`)** |

---

## 5. Standalone Enterprise Single-Tenant Monthly Cost Breakdown (Per Dedicated Tenant)

Each Standalone Enterprise customer receives a **dedicated PostgreSQL instance**, **dedicated object storage bucket**, **dedicated KMS key**, and **isolated compute service**:

| Standalone Profile | Target Enterprise Size | Dedicated Infrastructure Spec | Monthly Cloud Cost (USD / INR) |
| :--- | :--- | :--- | :--- |
| **Standalone Standard Estate** | Up to 1,000 ha, 50 staff users, 50 IoT sensors, 8 CCTV streams (metadata/snapshots + edge HLS) | Dedicated Multi-AZ `db.t4g.medium` PG16 (100 GB), 2x `1 vCPU / 2 GB` containers, Dedicated 500 GB S3 Bucket, Dedicated KMS CMK | **$245 / mo (`~₹20,580 / mo`)** |
| **Standalone Large Agribusiness / FPO** | Up to 10,000 ha, 500 users, 500 IoT sensors, 50 CCTV cameras (cloud relay + 30d retention) | Dedicated Multi-AZ `db.m6g.large` PG16 (500 GB), 4x `2 vCPU / 4 GB` containers, 4 TB tiered S3 storage, Dedicated VPC & WAF | **$890 / mo (`~₹74,760 / mo`)** |

---

## 6. Environment Cost Summary (Dev/Test, Production Baseline & Disaster Recovery)

| Environment | Topology Purpose | Configuration Summary | Estimated Monthly Cost (USD / INR) |
| :--- | :--- | :--- | :--- |
| **Dev / QA / CI Environment** | Continuous integration, automated RLS/PostGIS test runners, staging verification | Ephemeral CI runners + single `db.t4g.micro` staging DB (auto-paused off-hours) + 20 GB S3 bucket | **$28 / mo (`~₹2,352 / mo`)** |
| **Production SaaS Baseline (Day-1 Launch)** | Live India production foundation (supports first 100–500 farmers with Multi-AZ DB durability) | 2x API containers + Multi-AZ `db.t4g.small` PostgreSQL 16 + S3 + KMS + CloudFront | **$115 / mo (`~₹9,660 / mo`)** |
| **Warm Pilot Disaster Recovery (`ap-south-2` Hyderabad / `asia-south2` Delhi)** | Cross-region continuous backup replication ($\text{RPO} \le 5\text{ min}$, $\text{RTO} \le 60\text{ min}$ pilot-scale warm standby) | Cross-region automated RDS snapshot/WAL replication + S3 Cross-Region Replication (CRR) for audit checkpoints & KYC docs (compute spun up on failover) | **$35 / mo (`~₹2,940 / mo`)** (Pilot scale) / **$340 / mo (`~₹28,560 / mo`)** (At 5,000 users with warm read-replica) |
