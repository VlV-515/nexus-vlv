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
dist/Nexus-vlv-1.2.0-macos-arm64-unsigned.zip
dist/Nexus-vlv-1.2.0-macos-arm64-unsigned.zip.sha256
```

Then sign the update for the apps already installed. It asks for the password of the key:

```sh
./scripts/package-update.sh
```

```text
dist/Nexus-vlv-1.2.0-macos-arm64.app.tar.gz
dist/latest.json
```

## 3. Publish in GitHub

```sh
git tag -a v1.2.0 -m "v1.2.0"
git push origin main v1.2.0
gh release create v1.2.0 dist/Nexus-vlv-1.2.0-macos-arm64-unsigned.zip* \
  dist/Nexus-vlv-1.2.0-macos-arm64.app.tar.gz dist/latest.json \
  --title "Nexus vlv v1.2.0" \
  --notes-file .github/release-notes/v1.2.0.md
```

Installed apps read `latest.json` from the release marked as latest, so a release without
it leaves them without updates. Drafts and prereleases are not offered.

## 4. Mirror in SourceForge

Create the project once, at <https://sourceforge.net/create/>, with the URL name
`nexus-vlv`. Until then, the SourceForge links in the app and the README lead to a
page that does not exist.

Prepare the files and upload them, over SSH or from the **Files** page:

```sh
./scripts/prepare-sourceforge-release.sh
./scripts/publish-sourceforge.sh YOUR_SOURCEFORGE_USERNAME
```

## Key for updates

Create it once, outside the repository, with a password:

```sh
mkdir -p ~/.tauri
npx tauri signer generate -w ~/.tauri/nexus-vlv.key
```

Copy the content of `~/.tauri/nexus-vlv.key.pub` to `plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`. That half is public.

**Keep a copy of `nexus-vlv.key` and its password somewhere safe, and never publish them.**
Without them no installed app can be updated again, and anyone who has them can sign updates.
The first version with a key is installed by hand; the next ones arrive on their own.

To use another file, set `TAURI_SIGNING_PRIVATE_KEY_PATH`.

## Signing

macOS ties the access to protected folders, and opening the app with the Mac, to the
signature. Without a certificate every build is another app, so create one once, only for
this Mac:

```sh
./scripts/local-certificate.sh
```

`package-app.sh` uses it from then on. The change from a build without it asks one last
time. To check a build, compare this line with the one of the installed app. It must have
the same `certificate leaf`:

```sh
codesign -d -r- "dist/Nexus vlv.app"
```

**Do not delete `Nexus vlv local` from Keychain Access.** A new certificate is another
signature. Its key cannot be exported, so releases always come from this Mac. It lasts ten
years. `package-update.sh` refuses an app without a certificate.

macOS still warns on first launch. With a paid Apple Developer membership and a Developer ID Application certificate:

```sh
CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" ./scripts/package-release.sh
```

To remove the warning, the app must also be notarized with `xcrun notarytool` and
stapled with `xcrun stapler`. The scripts do not do that yet.
