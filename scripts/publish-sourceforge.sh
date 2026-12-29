#!/usr/bin/env bash
# Uploads the prepared files to SourceForge. The project must exist there first.
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Usage: $0 SOURCEFORGE_USERNAME [SOURCEFORGE_PROJECT]" >&2
  exit 64
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
TAG="v$VERSION"
SOURCEFORGE_USERNAME="$1"
SOURCEFORGE_PROJECT="${2:-nexus-vlv}"
REMOTE_DIR="/home/frs/project/$SOURCEFORGE_PROJECT/$TAG"
REMOTE="$SOURCEFORGE_USERNAME@frs.sourceforge.net"

"$ROOT_DIR/scripts/prepare-sourceforge-release.sh"

# The server only lets files be copied, and refuses options that the rsync of macOS sends.
# BatchMode goes first so that -b, which stops at the first error, can still ask for the password.
# The folder may exist already, hence the dash.
sftp -o BatchMode=no -b - "$REMOTE" <<EOF_SFTP
-mkdir "$REMOTE_DIR"
cd "$REMOTE_DIR"
lcd "$ROOT_DIR/dist/sourceforge/$TAG"
put *
ls -l
EOF_SFTP

echo "Published: https://sourceforge.net/projects/$SOURCEFORGE_PROJECT/files/$TAG/"
