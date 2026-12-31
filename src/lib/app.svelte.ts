/** Application state and every action the interface can start. */
import { api, asError } from './api';
import { planSync, runGroups, type BatchAction, type Plan } from './batch';
import { language, messages, t, type Key } from './i18n.svelte';
import { terminals } from './terminals.svelte';
import type { AppError, CardLayout, Commit, CommitDetail, DiffSource, FileChange, FileTab, FoundRepo, Layout, LogPage, LogScope, Project, Settings, Sort, Status, Tab } from './types';
import { canCommit, DEFAULT_SETTINGS, freeColor, inOrder, moveTo, newCard, newId, newTab, nextMessage, pinnedFirst, placeOf, PROJECT_COLORS, projectOf, repoName, restore, sameFile, sortRepos } from './workspace';

const PAGE = 20;

export interface Toast {
  id: number;
  kind: 'error' | 'info';
  text: string;
  detail: string;
}

export interface Confirm {
  title: string;
  body: string[];
  action: string;
  /** Third way out that loses nothing. */
  safe?: string;
  answer: (choice: boolean | 'safe') => void;
}

export interface OpenFiles {
  repo: string;
  /** Selected file. */
  path: string | null;
  /** Line to show first. */
  line?: number;
}

/** File of the files view with changes that are not on disk. */
export interface Draft {
  repo: string;
  path: string;
  save: () => Promise<boolean>;
}

/** File with changes that are only in the editor. */
export interface Unsaved {
  path: string;
  save: () => Promise<boolean>;
  /** Waits for a save that is already running. */
  settled: () => Promise<void>;
}

export interface OpenDiff {
  repo: string;
  title: string;
  source: DiffSource;
  files: FileChange[];
  index: number;
  message: string;
}

/** New version of the app. */
export interface AppUpdate {
  version: string;
  notes: string;
  phase: 'found' | 'downloading' | 'ready' | 'installing';
  percent: number;
}

/** File in conflict being resolved. */
export interface OpenMerge {
  repo: string;
  path: string;
}

/** One action over the repositories of a tab. */
export interface Batch {
  action: BatchAction;
  repos: {
    path: string;
    chosen: boolean;
    state: 'waiting' | 'running' | 'done' | 'skipped' | 'failed';
    note: string;
    /** Git's own message. */
    detail: string;
  }[];
  started: boolean;
  finished: boolean;
}

export interface RepoState {
  status?: Status;
  error?: AppError;
  logs: Partial<Record<LogScope, LogPage>>;
  /** Running operation: fetch, pull, push, publish, commit or switch. */
  busy?: string;
  message: string;
}

const count = (s?: Status) => (s ? s.staged.length + s.changes.length + s.conflicts.length : 0);

class App {
  ready = $state(false);
  projects = $state<Project[]>([]);
  /** Repositories found in each project; `null` when its folder is missing. */
  found = $state<Record<string, FoundRepo[] | null>>({});
  tabs = $state<Tab[]>([newTab()]);
  activeTab = $state('');
  settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  repos = $state<Record<string, RepoState>>({});
  toasts = $state<Toast[]>([]);
  confirm = $state<Confirm | null>(null);
  diff = $state<OpenDiff | null>(null);
  /** What the files view shows. It stays while the view is hidden, to come back to it. */
  files = $state<OpenFiles | null>(null);
  filesShown = $state(false);
  fileTabs = $state<FileTab[]>([]);
  drafts = $state.raw<Draft[]>([]);
  /** Set by the files view, which owns the text of the open files. */
  closeDocument: (file: FileTab) => Promise<boolean> = async () => true;
  quickOpen = $state(false);
  merge = $state<OpenMerge | null>(null);
  unsaved = $state.raw<Unsaved | null>(null);
  /** Files saved from the editor, so that an open comparison is read again. */
  saves = $state(0);
  dialog = $state<'settings' | 'about' | 'update' | null>(null);
  update = $state<AppUpdate | null>(null);
  /** Looking for a new version because the user asked. */
  checking = $state(false);
  branchPicker = $state<string | null>(null);
  /** Repository being published on GitHub. */
  publishing = $state<string | null>(null);
  batch = $state<Batch | null>(null);
  renaming = $state<string | null>(null);
  /** Terminals of the bottom panel, shared by every tab. */
  globals = $state<string[]>([]);
  activeGlobal = $state('');
  dock = $state(false);
  /** Card used last. */
  lastCard = $state('');

