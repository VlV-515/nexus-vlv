#!/usr/bin/env bash
# Collects the SourceForge files in dist/sourceforge/vX.Y.Z. Uploads nothing.
set -euo pipefail

APP_NAME="Nexus-vlv"
APP_BUNDLE_NAME="Nexus vlv"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
TAG="v$VERSION"
DIST_DIR="$ROOT_DIR/dist"
SOURCEFORGE_DIR="$DIST_DIR/sourceforge/$TAG"
ARCHIVE_NAME="$APP_NAME-$VERSION-macos-$(uname -m)-unsigned.zip"
CHECKSUM_NAME="$ARCHIVE_NAME.sha256"

if [[ ! -f "$DIST_DIR/$ARCHIVE_NAME" || ! -f "$DIST_DIR/$CHECKSUM_NAME" ]]; then
  "$ROOT_DIR/scripts/package-release.sh"
fi

rm -rf "$SOURCEFORGE_DIR"
mkdir -p "$SOURCEFORGE_DIR"
cp "$DIST_DIR/$ARCHIVE_NAME" "$DIST_DIR/$CHECKSUM_NAME" "$SOURCEFORGE_DIR/"

cat > "$SOURCEFORGE_DIR/readme.md" <<README
# $APP_BUNDLE_NAME $TAG

Every repository your task touches, in one tab. A Git workspace for macOS.

## Download

- \`$ARCHIVE_NAME\`
- \`$CHECKSUM_NAME\`

## Requirements

- macOS 13 Ventura or later, on the processor named in the file ($(uname -m)).
- Git (included with the Xcode Command Line Tools).

## Install

1. Download and unzip \`$ARCHIVE_NAME\`.
2. Move \`$APP_BUNDLE_NAME.app\` to \`/Applications\`.
3. Open the app.

## Checksum

\`\`\`sh
shasum -a 256 -c $CHECKSUM_NAME
\`\`\`

## Signing status

This build has a local signature, not a Developer ID, and is not notarized, so
macOS may show a Gatekeeper warning on first launch.

## Primary release

https://github.com/VlV-515/nexus-vlv/releases/tag/$TAG
README

echo "Prepared $SOURCEFORGE_DIR"
