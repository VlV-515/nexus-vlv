<script lang="ts">
  import { ArrowDown, ArrowUp, FolderTree, X } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app, type OpenDiff } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { applyTheme, languageOf, monaco } from '../lib/monaco';
  import { FONT } from '../lib/theme';
  import type { FileDiff } from '../lib/types';
  import FileIcon from './FileIcon.svelte';
  import Modal from './Modal.svelte';

  let { diff }: { diff: OpenDiff } = $props();
  const file = $derived(diff.files[diff.index]);
  const isCommit = $derived(diff.source.type === 'commit');
  let host = $state<HTMLElement>();
  let editor: monaco.editor.IStandaloneDiffEditor | undefined;
  let note = $state('');
  let loading = $state(true);
  let counts = $state<{ added: number; removed: number } | null>(null);

  $effect(() => {
    if (!host) return;
    applyTheme(untrack(() => app.settings.codeTheme));
    const created = monaco.editor.createDiffEditor(host, {
      readOnly: true,
      originalEditable: false,
      renderSideBySide: true,
      useInlineViewWhenSpaceIsLimited: false,
      automaticLayout: true,
      fontFamily: FONT,
      fontLigatures: true,
      fontSize: untrack(() => app.settings.fontSize),
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderOverviewRuler: true,
      renderMarginRevertIcon: false,
      ignoreTrimWhitespace: false,
      stickyScroll: { enabled: false },
      contextmenu: false,
      renderLineHighlight: 'none',
      padding: { top: 6 },
    });
    created.onDidUpdateDiff(() => {
      const lines = created.getLineChanges();
      if (!lines) return;
      const size = (from: number, to: number) => (to ? to - from + 1 : 0);
      counts = {
        added: lines.reduce((n, l) => n + size(l.modifiedStartLineNumber, l.modifiedEndLineNumber), 0),
        removed: lines.reduce((n, l) => n + size(l.originalStartLineNumber, l.originalEndLineNumber), 0),
      };
    });
    editor = created;
    return () => {
      clear();
      created.dispose();
      editor = undefined;
    };
  });

  $effect(() => {
    const { theme, codeTheme } = app.settings;
    // The window takes its colors in this same update.
    void theme;
    void tick().then(() => applyTheme(codeTheme));
  });

  function clear() {
    const model = editor?.getModel();
    editor?.setModel(null);
    model?.original.dispose();
    model?.modified.dispose();
  }

  function show(data: FileDiff, path: string) {
    clear();
    counts = null;
    if (data.old.binary || data.new.binary) return (note = t('binaryFile'));
    if (data.old.large || data.new.large) return (note = t('largeFile'));
    const language = languageOf(path);
    editor?.setModel({ original: monaco.editor.createModel(data.old.text, language), modified: monaco.editor.createModel(data.new.text, language) });
    if (data.old.text === data.new.text) note = t('sameContent');
    else {
      // Opens at the first change once the comparison is ready.
      const once = editor?.onDidUpdateDiff(() => {
        once?.dispose();
        editor?.revealFirstDiff();
      });
    }
  }

  $effect(() => {
    if (!host) return;
    const { repo, source } = diff;
    void app.saves;
    if (!file) {
      loading = false;
      note = t('sameContent');
      return;
    }
    const { path, from } = file;
    let current = true;
    loading = true;
    note = '';
    api.diff(repo, $state.snapshot(source), path, from).then(
      (data) => {
        if (!current) return;
        loading = false;
        untrack(() => show(data, path));
      },
      (error) => {
        if (!current) return;
        loading = false;
        clear();
        note = asError(error).detail || app.errorText(asError(error), repo);
      },
    );
    return () => {
      current = false;
    };
  });

  const close = () => (app.diff = null);
  /** Opens a file on disk in the tree, at the lines on screen when it is the one being compared. */
  function openInFiles(path: string) {
    const [lines] = (path === file.path && editor?.getModifiedEditor().getVisibleRanges()) || [];
    app.openFiles(diff.repo, path, lines && Math.round((lines.startLineNumber + lines.endLineNumber) / 2));
  }
  const step = (to: 'next' | 'previous') => editor?.goToDiff(to);
</script>

