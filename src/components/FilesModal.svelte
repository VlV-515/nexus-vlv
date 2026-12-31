<script lang="ts">
  import { ExternalLink, FolderTree, Pin, Save, TextAlignStart, TriangleAlert, X } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app, type OpenFiles } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { applyTheme, languageOf, monaco } from '../lib/monaco';
  import { FONT } from '../lib/theme';
  import type { FileTab, FileText } from '../lib/types';
  import { textChange } from '../lib/workspace';
  import FileIcon from './FileIcon.svelte';
  import FileTree from './FileTree.svelte';
  import Modal from './Modal.svelte';

  let { files }: { files: OpenFiles } = $props();
  const repo = $derived(files.repo);
  const path = $derived(files.path);
  const status = $derived(app.repos[repo]?.status);

  /** A file read from disk, kept with its text while its tab is open. */
  interface Doc {
    repo: string;
    model: monaco.editor.ITextModel;
    file: Omit<FileText, 'text'> & { path: string };
    /** Version of the text that is on disk; undoing back to it leaves nothing to save. */
    savedVersion: number;
    view: monaco.editor.ICodeEditorViewState | null;
    outside: 'changed' | 'gone' | null;
    saving: Promise<boolean> | null;
  }
  const docs = new Map<string, Doc>();
  const key = (repo: string, path: string) => `${repo}\n${path}`;

  let host = $state<HTMLElement>();
  let editor: monaco.editor.IStandaloneCodeEditor | undefined;
  let doc: Doc | undefined;
  /** File in the editor, without its text. */
  let file = $state.raw<Doc['file'] | null>(null);
  let dirty = $state(false);
  /** Open files with changes that are not on disk. */
  let drafts = $state.raw(new Set<string>());
  let selected = $state(false);
  let busy = $state<'save' | 'format' | null>(null);
  /** Message instead of the text. */
  let note = $state('');
  /** What happened to the file on disk while it was open. */
  let outside = $state<'changed' | 'gone' | null>(null);
  let problem = $state<{ text: string; detail: string } | null>(null);
  const editable = $derived(!!file && !file.binary && !file.large && !file.locked);
  const byRange = $derived(file?.formatter === 'Prettier' && /\.([mc]?[jt]sx?|json[c5]?|graphql)$/i.test(file.path));

  $effect(() => {
    if (!host) return;
    applyTheme(untrack(() => app.settings.codeTheme));
    const created = monaco.editor.create(host, {
      model: null,
      automaticLayout: true,
      fontFamily: FONT,
      fontLigatures: true,
      fontSize: untrack(() => app.settings.fontSize),
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      stickyScroll: { enabled: false },
      contextmenu: false,
      padding: { top: 6 },
      unusualLineTerminators: 'off',
      // Suggestions are only words of the same file.
      wordBasedSuggestions: 'currentDocument',
      quickSuggestions: { other: true, comments: false, strings: false },
      acceptSuggestionOnEnter: 'off',
    });
    created.onDidChangeModelContent(() => {
      check();
      // When undoing, the version is only right after this event.
      queueMicrotask(check);
    });
    created.onDidChangeCursorSelection(() => (selected = !created.getSelection()?.isEmpty()));
    editor = created;
    return () => {
      for (const d of docs.values()) d.model.dispose();
      docs.clear();
      created.dispose();
      editor = undefined;
      doc = undefined;
      app.drafts = [];
    };
  });

  $effect(() => {
    const { fontSize } = app.settings;
    editor?.updateOptions({ fontSize });
  });

  $effect(() => {
    const { theme, codeTheme } = app.settings;
    // The window takes its colors in this same update.
    void theme;
    void tick().then(() => applyTheme(codeTheme));
  });

  const isDirty = (d: Doc) => d.model.getAlternativeVersionId() !== d.savedVersion;

  function check() {
    dirty = !!doc && isDirty(doc);
    const open = [...docs.values()].filter(isDirty);
    drafts = new Set(open.map((d) => key(d.repo, d.file.path)));
    // Whoever wants to quit asks here first.
    app.drafts = open.map((d) => ({ repo: d.repo, path: d.file.path, save: () => saveDoc(d) }));
  }
  function markSaved(d: Doc, version = d.model.getAlternativeVersionId()) {
    d.savedVersion = version;
    check();
  }
  /** Takes the file out of the editor, keeping it. */
  function leave() {
    if (doc) doc.view = editor?.saveViewState() ?? null;
    editor?.setModel(null);
    doc = undefined;
    file = null;
    check();
  }
  /** Forgets a file whose text no longer matters. */
  function drop(d: Doc) {
    if (d === doc) leave();
    d.model.dispose();
    docs.delete(key(d.repo, d.file.path));
    check();
  }
  /** Puts a kept file in the editor, where it was left. */
  function enter(d: Doc) {
    doc = d;
    file = d.file;
    outside = d.outside;
    note = '';
    editor?.updateOptions({ readOnly: d.file.locked });
    editor?.setModel(d.model);
    editor?.restoreViewState(d.view);
    check();
    reveal();
  }
  function reveal() {
    const model = editor?.getModel();
    if (!model || !files.line) return;
    const line = Math.min(files.line, model.getLineCount());
    editor?.setPosition({ lineNumber: line, column: 1 });
    editor?.revealLineInCenter(line);
    editor?.focus();
  }
  const setOutside = (d: Doc, value: Doc['outside']) => {
    d.outside = value;
    if (d === doc) outside = value;
  };

  // The tab is being closed: unsaved changes are asked about first.
  app.closeDocument = async (tab: FileTab) => {
    const d = docs.get(key(tab.repo, tab.path));
    if (!d) return true;
    await d.saving;
    if (isDirty(d)) {
      const choice = await app.choose(t('unsavedTitle', { name: tab.path.split('/').pop()! }), [t('unsavedBody')], t('dontSave'), t('save'));
      if (choice === false || (choice === 'safe' && !(await saveDoc(d)))) return false;
    }
    drop(d);
    return true;
  };

  const fail = (error: unknown) => {
    const e = asError(error);
    problem = { text: app.errorText(e, repo), detail: e.code === 'missing_file' ? '' : e.detail };
  };

  $effect(() => {
    if (!host) return;
    const [from, wanted] = [repo, path];
    let current = true;
    untrack(() => {
      leave();
      problem = null;
      outside = null;
      note = wanted ? '' : t('pickFile');
      const known = wanted ? docs.get(key(from, wanted)) : undefined;
      if (known) {
        enter(known);
        void look();
      } else if (wanted) {
        api.readFile(from, wanted).then(
          (data) => current && show(data, from, wanted),
          (error) => {
            if (current) note = app.errorText(asError(error), from);
          },
        );
      }
    });
    return () => {
      current = false;
    };
  });
  // Asked for a line of the file that is already on screen.
  $effect(() => {
    if (files.line) untrack(reveal);
  });

  function show({ text, ...data }: FileText, from: string, wanted: string) {
    file = { ...data, path: wanted };
    if (data.binary || data.large) return (note = t(data.binary ? 'binaryEdit' : 'largeEdit'));
    const language = languageOf(wanted);
    const model = monaco.editor.createModel(text, language);
    // Follows the indentation of the file; these are only for files that have none yet.
    model.detectIndentation(language !== 'go', language === 'go' ? 4 : 2);
    const d: Doc = { repo: from, model, file, savedVersion: model.getAlternativeVersionId(), view: null, outside: null, saving: null };
    docs.set(key(from, wanted), d);
    enter(d);
  }

  /** Replaces the text as one step that can be undone, keeping the cursor when it can. */
  function replace(text: string) {
    const model = editor?.getModel();
    if (!model) return;
    const before = model.getValue(monaco.editor.EndOfLinePreference.LF);
    const change = textChange(before, text.replace(/\r\n?/g, '\n'));
    if (!change) return;
    const at = (offset: number) => {
      const lines = before.slice(0, offset).split('\n');
      return { lineNumber: lines.length, column: lines.at(-1)!.length + 1 };
    };
    const [start, end, inserted] = change;
    editor!.pushUndoStop();
    editor!.executeEdits('nexus', [{ range: monaco.Range.fromPositions(at(start), at(end)), text: inserted }]);
    editor!.pushUndoStop();
  }

  // ---- Changes made by other programs

  $effect(() => {
    void status;
    // Also when the view comes back: the repository may not have been watched meanwhile.
    void app.filesShown;
    untrack(() => void look());
  });

  async function look() {
    const d = doc;
    if (!d || d.saving) return;
    const known = d.file;
    try {
      const data = await api.readFile(d.repo, known.path);
      // Saved or left while it was being read.
      if (doc !== d || d.file !== known || d.saving) return;
      if (data.stamp === known.stamp && data.large === known.large) return setOutside(d, null);
      if (!same(data)) {
        if (isDirty(d)) return setOutside(d, 'changed');
        drop(d);
        note = '';
        show(data, d.repo, known.path);
      } else if (isDirty(d)) setOutside(d, 'changed');
      else load(d, data);
    } catch (error) {
      if (doc === d && asError(error).code === 'missing_file') setOutside(d, 'gone');
    }
  }
  /** Whether the new content can go in the same editor. */
  const same = (data: FileText) => !data.binary && !data.large && data.locked === doc?.file.locked;

  /** Takes the content of the disk into the file on screen. */
  function load(d: Doc, { text, ...data }: FileText) {
    d.file = file = { ...data, path: d.file.path };
    setOutside(d, null);
    if (data.locked) editor?.updateOptions({ readOnly: false });
    replace(text);
    editor?.updateOptions({ readOnly: data.locked });
    markSaved(d);
  }

  async function loadFromDisk() {
    const d = doc;
    if (!d) return;
    try {
      const data = await api.readFile(d.repo, d.file.path);
      if (doc !== d) return;
      if (same(data)) return load(d, data);
      const { path } = d.file;
      drop(d);
      outside = null;
      show(data, d.repo, path);
    } catch (error) {
      fail(error);
    }
  }

  // ---- Save and format

  const save = () => (doc ? saveDoc(doc) : Promise.resolve(true));

  /** Returns whether everything is on disk. */
  function saveDoc(d: Doc): Promise<boolean> {
    if (d.saving) return d.saving.then((ok) => (ok && isDirty(d) ? saveDoc(d) : ok));
    if (!isDirty(d) || d.file.locked) return Promise.resolve(!isDirty(d));
    busy = 'save';
    d.saving = write(d).finally(() => {
      d.saving = null;
      busy = null;
    });
    return d.saving;
  }

  async function write(d: Doc): Promise<boolean> {
    const known = d.file;
    const version = d.model.getAlternativeVersionId();
    const text = d.model.getValue();
    problem = null;
    try {
      const stamp = await app.saveFile(d.repo, known.path, text, known.stamp);
      if (stamp === null) {
        setOutside(d, 'changed');
        return false;
      }
      d.file = { ...known, stamp };
      if (d === doc) file = d.file;
      setOutside(d, null);
      markSaved(d, version);
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  }

  async function format() {
    const model = editor?.getModel();
    if (!file?.formatter || !editable || busy || !model) return;
    const known = file;
    const lf = monaco.editor.EndOfLinePreference.LF;
    const text = model.getValue(lf);
    const selection = editor!.getSelection();
    let range: [number, number] | null = null;
    if (byRange && selection && !selection.isEmpty()) {
      const start = model.getValueInRange(monaco.Range.fromPositions({ lineNumber: 1, column: 1 }, selection.getStartPosition()), lf).length;
      range = [start, start + model.getValueInRange(selection, lf).length];
    }
    busy = 'format';
    problem = null;
    editor!.updateOptions({ readOnly: true });
    try {
      const formatted = await api.formatFile(repo, known.path, text, range);
      if (editor?.getModel() !== model) return;
      editor.updateOptions({ readOnly: false });
      replace(formatted);
    } catch (error) {
      if (editor?.getModel() === model) fail(error);
    } finally {
      busy = null;
      if (editor?.getModel() === model) {
        editor.updateOptions({ readOnly: false });
        editor.focus();
      }
    }
  }

  const openInCode = () => path && api.openInCode(repo, path).catch(fail);

  function onkeydown(e: KeyboardEvent) {
    if (app.confirm || !app.filesShown || app.quickOpen) return;
    if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
    } else if (e.shiftKey && e.altKey && !e.metaKey && e.code === 'KeyF') {
      e.preventDefault();
      e.stopPropagation();
      void format();
    }
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

<Modal label={path ?? t('fileTree', { name: app.name(repo) })} width="95vw" height="92vh" quiet open={app.filesShown} onclose={() => app.closeFiles()}>
  <div class="layout">
    <header class="row">
      {#if path}<FileIcon {path} />{:else}<FolderTree size={16} />{/if}
      <div class="title grow">
        <strong class="cut">{path?.split('/').pop() ?? app.name(repo)}{#if dirty}<span class="unsaved" role="img" aria-label={t('unsavedMark')} title={t('unsavedMark')}></span>{/if}</strong>
        <span class="cut muted selectable">{path ? `${app.name(repo)} / ${path}` : repo}</span>
      </div>
      {#if file && !file.binary && !file.large}
        {#if file.locked}<span class="muted cut">{t('lockedFile')}</span>{:else}
          <button class="row" disabled={!file.formatter || !!busy} title={file.formatter ? `${t(byRange && selected ? 'formatSelection' : 'formatFile', { name: file.formatter })} (⇧⌥F)` : t('noFormatter')} onclick={format}><TextAlignStart size={15} class={busy === 'format' ? 'pulse' : ''} />{t('format')}</button>
          <button class={['row', { primary: dirty }]} disabled={!dirty || !!busy} title="{t('save')} (⌘S)" onclick={() => void save()}><Save size={15} />{t('save')}</button>
        {/if}
      {/if}
      {#if path}<button class="icon" aria-label={t('openInCode')} title={t('openInCode')} onclick={openInCode}><ExternalLink size={16} /></button>{/if}
      <button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={() => app.closeFiles()}><X size={17} /></button>
    </header>
    <div class="body">
      {#key repo}<FileTree {repo} {path} />{/key}
      <div class="side">
        {#if app.fileTabs.length}
          <div class="tabs" role="tablist" aria-label={t('openFilesList')}>
            {#each app.fileTabs as tab (key(tab.repo, tab.path))}
              {const active = $derived(tab.repo === repo && tab.path === path)}
              {const name = $derived(tab.path.split('/').pop()!)}
              <div class={['tab', { active }]} role="presentation" onauxclick={(e) => { if (e.button === 1) void app.closeFileTab(tab); }} {@attach (node) => { if (active) node.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }}>
                <button role="tab" aria-selected={active} class="row" title="{app.name(tab.repo)} / {tab.path}" onclick={() => app.selectFile(tab.path, tab.repo)}><FileIcon path={tab.path} /><span class="cut">{name}</span></button>
                {#if drafts.has(key(tab.repo, tab.path))}<span class="unsaved" role="img" aria-label={t('unsavedMark')} title={t('unsavedMark')}></span>{/if}
                {#if tab.pinned}
                  <button class="icon close pinned" aria-label="{t('unpin')}: {name}" title="{t('unpin')} (⌘K ⌘↩)" onclick={() => app.toggleFilePin(tab)}><Pin size={12} /></button>
                {:else}
                  <button class="icon close pin" aria-label="{t('pin')}: {name}" title="{t('pin')} (⌘K ⌘↩)" onclick={() => app.toggleFilePin(tab)}><Pin size={12} /></button>
                  <button class="icon close" aria-label="{t('closeFile')}: {name}" title="{t('closeFile')} (⌘W)" onclick={() => void app.closeFileTab(tab)}><X size={13} /></button>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
        {#if outside}
          <div class="bar row" role="alert"><TriangleAlert size={15} /><span class="grow">{t(outside === 'gone' ? 'goneOutside' : 'changedOutside')}</span>
            {#if outside === 'changed'}<button onclick={loadFromDisk}>{t('loadFromDisk')}</button>{/if}
          </div>
        {/if}
        {#if problem}
          <div class="bar row wrong" role="alert"><TriangleAlert size={15} />
            <div class="grow"><p>{problem.text}</p>{#if problem.detail}<pre class="selectable">{problem.detail}</pre>{/if}</div>
            <button class="icon" aria-label={t('close')} title={t('close')} onclick={() => (problem = null)}><X size={14} /></button>
          </div>
        {/if}
        <div class="editor"><div class={['host', { hidden: !!note }]} bind:this={host}></div>{#if note}<p class="note">{note}</p>{/if}</div>
      </div>
    </div>
  </div>
</Modal>

<style>
  .layout { display: grid; grid-template-rows: auto minmax(0, 1fr); height: calc(92vh - 2px); }
  header { padding: 8px 10px 8px 14px; background: var(--panel); border-bottom: 1px solid var(--line); }
  header button { flex: none; }
  .title { display: grid; line-height: 1.35; }
  .title .muted { font-size: 0.92em; }
  .unsaved { display: inline-block; width: 8px; height: 8px; margin-left: 7px; border-radius: 50%; background: var(--accent); }
  .body { display: grid; grid-template-columns: clamp(180px, 24vw, 320px) minmax(0, 1fr); }
  .side { display: flex; flex-direction: column; min-width: 0; }
  .tabs { flex: none; display: flex; overflow-x: auto; scrollbar-width: none; background: var(--panel); border-bottom: 1px solid var(--line); }
  .tab { display: flex; align-items: center; flex: none; max-width: 260px; padding-right: 4px; color: var(--muted); border-right: 1px solid var(--line); border-bottom: 2px solid transparent; }
  .tab [role='tab'] { min-width: 0; gap: 6px; padding: 5px 4px 5px 10px; border-radius: 0; }
  .tab.active { background: var(--bg); color: var(--ink); border-bottom-color: var(--accent); }
  .tab .unsaved { flex: none; margin: 0 4px; }
  .close { opacity: 0; width: 20px; height: 20px; }
  .tab:hover .close, .active .close, .close:focus-visible, .pinned { opacity: 1; }
  /* Only on hover: always on screen it would look pinned. */
  .active:not(:hover) .pin:not(:focus-visible) { opacity: 0; }
  .bar { flex: none; padding: 7px 10px 7px 14px; background: var(--raised); border-bottom: 1px solid var(--line); color: var(--accent-ink); }
  .bar button:not(.icon) { border: 1px solid var(--line); color: var(--ink); }
  .bar button:not(.icon):hover { background: var(--bg); }
  .wrong { color: var(--danger); align-items: flex-start; }
  .wrong > :global(svg) { margin-top: 3px; }
  pre { margin: 4px 0 0; max-height: 140px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 'Fira Code', ui-monospace, Menlo, monospace; color: var(--muted); }
  .editor { flex: 1; position: relative; }
  .host { position: absolute; inset: 0; }
  .hidden { visibility: hidden; }
  .note { position: absolute; inset: 0; display: grid; place-content: center; padding: 20px; text-align: center; color: var(--muted); pointer-events: none; }
  header :global(.pulse) { opacity: 0.4; }
</style>
