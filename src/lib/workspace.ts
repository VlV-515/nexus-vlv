/** Pure rules for tabs, card order and saved state. */
import { AYU, CODE_THEMES } from './code-themes';
import { LAYOUTS, SORTS, type CardLayout, type FileKind, type FolderEntry, type FileTab, type FoundRepo, type Layout, type Project, type SavedState, type Settings, type Sizes, type Sort, type Status, type Tab } from './types';

/** Limits and starting size of the panels, in pixels. */
export const SIDEBAR = { min: 180, max: 560, normal: 256 };
export const DOCK = { min: 120, max: 900, normal: 280 };
export const CARD_TERMINAL = { min: 90, max: 900, normal: 260 };

export const DEFAULT_SETTINGS: Settings = { theme: 'dark', codeTheme: AYU, language: 'en', fontSize: 13, autoFetch: 0, autoUpdate: true, sidebar: true, sidebarWidth: SIDEBAR.normal, dockHeight: DOCK.normal, changesTree: false, commitsTree: false };
export const UNTITLED = 'untitled';

export const newId = () => crypto.randomUUID();
export const newTab = (): Tab => ({ id: newId(), name: UNTITLED, repos: [], sort: 'custom', layout: 'auto', sizes: null, cards: {}, pinned: false });
export const newCard = (): CardLayout => ({ span: 1, height: null, collapsed: false, terminal: false, terminalHeight: null, pinned: false });

/** Colors that tell projects apart, in `app.css` as `--project-<name>`. Saved by place: add new ones at the end. */
export const PROJECT_COLORS = ['blue', 'orange', 'purple', 'green', 'yellow', 'teal', 'red', 'pink', 'gray'] as const;

/** The color fewest projects have. */
export function freeColor(projects: Pick<Project, 'color'>[]): number {
  const uses = PROJECT_COLORS.map((_, i) => projects.filter((p) => p.color === i).length);
  return uses.indexOf(Math.min(...uses));
}

const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const lastName = (path: string) => path.split('/').pop() || path;

/** The closest project that holds a repository. */
export const projectOf = (projects: Project[], path: string): Project | undefined =>
  projects.filter((p) => inside(path, p.path)).sort((a, b) => b.path.length - a.path.length)[0];

/** Worktrees have made-up names, so they also say which repository they come from. */
export const repoName = ({ name, main }: Pick<FoundRepo, 'name' | 'main'>) => (main ? `${lastName(main)} · ${name}` : name);

/** Folder that holds a repository, from its project. Empty for the project itself and what is right inside it. */
export function placeOf(path: string, project?: Pick<Project, 'path'>): string {
  const folder = path.slice(0, path.lastIndexOf('/'));
  if (!project) return folder;
  return path === project.path ? '' : folder.slice(project.path.length + 1);
}

export interface SortInfo {
  name: string;
  project: number;
  branch: string;
  changes: number;
  lastCommit: number;
}

export function sortRepos(repos: string[], sort: Sort, info: (path: string) => SortInfo): string[] {
  if (sort === 'custom') return repos;
  const byName = (a: SortInfo, b: SortInfo) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const compare: Record<Exclude<Sort, 'custom'>, (a: SortInfo, b: SortInfo) => number> = {
    name: byName,
    'name-desc': (a, b) => byName(b, a),
    project: (a, b) => a.project - b.project || byName(a, b),
    branch: (a, b) => a.branch.localeCompare(b.branch, undefined, { numeric: true }) || byName(a, b),
    changes: (a, b) => b.changes - a.changes || byName(a, b),
    recent: (a, b) => b.lastCommit - a.lastCommit || byName(a, b),
  };
  return repos
    .map((path) => ({ path, info: info(path) }))
    .sort((a, b) => compare[sort](a.info, b.info))
    .map((r) => r.path);
}

