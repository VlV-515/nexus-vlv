/** Fictional repositories for browser development and screenshots. Never part of a release build. */
import type { Api } from './api';
import type { Branch, Commit, Conflict, FileChange, FileDiff, FileKind, FolderEntry, LoginItem, LogPage, Status } from './types';

interface DemoRepo {
  name: string;
  project: string;
  worktree: boolean;
  branch: string;
  upstream: boolean;
  /** Only on the Mac, without a remote. */
  local?: boolean;
  behind: number;
  staged: FileChange[];
  changes: FileChange[];
  /** Files in conflict of a merge in progress. */
  conflicts?: FileChange[];
  unpushed: Commit[];
  pushed: Commit[];
  run: string;
}

const now = Math.floor(Date.now() / 1000);
let counter = 0;
const commit = (subject: string, hours: number, author = 'Ana Ruiz'): Commit => {
  const id = (++counter).toString(16).padStart(4, '0').repeat(10);
  return { id, short: id.slice(0, 7), author, time: now - hours * 3600, parents: ['0'.repeat(40)], refs: '', subject };
};
const file = (path: string, kind: FileKind): FileChange => ({ path, from: null, kind });

const repos: Record<string, DemoRepo> = {};
const add = (project: string, folder: string, repo: Omit<DemoRepo, 'name' | 'project' | 'worktree'>) => {
  const path = folder ? `${project}/${folder}` : project;
  repos[path] = { ...repo, project, worktree: folder.includes('worktrees/'), name: path.split('/').pop()! };
};
const BACK = '/demo/shop-backend';
const FRONT = '/demo/shop-frontend';
add(BACK, '', { branch: 'main', upstream: true, behind: 0, staged: [], changes: [], unpushed: [commit('docs: add the task guide', 3)], pushed: [commit('chore: workspace scripts', 40)], run: 'ls' });
add(BACK, 'services/auth-service', {
  branch: 'TASK-101-price-list',
  upstream: true,
  behind: 0,
  staged: [file('internal/customer/service.go', 'modified')],
  changes: [file('internal/customer/service_test.go', 'modified'), file('internal/customer/price_list.go', 'untracked')],
  unpushed: [commit('feat: skip the price list on sign-up', 1)],
  pushed: [commit('feat: add a dedicated price list route', 5), commit('feat: reject generic updates with 403', 20), commit('Merge branch develop into TASK-101', 30, 'Luis Mora')],
  run: 'go run .',
});
add(BACK, 'services/docker-stack', { branch: 'develop', upstream: true, behind: 3, staged: [], changes: [file('docker-compose.yml', 'modified')], unpushed: [], pushed: [commit('chore: local services', 50, 'Luis Mora'), commit('fix: shared network name', 90)], run: 'docker compose up' });
add(BACK, 'services/orders', { branch: 'TASK-102', upstream: false, behind: 0, staged: [], changes: [], unpushed: [commit('feat: delivery detail', 8)], pushed: [commit('feat: order history', 80)], run: 'go run .' });
add(BACK, 'services/inventory', { branch: 'TASK-102', upstream: false, behind: 0, staged: [], changes: [file('stock.go', 'modified')], unpushed: [commit('feat: pickup orders', 9)], pushed: [commit('fix: rounding in stock totals', 100)], run: 'go run .' });
add(BACK, '.claude/worktrees/brave-otter-101', { branch: 'claude/brave-otter-101', upstream: false, behind: 0, staged: [], changes: [file('README.md', 'modified')], unpushed: [commit('docs: shorten the guide', 4)], pushed: [commit('chore: workspace scripts', 40)], run: 'ls' });
add(BACK, 'services/Catálogo web', { branch: 'main', upstream: false, local: true, behind: 0, staged: [], changes: [], unpushed: [commit('feat: product list', 1), commit('chore: first commit', 2)], pushed: [], run: 'go run .' });
add(FRONT, '', {
  branch: 'TASK-101-price-list',
  upstream: true,
  behind: 0,
  staged: [],
  changes: [file('src/app/customer/customer.component.ts', 'modified'), file('src/app/customer/customer.component.html', 'modified'), file('src/app/shared/price-list.service.ts', 'untracked')],
  unpushed: [],
  pushed: [commit('feat: price list picker', 2), commit('style: form spacing', 26)],
  run: 'npm start',
});

