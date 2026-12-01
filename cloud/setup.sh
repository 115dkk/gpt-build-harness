#!/usr/bin/env bash
# Installs the gpt-build-harness cloud kit into a Claude Code cloud environment.
# Put one line in the environment's setup script (it runs as root before Claude starts):
#
#   curl -fsSL https://raw.githubusercontent.com/115dkk/gpt-build-harness/main/cloud/setup.sh | bash
#
# GBH_REF picks the git ref to install from (default main; a tag such as v1.1.0 pins it).
# The only credential is the environment's network secret: host chatgpt.com, header
# Authorization, prefix Bearer, value = the ChatGPT access token. Nothing here stores it.
set -euo pipefail

ref="${GBH_REF:-main}"
base="https://raw.githubusercontent.com/115dkk/gpt-build-harness/$ref/cloud"
dest="${GBH_DEST:-/opt/gbh}"

mkdir -p "$dest"
for f in gpt-proxy.mjs gpt-agent gpt-check; do
  curl -fsSL "$base/$f" -o "$dest/$f.tmp"
  mv -f "$dest/$f.tmp" "$dest/$f"
done
chmod 755 "$dest/gpt-agent" "$dest/gpt-check"
ln -sf "$dest/gpt-agent" /usr/local/bin/gpt-agent
ln -sf "$dest/gpt-check" /usr/local/bin/gpt-check

echo "gpt-build-harness cloud kit ($ref) installed in $dest; run gpt-check to test the token"
