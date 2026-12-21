<script lang="ts">
  import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, ChevronRight, CloudUpload, GitBranch, GripVertical, RefreshCw, SquareTerminal, TriangleAlert } from '@lucide/svelte';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { terminals } from '../lib/terminals.svelte';
  import { clamp } from '../lib/workspace';
  import CommitList from './CommitList.svelte';
  import FileList from './FileList.svelte';
  import Menu from './Menu.svelte';
  import TerminalPanel from './TerminalPanel.svelte';

  let { path, columns, onDrag }: { path: string; columns: number; onDrag: (on: boolean) => void } = $props();

  const repo = $derived(app.repo(path));
  const card = $derived(app.card(path));
  const status = $derived(repo.status);
  const index = $derived(app.order.indexOf(path));
  const session = $derived(terminals.id(app.tab.id, path));
  const branch = $derived(status?.branch ?? (status?.head ? t('detached', { id: status.head.slice(0, 7) }) : t('noBranch')));
  const published = $derived(!!status?.upstream || !status?.hasRemote);
  let article: HTMLElement;
  let content = $state<HTMLElement>();

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(path);
      app.notify(t('copied'));
    } catch (error) {
      app.fail(error);
    }
  }

  function resize(event: PointerEvent) {
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, width: article.offsetWidth, height: content!.offsetHeight };
    const column = (start.width - (card.span - 1) * 12) / Math.min(card.span, columns);
    const move = (e: PointerEvent) => {
      if (Math.abs(e.clientY - start.y) > 4) card.height = Math.max(120, Math.round(start.height + e.clientY - start.y));
      card.span = clamp(Math.round((start.width + e.clientX - start.x) / column), 1, columns);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true });
  }
</script>

<article bind:this={article}>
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
    <button class={['icon', { live: terminals.has(session) }]} aria-pressed={card.terminal} aria-label={t(card.terminal ? 'hideTerminal' : 'showTerminal')} title={t(card.terminal ? 'hideTerminal' : 'showTerminal')} onclick={() => { card.terminal = !card.terminal; if (card.terminal) card.collapsed = false; }}><SquareTerminal size={16} /></button>
    <button class="icon" aria-expanded={!card.collapsed} aria-label={t(card.collapsed ? 'expand' : 'collapse')} title={t(card.collapsed ? 'expand' : 'collapse')} onclick={() => (card.collapsed = !card.collapsed)}>{#if card.collapsed}<ChevronRight size={16} />{:else}<ChevronDown size={16} />{/if}</button>
    <Menu
      label={t('options')}
      items={[
        { label: t('refresh'), run: () => app.refresh(path) },
        { label: t('discardAll'), run: () => app.discard(path, status!.changes), disabled: !status?.changes.length, danger: true },
        { label: t('reveal'), run: () => api.reveal(path).catch((e) => app.fail(e, path)), divider: true },
        { label: t('copyPath'), run: copyPath },
        { label: t('moveEarlier'), run: () => app.stepCard(path, -1), disabled: index === 0, divider: true },
        { label: t('moveLater'), run: () => app.stepCard(path, 1), disabled: index === app.order.length - 1 },
        { label: t('wider'), run: () => card.span++, disabled: card.span >= columns },
        { label: t('narrower'), run: () => (card.span = Math.min(card.span, columns) - 1), disabled: Math.min(card.span, columns) <= 1 },
        { label: t('fitContent'), run: () => (card.height = null), disabled: card.height === null },
        { label: t('removeFromTab'), run: () => app.toggleRepo(path), divider: true },
      ]}
    />
  </header>

  <div class="row sync">
    <button class="branch row" onclick={() => (app.branchPicker = path)} disabled={!status} title={t('switchBranch')}><GitBranch size={14} /><span class="cut">{status ? branch : '…'}</span></button>
    <span class="grow"></span>
    <button class="icon" disabled={!!repo.busy || !status?.hasRemote} aria-label={t('fetch')} title={t('fetch')} onclick={() => app.fetch(path)}><RefreshCw size={15} class={repo.busy === 'fetch' ? 'spin' : ''} /></button>
    <button class="icon" disabled={!!repo.busy || !status?.upstream} aria-label={t('pull')} title={t('pull')} onclick={() => app.pull(path)}>{#if repo.busy === 'pull'}<RefreshCw size={15} class="spin" />{:else}<ArrowDownToLine size={15} />{/if}</button>
    <button class={['icon', { hot: status?.hasRemote && (status.ahead > 0 || !published) }]} disabled={!!repo.busy || !status?.hasRemote || !status.branch || !status.head} aria-label={t(published ? 'push' : 'publish')} title={t(published ? 'push' : 'publish')} onclick={() => app.push(path)}>
      {#if repo.busy === 'push'}<RefreshCw size={15} class="spin" />{:else if published}<ArrowUpFromLine size={15} />{:else}<CloudUpload size={16} />{/if}
    </button>
  </div>

  {#if !card.collapsed}
    <div class={['content', { fixed: card.height !== null }]} bind:this={content} style:height={card.height === null ? null : `${card.height}px`}>
      <div class="lists">
        {#if repo.error}
          <p class="alert"><TriangleAlert size={15} />{app.errorText(repo.error, path)}</p>
        {:else if status}
          <div>
            {#if status.operation}<p class="alert warn"><TriangleAlert size={15} />{t('inProgress', { name: status.operation })}</p>{/if}
            <FileList {path} type="conflict" files={status.conflicts} />
            <FileList {path} type="staged" files={status.staged} />
            {#if status.staged.length || repo.message}
              <form onsubmit={(e) => { e.preventDefault(); void app.commit(path); }}>
                <textarea class="field" rows={Math.min(6, repo.message.split('\n').length)} bind:value={app.repos[path].message} placeholder={t('commitMessage')} aria-label={t('commitMessage')} onkeydown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); void app.commit(path); } }}></textarea>
                <button class="primary" disabled={!repo.message.trim() || !status.staged.length || !!repo.busy}>{t('commit')}</button>
              </form>
            {/if}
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
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <span class="corner" title={t('resizeCard')} onpointerdown={resize}></span>
  {/if}
</article>

<style>
  article { position: relative; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; container-type: inline-size; }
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
  .corner { position: absolute; right: 0; bottom: 0; width: 16px; height: 16px; cursor: nwse-resize; z-index: 2; touch-action: none; border-radius: 0 0 9px 0; background: linear-gradient(135deg, transparent 60%, var(--line) 60% 68%, transparent 68% 78%, var(--line) 78% 86%, transparent 86%); }
  .corner:hover { filter: brightness(1.8); }
  @container (min-width: 760px) {
    .lists { display: grid; grid-template-columns: 1fr 1fr; align-items: start; }
    .lists > div + div { border-left: 1px solid var(--line); min-height: 100%; }
  }
</style>
