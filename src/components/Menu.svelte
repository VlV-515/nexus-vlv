<script lang="ts">
  import { Ellipsis } from '@lucide/svelte';
  import MenuList, { type Anchor, type MenuItem, type Palette } from './MenuList.svelte';

  let { label, items, palette }: { label: string; items: MenuItem[]; palette?: Palette } = $props();
  let button: HTMLButtonElement;
  let anchor = $state.raw<Anchor | null>(null);

  function close() {
    anchor = null;
    button.focus();
  }
</script>

<button bind:this={button} class="icon" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={!!anchor} onclick={() => (anchor = button.getBoundingClientRect())}><Ellipsis size={16} /></button>
{#if anchor}<MenuList {label} {items} {palette} {anchor} align="right" onclose={close} />{/if}
