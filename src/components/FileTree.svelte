<script module lang="ts">
  /** Unfolded folders of each repository, to come back to the same tree. */
  const unfolded = new Map<string, ReadonlySet<string>>();
</script>

<script lang="ts">
  import { ChevronDown, ChevronRight, Search } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { LETTER, splitPath } from '../lib/files';
  import { t } from '../lib/i18n.svelte';
  import type { FolderEntry } from '../lib/types';
  import { clamp, fileMarks, matchFiles, parents, treeRows } from '../lib/workspace';
  import FileIcon from './FileIcon.svelte';

  let { repo, path }: { repo: string; path: string | null } = $props();

  let folders = $state.raw<Record<string, FolderEntry[]>>({});
  // Opens with the way to the selected file unfolded.
  let open = $state.raw(untrack(() => new Set([...(unfolded.get(repo) ?? []), ...(path ? parents(path) : [])])));
  $effect(() => void unfolded.set(repo, open));
  let query = $state('');
  /** Every file name, read only when searching. */
  let names = $state.raw<string[] | null>(null);
  /** Row the keyboard is on. */
  let current = $state(untrack(() => path) ?? '');
  let list: HTMLElement;
  let top = $state(0);
  let room = $state(0);

  const status = $derived(app.repos[repo]?.status);
  const marks = $derived(fileMarks(status));
  const searching = $derived(!!query.trim());
  const rows = $derived(
    searching
      ? matchFiles(names ?? [], query).map((p) => ({ name: splitPath(p)[0], path: p, folder: false, ignored: false, depth: 0 }))
      : treeRows(folders, open),
  );
  // Only the rows on screen are drawn: a folder can have thousands of files.
  const height = $derived(Math.round(app.settings.fontSize * 1.85));
  const first = $derived(Math.max(0, Math.floor(top / height) - 5));
  const visible = $derived(rows.slice(first, first + Math.ceil(room / height) + 10));
  const index = $derived(rows.findIndex((r) => r.path === current));

  let last = 0;
  async function load(wanted: string[]) {
    const call = ++last;
    try {
      const found = await api.listFolders(repo, wanted);
      if (call === last) folders = found;
    } catch (error) {
      app.fail(error, repo);
    }
  }
  const everyOpen = () => ['', ...open];

  // The status is replaced each time something changes on disk.
  $effect(() => {
    void status;
    untrack(() => {
      void load(everyOpen());
      if (names) void find();
    });
  });
  $effect(() => {
    if (searching && !names) untrack(() => void find());
  });
  async function find() {
    try {
      names = await api.findFiles(repo);
    } catch (error) {
      names = [];
      app.fail(error, repo);
    }
  }

  async function fold(folder: string) {
    const next = new Set(open);
    if (next.delete(folder)) return (open = next);
    open = next.add(folder);
    await load(everyOpen());
  }

  function use(row: (typeof rows)[number]) {
    current = row.path;
    if (row.folder) void fold(row.path);
    else void app.selectFile(row.path);
  }

  function reveal(i: number) {
    if (i < 0) return;
    const y = i * height;
    if (y < list.scrollTop) list.scrollTop = y;
    else if (y + height > list.scrollTop + room) list.scrollTop = y + height - room;
  }
  // A file chosen from a tab or from the palette is unfolded to.
  $effect(() => {
    const chosen = path;
    if (!chosen) return;
    untrack(() => {
      current = chosen;
      const missing = parents(chosen).filter((f) => !open.has(f));
      if (!missing.length) return;
      open = new Set([...open, ...missing]);
      void load(everyOpen());
    });
  });
  // Shows the selected file once it has a row.
  let shown: string | null = null;
  $effect(() => {
    const at = rows.findIndex((r) => r.path === path);
    if (shown === path || at < 0 || !room) return;
    shown = path;
    void tick().then(() => {
      const y = at * height;
      if (y < list.scrollTop || y + height > list.scrollTop + room) list.scrollTop = Math.max(0, y - room / 2);
    });
  });

  function onkeydown(e: KeyboardEvent) {
    const row = rows[index];
    const go = (i: number) => {
      const to = clamp(i, 0, rows.length - 1);
      if (rows[to]) current = rows[to].path;
      reveal(to);
    };
    const keys: Record<string, () => unknown> = {
      ArrowDown: () => go(index + 1),
      ArrowUp: () => go(index - 1),
      Home: () => go(0),
      End: () => go(rows.length - 1),
      ArrowRight: () => row?.folder && (open.has(row.path) ? go(index + 1) : fold(row.path)),
      ArrowLeft: () => row && (row.folder && open.has(row.path) ? fold(row.path) : go(rows.findIndex((r) => r.path === splitPath(row.path)[1]))),
      Enter: () => row && use(row),
      ' ': () => row && use(row),
    };
    if (e.metaKey || e.altKey || e.ctrlKey || !keys[e.key]) return;
    e.preventDefault();
    keys[e.key]();
  }