<Modal label={file?.path ?? diff.title} width="min(1500px, 95vw)" height="90vh" quiet onclose={close}>
  <div class="layout">
    <header class="row">
      <FileIcon path={file?.path ?? ''} />
      <div class="title grow">
        <strong class="cut">{isCommit ? diff.title : file?.path.split('/').pop()}</strong>
        <span class="cut muted selectable">{app.name(diff.repo)}{#if file}{' / '}{file.from ? `${file.from} → ` : ''}{file.path}{/if}</span>
      </div>
      {#if counts}<span class="removed">−{counts.removed}</span><span class="added">+{counts.added}</span>{/if}
      {#if file && file.kind !== 'deleted'}<button class="row" title={t('openInFilesNote')} onclick={() => openInFiles(file.path)}><FolderTree size={15} />{t('openInFiles')}</button>{/if}
      <button class="icon" aria-label={t('previousChange')} title={t('previousChange')} onclick={() => step('previous')}><ArrowUp size={16} /></button>
      <button class="icon" aria-label={t('nextChange')} title={t('nextChange')} onclick={() => step('next')}><ArrowDown size={16} /></button>
      <button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={close}><X size={17} /></button>
    </header>
    <div class={['body', { listed: diff.files.length > 1 || isCommit }]}>
      {#if diff.files.length > 1 || isCommit}
        <nav aria-label={t('files', { n: diff.files.length })}>
          {#if diff.message}<p class="message selectable">{diff.message}</p>{/if}
          <p class="muted total">{t('files', { n: diff.files.length })}</p>
          {#each diff.files as f, i (f.path)}
            <div class={['entry', { active: i === diff.index }]}>
            <button class="pick" aria-current={i === diff.index} title={f.path} onclick={() => (diff.index = i)}>
              <FileIcon path={f.path} /><span class="cut">{f.path.split('/').pop()}</span><span class="cut muted folder">{f.path.split('/').slice(0, -1).join('/')}</span>
            </button>
            {#if f.kind !== 'deleted'}<button class="icon go" aria-label="{t('openInFiles')}: {f.path}" title={t('openInFilesNote')} onclick={() => openInFiles(f.path)}><FolderTree size={14} /></button>{/if}
            </div>
          {/each}
        </nav>
      {/if}
      <div class="compare">
        <div class="sides muted"><span>{t('before')}</span><span>{t('after')}</span></div>
        <div class="editor"><div class={['host', { hidden: !!note && !counts }]} bind:this={host}></div>{#if note && !loading}<p class="note">{note}</p>{/if}</div>
      </div>
    </div>
  </div>
</Modal>

<style>
  .layout { display: grid; grid-template-rows: auto minmax(0, 1fr); height: calc(90vh - 2px); }
  header { padding: 8px 10px 8px 14px; background: var(--panel); border-bottom: 1px solid var(--line); }
  .title { display: grid; line-height: 1.35; }
  .title .muted { font-size: 0.92em; }
  .added { color: var(--added); } .removed { color: var(--removed); }
  .added, .removed { font-variant-numeric: tabular-nums; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); }
  .body.listed { grid-template-columns: 230px minmax(0, 1fr); }
  nav { overflow: auto; border-right: 1px solid var(--line); background: var(--panel); padding: 8px 0; }
  .entry { position: relative; }
  .entry:hover { background: var(--raised); }
  .go { position: absolute; right: 6px; top: 50%; translate: 0 -50%; opacity: 0; background: var(--raised); }
  .entry:hover .go, .go:focus-visible { opacity: 1; }
  nav .pick { display: grid; grid-template-columns: 16px minmax(0, 1fr); align-items: center; column-gap: 7px; width: 100%; text-align: left; border-radius: 0; padding: 4px 12px; line-height: 1.35; }
  nav .active { background: var(--raised); box-shadow: inset 2px 0 var(--accent); }
  .folder { font-size: 0.9em; grid-column: 2; }
  .message { padding: 2px 12px 10px; white-space: pre-wrap; overflow-wrap: anywhere; border-bottom: 1px solid var(--line); margin-bottom: 8px; max-height: 30vh; overflow: auto; }
  .total { padding: 0 12px 4px; }
  .compare { display: grid; grid-template-rows: auto minmax(0, 1fr); }
  .sides { display: grid; grid-template-columns: 1fr 1fr; padding: 4px 14px; border-bottom: 1px solid var(--line); }
  .editor { position: relative; }
  .host { position: absolute; inset: 0; }
  /* The viewport marker is a gray slab when everything fits; the scrollbar already shows the position. */
  .host :global(.diffViewport) { background: transparent !important; }
  .hidden { visibility: hidden; }
  .note { position: absolute; inset: 0; display: grid; place-content: center; padding: 20px; text-align: center; color: var(--muted); pointer-events: none; }
</style>
