<script lang="ts">
  import { Check, List, ListTree, Minus, Plus, Undo2 } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { LETTER, splitPath, STEP } from '../lib/files';
  import { t } from '../lib/i18n.svelte';
  import type { FileChange } from '../lib/types';
  import { changeRows } from '../lib/workspace';
  import { SvelteSet } from 'svelte/reactivity';
  import FileIcon from './FileIcon.svelte';
  import FolderRow from './FolderRow.svelte';

  let { path, type, files }: { path: string; type: 'staged' | 'worktree' | 'conflict'; files: FileChange[] } = $props();

  let shown = $state(STEP);
  const tree = $derived(app.settings.changesTree);
  const closed = new SvelteSet<string>();
  const rows = $derived(tree ? changeRows(files, closed) : files.map((file, index) => ({ folder: false as const, path: file.path, name: splitPath(file.path)[0], depth: 0, file, index })));
  const indent = (depth: number) => `${12 + depth * 14}px`;
  const title = $derived(t(type === 'staged' ? 'staged' : type === 'conflict' ? 'conflicts' : 'changes'));
</script>

{#if files.length}
  <section>
    <h4 class="row"><span>{title}</span><span class="total">{files.length}</span><span class="grow"></span>
      <button class="icon" aria-label={t(tree ? 'viewAsList' : 'viewAsTree')} title={t(tree ? 'viewAsList' : 'viewAsTree')} onclick={() => (app.settings.changesTree = !tree)}>{#if tree}<List size={14} />{:else}<ListTree size={14} />{/if}</button>
      {#if type === 'worktree'}
        <button class="icon" aria-label={t('discardAll')} title={t('discardAll')} onclick={() => app.discard(path, files)}><Undo2 size={14} /></button>
        <button class="icon" aria-label={t('stageAll')} title={t('stageAll')} onclick={() => app.stage(path, files)}><Plus size={15} /></button>
      {:else if type === 'staged'}
        <button class="icon" aria-label={t('unstageAll')} title={t('unstageAll')} onclick={() => app.unstage(path, files)}><Minus size={15} /></button>
      {/if}
    </h4>
    {#each rows.slice(0, shown) as row (row.folder ? `${row.path}/` : row.path)}
      {#if row.folder}
        <FolderRow path={row.path} name={row.name} open={!closed.has(row.path)} indent={indent(row.depth)} ontoggle={() => { if (!closed.delete(row.path)) closed.add(row.path); }}>
          {#snippet actions()}
            {#if type === 'worktree'}
              <button class="icon" aria-label="{t('discard')}: {row.name}" title={t('discard')} onclick={() => app.discard(path, row.files)}><Undo2 size={14} /></button>
              <button class="icon" aria-label="{t('stage')}: {row.name}" title={t('stage')} onclick={() => app.stage(path, row.files)}><Plus size={15} /></button>
            {:else if type === 'staged'}
              <button class="icon" aria-label="{t('unstage')}: {row.name}" title={t('unstage')} onclick={() => app.unstage(path, row.files)}><Minus size={15} /></button>
            {/if}
          {/snippet}
        </FolderRow>
      {:else}
      {const { file, name, index } = $derived(row)}
      <div class="item">
        <button class="open" style:padding-left={indent(row.depth)} title={file.from ? `${file.from} → ${file.path}` : file.path} onclick={() => app.openFile(path, type, files, index)}>
          <FileIcon path={file.path} /><span class={['name', { gone: file.kind === 'deleted' }]}>{name}</span><span class="cut muted folder">{tree ? '' : splitPath(file.path)[1]}</span>
        </button>
        <span class="actions">
          {#if type === 'worktree'}
            <button class="icon" aria-label="{t('discard')}: {name}" title={t('discard')} onclick={() => app.discard(path, [file])}><Undo2 size={14} /></button>
            <button class="icon" aria-label="{t('stage')}: {name}" title={t('stage')} onclick={() => app.stage(path, [file])}><Plus size={15} /></button>
          {:else if type === 'staged'}
            <button class="icon" aria-label="{t('unstage')}: {name}" title={t('unstage')} onclick={() => app.unstage(path, [file])}><Minus size={15} /></button>
          {:else}
            <button class="icon" aria-label="{t('markResolved')}: {name}" title={t('markResolved')} onclick={() => app.stage(path, [file])}><Check size={15} /></button>
          {/if}
        </span>
        <b class="kind {file.kind}">{LETTER[file.kind]}</b>
      </div>
      {/if}
    {/each}
    {#if rows.length > shown}<button class="more" onclick={() => (shown += STEP)}>{t('more')} ({rows.length - shown})</button>{/if}
  </section>
{/if}

<style>
  h4 { padding: 6px 6px 0 12px; font-weight: 600; color: var(--muted); font-size: 1em; gap: 5px; min-height: 30px; }
  h4 .icon { width: 24px; height: 22px; }
  .total { font-weight: 400; font-variant-numeric: tabular-nums; }
  .item { display: flex; align-items: center; padding-right: 12px; }
  .item:hover, .item:focus-within { background: var(--raised); }
  .open { flex: 1; display: flex; align-items: center; gap: 7px; text-align: left; border-radius: 0; padding: 3px 4px 3px 12px; }
  .open:hover { background: none; }
  .name { white-space: nowrap; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
  .folder { flex: 1 4 0; font-size: 0.92em; }
  .gone { text-decoration: line-through; }
  .actions { display: flex; }
  .actions .icon { height: 24px; }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
