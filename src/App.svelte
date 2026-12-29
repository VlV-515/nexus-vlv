<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import About from './components/About.svelte';
  import BatchModal from './components/BatchModal.svelte';
  import BranchPicker from './components/BranchPicker.svelte';
  import ConfirmDialog from './components/ConfirmDialog.svelte';
  import PublishModal from './components/PublishModal.svelte';
  import RepoGrid from './components/RepoGrid.svelte';
  import Settings from './components/Settings.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import TabBar from './components/TabBar.svelte';
  import UpdateModal from './components/UpdateModal.svelte';
  import TerminalDock from './components/TerminalDock.svelte';
  import Toasts from './components/Toasts.svelte';
  import { api } from './lib/api';
  import { app } from './lib/app.svelte';
  import { language } from './lib/i18n.svelte';
  import { terminals } from './lib/terminals.svelte';
  import './app.css';

  const systemLight = matchMedia('(prefers-color-scheme: light)');
  let light = $state(systemLight.matches);

  const menu: Record<string, () => unknown> = {
    about: () => (app.dialog = 'about'),
    settings: () => (app.dialog = 'settings'),
    'check-update': () => app.checkUpdate(true),
    quit: () => app.quit(),
    'add-project': () => app.addProject(),
    'new-tab': () => app.addTab(),
    'close-tab': () => (app.files ? app.closeFiles() : app.merge ? app.closeMerge() : app.closeTab(app.tab.id)),
    refresh: () => app.refreshAll(),
    terminal: () => app.toggleDock(),
    'repo-terminal': () => app.toggleTerminal(),
    sidebar: () => app.toggleSidebar(),
    'next-tab': () => app.stepTab(1),
    'previous-tab': () => app.stepTab(-1),
  };

  onMount(() => {
    const onScheme = () => (light = systemLight.matches);
    systemLight.addEventListener('change', onScheme);
    const listeners = [
      api.onMenu((id) => {
        // A question on screen must be answered first.
        if (!app.confirm) menu[id]?.();
      }),
      api.onReposChanged((repos) => repos.forEach((r) => app.refresh(r))),
      api.onTerminalExit((id) => terminals.ended(id)),
      api.onClose(() => app.prepareToClose()),
    ];
    void app.start();
    return () => {
      systemLight.removeEventListener('change', onScheme);
      listeners.forEach(async (stop) => (await stop)());
    };
  });

  $effect(() => {
    const { theme, fontSize } = app.settings;
    const mode = theme === 'system' ? (light ? 'light' : 'dark') : theme;
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.setProperty('--text', `${fontSize}px`);
    terminals.restyle(fontSize);
  });
  $effect(() => {
    language.current = app.settings.language;
    document.documentElement.lang = app.settings.language;
    if (app.ready) void api.setMenuLanguage(app.settings.language === 'es').catch((e) => app.fail(e));
  });
  $effect(() => {
    if (app.ready) app.scheduleSave(app.snapshot());
  });
  // Only the repositories on screen are watched; the rest refresh on focus.
  const visible = $derived([...new Set([...app.tab.repos, ...(app.files ? [app.files.repo] : [])])].join('\n'));
  $effect(() => {
    if (!app.ready) return;
    const repos = visible ? visible.split('\n') : [];
    void api.watch(repos).catch((e) => app.fail(e));
    repos.forEach((r) => void app.refresh(r));
  });
  $effect(() => {
    if (!app.ready || !app.settings.autoUpdate) return;
    untrack(() => void app.checkUpdate());
    const timer = setInterval(() => void app.checkUpdate(), 6 * 3_600_000);
    return () => clearInterval(timer);
  });
  $effect(() => {
    const minutes = app.settings.autoFetch;
    if (!minutes) return;
    const timer = setInterval(() => {
      for (const r of app.tab.repos) if (!app.repos[r]?.busy && app.repos[r]?.status?.hasRemote) void app.fetch(r, true);
    }, minutes * 60_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:window onfocus={() => app.ready && app.refreshAll()} oncontextmenu={(e) => { if (!(e.target as Element).closest('.selectable, input, textarea, .monaco-editor, .terminal-host')) e.preventDefault(); }} />

<div class="shell" style:grid-template-columns={app.settings.sidebar ? `min(${app.settings.sidebarWidth}px, 50vw) minmax(0, 1fr)` : 'minmax(0, 1fr)'}>
  {#if app.settings.sidebar}<Sidebar />{/if}
  <main>
    <TabBar />
    {#if app.ready}<RepoGrid />{/if}
    {#if app.globals.length}<TerminalDock />{/if}
  </main>
</div>

{#if app.diff}
  {#await import('./components/DiffModal.svelte') then { default: DiffModal }}
    {#if app.diff}<DiffModal diff={app.diff} />{/if}
  {/await}
{/if}
{#if app.files}
  {#await import('./components/FilesModal.svelte') then { default: FilesModal }}
    {#if app.files}<FilesModal files={app.files} />{/if}
  {/await}
{/if}
{#if app.merge}
  {#await import('./components/MergeModal.svelte') then { default: MergeModal }}
    {#if app.merge}<MergeModal merge={app.merge} />{/if}
  {/await}
{/if}
{#if app.branchPicker}<BranchPicker repo={app.branchPicker} />{/if}
{#if app.publishing}<PublishModal repo={app.publishing} />{/if}
{#if app.batch}<BatchModal batch={app.batch} />{/if}
{#if app.dialog === 'settings'}<Settings />{/if}
{#if app.dialog === 'about'}<About />{/if}
{#if app.dialog === 'update' && app.update}<UpdateModal update={app.update} />{/if}
{#if app.confirm}<ConfirmDialog confirm={app.confirm} />{/if}
<Toasts />

<style>
  .shell { display: grid; grid-template-rows: minmax(0, 1fr); height: 100%; }
  main { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
</style>
