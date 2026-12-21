<script lang="ts" module>
  export interface MenuItem {
    label: string;
    run: () => unknown;
    disabled?: boolean;
    danger?: boolean;
    /** Draws a line above. */
    divider?: boolean;
  }
</script>

<script lang="ts">
  import { Ellipsis } from '@lucide/svelte';

  let { label, items }: { label: string; items: MenuItem[] } = $props();
  let button: HTMLButtonElement;
  let place = $state<{ top: number; right: number; up: boolean } | null>(null);

  function toggle() {
    if (place) return (place = null);
    const r = button.getBoundingClientRect();
    const up = r.bottom + items.length * 29 + 20 > innerHeight;
    place = { top: up ? innerHeight - r.top + 4 : r.bottom + 4, right: innerWidth - r.right, up };
  }
  function keys(e: KeyboardEvent) {
    const list = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      list.at((list.indexOf(document.activeElement as HTMLButtonElement) + step) % list.length)?.focus();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      place = null;
      button.focus();
    }
  }
</script>

<svelte:window onresize={() => (place = null)} onblur={() => (place = null)} />
<button bind:this={button} class="icon" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!place} onclick={toggle}><Ellipsis size={16} /></button>
{#if place}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div class="cover" onclick={() => (place = null)}></div>
  <div class="menu" role="menu" tabindex="-1" style:right="{place.right}px" style:top={place.up ? null : `${place.top}px`} style:bottom={place.up ? `${place.top}px` : null} onkeydown={keys} {@attach (node) => node.querySelector<HTMLElement>('button:not(:disabled)')?.focus()}>
    {#each items as item (item.label)}
      <button class={{ red: item.danger, divider: item.divider }} role="menuitem" disabled={item.disabled} onclick={() => { place = null; item.run(); }}>{item.label}</button>
    {/each}
  </div>
{/if}

<style>
  .cover { position: fixed; inset: 0; z-index: 30; }
  .menu { position: fixed; z-index: 31; display: grid; min-width: 190px; padding: 5px; background: var(--raised); border: 1px solid var(--line); border-radius: 9px; box-shadow: var(--shadow); }
  .menu button { text-align: left; padding: 4px 10px; }
  .menu button:hover:not(:disabled), .menu button:focus { background: var(--line); outline: none; }
  .red { color: var(--danger); }
  .divider { margin-top: 5px; position: relative; }
  .divider::before { content: ''; position: absolute; inset: -3px 4px auto; border-top: 1px solid var(--line); }
</style>
