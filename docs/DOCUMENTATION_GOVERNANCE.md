# Mandatory Documentation & Downloadable Artifacts Governance Specification

**Applicability**: Every agent, every implementation step, every milestone, and every phase of the Smart Farm Platform.  
**Status**: Active Governance Constitution (Preserved Reference Document)

---

## 1. Documentation is mandatory
- Every meaningful development, architecture, configuration, testing, review, decision, or milestone step must produce documented evidence.
- Do not rely exclusively on chat responses, console output, temporary files, or AI-generated summaries.
- All important decisions, deliverables, test results, changes, and status reports must be preserved in the project repository.

## 2. Downloadable documents at every step
- At each meaningful step, generate a downloadable document containing the completed work and relevant evidence.
- Documents must be provided in a practical, readable format. Prefer Markdown as the repository source and PDF as a downloadable human-readable report. Where appropriate, also provide DOCX, XLSX, CSV, diagrams, or other relevant formats.
- Documents must be generated from the actual implemented, reviewed, or tested work. Do not fabricate evidence, results, implementation status, or test outcomes.
- If a step involves code, include a summary of files changed, implementation details, decisions, validations, test results, limitations, and outstanding issues.
- If a step is analysis-only, clearly identify it as analysis and do not claim implementation or validation.

## 3. Repository documentation
Maintain a structured and version-controlled documentation repository:
- `/docs/MASTER_SPECIFICATION.md`
- `/docs/MASTER_SPECIFICATION_ANALYSIS_AND_ASSESSMENT.md`
- `/docs/DOCUMENTATION_GOVERNANCE.md`
- `/docs/PROJECT_STATUS.md` (when authorized steps begin)
- `/docs/ROADMAP.md`
- `/docs/REQUIREMENTS_TRACEABILITY.md`
- `/docs/ARCHITECTURE.md`
- `/docs/DOMAIN_MODEL.md`
- `/docs/DECISIONS/`
- `/docs/PHASES/`
- `/docs/AGENTS/`
- `/docs/QA/`
- `/docs/SECURITY/`
- `/docs/DEPLOYMENT/`
- `/docs/OPERATIONS/`
- `/docs/OWNER_DECISIONS.md`
- `/docs/CHANGELOG.md`

## 4. Step-level reporting
At the completion of every meaningful step, provide:
1. Step name and objective.
2. Work completed.
3. Files and components created or modified.
4. Architecture and implementation decisions.
5. Tests and validations performed.
6. Actual test results, including failures.
7. Security and quality considerations.
8. Known issues and limitations.
9. Dependencies and pending decisions.
10. Next proposed step.
11. Downloadable documentation of the step.

## 5. Phase-level documentation package
At the end of each phase, create a consolidated phase documentation package containing:
- Phase summary and scope, requirements implemented, architecture and technical decisions, implementation inventory, API and data model changes, database migrations, security review, QA strategy and test evidence, test execution report, defect register and resolutions, requirements traceability, known limitations and risks, deployment and rollback instructions, operational instructions, cost or infrastructure updates, phase exit gate assessment, Release Manager recommendation, and Owner approval status.

## 6. Downloadable formats and packaging
- Generate downloadable PDF reports for major milestones and phase completion wherever supported.
- Maintain Markdown source files alongside PDF documents.
- Generate downloadable ZIP documentation packages at phase completion.
- Never provide a fake, inaccessible, or unverified download link.

## 7. Documentation integrity
- Documentation must accurately reflect the actual repository state and verified evidence.
- QA reports must be produced by the Independent QA Agent.
- Release readiness reports must be produced by the Release Manager.
- The Documentation Agent must not claim functionality as verified unless QA evidence supports it.

## 8. Documentation completion gate
A meaningful step or milestone is not considered documentation-complete until its relevant documentation has been generated, saved to the repository, and made available for download where supported.
