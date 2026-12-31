<script lang="ts">
  import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Folder, FolderGit2, FolderPlus, FolderTree, GitFork, Info, Pencil, RefreshCw, Search, Settings } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import type { Project } from '../lib/types';
  import { PROJECT_COLORS, SIDEBAR } from '../lib/workspace';
  import { remoteActions, sidebarItems } from '../lib/repo-menu';
  import Menu from './Menu.svelte';
  import MenuList, { type Anchor, type MenuItem } from './MenuList.svelte';
  import Splitter from './Splitter.svelte';

  let query = $state('');
  /** Repository with its menu open. */
  let menu = $state.raw<{ path: string; project: string; anchor: Anchor } | null>(null);
  const openMenu = (e: MouseEvent, path: string, project: string) => (menu = { path, project, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY } });
  const q = $derived(query.trim().toLowerCase());
  const list = (p: Project) =>
    app.reposOf(p).filter((r) => !q || app.name(r.path).toLowerCase().includes(q) || (app.repos[r.path]?.status?.branch ?? '').toLowerCase().includes(q));
  async function toggle(box: HTMLInputElement, path: string) {
    await app.toggleRepo(path);
    // Unchecking can be cancelled when a terminal is running.
    box.checked = app.tab.repos.includes(path);
  }
  /** What is being dragged: a project, or a repository inside its own project. */
  let dragged = $state.raw<{ project: string; repo?: string } | null>(null);
  let over = $state('');
  function drag(e: DragEvent, project: string, repo?: string) {
    e.stopPropagation();
    dragged = { project, repo };
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/plain', repo ?? project);
  }
  /** The other place is only valid for something of the same kind. */
  const fits = (project: string, repo?: string) => !!dragged && (dragged.repo ? !!repo && dragged.project === project : !repo);
  function hover(e: DragEvent, project: string, repo?: string) {
    if (!fits(project, repo)) return;
    e.preventDefault();
    e.stopPropagation();
    over = repo ?? project;
  }
  function drop(e: DragEvent, project: Project, repo?: string) {
    if (!fits(project.id, repo)) return;
    e.preventDefault();
    e.stopPropagation();
    if (repo) app.moveRepo(project, dragged!.repo!, repo);
    else app.moveProject(dragged!.project, project.id);
    release();
  }
  function release() {
    dragged = null;
    over = '';
  }
  /** Marks where it will land: it takes the place of the other one. */
  function mark(all: string[], id: string, from?: string) {
    if (!from || over !== id || from === id) return '';
    return all.indexOf(from) < all.indexOf(id) ? 'after' : 'before';
  }
  /** The same as dragging, for the menus. */
  function steps(all: string[], id: string, move: (target: string) => void): MenuItem[] {
    const i = all.indexOf(id);
    return [
      { label: t('moveUp'), run: () => move(all[i - 1]), disabled: i <= 0, divider: true },
      { label: t('moveDown'), run: () => move(all[i + 1]), disabled: i < 0 || i === all.length - 1 },
    ];
  }
  function repoSteps(path: string, id: string) {
    const project = app.projects.find((p) => p.id === id);
    return project ? steps(app.reposOf(project).map((r) => r.path), path, (target) => app.moveRepo(project, path, target)) : [];
  }
  const nothing = $derived(!!q && app.projects.every((p) => !list(p).length));
</script>