</script>

<nav>
  <label class="search"><Search size={14} /><input
      class="field"
      bind:value={query}
      placeholder={t('findFile')}
      aria-label={t('findFile')}
      spellcheck="false"
      oninput={() => (list.scrollTop = 0)}
      onkeydown={(e) => {
        if (e.key === 'Enter' && searching && rows[0]) use(rows[0]);
        else if (e.key === 'ArrowDown') { e.preventDefault(); list.focus(); if (rows[0] && index < 0) current = rows[0].path; }
        else if (e.key === 'Escape' && query) { e.preventDefault(); query = ''; }
      }}
    /></label>
  <!-- One stop for the keyboard; the arrows move inside. -->
  <div
    class="list"
    role="tree"
    tabindex="0"
    aria-label={t('fileTree', { name: app.name(repo) })}
    aria-activedescendant={index >= first && index < first + visible.length ? `file-${index}` : undefined}
    bind:this={list}
    bind:clientHeight={room}
    onscroll={() => (top = list.scrollTop)}
    onclick={(e) => { const row = rows[Number((e.target as Element).closest<HTMLElement>('[data-row]')?.dataset.row ?? -1)]; if (row) use(row); }}
    {onkeydown}
  >
    <div class="all" style:height="{rows.length * height}px">
      <div style:transform="translateY({first * height}px)">
        {#each visible as row, i (row.path)}
          {const kind = $derived(marks.files.get(row.path))}
          <div
            id="file-{first + i}"
            data-row={first + i}
            class={['item', kind, { active: row.path === path, current: row.path === current, ignored: row.ignored, holds: row.folder && marks.folders.has(row.path) }]}
            role="treeitem"
            aria-level={row.depth + 1}
            aria-selected={row.path === path}
            aria-expanded={row.folder ? open.has(row.path) : undefined}
            title={row.path}
            style:height="{height}px"
            style:padding-left="{10 + row.depth * 14}px"
          >
            {#if row.folder}{#if open.has(row.path)}<ChevronDown size={14} />{:else}<ChevronRight size={14} />{/if}{:else if !searching}<span class="gap"></span>{/if}
            <FileIcon path={row.path} folder={row.folder} open={open.has(row.path)} />
            <span class="name">{row.name}</span>
            {#if searching}<span class="cut muted folder">{splitPath(row.path)[1]}</span>{/if}
            {#if kind}<b class="kind {kind}">{LETTER[kind]}</b>{:else if row.folder && marks.folders.has(row.path)}<span class="dot"></span>{/if}
          </div>
        {/each}
      </div>
    </div>
    {#if searching && names && !rows.length}<p class="muted none">{t('noFiles')}</p>{/if}
  </div>
</nav>

<style>
  nav { display: grid; grid-template-rows: auto minmax(0, 1fr); background: var(--panel); border-right: 1px solid var(--line); }
  .search { position: relative; padding: 8px; }
  .search :global(svg) { position: absolute; left: 17px; top: 50%; translate: 0 -50%; color: var(--muted); }
  .search input { padding-left: 28px; }
  .list { overflow: auto; position: relative; }
  .list:focus-visible { outline: none; }
  .list:focus-visible .current { outline: 1px solid var(--accent); outline-offset: -1px; }
  .all { overflow: hidden; }
  .item { display: flex; align-items: center; gap: 6px; padding-right: 12px; white-space: nowrap; }
  .item:hover { background: var(--raised); }
  .item.active { background: var(--raised); box-shadow: inset 2px 0 var(--accent); }
  .item > :global(svg) { color: var(--muted); }
  .gap { flex: none; width: 14px; }
  .name { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; }
  .folder { flex: 1 1 0; font-size: 0.92em; }
  .kind, .dot { margin-left: auto; }
  .dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--modified); margin-right: 1px; }
  .modified .name, .renamed .name, .copied .name, .type .name, .holds .name { color: var(--modified); }
  .added .name, .untracked .name { color: var(--added); }
  .conflict .name { color: var(--removed); }
  .ignored { color: var(--muted); }
  .ignored .name { font-style: italic; }
  .none { padding: 4px 14px; }
</style>