const OLD = `package customer

import "context"

// Create stores a new customer.
func (s *Service) Create(ctx context.Context, c *Customer) error {
	clean(c)
	return s.repo.Save(ctx, c)
}

func (s *Service) Rename(ctx context.Context, id int, name string) error {
	return s.repo.Rename(ctx, id, name)
}
`;
const NEW = `package customer

import "context"

// Create stores a new customer. The price list in the request is ignored:
// it can only be assigned with its own route.
func (s *Service) Create(ctx context.Context, c *Customer) error {
	clean(c)
	if err := s.omitPriceList(ctx, c); err != nil {
		return err
	}
	return s.repo.Save(ctx, c)
}

func (s *Service) Rename(ctx context.Context, id int, name string) error {
	return s.repo.Rename(ctx, id, name)
}
`;

const SAMPLE: Record<string, string> = {
  '.env': 'PORT=8080\nDATABASE_URL=postgres://localhost/shop\n',
  '.gitignore': '.env\nnode_modules/\n',
  'README.md': '# Shop\n\nFictional repository for the demo.\n',
  'cmd/server/main.go': 'package main\n\nfunc main() {\n\trun()\n}\n',
  'internal/customer/price_list.go': NEW,
  'internal/customer/service.go': NEW,
  'internal/customer/service_test.go': 'package customer\n\nimport "testing"\n\nfunc TestCreate(t *testing.T) {}\n',
  'internal/orders/orders.go': 'package orders\n',
  'src/app/customer/customer.component.ts': "export class CustomerComponent {\n  title = 'Customers';\n}\n",
  'src/app/customer/customer.component.html': '<h1>{{ title }}</h1>\n',
  'src/app/shared/price-list.service.ts': 'export class PriceListService {}\n',
  'node_modules/lib/index.js': 'module.exports = {};\n',
};
const CONFLICT: Conflict = {
  current: { exists: true, binary: false, large: false, text: 'package orders\n\nconst Limit = 50\n\nfunc Total(items []Item) int {\n\treturn sum(items)\n}\n\nfunc Name() string {\n\treturn "orders"\n}\n' },
  incoming: { exists: true, binary: false, large: false, text: 'package orders\n\nconst Limit = 100\n\nfunc Total(items []Item) int {\n\tclean(items)\n\treturn sum(items) + delivery(items)\n}\n\nfunc Name() string {\n\treturn "orders"\n}\n' },
  link: false,
  submodule: false,
};
SAMPLE['internal/orders/limits.go'] = 'package orders\n\n<<<<<<< HEAD\nconst Limit = 50\n=======\nconst Limit = 100\n>>>>>>> develop\n\nfunc Total(items []Item) int {\n<<<<<<< HEAD\n\treturn sum(items)\n=======\n\tclean(items)\n\treturn sum(items) + delivery(items)\n>>>>>>> develop\n}\n\nfunc Name() string {\n\treturn "orders"\n}\n';
let login: LoginItem = 'off';
const written: Record<string, string> = {};
const hidden = (path: string) => /^(\.env|node_modules)/.test(path);
const sample = (repo: string, path: string) => written[`${repo}/${path}`] ?? SAMPLE[path];
const stampOf = (text: string) => `${text.length}-${text}`;

