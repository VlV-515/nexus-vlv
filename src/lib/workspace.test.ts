import { describe, expect, it } from 'vitest';
import { messages } from './i18n.svelte';
import { columnsFor, fillColumns, fillGrid, moveTo, restore, sortRepos, type SortInfo } from './workspace';

const info: Record<string, SortInfo> = {
  a: { name: 'orders', project: 1, branch: 'TASK-10', changes: 0, lastCommit: 30 },
  b: { name: 'Auth', project: 0, branch: 'TASK-9', changes: 4, lastCommit: 10 },
  c: { name: 'docker', project: 0, branch: 'develop', changes: 4, lastCommit: 20 },
};
const sorted = (sort: Parameters<typeof sortRepos>[1]) => sortRepos(['a', 'b', 'c'], sort, (p) => info[p]).join('');

describe('card order', () => {
  it('covers every mode', () => {
    expect(sorted('custom')).toBe('abc');
    expect(sorted('name')).toBe('bca');
    expect(sorted('name-desc')).toBe('acb');
    expect(sorted('project')).toBe('bca');
    expect(sorted('branch')).toBe('cba');
    expect(sorted('changes')).toBe('bca');
    expect(sorted('recent')).toBe('acb');
  });

  it('moves in both directions', () => {
    expect(moveTo(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(moveTo(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveTo(['a', 'b'], 'x', 'a')).toEqual(['a', 'b']);
  });
});

describe('saved state', () => {
  it('starts with one untitled tab', () => {
    const s = restore(null);
    expect(s.tabs.map((t) => t.name)).toEqual(['untitled']);
    expect(s.activeTab).toBe(s.tabs[0].id);
    expect(s.settings).toEqual({ theme: 'dark', language: 'en', fontSize: 13, autoFetch: 0, sidebarWidth: 256, dockHeight: 280 });
  });

  it('keeps valid data and repairs the rest', () => {
    const s = restore({
      projects: [{ path: '/w/shop' }, {}],
      tabs: [{ id: 't', name: 'TASK-1', repos: ['/r', '/r', 3], sort: 'bad', layout: 'bad', cards: { '/r': { span: 9, height: 300, terminal: true } } }],
      activeTab: 'gone',
      settings: { language: 'es', fontSize: 99, autoFetch: 7, sidebarWidth: 20, dockHeight: 'x' },
    });
    expect(s.projects.map((p) => p.name)).toEqual(['shop']);
    expect(s.tabs[0]).toMatchObject({ repos: ['/r'], sort: 'custom', layout: 'auto', cards: { '/r': { span: 3, height: 300, terminal: false } } });
    expect(s.activeTab).toBe('t');
    expect(s.settings).toMatchObject({ language: 'es', fontSize: 18, autoFetch: 0, sidebarWidth: 180, dockHeight: 280 });
  });
});

it('uses one to three columns', () => {
  expect([300, 700, 800, 1200, 3000].map(columnsFor)).toEqual([1, 1, 2, 3, 3]);
});

describe('cards that fill the window', () => {
  it('picks the columns', () => {
    const auto = (width: number) => [1, 2, 3, 4, 5, 6, 9].map((n) => fillColumns('auto', n, width)).join('');
    expect(auto(1400)).toBe('1232333');
    expect(auto(900)).toBe('1222222');
    expect(auto(500)).toBe('1111111');
    expect([1400, 600, 300].map((w) => fillColumns('three', 1, w))).toEqual([3, 2, 1]);
  });

  it('leaves no holes', () => {
    const card = { collapsed: false, terminal: false };
    expect(fillGrid([card, card, card], 2)).toEqual({ rows: 'minmax(280px, 1fr) minmax(280px, 1fr)', spans: [3, 3, 6] });
    expect(fillGrid(Array(5).fill(card), 3).spans).toEqual([2, 2, 2, 3, 3]);
    const shut = { ...card, collapsed: true };
    expect(fillGrid([shut, shut, { ...card, terminal: true }, shut], 2).rows).toBe('auto minmax(440px, 1fr)');
  });
});

it('has the same placeholders in English and Spanish', () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, [en, es]] of Object.entries(messages)) {
    expect(es, key).toBeTruthy();
    expect(holes(es), key).toEqual(holes(en));
  }
});