  tab = $derived(this.tabs.find((t) => t.id === this.activeTab) ?? this.tabs[0]);
  names = $derived(new Map(Object.values(this.found).flatMap((list) => (list ?? []).map((r) => [r.path, repoName(r)] as const))));
  order = $derived(
    sortRepos(this.tab.repos, this.tab.sort, (path) => {
      const status = this.repos[path]?.status;
      return {
        name: this.name(path),
        project: this.projects.indexOf(this.projectOf(path)!),
        branch: status?.branch ?? '',
        changes: count(status),
        lastCommit: status?.lastCommit ?? 0,
      };
    }),
  );

  /** Repository of the shortcuts: the card used last, or the first one. */
  current = $derived(this.tab.repos.includes(this.lastCard) ? this.lastCard : this.order[0]);

  #running = new Map<string, Promise<void>>();
  #again = new Set<string>();
  #operations = new Map<string, Promise<boolean>>();
  #saveTimer: ReturnType<typeof setTimeout> | undefined;
  #logKeys = new Map<string, string>();
  #toast = 0;

  name = (path: string) => this.names.get(path) ?? path.split('/').pop() ?? path;
  projectOf = (path: string) => projectOf(this.projects, path);
  /** Folder that holds a repository, from its project. */
  place = (path: string) => placeOf(path, this.projectOf(path));
  color = (project?: Project) => (project ? `var(--project-${PROJECT_COLORS[project.color]})` : 'var(--line)');
  changes = (path: string) => count(this.repos[path]?.status);
  /** State of a repository that is already registered. */
  repo = (path: string): RepoState => this.repos[path] ?? { logs: {}, message: '' };
  card = (path: string): CardLayout => this.tab.cards[path];

  // ---- Start, save and close

  async start() {
    try {
      const saved = restore(await api.loadState());
      this.projects = saved.projects;
      this.tabs = saved.tabs;
      this.activeTab = saved.activeTab;
      this.settings = saved.settings;
      this.fileTabs = saved.files;
      if (saved.activeFile) this.files = { repo: saved.activeFile.repo, path: saved.activeFile.path };
      for (const tab of saved.tabs) tab.repos.forEach((r) => this.#register(r));
    } catch (error) {
      this.fail(error);
    }
    if (!this.activeTab) this.activeTab = this.tabs[0].id;
    language.current = this.settings.language;
    this.ready = true;
    await Promise.all(this.projects.map((p) => this.scan(p)));
  }

  /** Called whenever something that must survive a restart changes. */
  scheduleSave(snapshot: string) {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => this.#save(snapshot), 250);
  }

  snapshot = () => JSON.stringify({ version: 1, projects: this.projects, tabs: this.tabs, activeTab: this.activeTab, settings: this.settings, files: this.fileTabs, activeFile: this.files?.path ? { repo: this.files.repo, path: this.files.path, pinned: false } : null });

  async #save(snapshot: string) {
    try {
      await api.saveState(JSON.parse(snapshot));
    } catch (error) {
      this.fail(error);
    }
  }

