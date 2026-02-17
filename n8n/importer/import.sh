#!/usr/bin/env bash
set -euo pipefail

N8N_BASE_URL="${N8N_BASE_URL:-http://n8n:5678}"
WORKFLOW_DIR="${WORKFLOW_DIR:-/import/workflows}"

echo "[importer] Waiting for n8n to be ready at ${N8N_BASE_URL} ..."

# n8n health endpoint her zaman stable değil; root'a basit GET yeterli
until curl -fsS "${N8N_BASE_URL}/" >/dev/null 2>&1; do
  sleep 2
done

echo "[importer] n8n is up. Importing workflows from ${WORKFLOW_DIR}"

if [ ! -d "${WORKFLOW_DIR}" ]; then
  echo "[importer] Workflow dir not found: ${WORKFLOW_DIR}"
  exit 1
fi

shopt -s nullglob
files=("${WORKFLOW_DIR}"/*.json)

if [ ${#files[@]} -eq 0 ]; then
  echo "[importer] No workflow json files found."
  exit 0
fi

# Not: n8n import aynı workflow'u tekrar import edince kopya oluşturabilir.
# Bu yüzden import öncesi "tag" ve "cleanup" gibi ileri idempotency istersen bir sonraki adımda ekleriz.
for f in "${files[@]}"; do
  echo "[importer] Importing: $(basename "$f")"
  n8n import:workflow --input="$f" || {
    echo "[importer] Failed to import: $f"
    exit 1
  }
done

echo "[importer] DONE"