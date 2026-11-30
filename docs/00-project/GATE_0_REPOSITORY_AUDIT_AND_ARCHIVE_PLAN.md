# Gate 0 Repository Audit, Environment Inspection & Prototype Disposition Plan

- **Document ID**: `DOC-PRJ-002`
- **Title**: Gate 0 Repository Audit, Runtime Environment Inspection & Turn 1 Prototype Freeze/Archival Report
- **Version**: `1.0.0`
- **Status**: `Verified`
- **Owner Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Reviewer Agent**: Agent 8 — Independent QA & Verification Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-01`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-001`, `REQ-P0-GOV-003`
- **Related ADRs**: `ADR-0003`
- **Source Files / Schemas / Tests**: `/package.json`, `/tsconfig.json`, `/vite.config.ts`, `/src/App.tsx`, `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md`

---

## 1. Executive Summary of Gate 0 Audit

On `2026-11-30`, Agent 1 and Agent 8 executed a full read-only repository, dependency, filesystem, and runtime environment inspection prior to authoring any Phase 0 documentation.

Key findings:
1. **Clean Reset Verified**: In accordance with the Project Owner's explicit Turn 3 reset authorization, the premature Turn 1 interactive prototype workbench (`/src/core/*`, `/scripts/*`, demo dashboards, and seeded personas) has been completely removed from the active workspace.
2. **Active Entry Point Verified**: `/src/App.tsx` is a minimal, empty 5-line placeholder (`<div className="min-h-screen bg-white" />`). No old workbench or farmer UI is rendered.
3. **Preserved Specification Baseline**: All three authoritative reference documents (`/docs/MASTER_SPECIFICATION.md`, `/docs/DOCUMENTATION_GOVERNANCE.md`, and `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` + PDF) are intact and verified via SHA-256 checksums.
4. **Git Status**: The workspace root (`/app/applet`) does **not** contain a `.git` repository directory (`NO_GIT_REPO`), although `/usr/bin/git` (`git version 2.34.1`) is installed in the container. Consequently, artifact integrity and change tracking are enforced via explicit SHA-256 file manifests in `/docs/` and versioned document headers.

---

## 2. Complete Baseline File Inventory & SHA-256 Checksums (At Gate 0 Start)

Every file present in the workspace (excluding `node_modules`) at Gate 0 entry was hashed with `sha256sum`:

| # | Relative Path | Size (Bytes) | SHA-256 Checksum | Classification | Disposition |
| :- | :--- | ---: | :--- | :--- | :--- |
| 1 | `./.env.example` | 435 | `b6d12c728de0aac8b0bc6239e53aa8088c1431bcb4f9a3d61e5e8a2df1c7c400` | Config Template | Preserve (Update in Gate 3) |
| 2 | `./.gitignore` | 150 | `db691f14fcf678985362a42c6aedb581e42cd6bb99962ce1b44aea460fb2a4df` | VCS Ignore | Preserve |
| 3 | `./bun.lock` | 127,232 | `d4fccbfb94b968cfb65e0bf7de38cb62932b60b77f2b21f2c3f0f216eb890843` | Lockfile | Preserve |
| 4 | `./index.html` | 645 | `7c5b7447ee75f47687c5591c6fb306fdb02ecae125cd43f3bdb839a53339d5f7` | HTML Shell | Preserve |
| 5 | `./metadata.json` | 294 | `e5da0888ed4355c143c7f3b46d226b0a5396d5590bcef3886de13ef996944b8a` | AI Studio Metadata | Preserve |
| 6 | `./package.json` | 917 | `1dde28eccd794865b44b8aa7918594f5eff1371e33238c9a3f94c7133a1e4fe6e` | Package Manifest | Preserve (Gate 3 deps pending) |
| 7 | `./tsconfig.json` | 637 | `cbc914147cc208c35cb5f6d405f0f0bc3c1c76ae76bf45bbc4f588b924492d2a` | TypeScript Config | Preserve |
| 8 | `./vite.config.ts` | 730 | `5c317b39e41ca016ab32286f970e72d6a20a8df2f7db81ac61e661a7d3e4760d` | Build Config | Preserve |
| 9 | `./src/App.tsx` | 100 | `d3368453f5c1ad2b23a61c54d00be974916a0ad0d2f7db55e34eaddaa9f46577` | Minimal Placeholder | Freeze in Gates 0–2 |
| 10 | `./src/index.css` | 28 | `dbe2c6eead045e8c89495043b01372e1253b20038a5e0b09bf058b46917e7dab` | Tailwind CSS Entry | Preserve |
| 11 | `./src/main.tsx` | 238 | `30d02ee59cb6576973dea4368093b2dcae692a40668f288fdbc66a114873fcd3` | React Mount Entry | Preserve |
| 12 | `./docs/MASTER_SPECIFICATION.md` | 15,102 | `7fdb4a6ddefe782dfcfa0e7b8e3ef24a54c770f852b76e4c11a965183e43ce64` | Authoritative Spec | **Immutable Baseline** |
| 13 | `./docs/DOCUMENTATION_GOVERNANCE.md` | 4,142 | `9de6bc8c321f8e4444a017469a1e4bcfea271550ba0cb0b16c34768adb73fd71` | Governance Spec | **Immutable Baseline** |
| 14 | `./docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md` | 63,393 | `db7ee8a8f519fe657389ea9f02108c080c0eac2dbae8e7f8c7864d827f61e764` | Turn 2 Analysis | **Immutable Baseline** |
| 15 | `./docs/pdf/KrishiSetu_Master_Specification_Analysis_and_Assessment.pdf` | 77,763 | `7a67155b6bdadb05c5273b83b8b06c65b8723922c7a1dedb022f694806aa9c6d` | Turn 2 PDF Deliverable | **Immutable Baseline** |
| 16 | `./public/KrishiSetu_Master_Specification_Analysis_and_Assessment.md` & `.pdf` | 63,393 / 77,763 | Mirrors of #14 & #15 | Public Mirror | Preserve |

