<script lang="ts">
  import { ArrowDown, ArrowUp, Check, ExternalLink, Save, TriangleAlert, X } from '@lucide/svelte';
  import { tick, untrack } from 'svelte';
  import { api, asError } from '../lib/api';
  import { app, type OpenMerge } from '../lib/app.svelte';
  import { findConflicts, locate, resolution, type Block, type Choice, type Side } from '../lib/conflicts';
  import { t } from '../lib/i18n.svelte';
  import { applyTheme, languageOf, monaco } from '../lib/monaco';
  import { FONT } from '../lib/theme';
  import type { Conflict } from '../lib/types';
  import FileIcon from './FileIcon.svelte';
  import Modal from './Modal.svelte';

  type Editor = monaco.editor.IStandaloneCodeEditor;
  /** As in VS Code: what arrives on the left, what there was on the right. */
  const SIDES: Side[] = ['incoming', 'current'];

  let { merge }: { merge: OpenMerge } = $props();
  const repo = $derived(merge.repo);
  const path = $derived(merge.path);
  const status = $derived(app.repos[repo]?.status);
  const name = $derived(path.split('/').pop()!);

  const hosts = $state<Record<Side | 'result', HTMLElement | undefined>>({ incoming: undefined, current: undefined, result: undefined });
  let editors: Record<Side | 'result', Editor> | undefined;
  let marks: Record<Side | 'result', monaco.editor.IEditorDecorationsCollection> | undefined;

  let versions = $state.raw<Conflict | null>(null);
  /** Stamp of the file in the editor, or `null` when it cannot be resolved as text. */
  let stamp = $state<string | null>(null);
  let blocks = $state.raw<Block[]>([]);
  let broken = $state(false);
  let active = $state(0);
  let places: Record<Side, ReturnType<typeof locate>> = { incoming: [], current: [] };
  let names = $state.raw<Record<Side, string>>({ incoming: '', current: '' });
  let dirty = $state(false);
  let busy = $state(false);
  let note = $state('');
  let outside = $state(false);
  let problem = $state<{ text: string; detail: string } | null>(null);
  /** Version of the text that is on disk; undoing back to it leaves nothing to save. */
  let savedVersion = 0;
  let saving: Promise<boolean> | null = null;

  const pending = $derived(!!status?.conflicts.some((f) => f.path === path));

  $effect(() => {
    const { incoming, current, result } = hosts;
    if (!incoming || !current || !result) return;
    applyTheme(untrack(() => app.settings.codeTheme));
    const create = (host: HTMLElement, readOnly: boolean) =>
      monaco.editor.create(host, {
        model: null,
        readOnly,
        automaticLayout: true,
        fontFamily: FONT,
        fontLigatures: true,
        fontSize: untrack(() => app.settings.fontSize),
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        stickyScroll: { enabled: false },
        contextmenu: false,
        folding: false,
        padding: { top: 6 },
        unusualLineTerminators: 'off',
        renderLineHighlight: readOnly ? 'none' : 'line',
        wordBasedSuggestions: 'currentDocument',
        quickSuggestions: { other: true, comments: false, strings: false },
        acceptSuggestionOnEnter: 'off',
      });
    const created = { incoming: create(incoming, true), current: create(current, true), result: create(result, false) };
    editors = created;
    marks = { incoming: created.incoming.createDecorationsCollection(), current: created.current.createDecorationsCollection(), result: created.result.createDecorationsCollection() };
    created.result.onDidChangeModelContent(() => {
      read();
      check();
      // When undoing, the version is only right after this event.
      queueMicrotask(check);
    });
    created.result.onDidChangeCursorPosition(({ position }) => {
      const at = blocks.findIndex((b) => b.start <= position.lineNumber && position.lineNumber <= b.end);
      if (at >= 0 && at !== active) pick(at, false);
    });
    for (const side of SIDES) {
      created[side].onMouseDown(({ target }) => {
        const line = target.position?.lineNumber;
        const at = line ? places[side].findIndex((p) => p && p.line <= line && line < p.line + Math.max(p.count, 1)) : -1;
        if (at >= 0) pick(at);
      });
    }
    return () => {
      clear();
      Object.values(created).forEach((e) => e.dispose());
      editors = marks = undefined;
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
    const model = editors?.result.getModel();
    dirty = !!model && model.getAlternativeVersionId() !== savedVersion;
    // Whoever wants to leave this file asks here first.
    app.unsaved = dirty ? { path, save, settled: async () => void (await saving) } : null;
  }
  function clear() {
    for (const editor of Object.values(editors ?? {})) {
      const model = editor.getModel();
      editor.setModel(null);
      model?.dispose();
    }
    blocks = [];
    broken = false;
    check();
  }
  const fail = (error: unknown) => {
    const e = asError(error);
    problem = { text: app.errorText(e, repo), detail: e.detail === path ? '' : e.detail };
  };

  // ---- Load

  $effect(() => {
    void path;
    if (hosts.incoming && hosts.current && hosts.result) untrack(() => void load());
  });

  async function load() {
    const [from, wanted] = [repo, path];
    const left = () => !editors || from !== repo || wanted !== path;
    try {
      const [found, file] = await Promise.all([
        api.loadConflict(from, wanted),
        api.readFile(from, wanted).catch((error) => {
          // A deleted file, or a link that leads nowhere, is chosen as a whole.
          if (['missing_file', 'outside'].includes(asError(error).code)) return null;
          throw error;
        }),
      ]);
      if (left()) return;
      clear();
      versions = found;
      outside = false;
      problem = null;
      note = '';
      const sides = [found.current, found.incoming];
      if (!file || file.binary || file.large || file.locked || found.link || found.submodule || sides.some((s) => !s.exists || s.binary || s.large)) {
        stamp = null;
        note = why(found);
        return;
      }
      stamp = file.stamp;
      const language = languageOf(wanted);
      for (const side of SIDES) editors![side].setModel(monaco.editor.createModel(found[side].text, language));
      const model = monaco.editor.createModel(file.text, language);
      model.detectIndentation(language !== 'go', language === 'go' ? 4 : 2);
      savedVersion = model.getAlternativeVersionId();
      editors!.result.setModel(model);
      read();
      names = blocks[0]?.names ?? { incoming: '', current: '' };
      check();
      pick(0);
    } catch (error) {
      if (left()) return;
      clear();
      versions = null;
      stamp = null;
      note = app.errorText(asError(error), from);
    }
  }

  function why({ current, incoming, submodule }: Conflict) {
    if (submodule) return t('conflictSubmodule');
    if (!current.exists && !incoming.exists) return t('conflictBothDeleted');
    if (!current.exists) return t('conflictCurrentDeleted');
    if (!incoming.exists) return t('conflictIncomingDeleted');
    return t('conflictWhole');
  }

  $effect(() => {
    void status;
    untrack(() => void look());
  });

  /** Follows what other programs do with the file. */
  async function look() {
    const known = stamp;
    if (!known || busy || saving) return;
    const data = await api.readFile(repo, path).catch(() => null);
    if (stamp !== known || busy || saving || !pending) return;
    if (data?.stamp === known) outside = false;
    else if (dirty) outside = true;
    else await load();
  }

  // ---- Conflicts

  function read() {
    const model = editors?.result.getModel();
    if (!model) return;
    const lines = model.getLinesContent();
    const before = blocks.length;
    ({ blocks, broken } = findConflicts(lines));
    active = Math.max(0, Math.min(active, blocks.length - 1));
    // The versions never change, so neither do their places until a conflict comes or goes.
    if (blocks.length !== before) for (const side of SIDES) places[side] = locate(editors![side].getModel()!.getLinesContent(), lines, blocks, side);
    paint();
  }

  function paint() {
    const mark = (from: number, to: number, className: string, on: boolean) => ({ range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className, linesDecorationsClassName: on ? 'merge-active' : null } });
    marks?.result.set(
      blocks.flatMap((b, i) => {
        const on = i === active;
        return [
          mark(b.start, b.start, 'merge-marker', on),
          ...(b.middle - b.start > 1 ? [mark(b.start + 1, b.middle - 1, 'merge-current', on)] : []),
          mark(b.middle, b.separator, 'merge-marker', on),
          ...(b.end - b.separator > 1 ? [mark(b.separator + 1, b.end - 1, 'merge-incoming', on)] : []),
          mark(b.end, b.end, 'merge-marker', on),
        ];
      }),
    );
    for (const side of SIDES) {
      const total = editors?.[side].getModel()?.getLineCount() ?? 1;
      marks?.[side].set(
        places[side].flatMap((p, i) => {
          if (!p) return [];
          const on = i === active;
          // Without lines of its own, a line shows where it would go.
          return p.count ? [mark(p.line, p.line + p.count - 1, `merge-${side}`, on)] : [mark(Math.min(p.line, total), Math.min(p.line, total), p.line > total ? 'merge-gap-end' : 'merge-gap', on)];
        }),
      );
    }
  }

  /** Makes a conflict the current one and shows it in the three editors. */
  function pick(index: number, move = true) {
    if (!editors || !blocks[index]) return;
    active = index;
    paint();
    if (move) {
      editors.result.setPosition({ lineNumber: blocks[index].start, column: 1 });
      editors.result.revealLinesInCenter(blocks[index].start, blocks[index].end);
    }
    for (const side of SIDES) {
      const place = places[side][index];
      if (place) editors[side].revealLinesInCenter(place.line, place.line + place.count);
    }
  }
  const step = (by: number) => pick((active + by + blocks.length) % blocks.length);

  function replace(block: Block, choice: Choice) {
    const { from, to, text } = resolution(editors!.result.getModel()!.getLinesContent(), block, choice);
    editors!.result.executeEdits('nexus', [{ range: new monaco.Range(...from, ...to), text }]);
  }

  function accept(choice: Choice) {
    const block = blocks[active];
    if (!block) return;
    editors!.result.pushUndoStop();
    replace(block, choice);
    editors!.result.pushUndoStop();
    pick(active);
  }

  /** One step to undo. From the last one, so that the lines of the others do not move. */
  function acceptAll(side: Side) {
    editors!.result.pushUndoStop();
    for (const block of blocks.toReversed()) replace(block, side);
    editors!.result.pushUndoStop();
  }

  // ---- Save and finish

  /** Returns whether everything is on disk. */
  function save(): Promise<boolean> {
    if (saving) return saving.then((ok) => (ok && dirty ? save() : ok));
    if (!dirty) return Promise.resolve(true);
    saving = write().finally(() => (saving = null));
    return saving;
  }

  async function write(): Promise<boolean> {
    const model = editors!.result.getModel()!;
    const version = model.getAlternativeVersionId();
    problem = null;
    try {
      const saved = await app.saveFile(repo, path, model.getValue(), stamp!);
      outside = saved === null;
      if (saved === null) return false;
      stamp = saved;
      savedVersion = version;
      check();
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  }

  async function finish() {
    if (busy) return;
    if ((blocks.length || broken) && !(await app.ask(t('markersTitle', { name }), [t('markersBody')], t('markResolved')))) return;
    busy = true;
    try {
      if (await save()) await app.resolve(repo, path);
    } finally {
      busy = false;
    }
  }

  async function take(side: Side) {
    if (busy || !versions) return;
    const title = versions[side].exists ? t(side === 'current' ? 'takeCurrentTitle' : 'takeIncomingTitle', { name }) : t('takeDeletedTitle', { name });
    const action = versions[side].exists ? t(side === 'current' ? 'useCurrent' : 'useIncoming') : t('deleteFile');
    if (!(await app.ask(title, [t('takeBody')], action))) return;
    busy = true;
    try {
      await app.resolve(repo, path, side);
    } finally {
      busy = false;
    }
  }

  const openInCode = () => api.openInCode(repo, path).catch(fail);
  /** `HEAD` says little: the branch is the same place. */
  const label = (side: Side) => (names[side] === 'HEAD' && status?.branch ? status.branch : names[side]);

  function onkeydown(e: KeyboardEvent) {
    if (!app.confirm && e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
    }
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

<Modal label="{t('conflicts')}: {path}" width="95vw" height="92vh" quiet onclose={() => void app.closeMerge()}>
  <div class="layout">
    <header class="row">
      <FileIcon {path} />
      <div class="title grow">
        <strong class="cut">{name}{#if dirty}<span class="unsaved" role="img" aria-label={t('unsavedMark')} title={t('unsavedMark')}></span>{/if}</strong>
        <span class="cut muted selectable">{app.name(repo)} / {path}</span>
      </div>
      {#if stamp}
        <button class="row" disabled={!dirty || busy} title="{t('save')} (⌘S)" onclick={() => void save()}><Save size={15} />{t('save')}</button>
        <button class={['row', { primary: !blocks.length && !broken }]} disabled={busy || !pending} title={t('finishMergeNote')} onclick={finish}><Check size={15} />{t('markResolved')}</button>
      {/if}
      <button class="icon" aria-label={t('openInCode')} title={t('openInCode')} onclick={openInCode}><ExternalLink size={16} /></button>
      <button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={() => void app.closeMerge()}><X size={17} /></button>
    </header>
    {#if outside || (stamp && !pending && !busy)}
      <div class="bar row" role="alert"><TriangleAlert size={15} /><span class="grow">{t(pending ? 'changedOutside' : 'resolvedOutside')}</span>
        {#if pending}<button onclick={load}>{t('loadFromDisk')}</button>{/if}
      </div>
    {/if}
    {#if problem}
      <div class="bar row wrong" role="alert"><TriangleAlert size={15} />
        <div class="grow"><p>{problem.text}</p>{#if problem.detail}<pre class="selectable">{problem.detail}</pre>{/if}</div>
        <button class="icon" aria-label={t('close')} title={t('close')} onclick={() => (problem = null)}><X size={14} /></button>
      </div>
    {/if}
    <div class="body">
      <div class={['panes', { hidden: !stamp }]}>
        <div class="versions">
          {#each SIDES as side (side)}
            <section aria-label={t(side === 'current' ? 'currentVersion' : 'incomingVersion')}>
              <div class="head row"><i class={side}></i><b>{t(side === 'current' ? 'currentVersion' : 'incomingVersion')}</b><span class="cut muted grow" title={label(side)}>{label(side)}</span>
                <button disabled={!blocks.length || busy} title={t(side === 'current' ? 'acceptAllCurrent' : 'acceptAllIncoming')} aria-label={t(side === 'current' ? 'acceptAllCurrent' : 'acceptAllIncoming')} onclick={() => acceptAll(side)}>{t('acceptAll')}</button>
              </div>
              <div class="editor"><div class="host" bind:this={hosts[side]}></div></div>
            </section>
          {/each}
        </div>
        <section aria-label={t('mergeResult')}>
          <div class="head tools row">
            <b>{t('mergeResult')}</b>
            <span class="muted" role="status">{blocks.length ? t('conflictOf', { n: active + 1, total: blocks.length }) : t(broken ? 'brokenMarkers' : 'noConflictsLeft')}</span>
            <button class="icon" disabled={blocks.length < 2} aria-label={t('previousConflict')} title={t('previousConflict')} onclick={() => step(-1)}><ArrowUp size={16} /></button>
            <button class="icon" disabled={blocks.length < 2} aria-label={t('nextConflict')} title={t('nextConflict')} onclick={() => step(1)}><ArrowDown size={16} /></button>
            <span class="grow"></span>
            <button disabled={!blocks.length || busy} onclick={() => accept('incoming')}><i class="incoming"></i>{t('acceptIncoming')}</button>
            <button disabled={!blocks.length || busy} title={t('acceptBothNote')} onclick={() => accept('both')}>{t('acceptBoth')}</button>
            <button disabled={!blocks.length || busy} onclick={() => accept('current')}><i class="current"></i>{t('acceptCurrent')}</button>
          </div>
          <div class="editor"><div class="host" bind:this={hosts.result}></div></div>
        </section>
      </div>
      {#if note && !stamp}
        <div class="whole">
          <p>{note}</p>
          {#if versions && !versions.submodule}
            <div class="row">
              {#each SIDES.filter((side) => versions?.[side].exists) as side (side)}<button disabled={busy} onclick={() => take(side)}>{t(side === 'current' ? 'useCurrent' : 'useIncoming')}</button>{/each}
              {#if !versions.incoming.exists || !versions.current.exists}<button disabled={busy} onclick={() => take(versions?.incoming.exists ? 'current' : 'incoming')}>{t('deleteFile')}</button>{/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</Modal>

<style>
  .layout { display: flex; flex-direction: column; height: calc(92vh - 2px); }
  header { flex: none; padding: 8px 10px 8px 14px; background: var(--panel); border-bottom: 1px solid var(--line); }
  header button { flex: none; }
  .title { display: grid; line-height: 1.35; }
  .title .muted { font-size: 0.92em; }
  .unsaved { display: inline-block; width: 8px; height: 8px; margin-left: 7px; border-radius: 50%; background: var(--accent); }
  .bar { flex: none; padding: 7px 10px 7px 14px; background: var(--raised); border-bottom: 1px solid var(--line); color: var(--accent-ink); }
  .bar button:not(.icon) { border: 1px solid var(--line); color: var(--ink); }
  .wrong { color: var(--danger); align-items: flex-start; }
  pre { margin: 4px 0 0; max-height: 140px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 'Fira Code', ui-monospace, Menlo, monospace; color: var(--muted); }
  .body { flex: 1; min-height: 0; position: relative; }
  .panes { height: 100%; display: grid; grid-template-rows: minmax(0, 1fr) minmax(0, 1.2fr); }
  .versions { display: grid; grid-template-columns: 1fr 1fr; }
  .versions section + section { border-left: 1px solid var(--line); }
  section { display: flex; flex-direction: column; min-height: 0; }
  .head { flex: none; padding: 4px 8px 4px 14px; min-height: 34px; background: var(--panel); border-bottom: 1px solid var(--line); }
  .head button:not(.icon) { flex: none; border: 1px solid var(--line); padding: 2px 9px; }
  .tools { border-top: 1px solid var(--line); flex-wrap: wrap; }
  i { display: inline-block; flex: none; width: 9px; height: 9px; border-radius: 2px; }
  button i { margin-right: 6px; }
  i.current { background: var(--added); }
  i.incoming { background: var(--modified); }
  .editor { flex: 1; min-height: 0; position: relative; }
  .host { position: absolute; inset: 0; }
  .hidden { visibility: hidden; }
  .whole { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 20px; text-align: center; }
  .whole .row { flex-wrap: wrap; justify-content: center; }
  .whole button { border: 1px solid var(--line); padding: 5px 12px; }
  .host :global(.merge-current) { background: var(--added-bg); }
  .host :global(.merge-incoming) { background: var(--incoming-bg); }
  .host :global(.merge-marker) { background: var(--raised); }
  .host :global(.merge-active) { width: 3px !important; background: var(--accent); }
  .host :global(.merge-gap) { border-top: 2px solid var(--accent); }
  .host :global(.merge-gap-end) { border-bottom: 2px solid var(--accent); }
</style>
