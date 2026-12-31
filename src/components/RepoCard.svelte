<script lang="ts">
  import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, ChevronRight, ChevronUp, CloudUpload, FolderTree, GitBranch, GripVertical, Pin, RefreshCw, SquareTerminal, TriangleAlert, X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { commonItems, remoteActions } from '../lib/repo-menu';
  import { terminals } from '../lib/terminals.svelte';
  import { canCommit } from '../lib/workspace';
  import CommitList from './CommitList.svelte';
  import FileList from './FileList.svelte';
  import Menu from './Menu.svelte';
  import type { MenuItem } from './MenuList.svelte';
  import TerminalPanel from './TerminalPanel.svelte';

  interface Props {
    path: string;
    /** The grid decides the size of the card. */
    fill: boolean;
    /** Menu entries that change its size. */
    sizes: MenuItem[];
    onDrag: (on: boolean) => void;
  }
  let { path, fill, sizes, onDrag }: Props = $props();

  const repo = $derived(app.repo(path));
  const card = $derived(app.card(path));
  const status = $derived(repo.status);
  const index = $derived(app.order.indexOf(path));
  const session = $derived(terminals.id(app.tab.id, path));
  const branch = $derived(status?.branch ?? (status?.head ? t('detached', { id: status.head.slice(0, 7) }) : t('noBranch')));
  const can = $derived(remoteActions(repo));
  const height = $derived(fill ? null : card.height);
  const project = $derived(app.projectOf(path));
  const place = $derived(app.place(path));
  /** Only worth marking when there is another card to confuse it with. */
  const current = $derived(app.current === path && app.tab.repos.length > 1);
  let article: HTMLElement;
</script>

