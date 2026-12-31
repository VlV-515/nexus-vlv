<script lang="ts" module>
  export interface MenuItem {
    label: string;
    run: () => unknown;
    /** Shortcut that does the same, shown next to the name. */
    keys?: string;
    disabled?: boolean;
    danger?: boolean;
    /** Draws a line above. */
    divider?: boolean;
  }
  /** Row of colors, shown first. */
  export interface Palette {
    label: string;
    colors: { label: string; color: string; chosen: boolean; run: () => unknown }[];
  }
  /** Rectangle the menu opens next to. A pointer position has no size. */
  export type Anchor = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
</script>

<script lang="ts">
  import { clamp } from '../lib/workspace';

  interface Props {
    label: string;
    items: MenuItem[];
    palette?: Palette;
    anchor: Anchor;
    /** Side of the anchor the menu lines up with. */
    align?: 'left' | 'right';
    onclose: () => void;
  }
  let { label, items, palette, anchor, align = 'left', onclose }: Props = $props();
  const MARGIN = 8;

  /** Below the anchor when it fits, otherwise above, and always inside the window. */
  function place(node: HTMLElement) {
    const { offsetWidth: width, offsetHeight: height } = node;
    const left = align === 'left' ? anchor.left : anchor.right - width;
    const top = anchor.bottom + height + MARGIN <= innerHeight ? anchor.bottom : anchor.top - height;
    node.style.left = `${clamp(left, MARGIN, Math.max(MARGIN, innerWidth - width - MARGIN))}px`;
    node.style.top = `${clamp(top, MARGIN, Math.max(MARGIN, innerHeight - height - MARGIN))}px`;
    node.focus();
  }
  function keys(e: KeyboardEvent) {
    const list = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step) {
      e.preventDefault();
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      list.at(at < 0 && step < 0 ? -1 : (at + step) % list.length)?.focus();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      onclose();
    }
  }
</script>

<svelte:window onresize={onclose} onblur={onclose} />
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="cover" onclick={onclose} oncontextmenu={onclose}></div>
<div class="menu" role="menu" aria-label={label} tabindex="-1" onkeydown={keys} {@attach place}>
  {#if palette}
    <div class="palette" role="group" aria-label={palette.label}>
      {#each palette.colors as c (c.label)}
        <button class="color" role="menuitemradio" aria-checked={c.chosen} aria-label={c.label} title={c.label} style:--color={c.color} onclick={() => { onclose(); c.run(); }}></button>
      {/each}
    </div>
  {/if}
  {#each items as item (item.label)}
    <button class={{ red: item.danger, divider: item.divider }} role="menuitem" disabled={item.disabled} onclick={() => { onclose(); item.run(); }}>{item.label}{#if item.keys}<kbd>{item.keys}</kbd>{/if}</button>
  {/each}
</div>

<style>
  .cover { position: fixed; inset: 0; z-index: 30; }
  .menu { position: fixed; z-index: 31; display: grid; min-width: 190px; max-height: calc(100vh - 16px); overflow: auto; padding: 5px; background: var(--raised); border: 1px solid var(--line); border-radius: 9px; box-shadow: var(--shadow); outline: none; }
  button { text-align: left; padding: 4px 10px; }
  [role='menuitem'] { display: flex; justify-content: space-between; gap: 24px; white-space: nowrap; }
  kbd { font: inherit; color: var(--muted); }
  button:hover:not(:disabled), button:focus { background: var(--line); outline: none; }
  .palette { display: flex; gap: 2px; padding: 3px 5px 6px; margin-bottom: 5px; border-bottom: 1px solid var(--line); }
  .color { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; }
  .color::before { content: ''; width: 14px; height: 14px; border-radius: 50%; background: var(--color); }
  .color[aria-checked='true']::before { outline: 2px solid var(--ink); outline-offset: 2px; }
  .red { color: var(--danger); }
  .divider { margin-top: 5px; position: relative; }
  .divider::before { content: ''; position: absolute; inset: -3px 4px auto; border-top: 1px solid var(--line); }
</style>
