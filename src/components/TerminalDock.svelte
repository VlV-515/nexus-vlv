<script lang="ts">
  import { ChevronDown, Plus, SquareTerminal, X } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { terminals } from '../lib/terminals.svelte';
  import { DOCK } from '../lib/workspace';
  import Splitter from './Splitter.svelte';

  /** Terminals that belong to no card. They are the same in every tab. */
  const show = (id: string) => (host: HTMLElement) => untrack(() => terminals.attach(id, host, (e) => app.fail(e)));
</script>

<section aria-label={t('globalTerminals')} style:height="min({app.settings.dockHeight}px, 70vh)">
  <Splitter label={t('resizePanel')} side="below" bind:value={app.settings.dockHeight} {...DOCK} />
  <header class="row">
    <div class="row tabs">
      {#each app.globals as id (id)}
        <div class={['row', 'tab', { active: id === app.activeGlobal }]}>
          <button class="row" aria-pressed={id === app.activeGlobal} title={terminals.repo(id)} onclick={() => (app.activeGlobal = id)}><SquareTerminal size={14} />{app.terminalName(id)}</button>
          <button class="icon" aria-label="{t('endTerminal')}: {app.terminalName(id)}" title={t('endTerminal')} onclick={() => app.endGlobal(id)}><X size={13} /></button>
        </div>
      {/each}
    </div>
    <button class="icon" aria-label={t('newTerminal')} title={t('newTerminal')} onclick={() => app.addGlobal()}><Plus size={15} /></button>
    <span class="grow"></span>
    <button class="icon" aria-label={t('hidePanel')} title="{t('hidePanel')} (⌘J)" onclick={() => (app.dock = false)}><ChevronDown size={16} /></button>
  </header>
  {#key app.activeGlobal}<div class="host" {@attach show(app.activeGlobal)}></div>{/key}
</section>

<style>
  section { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); background: var(--bg); border-top: 1px solid var(--line); }
  header { padding: 3px 12px 3px 8px; background: var(--panel); }
  .tabs { gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .tab { flex: none; gap: 0; border-radius: 6px; color: var(--muted); }
  .tab .icon { width: 22px; }
  .active { background: var(--raised); color: var(--ink); }
  .host { padding: 4px 4px 8px 12px; overflow: hidden; }
</style>
