<script lang="ts">
  import { ArrowDownUp, Layers, RefreshCw, SquareTerminal } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { SORTS, type Sort } from '../lib/types';
  import { columnsFor } from '../lib/workspace';
  import RepoCard from './RepoCard.svelte';

  /** Height of a grid row. Cards take as many as they need, so columns have no holes. */
  const UNIT = 4;
  const GAP = 12;

  let width = $state(0);
  let heights = $state<Record<string, number>>({});
  let dragged = $state<string | null>(null);
  let over = $state<string | null>(null);
  let refreshing = $state(false);
  const columns = $derived(columnsFor(width));

  function measure(path: string) {
    return (node: HTMLElement) => {
      let frame = 0;
      // Placing the card in the same pass that measured it would restart the observer.
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => (heights[path] = node.offsetHeight));
      });
      observer.observe(node);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
      };
    };
  }
  async function refresh() {
    refreshing = true;
    await app.refreshAll();
    refreshing = false;
  }
</script>

<div class="area">
  <div class="bar row">
    <label class="row muted"><ArrowDownUp size={14} />{t('sortBy')}
      <select class="field" value={app.tab.sort} onchange={(e) => app.setSort(e.currentTarget.value as Sort)}>
        {#each SORTS as sort (sort)}<option value={sort}>{t(`sort.${sort}`)}</option>{/each}
      </select>
    </label>
    <span class="grow"></span>
    <button class={['row', 'muted', { on: app.dock }]} aria-pressed={app.dock} title="{t('globalNote')} (⌘J)" onclick={() => app.toggleDock()}><SquareTerminal size={14} />{t('terminal')}</button>
    <button class="row muted" onclick={refresh} title="⌘R"><RefreshCw size={14} class={refreshing ? 'spin' : ''} />{t('refreshAll')}</button>
  </div>
  <div class="scroll">
    <div class="grid" bind:clientWidth={width} style:grid-template-columns="repeat({columns}, minmax(0, 1fr))" style:grid-auto-rows="{UNIT}px" style:column-gap="{GAP}px">
      {#key app.tab.id}
        {#each app.order as path (path)}
          <div
            class={['cell', { over: over === path && dragged !== path, dragged: dragged === path }]}
           
           
            role="group"
            aria-label={app.name(path)}
            style:grid-column="span {Math.min(app.card(path).span, columns)}"
            style:grid-row="span {Math.ceil(((heights[path] ?? 200) + GAP) / UNIT)}"
            ondragover={(e) => { if (dragged) { e.preventDefault(); over = path; } }}
            ondrop={(e) => { e.preventDefault(); if (dragged && dragged !== path) app.moveCard(dragged, path); dragged = over = null; }}
          >
            <div {@attach measure(path)}>
              <RepoCard {path} {columns} onDrag={(on) => { dragged = on ? path : null; if (!on) over = null; }} />
            </div>
          </div>
        {/each}
      {/key}
    </div>
    {#if !app.tab.repos.length}
      <div class="empty">
        <Layers size={40} strokeWidth={1.3} />
        <h2>{t('emptyTabTitle')}</h2>
        <p>{t(app.projects.length ? 'emptyTab' : 'emptyStart')}</p>
        {#if !app.projects.length}<button class="primary" onclick={() => app.addProject()}>{t('addProject')}</button>{/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .area { display: grid; grid-template-rows: auto minmax(0, 1fr); }
  .bar { padding: 8px 12px; }
  .on { background: var(--raised); color: var(--ink); }
  select { width: auto; color: var(--ink); }
  .scroll { overflow: auto; padding: 2px 12px 0; }
  .grid { display: grid; }
  .cell { border-radius: 10px; }
  .over > div { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px; }
  .dragged { opacity: 0.5; }
  .empty { display: grid; justify-items: center; gap: 10px; padding: 16vh 20px; text-align: center; color: var(--muted); }
  .empty h2 { color: var(--ink); font-size: 18px; }
</style>