<!-- Only remembers the card in use, for the shortcuts. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<article class={{ fill: fill && !card.collapsed, current }} style:--project={app.color(project)} bind:this={article} onpointerdown={() => (app.lastCard = path)} onfocusin={() => (app.lastCard = path)}>
  <header class="row">
    <span
      class="grip"
      role="img"
      aria-label={t('dragCard')}
      title={t('dragCard')}
      draggable="true"
      ondragstart={(e) => { e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/plain', path); e.dataTransfer!.setDragImage(article, 20, 20); onDrag(true); }}
      ondragend={() => onDrag(false)}><GripVertical size={15} /></span
    >
    <div class="grow title" title={path}>
      <h3 class="cut">{app.name(path)}</h3>
      <p class="cut muted">{#if project}<b>{project.name}</b>{/if}{#if project && place}{' / '}{/if}{place}</p>
    </div>
    {#if status?.behind}<span class="count" title={t('toPull', { n: status.behind })}>{status.behind}↓</span>{/if}
    {#if status?.ahead}<span class="count" title={t('toPush', { n: status.ahead })}>{status.ahead}↑</span>{/if}
    <button class="icon" disabled={!!repo.error} aria-label={t('viewFiles')} title={t('viewFiles')} onclick={() => app.openFiles(path)}><FolderTree size={16} /></button>
    <button class={['icon', { live: terminals.has(session) }]} aria-pressed={card.terminal} aria-label={t(card.terminal ? 'hideTerminal' : 'showTerminal')} title="{t(card.terminal ? 'hideTerminal' : 'showTerminal')} (⌃⌘J)" onclick={() => app.toggleTerminal(path)}><SquareTerminal size={16} /></button>
    <button class="icon" aria-expanded={!card.collapsed} aria-label={t(card.collapsed ? 'expand' : 'collapse')} title={t(card.collapsed ? 'expand' : 'collapse')} onclick={() => (card.collapsed = !card.collapsed)}>{#if card.collapsed}<ChevronRight size={16} />{:else}<ChevronDown size={16} />{/if}</button>
    <Menu
      label={t('options')}
      items={[
        ...commonItems(path),
        { label: t(card.terminal ? 'hideTerminal' : 'showTerminal'), keys: '⌃⌘J', run: () => app.toggleTerminal(path), divider: true },
        { label: t(card.collapsed ? 'expand' : 'collapse'), run: () => (card.collapsed = !card.collapsed) },
        { label: t('moveEarlier'), run: () => app.stepCard(path, -1), disabled: index === 0, divider: true },
        { label: t('moveLater'), run: () => app.stepCard(path, 1), disabled: index === app.order.length - 1 },
        ...sizes,
        { label: t(card.pinned ? 'unpinCard' : 'pinCard'), keys: '⌘K ↩', run: () => app.toggleCardPin(path), divider: true },
        { label: t('removeFromTab'), run: () => app.toggleRepo(path), disabled: card.pinned },
      ]}
    />
    {#if card.pinned}
      <button class="icon hot" aria-label={t('unpinCard')} title="{t('unpinCard')} (⌘K ↩)" onclick={() => app.toggleCardPin(path)}><Pin size={15} /></button>
    {:else}
      <button class="icon" aria-label={t('removeFromTab')} title={t('removeFromTab')} onclick={() => app.toggleRepo(path)}><X size={16} /></button>
    {/if}
  </header>

  <div class="row sync">
    <button class="branch row" onclick={() => (app.branchPicker = path)} disabled={!status} title={t('switchBranch')}><GitBranch size={14} /><span class="cut">{status ? branch : '…'}</span></button>
    <span class="grow"></span>
    <button class="icon" disabled={!can.fetch} aria-label={t('fetch')} title={t('fetch')} onclick={() => app.fetch(path)}><RefreshCw size={15} class={repo.busy === 'fetch' ? 'spin' : ''} /></button>
    <button class="icon" disabled={!can.pull} aria-label={t('pull')} title={t('pull')} onclick={() => app.pull(path)}>{#if repo.busy === 'pull'}<RefreshCw size={15} class="spin" />{:else}<ArrowDownToLine size={15} />{/if}</button>
    {#if can.local}
      <button class="icon" disabled={!can.create} aria-label={t('publishGitHub')} title={t('publishGitHub')} onclick={() => (app.publishing = path)}>{#if repo.busy === 'publish' || repo.busy === 'push'}<RefreshCw size={15} class="spin" />{:else}<CloudUpload size={16} />{/if}</button>
    {:else}
      <button class={['icon', { hot: status?.hasRemote && (status.ahead > 0 || !can.published) }]} disabled={!can.push} aria-label={t(can.published ? 'push' : 'publish')} title={t(can.published ? 'push' : 'publish')} onclick={() => app.push(path)}>
        {#if repo.busy === 'push'}<RefreshCw size={15} class="spin" />{:else if can.published}<ArrowUpFromLine size={15} />{:else}<CloudUpload size={16} />{/if}
      </button>
    {/if}
  </div>

  {#if !card.collapsed}
    <div class={['content', { fixed: fill || height !== null }]} style:height={height === null ? null : `${height}px`}>
      <div class="lists">
        {#if repo.error}
          <p class="alert"><TriangleAlert size={15} />{app.errorText(repo.error, path)}</p>
        {:else if status}
          <div>
            {#if status.operation}<p class="alert warn"><TriangleAlert size={15} />{t('inProgress', { name: status.operation })}</p>{/if}
            {#if app.changes(path) || repo.message || status.operation === 'merge'}
              <form onsubmit={(e) => { e.preventDefault(); void app.commit(path); }}>
                <textarea class="field" rows={Math.min(6, repo.message.split('\n').length)} bind:value={app.repos[path].message} placeholder={t('commitMessage')} aria-label={t('commitMessage')} onkeydown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); void app.commit(path); } }}></textarea>
                <button class="primary" title={canCommit(status) ? null : t(status.conflicts.length ? 'resolveFirst' : 'stageFirst')} disabled={!repo.message.trim() || !canCommit(status) || !!repo.busy}>{t('commit')}</button>
              </form>
            {/if}
            {#if can.local}
              <div class="publish">
                <button class={['row', app.changes(path) ? 'second' : 'primary']} title={status.head ? null : t('publishCommitFirst')} disabled={!can.create} onclick={() => (app.publishing = path)}>
                  {#if repo.busy === 'publish'}<RefreshCw size={15} class="spin" />{:else}<CloudUpload size={16} />{/if}{t('publishGitHub')}
                </button>
              </div>
            {/if}
            <FileList {path} type="conflict" files={status.conflicts} />
            <FileList {path} type="staged" files={status.staged} />
            <FileList {path} type="worktree" files={status.changes} />
            {#if !app.changes(path)}<p class="clean muted">{t('clean')}</p>{/if}
          </div>
          <div>
            <CommitList {path} scope="unpushed" page={repo.logs.unpushed} />
            <CommitList {path} scope="pushed" page={repo.logs.pushed} />
            {#if !status.head}<p class="clean muted">{t('noCommits')}</p>{/if}
          </div>
        {/if}
      </div>
      {#if card.terminal}{#key session}<TerminalPanel id={session} {path} />{/key}
      {:else if terminals.has(session)}
        <button class="minimized row muted" aria-label={t('showTerminal')} title="{t('showTerminal')} (⌃⌘J)" onclick={() => app.toggleTerminal(path)}><SquareTerminal size={14} class="live" />{t('terminal')}<span class="grow"></span><ChevronUp size={15} /></button>
      {/if}
    </div>
  {/if}
</article>

<style>
  article { position: relative; background: var(--panel); border: 1px solid var(--line); border-top: 3px solid var(--project); border-radius: 10px; }
  .current { border-inline-color: var(--muted); border-bottom-color: var(--muted); }
  .fill { display: flex; flex-direction: column; height: 100%; }
  .fill > .content { flex: 1; min-height: 0; }
  header { padding: 6px 6px 6px 5px; border-bottom: 1px solid var(--line); gap: 2px; }
  .title { margin-left: 3px; line-height: 1.3; }
  h3 { font-size: 1.06em; }
  .title p { font-size: 0.92em; }
  .title b { color: var(--project); font-weight: 600; }
  .grip { color: var(--muted); cursor: grab; display: inline-flex; padding: 4px 1px; }
  .count { color: var(--muted); padding: 0 5px; font-variant-numeric: tabular-nums; }
  .live { color: var(--string); }
  .hot { color: var(--accent-ink); }
  .sync { padding: 6px 6px 6px 8px; gap: 2px; }
  .branch { border: 1px solid var(--line); padding: 3px 9px; max-width: 75%; }
  .content { display: flex; flex-direction: column; }
  .lists { overflow: auto; max-height: 420px; padding-bottom: 8px; }
  .fixed .lists { max-height: none; flex: 1 1 0; min-height: 70px; }
  .minimized { flex: none; width: 100%; padding: 3px 9px 3px 11px; border-top: 1px solid var(--line); border-radius: 0 0 9px 9px; background: var(--bg); }
  .minimized :global(.live) { color: var(--string); }
  .alert { display: flex; gap: 8px; padding: 8px 12px; color: var(--danger); }
  .warn { color: var(--accent-ink); }
  .clean { padding: 6px 12px 2px; }
  form { display: grid; gap: 6px; padding: 6px 10px; }
  .publish { padding: 6px 10px; }
  form + .publish { padding-top: 0; }
  .publish button { width: 100%; justify-content: center; }
  .second { border: 1px solid var(--line); font-weight: 600; }
  textarea { resize: none; display: block; }
</style>
