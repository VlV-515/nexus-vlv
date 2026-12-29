/** Calls to the Rust side. In a plain browser (`npm run dev`) sample data answers instead. */
import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { AppError, Branch, CommitDetail, Conflict, DiffSource, FileDiff, FileText, FolderEntry, FoundRepo, LoginItem, LogPage, LogScope, Release, SavedState, Status } from './types';

export interface Api {
  loadState(): Promise<unknown>;
  saveState(state: SavedState): Promise<void>;
  pickFolder(title: string): Promise<string | null>;
  discover(root: string, worktrees: boolean): Promise<FoundRepo[]>;
  status(repo: string): Promise<Status>;
  log(repo: string, scope: LogScope, skip: number, limit: number): Promise<LogPage>;
  commitDetail(repo: string, id: string): Promise<CommitDetail>;
  diff(repo: string, source: DiffSource, path: string, from: string | null): Promise<FileDiff>;
  loadConflict(repo: string, path: string): Promise<Conflict>;
  /** Resolves a file with one whole version. What is on disk goes to the Trash. */
  takeVersion(repo: string, path: string, version: 'current' | 'incoming'): Promise<void>;
  /** Content of several folders; `''` is the repository itself. */
  listFolders(repo: string, folders: string[]): Promise<Record<string, FolderEntry[]>>;
  findFiles(repo: string): Promise<string[]>;
  readFile(repo: string, path: string): Promise<FileText>;
  /** Fails with `file_changed` when the file is not the `expected` one. Returns the new stamp. */
  saveFile(repo: string, path: string, text: string, expected: string | null): Promise<string>;
  /** Returns the text formatted, without touching the file. */
  formatFile(repo: string, path: string, text: string, range: [number, number] | null): Promise<string>;
  openInCode(repo: string, path: string): Promise<void>;
  stage(repo: string, paths: string[]): Promise<void>;
  unstage(repo: string, paths: string[]): Promise<void>;
  discard(repo: string, paths: string[]): Promise<void>;
  commit(repo: string, message: string): Promise<void>;
  /** Only the last commit. Its changes become staged. */
  undoCommit(repo: string, id: string): Promise<void>;
  copyText(text: string): Promise<void>;
  fetch(repo: string): Promise<void>;
  pull(repo: string): Promise<void>;
  push(repo: string): Promise<void>;
  /** Creates it empty and adds it as `origin`. Returns its address. */
  createOnGitHub(repo: string, name: string, isPrivate: boolean): Promise<string>;
  branches(repo: string): Promise<Branch[]>;
  switchBranch(repo: string, name: string, remote: boolean): Promise<void>;
  createBranch(repo: string, name: string, from: string | null): Promise<void>;
  watch(repos: string[]): Promise<void>;
  reveal(repo: string): Promise<void>;
  openUrl(url: string): Promise<void>;
  setMenuLanguage(spanish: boolean): Promise<void>;
  loginItem(): Promise<LoginItem>;
  /** Returns how it was left. */
  setLoginItem(on: boolean): Promise<LoginItem>;
  /** Newest version, or `null` when this is the one. */
  checkUpdate(): Promise<Release | null>;
  /** Reports the percentage downloaded. */
  downloadUpdate(progress: (percent: number) => void): Promise<void>;
  /** Replaces the app and opens the new one. */
  installUpdate(): Promise<void>;
  /** Without a repository, it opens in the user's folder. */
  openTerminal(id: string, repo: string | null, cols: number, rows: number, output: (bytes: Uint8Array) => void): Promise<void>;
  writeTerminal(id: string, data: string): Promise<void>;
  resizeTerminal(id: string, cols: number, rows: number): Promise<void>;
  drawnTerminal(id: string, bytes: number): Promise<void>;
  busyTerminals(): Promise<string[]>;
  closeTerminals(ids: string[]): Promise<void>;
  onReposChanged(run: (repos: string[]) => void): Promise<UnlistenFn>;
  onMenu(run: (id: string) => void): Promise<UnlistenFn>;
  onTerminalExit(run: (id: string) => void): Promise<UnlistenFn>;
  /** `run` decides whether the window may close. */
  onClose(run: () => Promise<boolean>): Promise<UnlistenFn>;
  quit(): Promise<void>;
}

