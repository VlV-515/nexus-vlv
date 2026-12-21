<script lang="ts">
  import { ArrowUp, Cloud } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { ago, t } from '../lib/i18n.svelte';
  import type { LogPage, LogScope } from '../lib/types';

  let { path, scope, page }: { path: string; scope: LogScope; page?: LogPage } = $props();
  let loading = $state(false);
  const total = $derived(scope === 'unpushed' ? (app.repos[path]?.status?.ahead ?? 0) : 0);

  async function more() {
    loading = true;
    await app.moreLogs(path, scope);
    loading = false;
  }
</script>

{#if page?.commits.length}
  <section>
    <h4 class="row"><span>{t(scope)}</span>{#if total}<span class="total">{total}</span>{/if}</h4>
    {#each page.commits as commit (commit.id)}
      <button class={['commit', { local: scope === 'unpushed' }]} title="{commit.short} · {commit.author}&#10;{commit.subject}{commit.refs ? `\n${commit.refs}` : ''}" onclick={() => app.openCommit(path, commit.id, `${commit.short} ${commit.subject}`)}>
        {#if scope === 'unpushed'}<ArrowUp size={14} />{:else}<Cloud size={14} />{/if}
        <span class="cut grow">{commit.subject}</span>
        <span class="muted when">{ago(commit.time)}</span>
      </button>
    {/each}
    {#if page.hasMore}<button class="more" disabled={loading} onclick={more}>{t('more')}</button>{/if}
  </section>
{/if}

<style>
  h4 { padding: 6px 12px 0; font-weight: 600; color: var(--muted); font-size: 1em; gap: 5px; min-height: 30px; }
  .total { font-weight: 400; }
  .commit { display: flex; width: 100%; align-items: center; gap: 7px; text-align: left; border-radius: 0; padding: 3px 12px; }
  .commit :global(svg) { color: var(--muted); }
  .local :global(svg) { color: var(--accent-ink); }
  .when { font-size: 0.92em; white-space: nowrap; }
  .more { margin: 4px 8px; color: var(--accent-ink); }
</style>
