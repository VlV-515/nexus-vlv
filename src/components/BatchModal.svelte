<script lang="ts">
  import { CircleCheck, CircleMinus, RefreshCw, TriangleAlert, X } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app, type Batch } from '../lib/app.svelte';
  import { planCreate, planSwitch, planSync, sharedBranches, type Plan } from '../lib/batch';
  import { t } from '../lib/i18n.svelte';
  import type { Branch } from '../lib/types';
  import Modal from './Modal.svelte';

  let { batch }: { batch: Batch } = $props();
  const branching = $derived(batch.action === 'switch' || batch.action === 'create');
  let text = $state('');
  let base = $state('');
  let branches = $state.raw<Record<string, Branch[]>>({});
  let problems = $state<Record<string, string>>({});
  const name = $derived(text.trim());

  $effect(() => {
    if (!untrack(() => branching)) return;
    for (const { path } of untrack(() => batch.repos)) {
      api.branches(path).then(
        (list) => (branches = { ...branches, [path]: list }),
        (e) => (problems[path] = app.errorText(asError(e), path)),
      );
    }
  });

  function plan(path: string): Plan | null {
    const { status, error } = app.repo(path);
    if (error || !status) return null;
    if (batch.action === 'fetch' || batch.action === 'pull' || batch.action === 'push') return planSync(batch.action, status);
    const list = branches[path];
    if (!list) return null;
    return batch.action === 'switch' ? planSwitch(list, name) : planCreate(list, name, base, status.branch ?? status.head?.slice(0, 7) ?? 'HEAD');
  }
  const plans = $derived(new Map(batch.repos.map((r) => [r.path, plan(r.path)] as const)));
  const ready = $derived(batch.repos.filter((r) => r.chosen && plans.get(r.path)?.run).length);
  const lists = $derived(Object.values(branches));
  const matches = $derived(sharedBranches(lists).filter((b) => b.name.toLowerCase().includes(name.toLowerCase())).slice(0, 100));
  const bases = $derived(sharedBranches(lists, true));
  const failed = $derived(batch.repos.filter((r) => r.state === 'failed').length);
  const title = $derived(t(`batch.${batch.action}`));

  const close = () => (app.batch = null);
  function start() {
    if (ready && !batch.started) void app.runBatch(batch, plans, name);
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // A partial name is completed first, so nothing runs on a guess.
    if (batch.action === 'switch' && name && matches[0] && !matches.some((b) => b.name === name)) text = matches[0].name;
    else start();
  }
  function noteOf(path: string) {
    const p = plans.get(path);
    if (p) return t(p.note, p.values);
    const { error } = app.repo(path);
    return error ? app.errorText(error, path) : (problems[path] ?? '…');
  }
</script>

