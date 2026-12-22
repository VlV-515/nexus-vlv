# Release guide

GitHub Releases is the main source. SourceForge is a mirror.

## 1. Set the version

The version lives in two files:

- `package.json`, also used by the app bundle and the scripts. `npm version X.Y.Z
  --no-git-tag-version` updates it together with `package-lock.json`.
- `src-tauri/Cargo.toml`.

Write the notes in `.github/release-notes/vX.Y.Z.md`.

## 2. Check and package

Run the checks in [Commands](commands.md), then:

```sh
./scripts/package-release.sh
```

It creates, for the processor of the Mac that builds it:

```text
dist/Nexus vlv.app
dist/Nexus-vlv-1.0.0-macos-arm64-unsigned.zip
dist/Nexus-vlv-1.0.0-macos-arm64-unsigned.zip.sha256
```

## 3. Publish in GitHub

```sh
git tag -a v1.0.0 -m "v1.0.0"
git push origin main v1.0.0
gh release create v1.0.0 dist/Nexus-vlv-1.0.0-macos-arm64-unsigned.zip* \
  --title "Nexus vlv v1.0.0" \
  --notes-file .github/release-notes/v1.0.0.md
```

## 4. Mirror in SourceForge

Create the project once, at <https://sourceforge.net/create/>, with the URL name
`nexus-vlv`. Until then, the SourceForge links in the app and the README lead to a
page that does not exist.

Prepare the files and upload them, over SSH or from the **Files** page:

```sh
./scripts/prepare-sourceforge-release.sh
./scripts/publish-sourceforge.sh YOUR_SOURCEFORGE_USERNAME
```

## Signing

Without configuration the app is ad-hoc signed, and macOS warns on first launch.
With a paid Apple Developer membership and a Developer ID Application certificate:

```sh
CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" ./scripts/package-release.sh
```

To remove the warning, the app must also be notarized with `xcrun notarytool` and
stapled with `xcrun stapler`. The scripts do not do that yet.
