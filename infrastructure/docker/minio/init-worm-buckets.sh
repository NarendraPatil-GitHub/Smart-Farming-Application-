#!/bin/sh
# ============================================================================
# KRISHISETU (ARGON) — MINIO S3 & WORM OBJECT LOCK BUCKET INITIALIZER (WU-P0-29)
# Enforces ADR-0006 / OD-06 & INT-09 / INT-11:
#   1. Creates standard media bucket `krishisetu-media` (INT-09).
#   2. Creates immutable WORM bucket `krishisetu-audit-worm` with Object Lock
#      enabled and 7-year (2555 days) COMPLIANCE retention for hourly audit
#      checkpoint anchoring (INT-11 / AuditWitnessAnchorPort).
# ============================================================================
set -e

mc alias set local "${MINIO_ENDPOINT}" "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}"

# 1. Media bucket (INT-09)
mc mb --ignore-existing local/krishisetu-media

# 2. External WORM Audit Checkpoint Witness bucket (INT-11) with Object Lock
mc mb --ignore-existing --with-lock local/krishisetu-audit-worm
mc retention set --default COMPLIANCE 2555d local/krishisetu-audit-worm

echo "[KRISHISETU-WORM-INIT] MinIO buckets 'krishisetu-media' and WORM-locked 'krishisetu-audit-worm' (COMPLIANCE 2555d) initialized."