---

## 3. Runtime, OS & Dependency Audit

### 3.1 Operating System & Sandbox Container
- **Kernel**: `Linux 4.19.0-gvisor #1 SMP x86_64 GNU/Linux` (Google gVisor user-space application kernel sandbox)
- **Distribution**: `Debian GNU/Linux 12 (bookworm)`
- **Execution User**: `uid=0(root) gid=0(root)`
- **Node.js & Package Managers**: Node.js `v22.23.5`, npm `10.9.9`, `/usr/bin/apt-get`, `/usr/bin/dpkg`, `/usr/bin/git` (`2.34.1`)
- **Pre-Installed Database Binaries**: No `postgres`, `psql`, `pg_ctl`, `initdb`, `sqlite3`, or `docker` daemon is currently pre-installed in `$PATH`. (See `/docs/05-database/DATABASE_POSTGIS_RLS_ARCHITECTURE_AND_FEASIBILITY.md` for empirical PostgreSQL/PostGIS/PGLite analysis).

### 3.2 Installed `package.json` Dependencies (Gate 0 Baseline)
- **Runtime Dependencies**:
  - `@google/genai`: `^2.4.0`
  - `@tailwindcss/vite`: `^4.3.3`
  - `@vitejs/plugin-react`: `^6.1.1`
  - `dotenv`: `^17.2.3`
  - `express`: `^4.21.2`
  - `lucide-react`: `^0.546.0`
  - `motion`: `^12.23.24`
  - `react`: `^19.0.1`
  - `react-dom`: `^19.0.1`
  - `vite`: `^8.3.0`
- **Dev Dependencies**:
  - `@types/express`: `^4.17.21`
  - `@types/node`: `^22.14.0`
  - `@types/react`: `^19.3.0`
  - `@types/react-dom`: `^19.3.0`
  - `autoprefixer`: `^10.4.21`
  - `esbuild`: `^0.25.0`
  - `tailwindcss`: `^4.3.3`
  - `tsx`: `^4.21.0`
  - `typescript`: `^7.0.2`

*(No packages were installed or modified during Gates 0–2).*

---

## 4. Turn 1 Prototype Freeze, Removal & Algorithm Reuse Policy

### 4.1 Prototype Disposition
During Turn 1, an unauthorized interactive prototype workbench was created containing in-memory simulation engines, seeded personas, harvest/lot demo forms, and an in-app verification dashboard. In Turn 3, the Project Owner issued an explicit **Authorization — Clean Reset of Current Application Workspace**, instructing removal of all Turn 1 prototype files. That cleanup is complete and documented in `/docs/archive/TURN_1_PROTOTYPE_DISPOSITION.md`.

### 4.2 Selective Algorithm Reuse Policy (For Gate 3 Implementation)
No code from Turn 1 exists in the active codebase, and **zero code from Turn 1 is grandfathered or auto-approved**. When Gate 3 implementation begins after Project Owner approval of Gate 2:
1. **Complete Re-Engineering against SQL & Contracts**: All domain services, database queries, and security enforcement must be written from scratch against real PostgreSQL tables, RLS policies, and the approved Gate 2 contracts.
2. **Mathematical Formulas Subject to Independent Review**: Pure mathematical formulas (such as RFC 9562 `UUIDv7` bit-layout generation, SHA-256 canonical JSON audit chaining, and geodesic polygon area discrepancy calculation) must conform strictly to the Gate 2 specifications and pass Agent 8's independent pre-implementation QA test cases (`QA-*`), including boundary cases where Turn 1 previously had defects (such as `QA-CYCLE-001` where active management assignment date comparison required `(!validTo || validTo >= referenceDate)`).
