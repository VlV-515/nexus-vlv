<script lang="ts">
  import { Cloud, GitBranch, Plus } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { ago, t } from '../lib/i18n.svelte';
  import type { Branch } from '../lib/types';
  import Modal from './Modal.svelte';

  const props: { repo: string } = $props();
  // The prop turns null as soon as the picker closes, before the action runs.
  const repo = untrack(() => props.repo);
  let mode = $state<'switch' | 'from' | 'name'>('switch');
  let from = $state<string | null>(null);
  let text = $state('');
  let error = $state('');
  let selected = $state(0);
  let branches = $state<Branch[]>([]);
  let saving = $state(false);
  let list = $state<HTMLElement>();

  interface Row {
    key: string;
    label: string;
    note: string;
    icon: typeof Plus;
    heading?: string;
    disabled?: boolean;
    run: () => unknown;
  }

  const close = () => (app.branchPicker = null);
  const go = (next: typeof mode, keep = '') => {
    mode = next;
    text = keep;
    error = '';
    selected = 0;
  };

  $effect(() => {
    api.branches(repo).then(
      (b) => (branches = b),
      (e) => {
        app.fail(e, repo);
        close();
      },
    );
  });

  const rows = $derived.by((): Row[] => {
    const query = text.trim().toLowerCase();
    const found = branches.filter((b) => b.name.toLowerCase().includes(query));
    const make = (b: Branch, first: boolean): Row => ({
      key: (b.remote ? 'r:' : 'l:') + b.name,
      label: b.name,
      note: b.current ? t('currentBranch') : b.busy ? t('inWorktree') : [ago(b.time), b.author, b.subject].join(' · '),
      icon: b.remote ? Cloud : GitBranch,
      heading: first ? t(b.remote ? 'remote' : 'local') : undefined,
      disabled: mode === 'switch' && b.busy,
      run: () => (mode === 'from' ? choose(b.name) : pick(b)),
    });
    const items = [...found.filter((b) => !b.remote).map((b, i) => make(b, !i)), ...found.filter((b) => b.remote).map((b, i) => make(b, !i))].slice(0, 300);
    if (mode === 'from') return items;
    const exact = branches.some((b) => !b.remote && b.name === text.trim());
    const create: Row[] = [
      { key: 'new', label: query && !exact ? t('createNamed', { name: text.trim() }) : t('createBranch'), note: '', icon: Plus, run: () => { from = null; go('name', exact ? '' : text.trim()); } },
      { key: 'from', label: t('createBranchFrom'), note: '', icon: Plus, run: () => go('from') },
    ];
    // While searching, matches go first so Enter switches.
    return query && items.length ? [...items, ...create] : [...create, ...items];
  });

  function choose(name: string) {
    from = name;
    go('name');
  }
  function pick(b: Branch) {
    close();
    if (!b.current) void app.switchBranch(repo, b.name, b.remote);
  }
  async function create() {
    const name = text.trim();
    if (!name || saving) return;
    saving = true;
    try {
      await api.createBranch(repo, name, from);
      close();
      await app.refresh(repo);
    } catch (e) {
      const failure = asError(e);
      error = app.errorText(failure, repo) + (failure.code === 'git' ? `: ${failure.detail}` : '');
    } finally {
      saving = false;
    }
  }
  function keys(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && mode !== 'name') {
      e.preventDefault();
      selected = (selected + step + rows.length) % Math.max(1, rows.length);
      list?.querySelectorAll('[role=option]')[selected]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'name') void create();
      else if (!rows[selected]?.disabled) rows[selected]?.run();
    }
  }
  const label = $derived(t(mode === 'name' ? 'newBranchName' : mode === 'from' ? 'createBranchFrom' : 'findBranch'));
</script>

<Modal label={t('switchBranch')} width="620px" top onclose={close}>
  <div class="head">
    <p class="muted">{app.name(repo)}{#if mode === 'name'} · {t('startingAt', { name: from ?? app.repos[repo]?.status?.branch ?? 'HEAD' })}{/if}</p>
    {#key mode}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="field" autofocus bind:value={text} placeholder={label} aria-label={label} spellcheck="false" autocapitalize="off" autocomplete="off" onkeydown={keys} oninput={() => { selected = 0; error = ''; }} {@attach (n) => n.focus()} />
    {/key}
    {#if error}<p class="error selectable" role="alert">{error}</p>{/if}
    {#if mode === 'name'}<div class="row"><span class="grow"></span><button onclick={() => go('switch')}>{t('cancel')}</button><button class="primary" disabled={!text.trim() || saving} onclick={create}>{t('createBranch')}</button></div>{/if}
  </div>
  {#if mode !== 'name'}
    <div class="list" role="listbox" aria-label={label} bind:this={list}>
      {#each rows as row, i (row.key)}
        {#if row.heading}<p class="heading">{row.heading}</p>{/if}
        <button role="option" aria-selected={i === selected} disabled={row.disabled} onpointermove={() => (selected = i)} onclick={row.run}><row.icon size={14} /><span class="label">{row.label}</span><span class="cut muted">{row.note}</span></button>
      {/each}
      {#if branches.length && text && !rows.some((r) => r.heading)}<p class="heading">{t('noBranches')}</p>{/if}
    </div>
  {/if}
</Modal>

<style>
  .head { display: grid; gap: 8px; padding: 12px; }
  .field { padding: 7px 10px; font-size: 1.05em; }
  .error { color: var(--danger); overflow-wrap: anywhere; }
  .list { border-top: 1px solid var(--line); padding: 6px; max-height: 52vh; overflow: auto; }
  .list button { display: flex; width: 100%; align-items: center; gap: 8px; text-align: left; padding: 5px 9px; }
  /* The pointer moves the selection, so only the selected row is highlighted. */
  .list button:hover { background: none; }
  .list button[aria-selected='true']:not(:disabled) { background: color-mix(in srgb, var(--accent) 20%, transparent); }
  .list :global(svg) { color: var(--muted); }
  .label { flex: 0 0 auto; max-width: 65%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cut { font-size: 0.92em; }
  .heading { padding: 8px 9px 2px; color: var(--muted); font-weight: 600; }
</style>