const of = (repo: string) => repos[repo];
const move = (from: FileChange[], to: FileChange[], paths: string[]) => {
  for (const path of paths) {
    const i = from.findIndex((f) => f.path === path);
    if (i >= 0) to.push(...from.splice(i, 1));
  }
};
const wait = (ms = 60) => new Promise<void>((done) => setTimeout(done, ms));
const never = async () => () => {};
const terminals = new Map<string, { repo: Pick<DemoRepo, 'name' | 'branch' | 'run'>; output: (b: Uint8Array) => void; busy: boolean }>();
const HOME = { name: '~', branch: '', run: 'top' };
const encode = (s: string) => new TextEncoder().encode(s);
const prompt = (r: typeof HOME) => `\x1b[32m${r.name}\x1b[0m ${r.branch ? `\x1b[33m[${r.branch}]\x1b[0m ` : ''}`;

const params = new URLSearchParams(location.search);
if (params.has('conflict')) Object.assign(repos[`${BACK}/services/auth-service`], { conflicts: [file('internal/orders/limits.go', 'conflict'), file('internal/orders/orders.go', 'conflict')] });
const start = {
  version: 1,
  projects: [
    { id: 'b', path: BACK },
    { id: 'f', path: FRONT },
  ],
  tabs: [
    { id: '1', name: 'TASK-101', repos: [`${BACK}/services/auth-service`, `${BACK}/services/docker-stack`, FRONT] },
    { id: '2', name: 'TASK-102', repos: [`${BACK}/services/orders`, `${BACK}/services/inventory`, `${BACK}/services/Catálogo web`] },
  ],
  settings: { language: params.get('lang'), theme: params.get('theme') },
};

export const demo: Api = {
  loadState: async () => (params.has('empty') ? null : start),
  saveState: async () => {},
  pickFolder: async () => (params.has('empty') ? BACK : null),
  discover: async (root, worktrees) => Object.entries(repos).filter(([, r]) => r.project === root && (worktrees || !r.worktree)).map(([path, r]) => ({ path, name: r.name, kind: r.worktree ? 'worktree' : 'repo', main: r.worktree ? r.project : null })),
  async status(repo) {
    const r = of(repo);
    const status: Status = {
      branch: r.branch,
      head: r.unpushed[0]?.id ?? r.pushed[0].id,
      upstream: r.upstream ? `origin/${r.branch}` : null,
      ahead: r.unpushed.length,
      behind: r.behind,
      hasRemote: !r.local,
      operation: r.conflicts ? 'merge' : null,
      message: r.conflicts ? "Merge branch 'develop' into TASK-101-price-list" : null,
      lastCommit: (r.unpushed[0] ?? r.pushed[0]).time,
      staged: r.staged,
      changes: r.changes,
      conflicts: r.conflicts ?? [],
    };
    return structuredClone(status);
  },
  async log(repo, scope): Promise<LogPage> {
    return { commits: [...of(repo)[scope]], hasMore: false };
  },
  commitDetail: async (repo, id) => {
    const c = [...of(repo).unpushed, ...of(repo).pushed].find((c) => c.id === id)!;
    return { message: c.subject, parent: c.parents[0], files: [{ ...file('internal/customer/price_list.go', 'added'), added: 17, removed: 0 }, { ...file('internal/customer/service.go', 'modified'), added: 5, removed: 1 }] };
  },
  async diff(_repo, _source, path): Promise<FileDiff> {
    const side = (text: string, exists = true) => ({ exists, binary: false, large: false, text });
    return path.endsWith('price_list.go') ? { old: side('', false), new: side(NEW) } : { old: side(OLD), new: side(NEW) };
  },
  loadConflict: async (_repo, path) => (path.endsWith('limits.go') ? CONFLICT : { ...CONFLICT, incoming: { exists: false, binary: false, large: false, text: '' } }),
  takeVersion: async (repo, path) => move(of(repo).conflicts ?? [], of(repo).staged, [path]),
  async listFolders(_repo, folders) {
    const list = (folder: string): FolderEntry[] => {
      const inside = Object.keys(SAMPLE).filter((p) => !folder || p.startsWith(`${folder}/`)).map((p) => p.slice(folder ? folder.length + 1 : 0));
      return [...new Set(inside.map((p) => p.split('/')[0]))].map((name) => ({ name, folder: inside.some((p) => p.startsWith(`${name}/`)), ignored: hidden(folder ? `${folder}/${name}` : name) }));
    };
    return Object.fromEntries(folders.map((f) => [f, list(f)]));
  },
  findFiles: async () => Object.keys(SAMPLE).filter((p) => !p.startsWith('node_modules')),
  async readFile(repo, path) {
    const text = sample(repo, path);
    if (text === undefined) throw { code: 'missing_file', detail: path };
    return { text, binary: false, large: false, locked: false, stamp: stampOf(text), formatter: path.endsWith('.go') ? 'gofmt' : null };
  },
  async saveFile(repo, path, text, expected) {
    if (expected !== null && expected !== stampOf(sample(repo, path))) throw { code: 'file_changed', detail: path };
    written[`${repo}/${path}`] = text;
    if (![...of(repo).changes, ...of(repo).staged, ...(of(repo).conflicts ?? [])].some((f) => f.path === path)) of(repo).changes.push(file(path, 'modified'));
    return stampOf(text);
  },
  formatFile: async (_repo, _path, text) => `${text.replace(/[ \t]+$/gm, '').trimEnd()}\n`,
  openInCode: async () => {},
  async stage(repo, paths) {
    for (const list of [of(repo).changes, of(repo).conflicts ?? []]) move(list, of(repo).staged, paths);
  },
  unstage: async (repo, paths) => move(of(repo).staged, of(repo).changes, paths),
  discard: async (repo, paths) => move(of(repo).changes, [], paths),
  async commit(repo, message) {
    of(repo).unpushed.unshift(commit(message.split('\n')[0], 0));
    of(repo).staged = [];
    of(repo).conflicts = undefined;
  },
  async undoCommit(repo, id) {
    const r = of(repo);
    for (const list of [r.unpushed, r.pushed]) if (list[0]?.id === id) list.shift();
    r.staged.push(file('internal/customer/price_list.go', 'added'));
  },
  copyText: (text) => navigator.clipboard.writeText(text),
  fetch: () => wait(500),
  async pull(repo) {
    await wait(500);
    of(repo).behind = 0;
  },
  async push(repo) {
    await wait(500);
    const r = of(repo);
    if (params.has('fail')) throw { code: 'git', detail: '! [rejected] HEAD -> develop (fetch first)\nerror: failed to push some refs' };
    r.pushed.unshift(...r.unpushed.splice(0));
    r.upstream = true;
  },
  async createOnGitHub(repo, name) {
    await wait(900);
    if (params.has('fail')) throw { code: 'github', detail: 'GraphQL: Name already exists on this account (createRepository)' };
    of(repo).local = false;
    return `https://github.com/ana/${name}`;
  },
  async branches(repo) {
    const make = (name: string, remote: boolean, hours: number): Branch => ({ name, remote, current: name === of(repo).branch, busy: false, time: now - hours * 3600, author: 'Ana Ruiz', subject: 'feat: latest work' });
    return [make(of(repo).branch, false, 1), ...['develop', 'main'].filter((b) => b !== of(repo).branch).map((b, i) => make(b, false, 30 + i)), make('origin/develop', true, 30), make('origin/release', true, 200)];
  },
  async switchBranch(repo, name, remote) {
    of(repo).branch = remote ? name.replace('origin/', '') : name;
  },
  async createBranch(repo, name) {
    if (/\s|^-/.test(name)) throw { code: 'branch_name', detail: name };
    Object.assign(of(repo), { branch: name, upstream: false });
  },
  watch: async () => {},
  reveal: async () => {},
  openUrl: async () => {},
  setMenuLanguage: async () => {},
  loginItem: async () => login,
  setLoginItem: async (on) => (login = on ? 'on' : 'off'),
  checkUpdate: async () => (params.has('update') ? { version: '9.0.0', notes: '## New\n\n- **Fictional feature:** only to see this window.' } : null),
  async downloadUpdate(progress) {
    for (let n = 0; n <= 100; n += 10) {
      progress(n);
      await wait(80);
    }
    if (params.has('fail')) throw { code: 'update_network', detail: 'Download request failed with status: 503' };
  },
  installUpdate: async () => {},
  async openTerminal(id, repo, _cols, _rows, output) {
    const session = { repo: repo === null ? HOME : of(repo), output, busy: false };
    terminals.set(id, session);
    output(encode(prompt(session.repo)));
  },
  async writeTerminal(id, data) {
    const s = terminals.get(id);
    if (!s) return;
    if (data === '\r') {
      s.busy = true;
      s.output(encode(`\r\n\x1b[36m${s.repo.run}\x1b[0m\r\nListening on http://localhost:8080\r\n`));
    } else if (data === '\x03') {
      s.busy = false;
      s.output(encode(`^C\r\n${prompt(s.repo)}`));
    } else s.output(encode(data));
  },
  resizeTerminal: async () => {},
  drawnTerminal: async () => {},
  busyTerminals: async () => [...terminals].filter(([, s]) => s.busy).map(([id]) => id),
  closeTerminals: async (ids) => ids.forEach((id) => terminals.delete(id)),
  onReposChanged: never,
  onMenu: never,
  onTerminalExit: never,
  onClose: never,
  quit: async () => {},
};
