<script lang="ts">
  import { ArrowDownToLine, ArrowDownUp, ArrowUpFromLine, CloudDownload, Columns3, FolderTree, GitBranch, Layers, LayoutDashboard, LayoutGrid, RectangleHorizontal, RefreshCw, SquareTerminal } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { followPointer } from '../lib/drag';
  import { t } from '../lib/i18n.svelte';
  import { LAYOUTS, SORTS, type Layout, type Sort } from '../lib/types';
  import { clamp, columnsFor, fillColumns, fillGrid, GAP, resizeFill } from '../lib/workspace';
  import type { MenuItem } from './MenuList.svelte';
  import RepoCard from './RepoCard.svelte';
  import ResizeHandles, { type Edges } from './ResizeHandles.svelte';

  /** Height of a grid row. Cards take as many as they need, so columns have no holes. */
  const UNIT = 4;

  let outer = $state({ width: 0, height: 0 });
  /** Without the padding around the cards. */
  const width = $derived(outer.width - 24);
  const height = $derived(outer.height - 14);
  let heights = $state<Record<string, number>>({});
  let dragged = $state<string | null>(null);
  let over = $state<string | null>(null);
  let refreshing = $state(false);
  const ICONS: Record<Layout, typeof LayoutGrid> = { auto: LayoutGrid, one: RectangleHorizontal, three: Columns3, free: LayoutDashboard };
  const layout = $derived(app.tab.layout);
  const cards = $derived(app.order.map(app.card));
  const columns = $derived(layout === 'free' ? columnsFor(width) : fillColumns(layout, cards.length, width));
  const input = $derived({ cards, columns, sizes: app.tab.sizes, width, height });
  /** `null` in the free layout, where each card has its own size. */
  const filled = $derived(layout === 'free' ? null : fillGrid(input));
  let grid: HTMLElement;
  /** Card being resized. Its handles stay until the pointer is released. */
  let resizing = $state.raw<{ path: string; edges: Edges } | null>(null);

  const edgesOf = (index: number): Edges => {
    if (filled) return filled.cells[index].edges;
    const across = columns > 1;
    const along = !cards[index].collapsed;
    return { left: across, right: across, top: along, bottom: along };
  };
  /** Returns how to resize a card from the size it has now. */
  function resizer(index: number, x: number, y: number): (dx: number, dy: number) => void {
    const { tab } = app;
    if (filled) {
      const start = $state.snapshot(input);
      const heights: number[] = [];
      for (let i = 0; i < cards.length; i += columns) heights.push((grid.children[i] as HTMLElement).offsetHeight);
      return (dx, dy) => {
        tab.sizes = resizeFill(start, heights, index, x, y, dx, dy);
      };
    }
    const card = cards[index];
    const cell = grid.children[index] as HTMLElement;
    const body = cell.querySelector<HTMLElement>('.content')?.offsetHeight ?? 0;
    const span = Math.min(card.span, columns);
    const start = cell.offsetWidth;
    const column = (start + GAP) / span;
    return (dx, dy) => {
      if (y && !card.collapsed && (card.height !== null || Math.abs(dy) > 4)) card.height = Math.max(120, Math.round(body + dy * y));
      if (x) card.span = clamp(Math.round((start + GAP + dx * x) / column), 1, columns);
    };
  }
  function drag(event: PointerEvent, path: string, index: number, x: number, y: number) {
    resizing = { path, edges: edgesOf(index) };
    followPointer(event, resizer(index, x, y), () => (resizing = null));
  }
  function reset(index: number) {
    if (filled) app.tab.sizes = null;
    else Object.assign(cards[index], { span: 1, height: null });
  }
  /** The same as dragging, for the card menu. */
  function sizeItems(index: number): MenuItem[] {
    const { left, right, top, bottom } = edgesOf(index);
    const STEP = 80;
    if (!filled) {
      const card = cards[index];
      const span = Math.min(card.span, columns);
      return [
        { label: t('wider'), run: () => (card.span = span + 1), disabled: span >= columns },
        { label: t('narrower'), run: () => (card.span = span - 1), disabled: span <= 1 },
        { label: t('fitContent'), run: () => (card.height = null), disabled: card.height === null },
      ];
    }
    const across = (by: number) => () => (right ? resizer(index, 1, 0)(by, 0) : resizer(index, -1, 0)(-by, 0));
    const along = (by: number) => () => (bottom ? resizer(index, 0, 1)(0, by) : resizer(index, 0, -1)(0, -by));
    return [
      { label: t('wider'), run: across(STEP), disabled: !left && !right },
      { label: t('narrower'), run: across(-STEP), disabled: !left && !right },
      { label: t('taller'), run: along(STEP), disabled: !top && !bottom },
      { label: t('shorter'), run: along(-STEP), disabled: !top && !bottom },
      { label: t('resetSizes'), run: () => reset(index), disabled: !app.tab.sizes },
    ];
  }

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
    <label class="row muted"><ArrowDownUp size={14} /><span class="text">{t('sortBy')}</span>
      <select class="field" value={app.tab.sort} onchange={(e) => app.setSort(e.currentTarget.value as Sort)}>
        {#each SORTS as sort (sort)}<option value={sort}>{t(`sort.${sort}`)}</option>{/each}
      </select>
    </label>
    {#if app.tab.repos.length > 1}
      <div class="batch row" role="group" aria-label={t('batchActions', { n: app.tab.repos.length })} title={t('batchActions', { n: app.tab.repos.length })}>
        <span class="muted text">{t('batchRepos', { n: app.tab.repos.length })}</span>
        <button class="icon" aria-label={t('batchBranch')} title={t('batchBranch')} onclick={() => app.openBatch('switch')}><GitBranch size={15} /></button>
        <button class="icon" aria-label={t('batch.fetch')} title={t('batch.fetch')} onclick={() => app.openBatch('fetch')}><CloudDownload size={15} /></button>
        <button class="icon" aria-label={t('batch.pull')} title={t('batch.pull')} onclick={() => app.openBatch('pull')}><ArrowDownToLine size={15} /></button>
        <button class="icon" aria-label={t('batch.push')} title={t('batch.push')} onclick={() => app.openBatch('push')}><ArrowUpFromLine size={15} /></button>
      </div>
    {/if}
    <span class="grow"></span>
    <div class="layouts row" role="group" aria-label={t('layout')}>
      {#each LAYOUTS as name (name)}
        {const Icon = ICONS[name]}
        <button class={['icon', { on: layout === name }]} aria-pressed={layout === name} aria-label={t(`layout.${name}`)} title={t(`layout.${name}`)} onclick={() => app.setLayout(name)}><Icon size={15} /></button>
      {/each}
    </div>
    {#if app.files}<button class="icon" aria-label={t('openFilesList')} onclick={() => app.showFiles()} title="{t('openFilesList')} (⇧⌘E)"><FolderTree size={15} /></button>{/if}
    <button class={['row', 'muted', { on: app.dock }]} aria-pressed={app.dock} title="{t('globalTerminals')} (⌘J)" onclick={() => app.toggleDock()}><SquareTerminal size={14} /><span class="text">{t('terminal')}</span></button>
    <button class="row muted" onclick={refresh} title="{t('refreshAll')} (⌘R)"><RefreshCw size={14} class={refreshing ? 'spin' : ''} /><span class="text">{t('refreshAll')}</span></button>
  </div>
  <div class="scroll" bind:clientWidth={outer.width} bind:clientHeight={outer.height}>
    <div
      class={['grid', { filled }]}
      bind:this={grid}
      style:grid-template-columns={filled?.columns ?? `repeat(${columns}, minmax(0, 1fr))`}
      style:grid-template-rows={filled?.rows}
      style:grid-auto-rows={filled ? null : `${UNIT}px`}
      style:column-gap={filled ? null : `${GAP}px`}
      style:row-gap={filled ? `${GAP}px` : null}
    >
      {#key app.tab.id}
        {#each app.order as path, index (path)}
          <div
            class={['cell', { over: over === path && dragged !== path, dragged: dragged === path }]}
           
           
            role="group"
            aria-label={app.name(path)}
            style:grid-column={filled ? filled.cells[index].column : `span ${Math.min(app.card(path).span, columns)}`}
            style:grid-row={filled ? filled.cells[index].row : `span ${Math.ceil(((heights[path] ?? 200) + GAP) / UNIT)}`}
            ondragover={(e) => { if (dragged) { e.preventDefault(); over = path; } }}
            ondrop={(e) => { e.preventDefault(); if (dragged && dragged !== path) app.moveCard(dragged, path); dragged = over = null; }}
          >
            <div class="size" {@attach measure(path)}>
              <RepoCard {path} fill={!!filled} sizes={sizeItems(index)} onDrag={(on) => { dragged = on ? path : null; if (!on) over = null; }} />
              <ResizeHandles edges={resizing?.path === path ? resizing.edges : edgesOf(index)} ondrag={(e, x, y) => drag(e, path, index, x, y)} onreset={() => reset(index)} />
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
  .bar { padding: 8px 12px; container-type: inline-size; }
  .batch { flex: none; gap: 1px; padding: 0 3px; border: 1px solid var(--line); border-radius: 7px; }
  .batch .text { padding: 0 5px; }
  .layouts { gap: 1px; margin-right: 6px; }
  @container (max-width: 640px) { .text { display: none; } }
  .on { background: var(--raised); color: var(--ink); }
  select { width: auto; color: var(--ink); }
  .scroll { overflow: auto; padding: 2px 12px 0; }
  .grid { display: grid; }
  /* A definite height is what lets the rows share the window. */
  .filled { height: calc(100% - 12px); margin: 0 -6px; }
  /* Half a gap at each side, because rows do not share their columns. */
  .filled > .cell { padding: 0 6px; }
  .size { position: relative; }
  .filled .size { height: 100%; }
  .cell { border-radius: 10px; }
  .over > div { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 10px; }
  .dragged { opacity: 0.5; }
  .empty { display: grid; justify-items: center; gap: 10px; padding: 16vh 20px; text-align: center; color: var(--muted); }
  .empty h2 { color: var(--ink); font-size: 18px; }
</style>
