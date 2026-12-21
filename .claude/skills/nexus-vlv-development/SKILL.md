---
name: nexus-vlv-development
description: Build, fix, test and package Nexus vlv, the macOS multi-repository Git workspace made with Tauri 2, Rust and Svelte 5. Use for any change to its Git actions, repository discovery, tabs, cards, diffs, terminals, settings, texts, packaging or docs.
---

# Nexus vlv development

## Where to change what

| Change | Start in |
| --- | --- |
| Git behavior | `src-tauri/src/git/`, then `commands.rs` |
| Which repositories are found | `src-tauri/src/discovery.rs` |
| Terminals | `src-tauri/src/terminal.rs` and `src/lib/terminals.svelte.ts` |
| Order, tabs, saved state | `src/lib/workspace.ts` |
| An action or shared state | `src/lib/app.svelte.ts` |
| Texts | `src/lib/i18n.svelte.ts` and `src-tauri/src/menu.rs` |
| Colors | `src/app.css`, `src/lib/theme.ts` |

## Add a command

1. Write the logic in its module, with a test over a temporary repository
   (`git/testing.rs` has the helpers).
2. Add a thin function in `commands.rs` and register it in `lib.rs`.
3. Add its type in `lib/types.ts`, its call in `lib/api.ts` and its fictional
   answer in `lib/demo.ts`.
4. Call it from an action in `lib/app.svelte.ts`.

## Verify

1. `npm run check && npm test`, plus `cargo test` and `cargo clippy` if Rust
   changed.
2. Look at it: `npm run dev` shows the interface with fictional data in a browser.
3. The browser does not prove that the real app works. For Git, terminals, menus or
   files, run `NEXUS_DATA_DIR="$(mktemp -d)" npm run tauri dev` over throwaway
   repositories.
4. If packaging, the content policy or dependencies changed, run
   `./scripts/package-app.sh` and open a diff in the result.

Opening the app takes over the user's screen: say so before doing it.

## Finish

Update `docs/usage.md` if people will notice the change and `docs/ARCHITECTURE.md`
if a responsibility moved. If something in saved state changes shape, keep reading
the old one in `restore()`. Commit locally.