<aside>
  <Splitter label={t('resizePanel')} side="left" bind:value={app.settings.sidebarWidth} {...SIDEBAR} />
  <div class="top" data-tauri-drag-region></div>
  <div class="tools">
    <label class="search"><Search size={14} /><input class="field" bind:value={query} placeholder={t('findRepo')} aria-label={t('findRepo')} spellcheck="false" /></label>
    <button class="icon" aria-label={t('addProject')} title="{t('addProject')} (⌘O)" onclick={() => app.addProject()}><FolderPlus size={16} /></button>
  </div>
  <div class="list">
    {#each app.projects as project (project.id)}
      {const repos = $derived(list(project))}
      {const projects = $derived(app.projects.map((p) => p.id))}
      <section
        role="group"
        aria-label={project.name}
        style:--project={app.color(project)}
        class={[mark(projects, project.id, dragged?.repo ? undefined : dragged?.project), { dragged: dragged?.project === project.id && !dragged.repo }]}
        ondragover={(e) => hover(e, project.id)}
        ondrop={(e) => drop(e, project)}
      >
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <header class="row" draggable="true" ondragstart={(e) => drag(e, project.id)} ondragend={release}>
          <button class="name row grow" aria-expanded={!project.collapsed} title={project.path} onclick={() => (project.collapsed = !project.collapsed)}>
            {#if project.collapsed}<ChevronRight size={14} />{:else}<ChevronDown size={14} />{/if}<Folder size={14} class="mark" /><span class="cut">{project.name}</span>
          </button>
          <Menu
            label={t('options')}
            palette={{ label: t('projectColor'), colors: PROJECT_COLORS.map((name, i) => ({ label: t(`color.${name}`), color: `var(--project-${name})`, chosen: project.color === i, run: () => (project.color = i) })) }}
            items={[
              { label: t('rescan'), run: () => app.scan(project) },
              { label: project.worktrees ? t('hideWorktrees') : t('showWorktrees'), run: () => app.toggleWorktrees(project) },
              ...steps(projects, project.id, (target) => app.moveProject(project.id, target)),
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
            {const can = $derived(remoteActions(app.repo(repo.path)))}
            <!-- The buttons are outside the label: inside, one that turns off while it works would check the box. -->
            <div
              role="group"
              aria-label={app.name(repo.path)}
              class={['repo', { open: menu?.path === repo.path, dragged: dragged?.repo === repo.path }, dragged?.project === project.id && mark(app.reposOf(project).map((r) => r.path), repo.path, dragged.repo)]}
              title={repo.path}
              draggable="true"
              ondragstart={(e) => drag(e, project.id, repo.path)}
              ondragend={release}
              ondragover={(e) => hover(e, project.id, repo.path)}
              ondrop={(e) => drop(e, project, repo.path)}
              oncontextmenu={(e) => openMenu(e, repo.path, project.id)}>
              <label>
              <input type="checkbox" disabled={app.tab.cards[repo.path]?.pinned} title={app.tab.cards[repo.path]?.pinned ? t('pinnedCard', { name: app.name(repo.path) }) : null} checked={app.tab.repos.includes(repo.path)} onchange={(e) => toggle(e.currentTarget, repo.path)} />
              <span class="grow">
                <span class="cut line">{app.name(repo.path)}{#if repo.kind === 'submodule'}<small>{repo.kind}</small>{/if}</span>
                <span class="cut line muted branch">{state?.error ? app.errorText(state.error, repo.path) : (state?.status?.branch ?? (state?.status?.head ? t('detached', { id: state.status.head.slice(0, 7) }) : ' '))}</span>
                {#if repo.kind === 'worktree'}<span class="row muted branch worktree"><GitFork size={11} role="img" aria-label="worktree" /><span class="cut">{app.place(repo.path) || 'worktree'}</span></span>{/if}
              </span>
              </label>
              {#if state?.status && !state.error}
                <span class="marks">
                  {#if state.busy}<RefreshCw size={12} class="spin" />{/if}
                  {#if state.status.behind}<button class="behind" disabled={!can.pull} aria-label="{t('pull')}: {repo.name}" title="{t('pull')}: {t('toPull', { n: state.status.behind })}" onclick={() => app.pull(repo.path)}><ArrowDown size={12} />{state.status.behind}</button>{/if}
                  {#if state.status.ahead}<button class="ahead" disabled={!can.push} aria-label="{t(can.published ? 'push' : 'publish')}: {repo.name}" title="{t(can.published ? 'push' : 'publish')}: {t('toPush', { n: state.status.ahead })}" onclick={() => app.push(repo.path)}><ArrowUp size={12} />{state.status.ahead}</button>{/if}
                  {#if changes}<span class="dirty" title={t('pendingChanges', { n: changes })}><Pencil size={11} />{changes}</span>{/if}
                </span>
              {/if}
              {#if !state?.error && state?.status?.hasRemote}<button class="icon quick" disabled={!can.fetch} aria-label="{t('fetch')}: {repo.name}" title={t('fetch')} onclick={() => app.fetch(repo.path)}><RefreshCw size={14} /></button>{/if}
              {#if !state?.error}<button class="icon quick" aria-label="{t('viewFiles')}: {repo.name}" title={t('viewFiles')} onclick={() => app.openFiles(repo.path)}><FolderTree size={15} /></button>{/if}
            </div>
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
  {#if menu}<MenuList label={app.name(menu.path)} items={[...sidebarItems(menu.path), ...repoSteps(menu.path, menu.project)]} anchor={menu.anchor} onclose={() => (menu = null)} />{/if}
</aside>

<style>
  aside { position: relative; display: grid; grid-template-rows: 40px auto minmax(0, 1fr) auto; background: var(--panel); border-right: 1px solid var(--line); }
  .tools { display: flex; align-items: center; gap: 4px; padding: 0 8px 10px 12px; }
  .search { position: relative; flex: 1; }
  .search :global(svg) { position: absolute; left: 9px; top: 50%; translate: 0 -50%; color: var(--muted); }
  .search input { padding-left: 28px; }
  .list { overflow: auto; padding-bottom: 12px; }
  section { padding-bottom: 6px; border-top: 1px solid var(--line); }
  /* Stays while its repositories scroll, so it is always clear whose they are. */
  header { position: sticky; top: 0; z-index: 1; padding: 5px 8px 3px 4px; background: var(--panel); }
  header :global(.mark) { color: var(--project); margin-right: 2px; }
  .name { font-weight: 600; padding: 2px 4px; gap: 3px; }
  .repo, .repo label { display: flex; align-items: center; gap: 9px; }
  .repo label { flex: 1; padding: 4px 0 4px 10px; }
  .repo { padding-right: 12px; margin-left: 11px; border-left: 2px solid var(--project); }
  .dragged { opacity: 0.5; }
  .before { box-shadow: inset 0 2px var(--accent); }
  .after { box-shadow: inset 0 -2px var(--accent); }
  .repo:hover, .repo.open { background: var(--raised); }
  .repo:has(:checked):not(.open) { background: color-mix(in srgb, var(--accent) 9%, transparent); }
  .repo input { accent-color: var(--accent); width: 15px; height: 15px; margin: 0; flex: none; }
  /* Takes no room until it is needed, but can still be reached with the keyboard. */
  .quick { width: 0; height: 22px; margin-left: -9px; overflow: hidden; }
  .repo:hover .quick, .quick:focus-visible { width: 24px; margin-left: 0; }
  .repo:hover .quick + .quick { margin-left: -7px; }
  .quick:hover:not(:disabled) { background: var(--line); }
  .line { display: block; line-height: 1.4; }
  .branch { font-size: 0.92em; }
  .worktree { gap: 4px; line-height: 1.4; }
  small { margin-left: 6px; color: var(--muted); font-size: 0.85em; }
  .marks { align-items: center; display: flex; flex: none; gap: 7px; font-size: 0.92em; font-variant-numeric: tabular-nums; }
  .marks > span, .marks > button { display: flex; align-items: center; gap: 1px; }
  .marks > button { padding: 1px 4px; margin: 0 -4px; }
  .marks > button:hover:not(:disabled) { background: var(--line); }
  .marks .dirty { gap: 3px; }
  .behind { color: var(--modified); } .ahead { color: var(--added); } .dirty { color: var(--accent-ink); }
  .note { padding: 4px 14px; color: var(--muted); }
  .blank { display: grid; justify-items: center; gap: 10px; padding: 40px 26px; text-align: center; color: var(--muted); }
  footer { padding: 7px 8px; border-top: 1px solid var(--line); color: var(--muted); }
</style>
