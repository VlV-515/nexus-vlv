<script lang="ts">
  import { SquareTerminal, Trash2, X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { terminals } from '../lib/terminals.svelte';
  import { untrack } from 'svelte';

  let { id, path }: { id: string; path: string } = $props();
  const show = (host: HTMLElement) => untrack(() => terminals.attach(id, host, (e) => app.fail(e, path)));
</script>

<section aria-label="{t('terminal')} {app.name(path)}">
  <header class="row muted">
    <SquareTerminal size={14} /><span class="cut">{t('terminal')}</span><span class="grow"></span>
    <button class="icon" aria-label={t('endTerminal')} title={t('endTerminal')} onclick={() => app.endTerminal(path)}><Trash2 size={13} /></button>
    <button class="icon" aria-label={t('hideTerminal')} title={t('hideTerminal')} onclick={() => (app.card(path).terminal = false)}><X size={14} /></button>
  </header>
  <div class="host" {@attach show}></div>
</section>

<style>
  section { border-top: 1px solid var(--line); background: var(--bg); border-radius: 0 0 9px 9px; height: 260px; display: grid; grid-template-rows: auto minmax(0, 1fr); flex: none; }
  :global(.fixed) > section { flex: 1.3 1 0; height: auto; min-height: 0; }
  header { padding: 2px 6px 2px 11px; }
  .host { padding: 2px 4px 8px 11px; overflow: hidden; }
</style>
