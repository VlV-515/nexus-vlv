<script lang="ts">
  import { Check, FileCode, Minus, Plus, Undo2 } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import type { FileChange, FileKind } from '../lib/types';

  let { path, type, files }: { path: string; type: 'staged' | 'worktree' | 'conflict'; files: FileChange[] } = $props();

  const LETTER: Record<FileKind, string> = { modified: 'M', added: 'A', deleted: 'D', renamed: 'R', copied: 'C', type: 'T', untracked: 'U', conflict: '!' };
  const STEP = 200;
  let shown = $state(STEP);
  const title = $derived(t(type === 'staged' ? 'staged' : type === 'conflict' ? 'conflicts' : 'changes'));
  const split = (p: string) => {
    const cut = p.lastIndexOf('/') + 1;
    return [p.slice(cut), p.slice(0, Math.max(0, cut - 1))];
  };
</script>

{#if files.length}
  <section>
    <h4 class="row"><span>{title}</span><span class="total">{files.length}</span><span class="grow"></span>
      {#if type === 'worktree'}
        <button class="icon" aria-label={t('discardAll')} title={t('discardAll')} onclick={() => app.discard(path, files)}><Undo2 size={14} /></button>
        <button class="icon" aria-label={t('stageAll')} title={t('stageAll')} onclick={() => app.stage(path, files)}><Plus size={15} /></button>
      {:else if type === 'staged'}
        <button class="icon" aria-label={t('unstageAll')} title={t('unstageAll')} onclick={() => app.unstage(path, files)}><Minus size={15} /></button>
      {/if}
    </h4>
    {#each files.slice(0, shown) as file, index (file.path)}
      {const [name, folder] = $derived(split(file.path))}
      <div class="item">
        <button class="open" title={file.from ? `${file.from} → ${file.path}` : file.path} onclick={() => app.openFile(path, type, files, index)}>
          <FileCode size={14} /><span class={['name', { gone: file.kind === 'deleted' }]}>{name}</span><span class="cut muted folder">{folder}</span>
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
        <b class={file.kind}>{LETTER[file.kind]}</b>
      </div>
    {/each}
    {#if files.length > shown}<button class="more" onclick={() => (shown += STEP)}>{t('more')} ({files.length - shown})</button>{/if}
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
  .open :global(svg) { color: var(--muted); }
  .name { white-space: nowrap; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
  .folder { flex: 1 4 0; font-size: 0.92em; }
  .gone { text-decoration: line-through; }
  .actions { display: flex; }
  .actions .icon { height: 24px; }
  b { width: 16px; text-align: right; font-size: 0.92em; color: var(--modified); }
  .added, .untracked { color: var(--added); }
  .deleted, .conflict { color: var(--removed); }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
