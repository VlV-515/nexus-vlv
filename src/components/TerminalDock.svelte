<script lang="ts">
  import { ChevronDown, ChevronUp, Plus, SquareTerminal, X } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { terminals } from '../lib/terminals.svelte';
  import { DOCK } from '../lib/workspace';
  import Splitter from './Splitter.svelte';

  /** Terminals that belong to no card. They are the same in every tab.
   *  Hidden, its header stays to show that they are still there. */
  const show = (id: string) => (host: HTMLElement) => untrack(() => terminals.attach(id, host, (e) => app.fail(e)));
</script>

<section aria-label={t('globalTerminals')} style:height={app.dock ? `min(${app.settings.dockHeight}px, 70vh)` : null}>
  {#if app.dock}<Splitter label={t('resizePanel')} side="below" bind:value={app.settings.dockHeight} {...DOCK} />{/if}
  <header class="row">
    <div class="row tabs">
      {#each app.globals as id (id)}
        <div class={['row', 'tab', { active: app.dock && id === app.activeGlobal }]}>
          <button class="row" aria-pressed={app.dock && id === app.activeGlobal} title={terminals.repo(id)} onclick={() => { app.activeGlobal = id; app.dock = true; }}><SquareTerminal size={14} />{app.terminalName(id)}</button>
          <button class="icon" aria-label="{t('endTerminal')}: {app.terminalName(id)}" title={t('endTerminal')} onclick={() => app.endGlobal(id)}><X size={13} /></button>
        </div>
      {/each}
    </div>
    <button class="icon" aria-label={t('newTerminal')} title={t('newTerminal')} onclick={() => app.addGlobal()}><Plus size={15} /></button>
    <span class="grow"></span>
    <button class="icon" aria-expanded={app.dock} aria-label={t(app.dock ? 'hidePanel' : 'showPanel')} title="{t(app.dock ? 'hidePanel' : 'showPanel')} (⌘J)" onclick={() => app.toggleDock()}>{#if app.dock}<ChevronDown size={16} />{:else}<ChevronUp size={16} />{/if}</button>
  </header>
  {#if app.dock}{#key app.activeGlobal}<div class="host" {@attach show(app.activeGlobal)}></div>{/key}{/if}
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
