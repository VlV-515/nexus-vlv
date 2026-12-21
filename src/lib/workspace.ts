/** Pure rules for tabs, card order and saved state. */
import { SORTS, type CardLayout, type SavedState, type Settings, type Sort, type Tab } from './types';

/** Limits and starting size of the panels, in pixels. */
export const SIDEBAR = { min: 180, max: 560, normal: 256 };
export const DOCK = { min: 120, max: 900, normal: 280 };

export const DEFAULT_SETTINGS: Settings = { theme: 'dark', language: 'en', fontSize: 13, autoFetch: 0, sidebarWidth: SIDEBAR.normal, dockHeight: DOCK.normal };
export const UNTITLED = 'untitled';

export const newId = () => crypto.randomUUID();
export const newTab = (): Tab => ({ id: newId(), name: UNTITLED, repos: [], sort: 'custom', cards: {} });
export const newCard = (): CardLayout => ({ span: 1, height: null, collapsed: false, terminal: false });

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

/** Fills whatever is missing or wrong in a saved file with safe values. */
export function restore(saved: unknown): SavedState {
  const raw = (saved ?? {}) as Partial<SavedState>;
  const text = (v: unknown, fallback = '') => (typeof v === 'string' && v ? v : fallback);
  const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);

  const projects = list(raw.projects)
    .filter((p) => text(p?.path))
    .map((p) => ({
      id: text(p.id, newId()),
      path: p.path,
      name: text(p.name, p.path.split('/').pop()),
      worktrees: p.worktrees === true,
      collapsed: p.collapsed === true,
    }));
  const tabs = list(raw.tabs).map((t): Tab => {
    const repos = [...new Set(list(t?.repos).filter((r) => typeof r === 'string'))];
    return {
      id: text(t?.id, newId()),
      name: text(t?.name, UNTITLED),
      repos,
      sort: SORTS.includes(t?.sort) ? t.sort : 'custom',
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
            },
          ];
        }),
      ),
    };
  });
  if (!tabs.length) tabs.push(newTab());

  const s: Partial<Settings> = raw.settings ?? {};
  return {
    version: 1,
    projects,
    tabs,
    activeTab: tabs.some((t) => t.id === raw.activeTab) ? raw.activeTab! : tabs[0].id,
    settings: {
      theme: s.theme === 'light' || s.theme === 'system' ? s.theme : 'dark',
      language: s.language === 'es' ? 'es' : 'en',
      fontSize: clamp(Number(s.fontSize) || 13, 11, 18),
      autoFetch: [5, 15, 30].includes(Number(s.autoFetch)) ? Number(s.autoFetch) : 0,
      sidebarWidth: clamp(Number(s.sidebarWidth) || SIDEBAR.normal, SIDEBAR.min, SIDEBAR.max),
      dockHeight: clamp(Number(s.dockHeight) || DOCK.normal, DOCK.min, DOCK.max),
    },
  };
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Columns that fit in a width, from 1 to 3. */
export const columnsFor = (width: number) => clamp(Math.floor((width + 12) / 392), 1, 3);
