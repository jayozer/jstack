#!/usr/bin/env bash
# Smoke test for blown-away: skill structure + packaging.
# Usage: bash blown-away/scripts/smoke_test.sh   (from anywhere)
set -uo pipefail
export PYTHONDONTWRITEBYTECODE=1

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0

step() { printf '\n== %s\n' "$1"; }
ok()   { echo "   PASS"; PASS=$((PASS + 1)); }
bad()  { echo "   FAIL: $1"; FAIL=$((FAIL + 1)); }

# validate_skills.py needs PyYAML; use uv as a fallback when it isn't installed.
if python3 -c 'import yaml' 2>/dev/null; then
    VALIDATOR=(python3)
elif command -v uv >/dev/null 2>&1; then
    VALIDATOR=(uv run --quiet --with pyyaml python)
else
    VALIDATOR=()
fi

step "1. Skill frontmatter validation"
if [ ${#VALIDATOR[@]} -eq 0 ]; then
    echo "   SKIP: PyYAML not installed (pip install -r requirements-dev.txt)"
elif "${VALIDATOR[@]}" "$KIT/scripts/validate_skills.py"; then ok; else bad "validate_skills.py"; fi

step "2. Skill content-structure validation (required sections, internal links)"
if [ ${#VALIDATOR[@]} -eq 0 ]; then
    echo "   SKIP: PyYAML not installed"
elif "${VALIDATOR[@]}" "$KIT/scripts/validate_skills.py" --check-content; then ok; else bad "--check-content"; fi

step "2b. Standalone copy includes every linked reference"
cp -R "$KIT/skills/blown-away" "$TMP/blown-away"
if [ ${#VALIDATOR[@]} -eq 0 ]; then
    bad "PyYAML is required to validate the standalone copy"
elif "${VALIDATOR[@]}" "$KIT/scripts/validate_skills.py" --check-content --skill-dir "$TMP/blown-away"; then ok; else bad "standalone copy references"; fi

step "2c. A bundled file named like an agent instruction file is rejected"
touch "$TMP/blown-away/Claude.md"
if [ ${#VALIDATOR[@]} -eq 0 ]; then
    echo "   SKIP: PyYAML not installed"
else
    OUT="$("${VALIDATOR[@]}" "$KIT/scripts/validate_skills.py" --skill-dir "$TMP/blown-away" 2>&1)"
    STATUS=$?
    if [ "$STATUS" -eq 1 ] && echo "$OUT" | grep -q 'Claude.md: named like an agent instruction file'; then ok; else bad "instruction-file name accepted (exit $STATUS)"; fi
fi

step "3. Packaging regressions"
if python3 -m unittest discover -s "$KIT/tests" -p 'test_*.py'; then ok; else bad "unittest regressions"; fi

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
