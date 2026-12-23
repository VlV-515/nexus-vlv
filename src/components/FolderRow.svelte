<script lang="ts">
  import { ChevronDown, ChevronRight } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import FileIcon from './FileIcon.svelte';

  /** Folder in a tree of changed files. */
  interface Props {
    path: string;
    name: string;
    open: boolean;
    indent: string;
    ontoggle: () => void;
    actions?: Snippet;
  }
  let { path, name, open, indent, ontoggle, actions }: Props = $props();
</script>

<div class="item">
  <button aria-expanded={open} aria-label="{t(open ? 'collapse' : 'expand')}: {name}" title={path} style:padding-left={indent} onclick={ontoggle}>
    {#if open}<ChevronDown size={13} />{:else}<ChevronRight size={13} />{/if}<FileIcon {path} folder {open} /><span class="cut">{name}</span>
  </button>
  {#if actions}<span class="actions">{@render actions()}</span>{/if}
</div>

<style>
  /* The empty end lines its buttons up with those of the files, which have a letter. */
  .item { display: flex; align-items: center; padding-right: 28px; }
  .item:hover, .item:focus-within { background: var(--raised); }
  button { flex: 1; display: flex; align-items: center; gap: 5px; text-align: left; border-radius: 0; padding: 3px 4px 3px 0; color: var(--muted); }
  button:hover { background: none; }
  .actions { display: flex; }
  .actions :global(.icon) { height: 24px; }
</style>
