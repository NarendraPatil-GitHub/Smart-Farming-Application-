# Turn 1 Premature Prototype Disposition & Archival Record

- **Document ID**: `DOC-ARC-001`
- **Title**: Turn 1 Premature Prototype Disposition, Removal Verification & Non-Resurrection Policy
- **Version**: `1.0.0`
- **Status**: `Approved`
- **Owner Agent**: Agent 1 — Engineering Orchestrator & Release Controller
- **Reviewer Agent**: Agent 10 — Technical Documentation & Release Governance Engineer
- **Approval Authority**: Project Owner
- **Phase**: Phase 0 — Foundation
- **Work Unit**: `WU-P0-01`
- **Created Date**: `2026-11-30`
- **Last Updated Date**: `2026-11-30`
- **Supersedes**: `None`
- **Related Requirements**: `REQ-P0-GOV-003`
- **Related ADRs**: `None`
- **Source Files / Schemas / Tests**: `/src/App.tsx`

---

## 1. Purpose of This Archival Record

During Turn 1 of the project session (prior to the Project Owner's stop order in Turn 2 and explicit workspace cleanup authorization in Turn 3), an interactive React workbench and in-memory simulation prototype was prematurely created.

In Turn 3 (`AUTHORIZATION — CLEAN RESET OF CURRENT APPLICATION WORKSPACE`), the Project Owner explicitly authorized and instructed the removal of all Turn 1 application files, demo screens, seeded farm personas, in-memory simulation engines, and prototype documentation from the active workspace while preserving the Master Specification and Turn 2 Analysis Report.

This document serves as the permanent governance record of what was removed, confirms that zero prototype code remains active in `/src`, and establishes the strict non-resurrection policy for Phase 0.

---

## 2. Retired Turn 1 Artifacts (Removed Under Turn 3 Owner Authorization)

The following premature Turn 1 files and directories were deleted during the Turn 3 workspace reset and verified absent during the Gate 0 audit:

| Retired Path | Former Contents | Reason for Retirement | Gate 0 Verification Status |
| :--- | :--- | :--- | :--- |
| `/src/core/uuid.ts` | Premature in-memory UUIDv7 & display ID helper | Unauthorized Turn 1 implementation before Gate 0–2 architecture approval | **Verified Removed** |
| `/src/core/audit.ts` | Premature in-memory audit array simulation | Simulated audit log in browser memory rather than PostgreSQL append-only tables | **Verified Removed** |
| `/src/core/rls.ts` | Premature in-memory JavaScript array filter | Simulated tenant filtering in JS memory rather than real PostgreSQL `ROW LEVEL SECURITY` | **Verified Removed** |
| `/src/core/domain.ts` | Premature in-memory domain helper functions | Created prior to formal domain data dictionary and Gate 1 QA specification | **Verified Removed** |
| `/src/core/auth.ts` | Premature in-memory auth & cooldown state | Simulated auth state in memory without real backend/DB backing | **Verified Removed** |
| `/src/core/voice.ts` | Premature regex voice parser demo | Created for interactive UI workbench demo | **Verified Removed** |
| `/src/core/adapters.ts` | Premature mock adapter bundle | Created prior to formal 14-adapter contract specifications | **Verified Removed** |
| `/src/core/qaRunner.ts` | Premature in-browser QA test runner | Coupled verification to an interactive React UI dashboard | **Verified Removed** |
| `/scripts/generate_docs.ts` | Premature doc generator script | Replaced by authoritative, human-reviewed engineering documentation in `/docs/*` | **Verified Removed** |
| `/src/App.tsx` (Turn 1 version) | 1,100+ line multi-tab interactive demo workbench, harvest/lot screens, persona switchers | Violated Phase 0 non-UI foundation scope; reset to minimal empty placeholder (`100 bytes`) | **Verified Reset** |

---

## 3. Non-Resurrection & Clean-Room Rebuild Policy

1. **No Resurrection of Demo Workbench**: The retired Turn 1 multi-tab workbench, persona switchers, harvest/produce lot UI forms, and in-browser QA dashboard must **never** be restored in Phase 0.
2. **Real PostgreSQL Over JS Array Filtering**: In Gate 3 and Gate 4, tenant isolation must be implemented and tested using real PostgreSQL `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with a non-superuser database role (`NOBYPASSRLS`)—never via JavaScript in-memory array filtering (`/src/core/rls.ts` pattern is permanently banned).
3. **Independent QA Verification**: Any domain calculation implemented in Gate 3 (such as UUIDv7 bit layout, geodesic polygon area comparison, ownership share validation, or temporal management assignment checks) must be independently verified by Agent 8's CLI test suite specified in `/docs/12-testing/QA_STRATEGY_AND_PRE_IMPLEMENTATION_TEST_CATALOG.md`.
