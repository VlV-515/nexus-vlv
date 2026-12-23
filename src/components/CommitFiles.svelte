<script lang="ts">
  import { List, ListTree } from '@lucide/svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { app } from '../lib/app.svelte';
  import { LETTER, splitPath, STEP } from '../lib/files';
  import { t } from '../lib/i18n.svelte';
  import type { Commit, CommitDetail } from '../lib/types';
  import { changeRows } from '../lib/workspace';
  import FileIcon from './FileIcon.svelte';
  import FolderRow from './FolderRow.svelte';

  let { path, commit, detail }: { path: string; commit: Commit; detail: CommitDetail } = $props();
  let shown = $state(STEP);
  const tree = $derived(app.settings.commitsTree);
  const closed = new SvelteSet<string>();
  const rows = $derived(tree ? changeRows(detail.files, closed) : detail.files.map((file, index) => ({ folder: false as const, path: file.path, name: splitPath(file.path)[0], depth: 0, file, index })));
  const indent = (depth: number) => `${14 + depth * 14}px`;
  const sum = (key: 'added' | 'removed') => detail.files.reduce((n, f) => n + (f[key] ?? 0), 0);
</script>

<div class="files" role="group" aria-label={commit.subject}>
  <p class="row muted summary">
    <span>{detail.files.length === 1 ? t('oneFile') : t('files', { n: detail.files.length })}</span>
    <span class="plus">+{sum('added')}</span><span class="minus">−{sum('removed')}</span><span class="grow"></span>
    <button class="icon" aria-label={t(tree ? 'viewAsList' : 'viewAsTree')} title={t(tree ? 'viewAsList' : 'viewAsTree')} onclick={() => (app.settings.commitsTree = !tree)}>{#if tree}<List size={14} />{:else}<ListTree size={14} />{/if}</button>
  </p>
  {#each rows.slice(0, shown) as row (row.folder ? `${row.path}/` : row.path)}
    {#if row.folder}
      <FolderRow path={row.path} name={row.name} open={!closed.has(row.path)} indent={indent(row.depth)} ontoggle={() => { if (!closed.delete(row.path)) closed.add(row.path); }} />
    {:else}
    {const { file, name, index } = $derived(row)}
    <button class="file" style:padding-left={indent(row.depth)} title={file.from ? `${file.from} → ${file.path}` : file.path} onclick={() => app.openCommit(path, commit, detail, index)}>
      <FileIcon path={file.path} />
      <span class={['name', { gone: file.kind === 'deleted' }]}>{name}</span><span class="cut muted folder">{tree ? '' : splitPath(file.path)[1]}</span>
      {#if file.added !== null}<span class="lines"><span class="plus">+{file.added}</span> <span class="minus">−{file.removed}</span></span>{/if}
      <b class="kind {file.kind}">{LETTER[file.kind]}</b>
    </button>
    {/if}
  {/each}
  {#if rows.length > shown}<button class="more" onclick={() => (shown += STEP)}>{t('more')} ({rows.length - shown})</button>{/if}
</div>

<style>
  .files { margin: 0 0 4px 12px; border-left: 1px solid var(--line); }
  .summary { padding: 1px 12px 1px 14px; font-size: 0.92em; }
  .summary .icon { height: 22px; }
  .file { display: flex; width: 100%; align-items: center; gap: 7px; text-align: left; border-radius: 0; padding: 2px 12px 2px 14px; }
  .name { white-space: nowrap; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
  .folder { flex: 1 4 0; font-size: 0.92em; }
  .gone { text-decoration: line-through; }
  .lines { font-size: 0.92em; white-space: nowrap; }
  .lines, .summary { font-variant-numeric: tabular-nums; }
  .plus { color: var(--added); } .minus { color: var(--removed); }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
