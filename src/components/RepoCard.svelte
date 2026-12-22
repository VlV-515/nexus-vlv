<script lang="ts">
  import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, ChevronRight, CloudUpload, FolderTree, GitBranch, GripVertical, RefreshCw, SquareTerminal, TriangleAlert } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { commonItems, remoteActions } from '../lib/repo-menu';
  import { terminals } from '../lib/terminals.svelte';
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
  let article: HTMLElement;
</script>

<article class={{ fill: fill && !card.collapsed }} bind:this={article}>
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
    <h3 class="cut" title={path}>{app.name(path)}</h3>
    <span class="grow"></span>
    {#if status?.behind}<span class="count" title={t('toPull', { n: status.behind })}>{status.behind}↓</span>{/if}
    {#if status?.ahead}<span class="count" title={t('toPush', { n: status.ahead })}>{status.ahead}↑</span>{/if}
    <button class="icon" disabled={!!repo.error} aria-label={t('viewFiles')} title={t('viewFiles')} onclick={() => app.openFiles(path)}><FolderTree size={16} /></button>
    <button class={['icon', { live: terminals.has(session) }]} aria-pressed={card.terminal} aria-label={t(card.terminal ? 'hideTerminal' : 'showTerminal')} title={t(card.terminal ? 'hideTerminal' : 'showTerminal')} onclick={() => { card.terminal = !card.terminal; if (card.terminal) card.collapsed = false; }}><SquareTerminal size={16} /></button>
    <button class="icon" aria-expanded={!card.collapsed} aria-label={t(card.collapsed ? 'expand' : 'collapse')} title={t(card.collapsed ? 'expand' : 'collapse')} onclick={() => (card.collapsed = !card.collapsed)}>{#if card.collapsed}<ChevronRight size={16} />{:else}<ChevronDown size={16} />{/if}</button>
    <Menu
      label={t('options')}
      items={[
        ...commonItems(path),
        { label: t('moveEarlier'), run: () => app.stepCard(path, -1), disabled: index === 0, divider: true },
        { label: t('moveLater'), run: () => app.stepCard(path, 1), disabled: index === app.order.length - 1 },
        ...sizes,
        { label: t('removeFromTab'), run: () => app.toggleRepo(path), divider: true },
      ]}
    />
  </header>

  <div class="row sync">
    <button class="branch row" onclick={() => (app.branchPicker = path)} disabled={!status} title={t('switchBranch')}><GitBranch size={14} /><span class="cut">{status ? branch : '…'}</span></button>
    <span class="grow"></span>
    <button class="icon" disabled={!can.fetch} aria-label={t('fetch')} title={t('fetch')} onclick={() => app.fetch(path)}><RefreshCw size={15} class={repo.busy === 'fetch' ? 'spin' : ''} /></button>
    <button class="icon" disabled={!can.pull} aria-label={t('pull')} title={t('pull')} onclick={() => app.pull(path)}>{#if repo.busy === 'pull'}<RefreshCw size={15} class="spin" />{:else}<ArrowDownToLine size={15} />{/if}</button>
    <button class={['icon', { hot: status?.hasRemote && (status.ahead > 0 || !can.published) }]} disabled={!can.push} aria-label={t(can.published ? 'push' : 'publish')} title={t(can.published ? 'push' : 'publish')} onclick={() => app.push(path)}>
      {#if repo.busy === 'push'}<RefreshCw size={15} class="spin" />{:else if can.published}<ArrowUpFromLine size={15} />{:else}<CloudUpload size={16} />{/if}
    </button>
  </div>

  {#if !card.collapsed}
    <div class={['content', { fixed: fill || height !== null }]} style:height={height === null ? null : `${height}px`}>
      <div class="lists">
        {#if repo.error}
          <p class="alert"><TriangleAlert size={15} />{app.errorText(repo.error, path)}</p>
        {:else if status}
          <div>
            {#if status.operation}<p class="alert warn"><TriangleAlert size={15} />{t('inProgress', { name: status.operation })}</p>{/if}
            {#if app.changes(path) || repo.message}
              <form onsubmit={(e) => { e.preventDefault(); void app.commit(path); }}>
                <textarea class="field" rows={Math.min(6, repo.message.split('\n').length)} bind:value={app.repos[path].message} placeholder={t('commitMessage')} aria-label={t('commitMessage')} onkeydown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); void app.commit(path); } }}></textarea>
                <button class="primary" title={status.staged.length ? null : t('stageFirst')} disabled={!repo.message.trim() || !status.staged.length || !!repo.busy}>{t('commit')}</button>
              </form>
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
      {#if card.terminal}{#key session}<TerminalPanel id={session} {path} />{/key}{/if}
    </div>
  {/if}
</article>

<style>
  article { position: relative; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; }
  .fill { display: flex; flex-direction: column; height: 100%; }
  .fill > .content { flex: 1; min-height: 0; }
  header { padding: 6px 6px 6px 5px; border-bottom: 1px solid var(--line); gap: 2px; }
  h3 { font-size: 1.06em; margin-left: 3px; }
  .grip { color: var(--muted); cursor: grab; display: inline-flex; padding: 4px 1px; }
  .count { color: var(--muted); padding: 0 5px; font-variant-numeric: tabular-nums; }
  .live { color: var(--string); }
  .hot { color: var(--accent-ink); }
  .sync { padding: 6px 6px 6px 8px; gap: 2px; }
  .branch { border: 1px solid var(--line); padding: 3px 9px; max-width: 75%; }
  .content { display: flex; flex-direction: column; }
  .lists { overflow: auto; max-height: 420px; padding-bottom: 8px; }
  .fixed .lists { max-height: none; flex: 1 1 0; }
  .alert { display: flex; gap: 8px; padding: 8px 12px; color: var(--danger); }
  .warn { color: var(--accent-ink); }
  .clean { padding: 6px 12px 2px; }
  form { display: grid; gap: 6px; padding: 6px 10px; }
  textarea { resize: none; display: block; }
</style>