  /** Asks about unsaved files and running terminals, and saves. Returns whether to close. */
  async prepareToClose(): Promise<boolean> {
    if (!(await this.leaveFile())) return false;
    if (!(await this.leaveDrafts())) return false;
    if (!(await this.#endTerminals(terminals.ids()))) return false;
    clearTimeout(this.#saveTimer);
    await this.#save(this.snapshot());
    return true;
  }

  async quit() {
    if (await this.prepareToClose()) await api.quit();
  }

  // ---- New versions

  /** Looks for a new version. On its own it says nothing unless there is one. */
  async checkUpdate(asked = false) {
    // One already on its way is not looked for again.
    if (this.checking || (this.update && this.update.phase !== 'found')) {
      if (asked && this.update) this.dialog = 'update';
      return;
    }
    this.checking = asked;
    try {
      const found = await api.checkUpdate();
      // Started while it was looking.
      if (this.update && this.update.phase !== 'found') return;
      this.update = found && { ...found, phase: 'found', percent: 0 };
      if (asked && found) this.dialog = 'update';
      else if (asked) this.notify(t('updateNone'));
    } catch (error) {
      if (asked) this.fail(error);
    } finally {
      if (asked) this.checking = false;
    }
  }

  /** Downloads the new version and, once unsaved files and terminals are settled, replaces the app. */
  async installUpdate() {
    const update = this.update;
    if (!update || update.phase === 'downloading' || update.phase === 'installing') return;
    try {
      if (update.phase === 'found') {
        Object.assign(update, { phase: 'downloading', percent: 0 });
        await api.downloadUpdate((percent) => (update.percent = percent));
        update.phase = 'ready';
        // Closed meanwhile: restarting now would be a surprise, so the button waits.
        if (this.dialog !== 'update') return;
      }
      update.phase = 'installing';
      if (await this.prepareToClose()) await api.installUpdate();
      else update.phase = 'ready';
    } catch (error) {
      update.phase = (update.phase as AppUpdate['phase']) === 'downloading' ? 'found' : 'ready';
      this.fail(error);
    }
  }

  // ---- Messages

  notify(text: string, kind: Toast['kind'] = 'info', detail = '') {
    const id = ++this.#toast;
    this.toasts.push({ id, kind, text, detail });
    // Errors stay until dismissed: they usually need to be read.
    if (kind === 'info') setTimeout(() => this.dismiss(id), 3500);
  }

  dismiss(id: number) {
    this.toasts = this.toasts.filter((t) => t.id !== id);
  }

  errorText(error: AppError, repo = '') {
    const key = `error.${error.code}`;
    return t((key in messages ? key : 'error.other') as Key, { name: repo ? this.name(repo) : 'Git' });
  }

  fail(error: unknown, repo = '') {
    const e = asError(error);
    this.notify(this.errorText(e, repo), 'error', e.detail);
  }

  async ask(title: string, body: string[], action: string): Promise<boolean> {
    return (await this.choose(title, body, action)) === true;
  }

  choose(title: string, body: string[], action: string, safe?: string): Promise<boolean | 'safe'> {
    this.confirm?.answer(false);
    return new Promise((done) => {
      this.confirm = {
        title,
        body,
        action,
        safe,
        answer: (choice) => {
          this.confirm = null;
          done(choice);
        },
      };
    });
  }

  // ---- Projects

  async addProject() {
    try {
      const path = await api.pickFolder(t('addProject'));
      if (!path) return;
      const known = this.projects.find((p) => p.path === path);
      if (known) return await this.scan(known);
      this.projects.push({ id: newId(), path, name: path.split('/').pop() || path, worktrees: false, collapsed: false, order: [], color: freeColor(this.projects) });
      await this.scan(this.projects[this.projects.length - 1]);
    } catch (error) {
      this.fail(error);
    }
  }

  async scan(project: Project) {
    try {
      const list = await api.discover(project.path, project.worktrees);
      this.found[project.id] = list;
      list.forEach((r) => this.#register(r.path));
      await Promise.all(list.map((r) => this.refresh(r.path)));
    } catch (error) {
      this.found[project.id] = null;
      if (asError(error).code !== 'missing_folder') this.fail(error);
    }
  }

  async toggleWorktrees(project: Project) {
    project.worktrees = !project.worktrees;
    await this.scan(project);
  }

  async removeProject(project: Project) {
    if (!(await this.ask(t('removeProjectTitle', { name: project.name }), [t('removeProjectBody')], t('removeProject')))) return;
    // A repository can also belong to another project with a nested folder.
    const kept = new Set(Object.entries(this.found).flatMap(([id, list]) => (id === project.id ? [] : (list ?? []).map((r) => r.path))));
    const gone = (path: string) => (path === project.path || path.startsWith(`${project.path}/`)) && !kept.has(path);
    const locked = this.tabs.flatMap((tab) => tab.repos.filter((r) => gone(r) && tab.cards[r].pinned));
    if (locked.length) return this.notify(t('pinnedInProject', { names: [...new Set(locked.map(this.name))].join(', ') }));
    const ids = this.tabs.flatMap((tab) => tab.repos.filter(gone).map((r) => terminals.id(tab.id, r)));
    if (!(await this.#endTerminals(ids))) return;
    for (const tab of this.tabs) tab.repos.filter(gone).forEach((r) => this.#take(tab, r));
    this.projects = this.projects.filter((p) => p.id !== project.id);
    delete this.found[project.id];
  }

  /** Repositories of a project, in the order they are listed. */
  reposOf = (project: Project) => inOrder(this.found[project.id] ?? [], project.order, (r) => r.path);

  moveProject(id: string, target: string) {
    this.projects = moveTo(this.projects.map((p) => p.id), id, target).map((i) => this.projects.find((p) => p.id === i)!);
  }

  moveRepo(project: Project, path: string, target: string) {
    // Repositories out of sight, such as hidden worktrees, keep their place at the end.
    const shown = this.reposOf(project).map((r) => r.path);
    project.order = [...moveTo(shown, path, target), ...project.order.filter((r) => !shown.includes(r))];
  }

  #register(path: string) {
    this.repos[path] ??= { logs: {}, message: '' };
  }

  // ---- Tabs and cards

  addTab() {
    const tab = newTab();
    this.tabs.push(tab);
    this.activeTab = tab.id;
  }

  async closeTab(id: string) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (tab.pinned || tab.repos.some((r) => tab.cards[r].pinned)) return this.notify(t(tab.pinned ? 'pinnedTab' : 'pinnedInTab'));
    if (!(await this.#endTerminals(tab.repos.map((r) => terminals.id(id, r))))) return;
    const index = this.tabs.findIndex((t) => t.id === id);
    const rest = this.tabs.filter((t) => t.id !== id);
    if (!rest.length) rest.push(newTab());
    if (this.activeTab === id) this.activeTab = rest[Math.min(index, rest.length - 1)].id;
    this.tabs = rest;
  }

  stepTab(step: number) {
    const index = this.tabs.indexOf(this.tab);
    this.activeTab = this.tabs[(index + step + this.tabs.length) % this.tabs.length].id;
  }

  renameTab(id: string, name: string) {
    const tab = this.tabs.find((t) => t.id === id);
    if (tab && name.trim()) tab.name = name.trim();
    this.renaming = null;
  }

  moveTab(id: string, target: string) {
    const ids = moveTo(this.tabs.map((t) => t.id), id, target);
    this.tabs = pinnedFirst(ids.map((i) => this.tabs.find((t) => t.id === i)!));
  }

  toggleTabPin(id = this.tab.id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab.pinned = !tab.pinned;
    this.tabs = pinnedFirst(this.tabs);
  }

  toggleCardPin(path: string | undefined = this.current) {
    const card = path ? this.card(path) : undefined;
    if (card) card.pinned = !card.pinned;
  }

  /** Pins what is in front: the file while the files view is open, otherwise the tab. */
  togglePin() {
    if (!this.filesShown) return this.toggleTabPin();
    const file = this.files && this.fileTab(this.files.repo, this.files.path);
    if (file) this.toggleFilePin(file);
  }

  async toggleRepo(path: string) {
    const tab = this.tab;
    if (!tab.repos.includes(path)) {
      this.#register(path);
      tab.cards[path] = newCard();
      tab.repos.push(path);
    } else if (tab.cards[path].pinned) {
      this.notify(t('pinnedCard', { name: this.name(path) }));
    } else if (await this.#endTerminals([terminals.id(tab.id, path)])) {
      this.#take(tab, path);
    }
  }

  #take(tab: Tab, path: string) {
    tab.repos = tab.repos.filter((r) => r !== path);
    delete tab.cards[path];
  }

  setSort(sort: Sort) {
    this.tab.sort = sort;
  }

  /** Always starts from the original sizes, also when the layout is the same. */
  setLayout(layout: Layout) {
    this.tab.layout = layout;
    this.tab.sizes = null;
    for (const card of Object.values(this.tab.cards)) Object.assign(card, { span: 1, height: null });
  }

  /** Dragging keeps what is on screen and makes it the custom order. */
  moveCard(path: string, target: string) {
    this.tab.repos = moveTo(this.order, path, target);
    this.tab.sort = 'custom';
  }

  stepCard(path: string, step: number) {
    const target = this.order[this.order.indexOf(path) + step];
    if (target) this.moveCard(path, target);
  }

  // ---- Repository data

  /** Reads a repository. Calls made while one is running become a single extra read. */
  refresh(path: string): Promise<void> {
    const running = this.#running.get(path);
    if (running) {
      this.#again.add(path);
      return running;
    }
    const work = (async () => {
      do {
        this.#again.delete(path);
        await this.#read(path);
      } while (this.#again.has(path));
    })().finally(() => this.#running.delete(path));
    this.#running.set(path, work);
    return work;
  }

  async #read(path: string) {
    this.#register(path);
    const repo = this.repos[path];
    try {
      const status = await api.status(path);
      repo.message = nextMessage(repo.message, repo.status?.message ?? null, status.message);
      repo.status = status;
      repo.error = undefined;
    } catch (error) {
      repo.error = asError(error);
      return;
    }
    if (this.tab.repos.includes(path)) await this.loadLogs(path);
  }

  /** Loads the history again only when commits or the remote moved. */
  async loadLogs(path: string) {
    const repo = this.repos[path];
    const s = repo?.status;
    if (!s) return;
    const key = [s.head, s.branch, s.upstream, s.ahead, s.behind].join('|');
    if (this.#logKeys.get(path) === key) return;
    try {
      const [unpushed, pushed] = await Promise.all([api.log(path, 'unpushed', 0, PAGE), api.log(path, 'pushed', 0, PAGE)]);
      repo.logs = { unpushed, pushed };
      this.#logKeys.set(path, key);
    } catch (error) {
      this.fail(error, path);
    }
  }

  async moreLogs(path: string, scope: LogScope) {
    const key = this.#logKeys.get(path);
    const page = this.repos[path]?.logs[scope];
    if (!page) return;
    try {
      const next = await api.log(path, scope, page.commits.length, PAGE);
      // The history may have been replaced while this page was loading.
      if (this.#logKeys.get(path) === key) this.repos[path].logs[scope] = { commits: [...page.commits, ...next.commits], hasMore: next.hasMore };
    } catch (error) {
      this.fail(error, path);
    }
  }

  refreshAll = () => Promise.all(Object.keys(this.repos).filter((p) => this.names.has(p) || this.tab.repos.includes(p)).map((p) => this.refresh(p)));

  /** Runs an operation, shows its error and reads the repository again. */
  run(path: string, busy: string, work: () => Promise<void>, quiet = false): Promise<boolean> {
    // Actions on one repository wait for each other instead of being lost.
    const next = (this.#operations.get(path) ?? Promise.resolve(true)).then(() => this.#perform(path, busy, work, quiet));
    this.#operations.set(path, next);
    return next;
  }

  async #perform(path: string, busy: string, work: () => Promise<void>, quiet: boolean): Promise<boolean> {
    const repo = this.repos[path];
    repo.busy = busy;
    try {
      await work();
      return true;
    } catch (error) {
      if (!quiet) this.fail(error, path);
      return false;
    } finally {
      repo.busy = undefined;
      await this.refresh(path);
    }
  }

  fetch = (path: string, quiet = false) => this.run(path, 'fetch', () => api.fetch(path), quiet);
  pull = (path: string) => this.run(path, 'pull', () => api.pull(path));
  push = (path: string) => this.run(path, 'push', () => api.push(path));
  stage = (path: string, files: FileChange[]) => this.run(path, 'stage', () => api.stage(path, files.map((f) => f.path)));
  // Both ends of a rename leave the index together.
  unstage = (path: string, files: FileChange[]) => this.run(path, 'stage', () => api.unstage(path, files.flatMap((f) => (f.kind === 'renamed' && f.from ? [f.path, f.from] : [f.path]))));
  switchBranch = (path: string, name: string, remote: boolean) => this.run(path, 'switch', () => api.switchBranch(path, name, remote));

  /** Creates the repository on GitHub and pushes the branch. Returns what went wrong, to correct it in the dialog. */
  async publish(path: string, name: string, isPrivate: boolean): Promise<string | null> {
    let url = '';
    let failure: AppError | undefined;
    const created = await this.run(path, 'publish', async () => {
      try {
        url = await api.createOnGitHub(path, name, isPrivate);
      } catch (error) {
        failure = asError(error);
        throw error;
      }
    }, true);
    const open = this.publishing === path;
    if (!created) {
      const error = failure ?? { code: 'other', detail: '' };
      // Closed before the end: the failure is still told.
      if (!open) this.fail(error, path);
      return [this.errorText(error, path), error.code === 'github' ? error.detail : ''].filter(Boolean).join('\n');
    }
    // The remote exists from here on: if the push fails, the usual button repeats it.
    if (open) this.publishing = null;
    if (await this.push(path)) this.notify(t('publishDone', { name: this.name(path) }), 'info', url);
    return null;
  }

  // ---- Several repositories

  /** Starts an action over every repository of the tab. Branches and push show first what they would do. */
  openBatch(action: BatchAction) {
    this.batch = { action, repos: this.order.map((path) => ({ path, chosen: true, state: 'waiting', note: '', detail: '' })), started: false, finished: false };
    if (action !== 'fetch' && action !== 'pull') return;
    const plans = this.batch.repos.map(({ path }) => {
      const { status, error } = this.repo(path);
      return [path, status && !error ? planSync(action, status) : null] as const;
    });
    void this.runBatch(this.batch, new Map(plans));
  }

  /** A failure in one repository does not stop the others, and nothing is undone. */
  async runBatch(batch: Batch, plans: Map<string, Plan | null>, name = '') {
    const { action } = batch;
    batch.started = true;
    for (const repo of batch.repos) {
      const plan = plans.get(repo.path);
      const { error } = this.repo(repo.path);
      repo.note = !repo.chosen ? t('batchLeftOut') : plan ? t(plan.note, plan.values) : error ? this.errorText(error, repo.path) : t('batchNotRead');
      if (!repo.chosen || !plan?.run) repo.state = 'skipped';
    }
    const work = (path: string): Promise<void> => {
      const target = plans.get(path)?.target;
      if (action === 'switch') return api.switchBranch(path, target!.name, target!.remote);
      if (action === 'create') return api.createBranch(path, name, target?.name ?? null);
      return api[action](path);
    };
    // Worktrees share their repository, so they take turns.
    const mains = new Map(Object.values(this.found).flatMap((list) => (list ?? []).map((r) => [r.path, r.main ?? r.path] as const)));
    await runGroups(batch.repos.filter((r) => r.state === 'waiting'), (r) => mains.get(r.path) ?? r.path, async (repo) => {
      repo.state = 'running';
      let failure: AppError | undefined;
      const ok = await this.run(repo.path, action === 'create' ? 'switch' : action, () => work(repo.path).catch((e) => {
        failure = asError(e);
        throw e;
      }), true);
      repo.state = ok ? 'done' : 'failed';
      if (failure) Object.assign(repo, { note: this.errorText(failure, repo.path), detail: failure.detail });
    });
    batch.finished = true;
    const failed = batch.repos.filter((r) => r.state === 'failed');
    const open = this.batch === batch;
    // Closed before the end: what failed is still told.
    if (!open) failed.forEach((r) => this.notify(r.note, 'error', r.detail));
    // Fetch and pull had no preview, so what they left out stays on screen.
    const unseen = (action === 'fetch' || action === 'pull') && batch.repos.some((r) => r.state === 'skipped');
    if (failed.length || (open && unseen)) return;
    if (open) this.batch = null;
    this.notify(t('batchDone', { action: t(`batch.${action}`), n: batch.repos.filter((r) => r.state === 'done').length }));
  }

  async commit(path: string) {
    const repo = this.repos[path];
    const message = repo.message;
    if (!message.trim() || !repo.status || !canCommit(repo.status)) return;
    if (await this.run(path, 'commit', () => api.commit(path, message))) {
      if (repo.message === message) repo.message = '';
      this.notify(t('commitDone', { name: this.name(path) }));
    }
  }

  /** Undoes the last commit and gives its message back to edit it. */
  async undoCommit(path: string, commit: Commit, pushed: boolean) {
    const warnings = [pushed ? t('undoPushed') : '', commit.parents.length > 1 ? t('undoMerge') : ''].filter(Boolean);
    if (warnings.length && !(await this.ask(t('undoTitle', { name: commit.subject }), [...warnings, t('undoKeeps')], t('undoCommit')))) return;
    let message = commit.subject;
    const done = await this.run(path, 'undo', async () => {
      message = (await api.commitDetail(path, commit.id)).message;
      await api.undoCommit(path, commit.id);
    });
    if (!done) return;
    const repo = this.repos[path];
    if (!repo.message.trim()) repo.message = message;
    this.notify(t('undoDone', { name: this.name(path) }));
  }

  async copy(text: string, done: string) {
    try {
      await api.copyText(text);
      this.notify(done);
    } catch (error) {
      this.fail(error);
    }
  }

  async copyMessage(path: string, id: string) {
    try {
      await this.copy((await api.commitDetail(path, id)).message, t('messageCopied'));
    } catch (error) {
      this.fail(error, path);
    }
  }

  async discard(path: string, files: FileChange[]) {
    const fresh = files.filter((f) => f.kind === 'untracked').length;
    const tracked = files.length - fresh;
    const title = files.length === 1 ? t('discardTitle', { name: files[0].path.split('/').pop()!, repo: this.name(path) }) : t('discardManyTitle', { n: files.length, repo: this.name(path) });
    const body = [tracked ? t('discardTracked', { n: tracked }) : '', fresh ? t('discardNew', { n: fresh }) : ''].filter(Boolean);
    if (await this.ask(title, body, t('discard'))) await this.run(path, 'discard', () => api.discard(path, files.map((f) => f.path)));
  }

  // ---- Diff

  openFile(repo: string, type: 'staged' | 'worktree' | 'conflict', files: FileChange[], index: number) {
    if (type === 'conflict') return void (this.merge = { repo, path: files[index].path });
    this.diff = { repo, title: '', source: { type }, files: $state.snapshot(files), index, message: '' };
  }

  openCommit(repo: string, commit: Commit, detail: CommitDetail, index: number) {
    const { parent, files, message } = $state.snapshot(detail);
    this.diff = { repo, title: `${commit.short} ${commit.subject}`, source: { type: 'commit', id: commit.id, parent }, files, index, message };
  }

  // ---- Conflicts

  /** Marks a file as resolved, as it is on disk or with one whole version, and goes on to the next one. */
  async resolve(repo: string, path: string, version?: 'current' | 'incoming') {
    const work = () => (version ? api.takeVersion(repo, path, version) : api.stage(repo, [path]));
    if (!(await this.run(repo, 'stage', work)) || this.merge?.path !== path || this.merge.repo !== repo) return;
    // Written again while it was being marked: those changes are not lost.
    if (this.unsaved) return;
    const next = this.repos[repo].status?.conflicts.find((f) => f.path !== path);
    this.merge = next ? { repo, path: next.path } : null;
    if (!next) this.notify(t('conflictsDone', { name: this.name(repo) }));
  }

  async closeMerge() {
    if (await this.leaveFile()) this.merge = null;
  }

  // ---- Files

  /** Saves a file that was opened with `stamp`. If the disk has another, asks first; `null` means it was not saved. */
  async saveFile(repo: string, path: string, text: string, stamp: string): Promise<string | null> {
    let saved: string;
    try {
      saved = await api.saveFile(repo, path, text, stamp);
    } catch (error) {
      if (asError(error).code !== 'file_changed') throw error;
      if (!(await this.ask(t('overwriteTitle', { name: path.split('/').pop()! }), [t('overwriteBody')], t('overwrite')))) return null;
      saved = await api.saveFile(repo, path, text, null);
    }
    this.saves++;
    void this.refresh(repo);
    return saved;
  }

  /** Shows the files of a repository where they were left, or one file of it. */
  openFiles(repo: string, path: string | null = null, line?: number) {
    const left = this.files?.repo === repo ? this.files.path : (this.fileTabs.findLast((f) => f.repo === repo)?.path ?? null);
    this.files = { repo, path: path ?? left, line };
    if (this.files.path) this.#keepTab(repo, this.files.path);
    this.filesShown = true;
  }

  /** Back to the files view as it was. */
  showFiles() {
    if (this.files) this.filesShown = true;
    else if (this.current) this.openFiles(this.current);
  }

  fileTab = (repo: string, path: string | null) => this.fileTabs.find((f) => path !== null && sameFile(f, { repo, path }));

  #keepTab(repo: string, path: string) {
    if (!this.fileTab(repo, path)) this.fileTabs.push({ repo, path, pinned: false });
  }

  selectFile(path: string, repo = this.files?.repo) {
    if (!repo || (this.files?.repo === repo && this.files.path === path)) return;
    this.files = { repo, path };
    this.#keepTab(repo, path);
  }

  /** Hides the view. Open files, unsaved changes included, stay as they are. */
  closeFiles() {
    this.filesShown = false;
  }

  async closeFileTab(file: FileTab) {
    if (file.pinned) return this.notify(t('pinnedFile', { name: file.path.split('/').pop()! }));
    if (!(await this.closeDocument(file))) return;
    const index = this.fileTabs.findIndex((f) => sameFile(f, file));
    if (index < 0) return;
    const active = this.files && this.files.repo === file.repo && this.files.path === file.path;
    this.fileTabs.splice(index, 1);
    if (!active) return;
    const next = this.fileTabs[Math.min(index, this.fileTabs.length - 1)];
    this.files = next ? { repo: next.repo, path: next.path } : { repo: file.repo, path: null };
  }

  closeActiveFile() {
    const file = this.files && this.fileTab(this.files.repo, this.files.path);
    if (file) void this.closeFileTab(file);
    else this.closeFiles();
  }

  toggleFilePin(file: FileTab) {
    file.pinned = !file.pinned;
    this.fileTabs = pinnedFirst(this.fileTabs);
  }

  stepFile(step: number) {
    const index = this.fileTabs.findIndex((f) => f.repo === this.files?.repo && f.path === this.files.path);
    const next = this.fileTabs[(index + step + this.fileTabs.length) % this.fileTabs.length];
    if (next) this.selectFile(next.path, next.repo);
  }

  /** Before quitting: asks what to do with every file that is not on disk. */
  async leaveDrafts(): Promise<boolean> {
    const drafts = this.drafts;
    if (!drafts.length) return true;
    const names = drafts.map((d) => d.path.split('/').pop()).join(', ');
    const choice = await this.choose(t('draftsTitle', { n: drafts.length }), [names, t('unsavedBody')], t('dontSave'), t('save'));
    if (choice !== 'safe') return choice;
    for (const draft of drafts) if (!(await draft.save())) return false;
    return true;
  }

  /** Asks what to do with unsaved changes. Returns whether the file can be left. */
  async leaveFile(): Promise<boolean> {
    await this.unsaved?.settled();
    const unsaved = this.unsaved;
    if (!unsaved) return true;
    const choice = await this.choose(t('unsavedTitle', { name: unsaved.path.split('/').pop()! }), [t('unsavedBody')], t('dontSave'), t('save'));
    // The changes stay until the editor lets them go: closing can still be cancelled.
    return choice === 'safe' ? unsaved.save() : choice;
  }

  // ---- Terminals

  /** Asks first when something is running. Returns whether they were ended. */
  async #endTerminals(ids: string[]): Promise<boolean> {
    const open = ids.filter((id) => terminals.has(id));
    if (!open.length) return true;
    const busy = (await api.busyTerminals()).filter((id) => open.includes(id));
    if (busy.length) {
      const names = busy
        .map(this.terminalName)
        .join(', ');
      if (!(await this.ask(t('runningTitle'), [t('runningBody', { names })], t('endAll')))) return false;
    }
    await terminals.close(open);
    return true;
  }

  /** Shows or hides the terminal of a card. Hiding it leaves it running. */
  toggleTerminal(path: string | undefined = this.current) {
    const card = path ? this.card(path) : undefined;
    if (!card) return;
    // In a collapsed card it is not on screen, whatever the card says.
    card.terminal = card.collapsed || !card.terminal;
    if (card.terminal) card.collapsed = false;
  }

  async endTerminal(path: string) {
    const tab = this.tab;
    if (await this.#endTerminals([terminals.id(tab.id, path)])) tab.cards[path].terminal = false;
  }

  terminalName = (id: string) => {
    const repo = terminals.repo(id);
    return repo === null ? `${t('terminal')} ${terminals.number(id)}` : this.name(repo);
  };

  /** Opens a terminal in the bottom panel, in a repository or in the user's folder. */
  addGlobal(repo?: string) {
    const id = terminals.globalId(1 + Math.max(0, ...this.globals.map(terminals.number)), repo);
    this.globals.push(id);
    this.activeGlobal = id;
    this.dock = true;
  }

  toggleSidebar() {
    this.settings.sidebar = !this.settings.sidebar;
  }

  toggleDock() {
    if (!this.dock && !this.globals.length) this.addGlobal();
    else this.dock = !this.dock;
  }

  async endGlobal(id: string) {
    if (!(await this.#endTerminals([id]))) return;
    const index = this.globals.indexOf(id);
    const rest = this.globals.filter((g) => g !== id);
    if (!rest.length) this.dock = false;
    else if (this.activeGlobal === id) this.activeGlobal = rest[Math.min(index, rest.length - 1)];
    this.globals = rest;
  }
}

export const app = new App();
