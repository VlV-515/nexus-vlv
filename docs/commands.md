# Commands

Run them from the repository root.

## Set up

Requires the Xcode Command Line Tools, Node.js 22 or later and Rust stable.

```sh
npm install
```

If `cargo` is not found right after installing Rust, open a new terminal or run
`source "$HOME/.cargo/env"`.

## Run

| Command | What it does |
| --- | --- |
| `npm run tauri dev` | Opens the real app. Reloads the interface and rebuilds Rust on save. |
| `npm run dev` | Serves only the interface at `http://127.0.0.1:1420`, with fictional repositories. |

The browser version accepts `?lang=es`, `?theme=light`, `?conflict`, `?update`, `?empty` and `?fail`.

To try the app without touching your own tabs and settings:

```sh
NEXUS_DATA_DIR="$(mktemp -d)" npm run tauri dev
```

## Check

| Command | What it does |
| --- | --- |
| `npm run check` | Types and Svelte warnings |
| `npm test` | Order, tabs, saved state and matching English and Spanish texts |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Git, discovery, storage and terminals over temporary repositories |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Rust lints |

One Rust test moves a file to the real Trash, so it only runs when asked:

```sh
cargo test --manifest-path src-tauri/Cargo.toml -- --ignored
```

## Package

| Command | Result |
| --- | --- |
| `./scripts/local-certificate.sh` | Once per Mac: the certificate that signs the app. See [release.md](release.md#signing) |
| `./scripts/package-app.sh` | `dist/Nexus vlv.app` |
| `./scripts/package-release.sh` | The app, a zip and its checksum in `dist/` |
| `./scripts/package-update.sh` | The signed update of that app and `latest.json`, in `dist/` |
| `./scripts/prepare-sourceforge-release.sh` | `dist/sourceforge/vX.Y.Z/`. Uploads nothing. |
| `./scripts/publish-sourceforge.sh USERNAME` | Uploads that folder to SourceForge |

`cargo` is to Rust what `swift build` is to Swift. Tauri calls it for you, after
building the interface and before assembling the `.app`.

## Icon

Edit `src/assets/logo.svg`, then regenerate the icons:

```sh
npm run icon
```

This also writes icons for other platforms; only the ones named in
`src-tauri/tauri.conf.json` are kept in the repository.
