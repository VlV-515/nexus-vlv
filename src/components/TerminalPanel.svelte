<script lang="ts">
  import { ChevronDown, SquareTerminal, Trash2 } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { terminals } from '../lib/terminals.svelte';
  import { CARD_TERMINAL } from '../lib/workspace';
  import { untrack } from 'svelte';
  import Splitter from './Splitter.svelte';

  let { id, path }: { id: string; path: string } = $props();
  const card = $derived(app.card(path));
  const show = (host: HTMLElement) => untrack(() => terminals.attach(id, host, (e) => app.fail(e, path)));
</script>

<section aria-label="{t('terminal')} {app.name(path)}" class={{ sized: card.terminalHeight !== null }} style:--height="{card.terminalHeight ?? CARD_TERMINAL.normal}px">
  <Splitter label={t('resizePanel')} side="below" bind:value={() => card.terminalHeight ?? CARD_TERMINAL.normal, (height) => (card.terminalHeight = height)} {...CARD_TERMINAL} onreset={() => (card.terminalHeight = null)} />
  <header class="row muted">
    <SquareTerminal size={14} /><span class="cut">{t('terminal')}</span><span class="grow"></span>
    <button class="icon" aria-label={t('endTerminal')} title={t('endTerminal')} onclick={() => app.endTerminal(path)}><Trash2 size={13} /></button>
    <button class="icon" aria-label={t('hideTerminal')} title="{t('hideTerminal')} (⌃⌘J)" onclick={() => app.toggleTerminal(path)}><ChevronDown size={15} /></button>
  </header>
  <div class="host" {@attach show}></div>
</section>

<style>
  section { position: relative; border-top: 1px solid var(--line); background: var(--bg); border-radius: 0 0 9px 9px; height: var(--height); display: grid; grid-template-rows: auto minmax(0, 1fr); flex: none; }
  :global(.fixed) > section { flex: 1.3 1 0; height: auto; min-height: 0; }
  /* It gives way before the lists disappear. */
  :global(.fixed) > .sized { flex: 0 1 var(--height); }
  header { padding: 2px 6px 2px 11px; }
  .host { padding: 2px 4px 8px 11px; overflow: hidden; }
</style>
