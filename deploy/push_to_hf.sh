#!/usr/bin/env bash
# Publish the current commit to a Hugging Face Space (Docker), which builds and runs the whole site.
#   deploy/push_to_hf.sh <hf-username>/<space-name>
# Needs: a Space created as "Docker / Blank", a GROQ_API_KEY secret set in its settings, and
# `huggingface-cli login` done once on this machine. The key never goes into git or the upload.
# Hugging Face reads Space settings from front matter at the top of README.md; GitHub shouldn't show it,
# so it is added only in a temporary copy that gets uploaded. The upload tool handles images (no git-lfs needed).
set -euo pipefail
SPACE="${1:?usage: deploy/push_to_hf.sh <hf-username>/<space-name>}"
HF="${HF_CLI:-huggingface-cli}"
ROOT="$(git rev-parse --show-toplevel)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git -C "$ROOT" diff --quiet HEAD || { echo "Commit your changes first."; exit 1; }
git -C "$ROOT" archive HEAD | tar -x -C "$TMP"          # exactly what is committed: never .env
rm -rf "$TMP/ai-logs"                                    # not needed to run the site
{ cat "$ROOT/deploy/space_header.md"; cat "$TMP/README.md"; } > "$TMP/README.tmp" && mv "$TMP/README.tmp" "$TMP/README.md"

"$HF" upload "$SPACE" "$TMP" . --repo-type space --commit-message "Deploy $(git -C "$ROOT" rev-parse --short HEAD)"
echo "Uploaded. Build log: https://huggingface.co/spaces/$SPACE   Site: https://${SPACE/\//-}.hf.space"
