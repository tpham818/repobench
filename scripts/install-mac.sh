#!/usr/bin/env bash
# Build RepoBench.app and install it into /Applications.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run dist

APP=$(ls -d release/mac*/RepoBench.app | head -n 1)
if [ -z "$APP" ] || [ ! -d "$APP" ]; then
  echo "Could not find the built app bundle in release/." >&2
  exit 1
fi

# Local builds are unsigned; ad-hoc sign so Apple Silicon will run them.
codesign --force --deep --sign - "$APP"

rm -rf /Applications/RepoBench.app
ditto "$APP" /Applications/RepoBench.app

echo "Installed /Applications/RepoBench.app"
