<script lang="ts">
  import { ArrowUp, ChevronDown, ChevronRight, Cloud, Hash, MessageSquareText, Undo2 } from '@lucide/svelte';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { ago, t } from '../lib/i18n.svelte';
  import type { Commit, CommitDetail, LogPage, LogScope } from '../lib/types';
  import CommitFiles from './CommitFiles.svelte';

  let { path, scope, page }: { path: string; scope: LogScope; page?: LogPage } = $props();
  let loading = $state(false);
  /** Commits showing their files; `null` while they are being read. */
  let open = $state<Record<string, CommitDetail | null>>({});
  const total = $derived(scope === 'unpushed' ? (app.repos[path]?.status?.ahead ?? 0) : 0);

  async function more() {
    loading = true;
    await app.moreLogs(path, scope);
    loading = false;
  }

  async function toggle({ id }: Commit) {
    if (id in open) {
      delete open[id];
      return;
    }
    open[id] = null;
    try {
      const detail = await api.commitDetail(path, id);
      // It may have been closed in the meantime.
      if (id in open) open[id] = detail;
    } catch (error) {
      delete open[id];
      app.fail(error, path);
    }
  }
</script>

{#if page?.commits.length}
  <section>
    <h4 class="row"><span>{t(scope)}</span>{#if total}<span class="total">{total}</span>{/if}</h4>
    {#each page.commits as commit (commit.id)}
      {const expanded = $derived(commit.id in open)}
      {const detail = $derived(open[commit.id])}
      <div class="item">
      <button class={['commit', { local: scope === 'unpushed' }]} aria-expanded={expanded} title="{commit.short} · {commit.author}&#10;{commit.subject}{commit.refs ? `\n${commit.refs}` : ''}" onclick={() => toggle(commit)}>
        <span class="chevron">{#if expanded}<ChevronDown size={13} />{:else}<ChevronRight size={13} />{/if}</span>
        {#if scope === 'unpushed'}<ArrowUp size={14} />{:else}<Cloud size={14} />{/if}
        <span class="cut grow">{commit.subject}</span>
        <span class="muted when">{ago(commit.time)}</span>
      </button>
      <span class="actions">
        {#if commit.id === app.repos[path]?.status?.head}
          <button class="icon" disabled={!!app.repos[path].busy} aria-label="{t('undoCommit')}: {commit.subject}" title={t('undoCommit')} onclick={() => app.undoCommit(path, commit, scope === 'pushed')}><Undo2 size={14} /></button>
        {/if}
        <button class="icon" aria-label="{t('copySha')}: {commit.short}" title="{t('copySha')} ({commit.short})" onclick={() => app.copy(commit.id, t('shaCopied', { id: commit.short }))}><Hash size={14} /></button>
        <button class="icon" aria-label="{t('copyCommitMessage')}: {commit.subject}" title={t('copyCommitMessage')} onclick={() => app.copyMessage(path, commit.id)}><MessageSquareText size={14} /></button>
      </span>
      </div>
      {#if detail}<CommitFiles {path} {commit} {detail} />{/if}
    {/each}
    {#if page.hasMore}<button class="more" disabled={loading} onclick={more}>{t('more')}</button>{/if}
  </section>
{/if}

<style>
  h4 { padding: 6px 12px 0; font-weight: 600; color: var(--muted); font-size: 1em; gap: 5px; min-height: 30px; }
  .total { font-weight: 400; }
  .item { position: relative; display: flex; }
  .item:hover, .item:focus-within { background: var(--raised); }
  .item:hover .when, .item:focus-within .when { display: none; }
  .item:hover .commit, .item:focus-within .commit { padding-right: 90px; }
  .item:hover .actions, .item:focus-within .actions { opacity: 1; pointer-events: auto; }
  /* Over the date, so that rows do not move. Invisible, but still reachable with the keyboard. */
  .actions { position: absolute; right: 8px; top: 0; bottom: 0; display: flex; align-items: center; opacity: 0; pointer-events: none; }
  .actions .icon { height: 24px; }
  .actions .icon:hover:not(:disabled) { background: var(--line); }
  .commit { display: flex; width: 100%; align-items: center; gap: 6px; text-align: left; border-radius: 0; padding: 3px 12px 3px 6px; }
  .commit :global(svg) { color: var(--muted); }
  .local > :global(svg) { color: var(--accent-ink); }
  .chevron { display: flex; flex: none; }
  .when { font-size: 0.92em; white-space: nowrap; }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