const native: Api = {
  loadState: () => invoke('load_state'),
  saveState: (state) => invoke('save_state', { state }),
  pickFolder: async (title) => (await import('@tauri-apps/plugin-dialog')).open({ directory: true, title }),
  discover: (root, worktrees) => invoke('discover', { root, worktrees }),
  status: (repo) => invoke('repo_status', { repo }),
  log: (repo, scope, skip, limit) => invoke('repo_log', { repo, scope, skip, limit }),
  commitDetail: (repo, id) => invoke('commit_detail', { repo, id }),
  diff: (repo, source, path, from) => invoke('file_diff', { repo, source, path, from }),
  loadConflict: (repo, path) => invoke('load_conflict', { repo, path }),
  takeVersion: (repo, path, version) => invoke('take_version', { repo, path, version }),
  listFolders: (repo, folders) => invoke('list_folders', { repo, folders }),
  findFiles: (repo) => invoke('find_files', { repo }),
  readFile: (repo, path) => invoke('read_file', { repo, path }),
  saveFile: (repo, path, text, expected) => invoke('save_file', { repo, path, text, expected }),
  formatFile: (repo, path, text, range) => invoke('format_file', { repo, path, text, range }),
  openInCode: (repo, path) => invoke('open_in_code', { repo, path }),
  stage: (repo, paths) => invoke('stage', { repo, paths }),
  unstage: (repo, paths) => invoke('unstage', { repo, paths }),
  discard: (repo, paths) => invoke('discard', { repo, paths }),
  commit: (repo, message) => invoke('commit', { repo, message }),
  undoCommit: (repo, id) => invoke('undo_commit', { repo, id }),
  copyText: (text) => invoke('copy_text', { text }),
  fetch: (repo) => invoke('fetch', { repo }),
  pull: (repo) => invoke('pull', { repo }),
  push: (repo) => invoke('push', { repo }),
  createOnGitHub: (repo, name, isPrivate) => invoke('create_on_github', { repo, name, private: isPrivate }),
  branches: (repo) => invoke('branches', { repo }),
  switchBranch: (repo, name, remote) => invoke('switch_branch', { repo, name, remote }),
  createBranch: (repo, name, from) => invoke('create_branch', { repo, name, from }),
  watch: (repos) => invoke('watch', { repos }),
  reveal: (repo) => invoke('reveal', { repo }),
  openUrl: async (url) => (await import('@tauri-apps/plugin-opener')).openUrl(url),
  setMenuLanguage: (spanish) => invoke('set_menu_language', { spanish }),
  loginItem: () => invoke('login_item'),
  setLoginItem: (on) => invoke('set_login_item', { on }),
  checkUpdate: () => invoke('check_update'),
  downloadUpdate: (progress) => invoke('download_update', { progress: new Channel<number>(progress) }),
  installUpdate: () => invoke('install_update'),
  openTerminal: (id, repo, cols, rows, onOutput) => {
    const output = new Channel<ArrayBuffer | number[]>((data) => onOutput(new Uint8Array(data)));
    return invoke('terminal_open', { id, repo, cols, rows, output });
  },
  writeTerminal: (id, data) => invoke('terminal_write', { id, data }),
  resizeTerminal: (id, cols, rows) => invoke('terminal_resize', { id, cols, rows }),
  drawnTerminal: (id, bytes) => invoke('terminal_drawn', { id, bytes }),
  busyTerminals: () => invoke('terminals_busy'),
  closeTerminals: (ids) => invoke('terminals_close', { ids }),
  onReposChanged: (run) => listen<string[]>('repos-changed', (e) => run(e.payload)),
  onMenu: (run) => listen<string>('menu', (e) => run(e.payload)),
  onTerminalExit: (run) => listen<string>('terminal-exit', (e) => run(e.payload)),
  onClose: async (run) => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await run())) event.preventDefault();
    });
  },
  quit: async () => (await import('@tauri-apps/api/window')).getCurrentWindow().destroy(),
};

export const api: Api = !isTauri() && import.meta.env.DEV ? (await import('./demo')).demo : native;

export function asError(error: unknown): AppError {
  if (error && typeof error === 'object' && 'code' in error && 'detail' in error) return error as AppError;
  return { code: 'other', detail: error instanceof Error ? error.message : String(error) };
}