/** Moves `item` to the place `target` has now, pushing the rest. */
export function moveTo<T>(list: T[], item: T, target: T): T[] {
  const from = list.indexOf(item);
  const to = list.indexOf(target);
  if (from < 0 || to < 0 || from === to) return list;
  const next = list.toSpliced(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Puts first what has a place in `order`; the rest keeps the order it had. */
export function inOrder<T>(list: T[], order: string[], key: (item: T) => string): T[] {
  const place = new Map(order.map((k, i) => [k, i]));
  return list.toSorted((a, b) => (place.get(key(a)) ?? Infinity) - (place.get(key(b)) ?? Infinity) || 0);
}

export const sameFile = (a: { repo: string; path: string }, b: { repo: string; path: string }) => a.repo === b.repo && a.path === b.path;

/** Pinned ones go to the left, as in VS Code; the rest keeps its order. */
export const pinnedFirst = <T extends { pinned: boolean }>(list: T[]): T[] => list.toSorted((a, b) => Number(b.pinned) - Number(a.pinned));

/** Fills whatever is missing or wrong in a saved file with safe values. */
export function restore(saved: unknown): SavedState {
  const raw = (saved ?? {}) as Partial<SavedState>;
  const text = (v: unknown, fallback = '') => (typeof v === 'string' && v ? v : fallback);
  const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);

  const projects = list(raw.projects)
    .filter((p) => text(p?.path))
    .map((p, i) => ({
      id: text(p.id, newId()),
      path: p.path,
      name: text(p.name, p.path.split('/').pop()),
      worktrees: p.worktrees === true,
      collapsed: p.collapsed === true,
      order: list(p.order).filter((r) => typeof r === 'string'),
      color: PROJECT_COLORS[p.color] ? p.color : i % PROJECT_COLORS.length,
    }));
  const tabs = list(raw.tabs).map((t): Tab => {
    const repos = [...new Set(list(t?.repos).filter((r) => typeof r === 'string'))];
    return {
      id: text(t?.id, newId()),
      name: text(t?.name, UNTITLED),
      repos,
      sort: SORTS.includes(t?.sort) ? t.sort : 'custom',
      layout: LAYOUTS.includes(t?.layout) ? t.layout : 'auto',
      sizes: restoreSizes(t?.sizes),
      cards: Object.fromEntries(
        repos.map((r) => {
          const c = t.cards?.[r];
          return [
            r,
            {
              span: clamp(Number(c?.span) || 1, 1, 3),
              height: typeof c?.height === 'number' ? Math.max(120, c.height) : null,
              collapsed: c?.collapsed === true,
              // Shells do not survive a restart, so panels start closed.
              terminal: false,
              terminalHeight: typeof c?.terminalHeight === 'number' ? clamp(c.terminalHeight, CARD_TERMINAL.min, CARD_TERMINAL.max) : null,
              pinned: c?.pinned === true,
            },
          ];
        }),
      ),
      pinned: t?.pinned === true,
    };
  });
  if (!tabs.length) tabs.push(newTab());

  const file = (f: FileTab | null | undefined) => (text(f?.repo) && text(f?.path) ? { repo: f!.repo, path: f!.path, pinned: f!.pinned === true } : null);
  const files = list(raw.files).flatMap((f) => file(f) ?? []);

  const s: Partial<Settings> = raw.settings ?? {};
  return {
    version: 1,
    projects,
    tabs: pinnedFirst(tabs),
    files: pinnedFirst(files),
    activeFile: file(raw.activeFile),
    activeTab: tabs.some((t) => t.id === raw.activeTab) ? raw.activeTab! : tabs[0].id,
    settings: {
      theme: s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark',
      codeTheme: typeof s.codeTheme === 'string' && Object.hasOwn(CODE_THEMES, s.codeTheme) ? s.codeTheme : AYU,
      language: s.language === 'es' ? 'es' : 'en',
      fontSize: clamp(Number(s.fontSize) || 13, 11, 18),
      autoFetch: [5, 15, 30].includes(Number(s.autoFetch)) ? Number(s.autoFetch) : 0,
      autoUpdate: s.autoUpdate !== false,
      sidebar: s.sidebar !== false,
      sidebarWidth: clamp(Number(s.sidebarWidth) || SIDEBAR.normal, SIDEBAR.min, SIDEBAR.max),
      dockHeight: clamp(Number(s.dockHeight) || DOCK.normal, DOCK.min, DOCK.max),
      changesTree: s.changesTree === true,
      commitsTree: s.commitsTree === true,
    },
  };
}

function restoreSizes(saved: Partial<Sizes> | null | undefined): Sizes | null {
  const shares = (v: unknown): v is number[] => Array.isArray(v) && v.every((n) => Number.isFinite(n) && n > 0);
  if (!shares(saved?.rows) || !Array.isArray(saved.columns) || !saved.columns.every(shares)) return null;
  return { rows: saved.rows, columns: saved.columns, grown: saved.grown === true };
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Columns that fit in a width, from 1 to 3. */
export const columnsFor = (width: number) => clamp(Math.floor((width + GAP) / 392), 1, 3);

/** Columns for `count` cards in a layout that fills the window. */
export function fillColumns(layout: Exclude<Layout, 'free'>, count: number, width: number): number {
  // Two per row; an odd one at the end takes the whole width.
  const wanted = layout === 'auto' ? Math.min(2, Math.max(1, count)) : { one: 1, three: 3 }[layout];
  // Kept while the cards can still be read.
  return Math.min(wanted, Math.max(1, Math.floor((width + GAP) / LEAST_WIDTH)));
}

/** Space between cards. */
export const GAP = 12;
/** Lowest rows that still leave room to work. When they do not fit, the grid scrolls. */
const ROW = { normal: 280, terminal: 440 };
/** Header and branch of a row with every card collapsed. */
const CLOSED_ROW = 98;
const LEAST_WIDTH = 240 + GAP;

export interface FillInput {
  cards: Pick<CardLayout, 'collapsed' | 'terminal'>[];
  columns: number;
  sizes: Sizes | null;
  /** Visible space for the grid. */
  width: number;
  height: number;
}

const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
const round = (n: number) => Math.round(n * 10_000) / 10_000;
/** Saved shares that no longer match the cards are ignored. */
const shares = (saved: number[] | undefined, count: number) => (saved?.length === count ? saved : Array<number>(count).fill(1 / count));

function fillRows({ cards, columns, sizes, height }: FillInput) {
  const groups: FillInput['cards'][] = [];
  for (let i = 0; i < cards.length; i += columns) groups.push(cards.slice(i, i + columns));
  const byHand = !!sizes && sizes.rows.length === groups.length;
  const space = height - GAP * (groups.length - 1);
  const share = shares(sizes?.rows, groups.length);
  const rows = groups.map((group, i) => {
    const open = group.some((c) => !c.collapsed);
    const terminal = group.some((c) => !c.collapsed && c.terminal);
    const least = terminal ? ROW.terminal : ROW.normal;
    const floor = byHand && sizes.grown ? Math.max(least, Math.round(share[i] * space)) : least;
    return { open, least, floor, share: share[i], widths: shares(sizes?.columns[i], group.length) };
  });
  return { rows, space, scrolls: total(rows.map((r) => (r.open ? r.floor : CLOSED_ROW))) > space };
}

/**
 * Splits the window between the cards, widening the last row so that no hole is left.
 * Each row has its own widths, so the tracks are the edges of every row together.
 * When the rows do not fit, the grid scrolls.
 */
export function fillGrid(input: FillInput) {
  const { rows, scrolls } = fillRows(input);
  const edges = rows.map(({ widths }) => widths.map((_, i) => round(total(widths.slice(0, i + 1)) / total(widths))));
  const lines = [...new Set([0, ...edges.flat()])].sort((a, b) => a - b);
  return {
    columns: lines.slice(1).map((line, i) => `minmax(0, ${round((line - lines[i]) * 1000)}fr)`).join(' '),
    rows: rows.map((r) => (r.open ? `minmax(${r.floor}px, ${round(r.share * 1000)}fr)` : 'auto')).join(' '),
    cells: edges.flatMap((row, r) =>
      row.map((end, c) => ({
        column: `${lines.indexOf(row[c - 1] ?? 0) + 1} / ${lines.indexOf(end) + 1}`,
        row: r + 1,
        edges: {
          left: c > 0,
          right: c < row.length - 1,
          top: rows[r].open && rows.slice(0, r).some((x) => x.open),
          bottom: rows[r].open && (scrolls || rows.slice(r + 1).some((x) => x.open)),
        },
      })),
    ),
  };
}

/** Moves space from one neighbor to the other, leaving `least` to each. */
function trade(list: number[], a: number, b: number, change: number, least: [number, number]) {
  const [min, max] = [least[0] - list[a], list[b] - least[1]];
  if (min > max) return;
  const moved = clamp(change, min, max);
  list[a] += moved;
  list[b] -= moved;
}

/**
 * Sizes after moving an edge of a card. The neighbor gives or takes the space, except at the
 * bottom of a grid that scrolls: there only the row changes. No row gets too low to be useful.
 * `heights` are the rows on screen; `x` and `y` are the edges, -1 left or top and 1 right or bottom.
 */
export function resizeFill(input: FillInput, heights: number[], index: number, x: number, y: number, dx: number, dy: number): Sizes {
  const { rows, space, scrolls } = fillRows(input);
  const { sizes, columns, width } = input;
  const r = Math.floor(index / columns);
  const c = index % columns;
  const next: Sizes = { rows: sizes?.rows ?? [], columns: rows.map((_, i) => sizes?.columns[i] ?? []), grown: !!sizes?.grown };

  const beside = c + (x < 0 ? -1 : 0);
  if (x && beside >= 0 && beside + 1 < rows[r].widths.length) {
    const all = width + GAP;
    const widths = rows[r].widths.map((w) => w * all);
    trade(widths, beside, beside + 1, dx, [LEAST_WIDTH, LEAST_WIDTH]);
    next.columns[r] = widths.map((w) => w / all);
  }
  if (y && rows[r].open) {
    const list = rows.map((row, i) => (row.open ? heights[i] : row.share * space));
    const above = y < 0 ? rows.findLastIndex((row, i) => i < r && row.open) : r;
    const below = y < 0 ? r : rows.findIndex((row, i) => i > r && row.open);
    if (y > 0 && scrolls) {
      list[r] = Math.max(rows[r].least, list[r] + dy);
      next.grown = true;
    } else if (above >= 0 && below >= 0) {
      // One row grows as much as asked. The other gives what it can, and the grid scrolls for the rest.
      const [grows, gives] = dy > 0 ? [above, below] : [below, above];
      const change = Math.abs(dy);
      const given = Math.min(change, Math.max(0, list[gives] - rows[gives].least));
      list[grows] += change;
      list[gives] -= given;
      next.grown = scrolls || given < change;
    } else return next;
    next.rows = list.map((h) => h / space);
  }
  return next;
}

/** Lowercase and without accents, to compare what people type. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Files whose path has every word typed, best names first. */
export function matchFiles(files: string[], query: string, limit = 200): string[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found: { path: string; rank: number }[] = [];
  for (const path of files) {
    const text = plain(path);
    if (!words.every((w) => text.includes(w))) continue;
    const name = text.slice(text.lastIndexOf('/') + 1);
    const rank = name === words[0] ? 0 : name.startsWith(words[0]) ? 1 : words.every((w) => name.includes(w)) ? 2 : name.includes(words[0]) ? 3 : 4;
    found.push({ path, rank });
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map((f) => f.path);
}

export interface TreeRow extends FolderEntry {
  path: string;
  depth: number;
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export type ChangeRow<T> =
  | { folder: true; path: string; name: string; depth: number; files: T[] }
  | { folder: false; path: string; name: string; depth: number; file: T; index: number };

/**
 * Changed files by folder, as in VS Code: folders first, and those that only hold another
 * folder share its row. `index` is the place of each file in the list received.
 */
export function changeRows<T extends { path: string }>(files: T[], closed: ReadonlySet<string>): ChangeRow<T>[] {
  type Item = { file: T; index: number };
  /** Next folder of a path. A repository without commits is listed as `name/`: that is not a folder to open. */
  const next = (path: string, base: string) => {
    const cut = path.indexOf('/', base.length);
    return cut < 0 || cut === path.length - 1 ? null : path.slice(0, cut + 1);
  };
  const level = (items: Item[], base: string, depth: number): ChangeRow<T>[] => {
    const folders = new Map<string, Item[]>();
    const loose: Item[] = [];
    for (const item of items) {
      const folder = next(item.file.path, base);
      if (folder === null) loose.push(item);
      else if (folders.has(folder)) folders.get(folder)!.push(item);
      else folders.set(folder, [item]);
    }
    return [
      ...[...folders].sort(([a], [b]) => byName(a, b)).flatMap(([start, held]) => {
        let end = start;
        for (let to = next(held[0].file.path, end); to !== null && held.every((i) => next(i.file.path, end) === to); to = next(held[0].file.path, end)) end = to;
        const path = end.slice(0, -1);
        const row = { folder: true as const, path, name: path.slice(base.length), depth, files: held.map((i) => i.file) };
        return closed.has(path) ? [row] : [row, ...level(held, end, depth + 1)];
      }),
      ...loose
        .map(({ file, index }) => ({ folder: false as const, path: file.path, name: file.path.slice(base.length), depth, file, index }))
        .sort((a, b) => byName(a.name, b.name)),
    ];
  };
  return level(files.map((file, index) => ({ file, index })), '', 0);
}

/** Visible rows of the tree: folders first, each open one followed by its content. */
export function treeRows(folders: Record<string, FolderEntry[]>, open: ReadonlySet<string>, folder = '', depth = 0): TreeRow[] {
  return (folders[folder] ?? [])
    .toSorted((a, b) => Number(b.folder) - Number(a.folder) || byName(a.name, b.name))
    .flatMap((entry) => {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      const row = { ...entry, path, depth };
      return entry.folder && open.has(path) ? [row, ...treeRows(folders, open, path, depth + 1)] : [row];
    });
}

/** Folders that contain a path, from the outside in. */
export const parents = (path: string) => path.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));

/** How each changed file is marked, and the folders that hold any of them. */
export function fileMarks(status?: Status): { files: Map<string, FileKind>; folders: Set<string> } {
  const files = new Map([...(status?.staged ?? []), ...(status?.changes ?? []), ...(status?.conflicts ?? [])].map((f) => [f.path, f.kind]));
  return { files, folders: new Set([...files.keys()].flatMap(parents)) };
}

/** The smallest replacement that turns one text into another: `[start, end, text]`. */
export function textChange(from: string, to: string): [number, number, string] | null {
  if (from === to) return null;
  const least = Math.min(from.length, to.length);
  let start = 0;
  while (start < least && from[start] === to[start]) start++;
  let tail = 0;
  while (tail < least - start && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return [start, from.length - tail, to.slice(start, to.length - tail)];
}

/** Text of the message box after reading what Git prepared for the next commit.
 *  Anything the user wrote, or erased, stays as it is. */
export function nextMessage(written: string, before: string | null, now: string | null): string {
  if (now === before) return written;
  return !written.trim() || written === before ? (now ?? '') : written;
}

/** Whether Git would accept a commit. A merge can end without changes of its own. */
export const canCommit = (status: Status) => !status.conflicts.length && (status.staged.length > 0 || status.operation === 'merge');

/** Name suggested on GitHub for a folder, with only what GitHub accepts. */
export function githubName(path: string): string {
  const folder = path.split('/').pop() ?? '';
  return folder.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
}
