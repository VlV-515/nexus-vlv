<script lang="ts">
  import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, FolderGit2, FolderPlus, FolderTree, Info, Pencil, RefreshCw, Search, Settings } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import type { Project } from '../lib/types';
  import { SIDEBAR } from '../lib/workspace';
  import { sidebarItems } from '../lib/repo-menu';
  import Menu from './Menu.svelte';
  import MenuList, { type Anchor } from './MenuList.svelte';
  import Splitter from './Splitter.svelte';

  let query = $state('');
  /** Repository with its menu open. */
  let menu = $state.raw<{ path: string; anchor: Anchor } | null>(null);
  const openMenu = (e: MouseEvent, path: string) => (menu = { path, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY } });
  const q = $derived(query.trim().toLowerCase());
  const list = (p: Project) =>
    (app.found[p.id] ?? []).filter((r) => !q || r.name.toLowerCase().includes(q) || (app.repos[r.path]?.status?.branch ?? '').toLowerCase().includes(q));
  async function toggle(box: HTMLInputElement, path: string) {
    await app.toggleRepo(path);
    // Unchecking can be cancelled when a terminal is running.
    box.checked = app.tab.repos.includes(path);
  }
  const nothing = $derived(!!q && app.projects.every((p) => !list(p).length));
</script>

<aside>
  <Splitter label={t('resizePanel')} side="left" bind:value={app.settings.sidebarWidth} {...SIDEBAR} />
  <div class="top" data-tauri-drag-region></div>
  <div class="tools">
    <button class="primary row" onclick={() => app.addProject()}><FolderPlus size={15} />{t('addProject')}</button>
    <label class="search"><Search size={14} /><input class="field" bind:value={query} placeholder={t('findRepo')} aria-label={t('findRepo')} spellcheck="false" /></label>
  </div>
  <div class="list">
    {#each app.projects as project (project.id)}
      {const repos = $derived(list(project))}
      <section>
        <header class="row">
          <button class="name row grow" aria-expanded={!project.collapsed} title={project.path} onclick={() => (project.collapsed = !project.collapsed)}>
            {#if project.collapsed}<ChevronRight size={14} />{:else}<ChevronDown size={14} />{/if}<span class="cut">{project.name}</span>
          </button>
          <Menu
            label={t('options')}
            items={[
              { label: t('rescan'), run: () => app.scan(project) },
              { label: project.worktrees ? t('hideWorktrees') : t('showWorktrees'), run: () => app.toggleWorktrees(project) },
              { label: t('removeProject'), run: () => app.removeProject(project), danger: true, divider: true },
            ]}
          />
        </header>
        {#if app.found[project.id] === null}
          <p class="note">{t('missingFolder')}</p>
        {:else if app.found[project.id]?.length === 0}
          <p class="note">{t('noRepos')}</p>
        {/if}
        {#if !project.collapsed || q}
          {#each repos as repo (repo.path)}
            {const state = $derived(app.repos[repo.path])}
            {const changes = $derived(app.changes(repo.path))}
            <label class={['repo', { open: menu?.path === repo.path }]} title={repo.path} oncontextmenu={(e) => openMenu(e, repo.path)}>
              <input type="checkbox" checked={app.tab.repos.includes(repo.path)} onchange={(e) => toggle(e.currentTarget, repo.path)} />
              <span class="grow">
                <span class="cut line">{repo.name}{#if repo.kind !== 'repo'}<small>{repo.kind}</small>{/if}</span>
                <span class="cut line muted branch">{state?.error ? app.errorText(state.error, repo.path) : (state?.status?.branch ?? (state?.status?.head ? t('detached', { id: state.status.head.slice(0, 7) }) : ' '))}</span>
              </span>
              {#if state?.status && !state.error}
                <span class="marks">
                  {#if state.busy}<RefreshCw size={12} class="spin" />{/if}
                  {#if state.status.behind}<span class="behind" title={t('toPull', { n: state.status.behind })}><ArrowDown size={12} />{state.status.behind}</span>{/if}
                  {#if state.status.ahead}<span class="ahead" title={t('toPush', { n: state.status.ahead })}><ArrowUp size={12} />{state.status.ahead}</span>{/if}
                  {#if changes}<span class="dirty" title={t('pendingChanges', { n: changes })}><Pencil size={11} />{changes}</span>{/if}
                </span>
              {/if}
              {#if !state?.error}<button class="icon files" aria-label="{t('viewFiles')}: {repo.name}" title={t('viewFiles')} onclick={() => app.openFiles(repo.path)}><FolderTree size={15} /></button>{/if}
            </label>
          {/each}
        {/if}
      </section>
    {:else}
      {#if app.ready}<div class="blank"><FolderGit2 size={30} strokeWidth={1.4} /><p>{t('noProjects')}</p></div>{/if}
    {/each}
    {#if nothing}<p class="note">{t('noMatch')}</p>{/if}
  </div>
  <footer class="row">
    <button class="row" onclick={() => (app.dialog = 'settings')}><Settings size={15} />{t('settings')}</button>
    <span class="grow"></span>
    <button class="icon" aria-label={t('about')} title={t('about')} onclick={() => (app.dialog = 'about')}><Info size={16} /></button>
  </footer>
  {#if menu}<MenuList label={app.name(menu.path)} items={sidebarItems(menu.path)} anchor={menu.anchor} onclose={() => (menu = null)} />{/if}
</aside>

<style>
  aside { position: relative; display: grid; grid-template-rows: 40px auto minmax(0, 1fr) auto; background: var(--panel); border-right: 1px solid var(--line); }
  .tools { display: grid; gap: 8px; padding: 0 12px 10px; }
  .tools .primary { justify-content: center; padding: 6px; }
  .search { position: relative; }
  .search :global(svg) { position: absolute; left: 9px; top: 50%; translate: 0 -50%; color: var(--muted); }
  .search input { padding-left: 28px; }
  .list { overflow: auto; padding-bottom: 12px; }
  header { padding: 6px 8px 2px 4px; }
  .name { font-weight: 600; color: var(--muted); padding: 2px 4px; gap: 3px; }
  .repo { display: flex; align-items: center; gap: 9px; padding: 4px 14px; }
  .repo:hover, .repo.open { background: var(--raised); }
  .repo:has(:checked):not(.open) { background: color-mix(in srgb, var(--accent) 9%, transparent); }
  .repo input { accent-color: var(--accent); width: 15px; height: 15px; margin: 0; flex: none; }
  /* Takes no room until it is needed, but can still be reached with the keyboard. */
  .files { width: 0; height: 22px; margin-left: -9px; overflow: hidden; }
  .repo:hover .files, .files:focus-visible { width: 24px; margin-left: 0; }
  .files:hover:not(:disabled) { background: var(--line); }
  .line { display: block; line-height: 1.4; }
  .branch { font-size: 0.92em; }
  small { margin-left: 6px; color: var(--muted); font-size: 0.85em; }
  .marks { align-items: center; display: flex; flex: none; gap: 7px; font-size: 0.92em; font-variant-numeric: tabular-nums; }
  .marks > span { display: flex; align-items: center; gap: 1px; }
  .marks .dirty { gap: 3px; }
  .behind { color: var(--modified); } .ahead { color: var(--added); } .dirty { color: var(--accent-ink); }
  .note { padding: 4px 14px; color: var(--muted); }
  .blank { display: grid; justify-items: center; gap: 10px; padding: 40px 26px; text-align: center; color: var(--muted); }
  footer { padding: 7px 8px; border-top: 1px solid var(--line); color: var(--muted); }
</style>
