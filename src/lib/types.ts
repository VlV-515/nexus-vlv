export type FileKind = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'type' | 'untracked' | 'conflict';

export interface FileChange {
  path: string;
  from: string | null;
  kind: FileKind;
}

export interface Status {
  branch: string | null;
  head: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  hasRemote: boolean;
  operation: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null;
  /** What Git left written for the next commit, as a merge or `cherry-pick -n` does. */
  message: string | null;
  lastCommit: number;
  staged: FileChange[];
  changes: FileChange[];
  conflicts: FileChange[];
}

export interface FoundRepo {
  path: string;
  name: string;
  kind: 'repo' | 'worktree' | 'submodule';
  /** Repository a worktree was made from. */
  main: string | null;
}

export interface Commit {
  id: string;
  short: string;
  author: string;
  time: number;
  parents: string[];
  refs: string;
  subject: string;
}

export interface LogPage {
  commits: Commit[];
  hasMore: boolean;
}

export interface CommitDetail {
  message: string;
  parent: string | null;
  files: CommitFile[];
}

export interface CommitFile extends FileChange {
  /** Lines added and removed; `null` in binary files. */
  added: number | null;
  removed: number | null;
}

export type DiffSource =
  | { type: 'staged' }
  | { type: 'worktree' }
  | { type: 'commit'; id: string; parent: string | null };

export interface DiffSide {
  exists: boolean;
  binary: boolean;
  large: boolean;
  text: string;
}

export interface FileDiff {
  old: DiffSide;
  new: DiffSide;
}

/** Both versions of a file that Git could not merge. */
export interface Conflict {
  current: DiffSide;
  incoming: DiffSide;
  link: boolean;
  submodule: boolean;
}

export interface FolderEntry {
  name: string;
  folder: boolean;
  ignored: boolean;
}

export interface FileText {
  text: string;
  binary: boolean;
  large: boolean;
  /** Saving it would change bytes nobody touched. */
  locked: boolean;
  /** Identifies the content on disk. */
  stamp: string;
  formatter: string | null;
}

export interface Branch {
  name: string;
  remote: boolean;
  current: boolean;
  busy: boolean;
  time: number;
  author: string;
  subject: string;
}

/** Version of the app that can replace this one. */
export interface Release {
  version: string;
  notes: string;
}

export interface AppError {
  code: string;
  detail: string;
}

export type LogScope = 'unpushed' | 'pushed';

/** Whether the app opens with the Mac. macOS can leave it waiting for approval. */
export type LoginItem = 'off' | 'on' | 'approval';

export interface Project {
  id: string;
  path: string;
  name: string;
  worktrees: boolean;
  collapsed: boolean;
  /** Order given by hand to its repositories. */
  order: string[];
  /** Place in `PROJECT_COLORS`. */
  color: number;
}

export const SORTS = ['custom', 'name', 'name-desc', 'project', 'branch', 'changes', 'recent'] as const;
export type Sort = (typeof SORTS)[number];

/** How cards fill the window: two per row, in a fixed number of columns, or with sizes set by hand. */
export const LAYOUTS = ['auto', 'one', 'three', 'free'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** `span` and `height` only apply to the free layout. */
export interface CardLayout {
  /** Columns the card takes. */
  span: number;
  /** Height of the card body in pixels, or `null` to fit its content. */
  height: number | null;
  collapsed: boolean;
  terminal: boolean;
  /** Height of the terminal in pixels, or `null` for the usual one. */
  terminalHeight: number | null;
  /** Stays in the tab until it is unpinned. */
  pinned: boolean;
}

/** Sizes set by hand in the layouts that fill the window, as shares of it. An empty list means equal parts. */
export interface Sizes {
  rows: number[];
  /** Widths of the cards of each row. */
  columns: number[][];
  /** The rows add up to more than the window, so the grid scrolls. */
  grown: boolean;
}

export interface Tab {
  id: string;
  name: string;
  /** Repository paths in their custom order. */
  repos: string[];
  sort: Sort;
  layout: Layout;
  sizes: Sizes | null;
  cards: Record<string, CardLayout>;
  /** Cannot be closed until it is unpinned. */
  pinned: boolean;
}

/** File open in the files view. */
export interface FileTab {
  repo: string;
  path: string;
  pinned: boolean;
}

export interface Settings {
  theme: 'dark' | 'light' | 'system';
  /** Colors of the code: `ayu` or a key of `CODE_THEMES`. */
  codeTheme: string;
  language: 'en' | 'es';
  fontSize: number;
  /** Minutes between automatic fetches; 0 turns it off. */
  autoFetch: number;
  /** Whether the app looks for new versions on its own. */
  autoUpdate: boolean;
  /** Whether the sidebar is on screen. */
  sidebar: boolean;
  sidebarWidth: number;
  /** Height of the panel with the terminals that belong to no repository. */
  dockHeight: number;
  /** Whether changed files are listed by folder. */
  changesTree: boolean;
  /** The same for the files of a commit. */
  commitsTree: boolean;
}

export interface SavedState {
  version: 1;
  projects: Project[];
  tabs: Tab[];
  activeTab: string;
  settings: Settings;
  /** Files left open; only their paths are saved, never their content. */
  files: FileTab[];
  activeFile: FileTab | null;
}
