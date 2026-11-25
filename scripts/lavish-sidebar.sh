#!/bin/sh
# Create/resume a Lavish session without launching any external browser.
# The calling main agent must pass the returned URL to open_in_codex.
set -eu
if [ "$#" -lt 1 ]; then
  printf '%s\n' 'Usage: scripts/lavish-sidebar.sh <html-file> [Lavish flags]' >&2
  exit 2
fi
exec lavish-axi "$@" --no-open
