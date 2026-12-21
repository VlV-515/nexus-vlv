<script lang="ts">
  import { ArrowUp, ChevronDown, ChevronRight, Cloud } from '@lucide/svelte';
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
      <button class={['commit', { local: scope === 'unpushed' }]} aria-expanded={expanded} title="{commit.short} · {commit.author}&#10;{commit.subject}{commit.refs ? `\n${commit.refs}` : ''}" onclick={() => toggle(commit)}>
        <span class="chevron">{#if expanded}<ChevronDown size={13} />{:else}<ChevronRight size={13} />{/if}</span>
        {#if scope === 'unpushed'}<ArrowUp size={14} />{:else}<Cloud size={14} />{/if}
        <span class="cut grow">{commit.subject}</span>
        <span class="muted when">{ago(commit.time)}</span>
      </button>
      {#if detail}<CommitFiles {path} {commit} {detail} />{/if}
    {/each}
    {#if page.hasMore}<button class="more" disabled={loading} onclick={more}>{t('more')}</button>{/if}
  </section>
{/if}

<style>
  h4 { padding: 6px 12px 0; font-weight: 600; color: var(--muted); font-size: 1em; gap: 5px; min-height: 30px; }
  .total { font-weight: 400; }
  .commit { display: flex; width: 100%; align-items: center; gap: 6px; text-align: left; border-radius: 0; padding: 3px 12px 3px 6px; }
  .commit :global(svg) { color: var(--muted); }
  .local > :global(svg) { color: var(--accent-ink); }
  .chevron { display: flex; flex: none; }
  .when { font-size: 0.92em; white-space: nowrap; }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
