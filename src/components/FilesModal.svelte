<script lang="ts">
  import { ExternalLink, FolderTree, Save, TextAlignStart, TriangleAlert, X } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app, type OpenFiles } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { applyTheme, languageOf, monaco } from '../lib/monaco';
  import { FONT } from '../lib/theme';
  import type { FileText } from '../lib/types';
  import { textChange } from '../lib/workspace';
  import FileIcon from './FileIcon.svelte';
  import FileTree from './FileTree.svelte';
  import Modal from './Modal.svelte';

  let { files }: { files: OpenFiles } = $props();
  const repo = $derived(files.repo);
  const path = $derived(files.path);
  const status = $derived(app.repos[repo]?.status);

  let host = $state<HTMLElement>();
  let editor: monaco.editor.IStandaloneCodeEditor | undefined;
  /** File in the editor, without its text. */
  let file = $state.raw<(Omit<FileText, 'text'> & { path: string }) | null>(null);
  let dirty = $state(false);
  let selected = $state(false);
  let busy = $state<'save' | 'format' | null>(null);
  /** Message instead of the text. */
  let note = $state('');
  /** What happened to the file on disk while it was open. */
  let outside = $state<'changed' | 'gone' | null>(null);
  let problem = $state<{ text: string; detail: string } | null>(null);
  /** Version of the text that is on disk; undoing back to it leaves nothing to save. */
  let savedVersion = 0;
  let saving: Promise<boolean> | null = null;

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
      clear();
      created.dispose();
      editor = undefined;
      app.unsaved = null;
    };
  });

  $effect(() => {
    const { theme, codeTheme } = app.settings;
    // The window takes its colors in this same update.
    void theme;
    void tick().then(() => applyTheme(codeTheme));
  });

  function check() {
    dirty = !!editor?.getModel() && editor.getModel()!.getAlternativeVersionId() !== savedVersion;
    // Whoever wants to leave this file asks here first.
    app.unsaved = dirty && file ? { path: file.path, save, settled } : null;
  }
  function markSaved(version = editor?.getModel()?.getAlternativeVersionId() ?? 0) {
    savedVersion = version;
    check();
  }
  function clear() {
    const model = editor?.getModel();
    editor?.setModel(null);
    model?.dispose();
    check();
  }
  const fail = (error: unknown) => {
    const e = asError(error);
    problem = { text: app.errorText(e, repo), detail: e.code === 'missing_file' ? '' : e.detail };
  };

  $effect(() => {
    if (!host) return;
    const [from, wanted] = [repo, path];
    let current = true;
    untrack(() => {
      clear();
      file = null;
      problem = null;
      outside = null;
      note = wanted ? '' : t('pickFile');
    });
    if (wanted) {
      api.readFile(from, wanted).then(
        (data) => current && show(data, wanted),
        (error) => {
          if (current) note = app.errorText(asError(error), from);
        },
      );
    }
    return () => {
      current = false;
    };
  });

  function show({ text, ...data }: FileText, wanted: string) {
    file = { ...data, path: wanted };
    if (data.binary || data.large) return (note = t(data.binary ? 'binaryEdit' : 'largeEdit'));
    const language = languageOf(wanted);
    const model = monaco.editor.createModel(text, language);
    // Follows the indentation of the file; these are only for files that have none yet.
    model.detectIndentation(language !== 'go', language === 'go' ? 4 : 2);
    editor?.updateOptions({ readOnly: data.locked });
    editor?.setModel(model);
    markSaved();
    if (files.line) {
      const line = Math.min(files.line, model.getLineCount());
      editor?.setPosition({ lineNumber: line, column: 1 });
      editor?.revealLineInCenter(line);
      editor?.focus();
    }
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
    untrack(() => void look());
  });

  async function look() {
    const known = file;
    if (!known || saving) return;
    try {
      const data = await api.readFile(repo, known.path);
      // Saved or left while it was being read.
      if (file !== known || saving) return;
      if (data.stamp === known.stamp && data.large === known.large) return void (outside = null);
      if (!editor?.getModel() || !same(data)) {
        if (dirty) return void (outside = 'changed');
        clear();
        note = '';
        show(data, known.path);
      } else if (dirty) outside = 'changed';
      else load(data, known.path);
    } catch (error) {
      if (file === known && asError(error).code === 'missing_file') outside = 'gone';
    }
  }
  /** Whether the new content can go in the same editor. */
  const same = (data: FileText) => !data.binary && !data.large && data.locked === file?.locked;

  function load({ text, ...data }: FileText, wanted: string) {
    file = { ...data, path: wanted };
    outside = null;
    if (data.locked) editor?.updateOptions({ readOnly: false });
    replace(text);
    editor?.updateOptions({ readOnly: data.locked });
    markSaved();
  }

  async function loadFromDisk() {
    const known = file;
    if (!known) return;
    try {
      const data = await api.readFile(repo, known.path);
      if (file !== known) return;
      if (same(data)) return load(data, known.path);
      clear();
      outside = null;
      show(data, known.path);
    } catch (error) {
      fail(error);
    }
  }

  // ---- Save and format

  const settled = async () => void (await saving);

  /** Returns whether everything is on disk. */
  function save(): Promise<boolean> {
    if (saving) return saving.then((ok) => (ok && dirty ? save() : ok));
    if (!dirty || !editable) return Promise.resolve(!dirty);
    saving = write().finally(() => {
      saving = null;
      busy = null;
    });
    return saving;
  }

  async function write(): Promise<boolean> {
    const known = file!;
    const model = editor!.getModel()!;
    const version = model.getAlternativeVersionId();
    const text = model.getValue();
    busy = 'save';
    problem = null;
    const send = (expected: string | null) => api.saveFile(repo, known.path, text, expected);
    try {
      let stamp: string;
      try {
        stamp = await send(known.stamp);
      } catch (error) {
        if (asError(error).code !== 'file_changed') throw error;
        if (!(await app.ask(t('overwriteTitle', { name: known.path.split('/').pop()! }), [t('overwriteBody')], t('overwrite')))) {
          outside = 'changed';
          return false;
        }
        stamp = await send(null);
      }
      file = { ...known, stamp };
      outside = null;
      markSaved(version);
      app.saves++;
      void app.refresh(repo);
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
    if (app.confirm) return;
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

<Modal label={path ?? t('fileTree', { name: app.name(repo) })} width="95vw" height="92vh" quiet onclose={() => void app.closeFiles()}>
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
      <button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={() => void app.closeFiles()}><X size={17} /></button>
    </header>
    <div class="body">
      <FileTree {repo} {path} />
      <div class="side">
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
  .side { display: flex; flex-direction: column; }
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
