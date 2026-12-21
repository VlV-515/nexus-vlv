#!/usr/bin/env bash
# Packages the app as a zip with its checksum, ready for a release.
set -euo pipefail

APP_NAME="Nexus-vlv"
APP_BUNDLE_NAME="Nexus vlv"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
ARCH="$(uname -m)"
ARCHIVE_NAME="$APP_NAME-$VERSION-macos-$ARCH-unsigned.zip"
CHECKSUM_NAME="$ARCHIVE_NAME.sha256"

"$ROOT_DIR/scripts/package-app.sh"

cd "$DIST_DIR"
rm -f "$ARCHIVE_NAME" "$CHECKSUM_NAME"
ditto -c -k --keepParent "$APP_BUNDLE_NAME.app" "$ARCHIVE_NAME"
shasum -a 256 "$ARCHIVE_NAME" > "$CHECKSUM_NAME"

echo "Created $DIST_DIR/$ARCHIVE_NAME"
echo "Created $DIST_DIR/$CHECKSUM_NAME"