<Modal label={title} width="660px" quiet={!branching} onclose={close}>
  <div class="content">
    <header class="row"><h2 class="grow">{title}</h2><button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={close}><X size={17} /></button></header>
    {#if branching && !batch.started}
      <div class="modes row" role="group" aria-label={t('switchBranch')}>
        {#each ['switch', 'create'] as const as mode (mode)}
          <button aria-pressed={batch.action === mode} onclick={() => (batch.action = mode)}>{t(mode === 'switch' ? 'switchBranch' : 'createBranch')}</button>
        {/each}
      </div>
      {const label = $derived(t(batch.action === 'create' ? 'newBranchName' : 'findBranch'))}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="field" autofocus bind:value={text} placeholder={label} aria-label={label} spellcheck="false" autocapitalize="off" autocomplete="off" onkeydown={keys} />
      {#if batch.action === 'switch'}
        <div class="names" role="group" aria-label={t('findBranch')}>
          {#each matches as b (b.name)}
            <button class="row" aria-pressed={b.name === name} onclick={() => (text = b.name)}><span class="cut grow">{b.name}</span><span class="muted">{t('batchCount', { n: b.count, total: batch.repos.length })}</span></button>
          {:else}
            {#if lists.length}<p class="muted none">{t('noBranches')}</p>{/if}
          {/each}
        </div>
      {:else}
        <label class="row base"><span class="muted">{t('createBranchFrom')}</span>
          <select class="field" bind:value={base}>
            <option value="">{t('batchCurrent')}</option>
            {#each bases as b (b.name)}<option value={b.name}>{b.name} ({t('batchCount', { n: b.count, total: batch.repos.length })})</option>{/each}
          </select>
        </label>
      {/if}
    {/if}

    <ul>
      {#each batch.repos as repo (repo.path)}
        {const runs = $derived(!!plans.get(repo.path)?.run)}
        {const changes = $derived(app.changes(repo.path))}
        <li style:--project={app.color(app.projectOf(repo.path))}>
          <label class={['row', { off: !batch.started && (!runs || !repo.chosen) }]}>
            {#if !batch.started}
              <input type="checkbox" checked={runs && repo.chosen} disabled={!runs} onchange={(e) => (repo.chosen = e.currentTarget.checked)} />
            {:else}
              <span class="sign {repo.state}">{#if repo.state === 'done'}<CircleCheck size={16} />{:else if repo.state === 'failed'}<TriangleAlert size={16} />{:else if repo.state === 'skipped'}<CircleMinus size={16} />{:else}<RefreshCw size={15} class={repo.state === 'running' ? 'spin' : ''} />{/if}</span>
            {/if}
            <span class="grow what">
              <span class="cut"><b>{app.name(repo.path)}</b> <span class="muted">{app.repo(repo.path).status?.branch ?? ''}</span></span>
              <span class="muted small">{batch.started ? repo.note : noteOf(repo.path)}{#if !batch.started && branching && runs && changes}{' · '}{t('pendingChanges', { n: changes })}{/if}</span>
            </span>
          </label>
          {#if repo.detail}<pre class="selectable">{repo.detail}</pre>{/if}
        </li>
      {/each}
    </ul>

    <footer class="row">
      <span class="grow muted" role="status">{#if batch.finished && failed}{t('batchFailed', { n: failed })}{/if}</span>
      {#if batch.started}<button onclick={close}>{t('close')}</button>
      {:else}
        <button onclick={close}>{t('cancel')}</button>
        <button class="primary" disabled={!ready} onclick={start}>{t('batchRun', { n: ready })}</button>
      {/if}
    </footer>
  </div>
</Modal>

<style>
  .content { display: grid; gap: 10px; padding: 14px 16px 16px; }
  h2 { font-size: 15px; }
  .modes { gap: 4px; }
  .modes button { color: var(--muted); }
  .modes [aria-pressed='true'] { background: var(--raised); color: var(--ink); }
  .names { max-height: 24vh; overflow: auto; border: 1px solid var(--line); border-radius: 6px; padding: 4px; }
  .names button { width: 100%; text-align: left; }
  .names [aria-pressed='true'] { background: color-mix(in srgb, var(--accent) 20%, transparent); }
  .none { padding: 4px 8px; }
  .base span { flex: none; }
  ul { list-style: none; margin: 0; padding: 0; max-height: 42vh; overflow: auto; border-top: 1px solid var(--line); }
  li { border-bottom: 1px solid var(--line); border-left: 2px solid var(--project); padding: 6px 10px; }
  li .row { gap: 10px; }
  .off { opacity: 0.65; }
  .what { display: grid; line-height: 1.4; }
  .small { font-size: 0.92em; overflow-wrap: anywhere; }
  input[type='checkbox'] { accent-color: var(--accent); width: 15px; height: 15px; margin: 0; flex: none; }
  .sign { display: flex; flex: none; color: var(--muted); }
  .done { color: var(--added); } .failed { color: var(--danger); }
  pre { margin: 5px 0 2px 26px; max-height: 140px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 'Fira Code', ui-monospace, Menlo, monospace; color: var(--muted); }
</style>
