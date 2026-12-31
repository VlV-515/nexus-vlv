# Nexus vlv agent guide

- Always use the local `caveman` skill in `ultra` mode for this project.

Nexus vlv is a personal, open source, macOS-only Git workspace. It groups the
repositories of one task in a tab, even when they belong to different projects.

## Start here

- Before editing, read the rules in `.claude/rules/`.
- For implementation work, use `.claude/skills/nexus-vlv-development/SKILL.md`.
- `docs/ARCHITECTURE.md` explains the modules and why they are that way.

## Stack

Tauri 2 and Rust for Git, folders, terminals and storage. Svelte 5, TypeScript and
Vite for the interface. Monaco for diffs and xterm.js for terminals.

## Commands

```sh
npm run check && npm test
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
./scripts/package-app.sh
```

`docs/commands.md` has the full list. If `cargo` is not found, run
`source "$HOME/.cargo/env"`.

## Scope

- macOS 13 or later only.
- Editing is for small changes to files that exist. Files open in tabs and are found by
  name. No language servers, text search, or creating, renaming and deleting files.
- Actions over several repositories are only fetch, pull, push, and switching or creating
  a branch. Never commit or discard in several at once.
- Conflicts that Git left can be resolved, one file at a time. The app does not start,
  continue or abort merges, picks or rebases.
- Out of scope for now: stash, merge and rebase. Ask before adding any of them, or before
  growing the editor.
- Do not add company, ERP or workplace references. Examples, screenshots and tests
  use fictional repositories.

## Git

Commit each finished piece of work locally, with `feat:`, `fix:`, `docs:` or
`chore:`. Do not push, tag or publish unless the user asks.
