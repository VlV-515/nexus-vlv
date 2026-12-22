---
paths:
  - "src/**"
---

# Interface rules

- State and actions live in `lib/app.svelte.ts`. Components call them; they do not
  call Rust on their own, except for data only they show.
- Rules that need no screen go in `lib/workspace.ts`, with a test.
- Every visible text goes through `t()` and exists in English and Spanish. The
  native menu has its own texts in `src-tauri/src/menu.rs`.
- Colors come from the Ayu variables in `app.css`. No loose hex values, except the
  palettes in `lib/code-themes.ts`, which only color code.
- Check both themes, both languages and a narrow window.
- Icon-only buttons need `aria-label` and `title`. Anything done by dragging must
  also be possible from a menu.
- A prop that comes from `app` can turn `null` while a dialog closes. Copy it
  before closing if an action still needs it.
- A new call to Rust also needs its fictional answer in `lib/demo.ts`.
