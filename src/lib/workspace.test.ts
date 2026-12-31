import { describe, expect, it } from 'vitest';
import { drawing, iconName } from './file-icons';
import { messages } from './i18n.svelte';
import { canCommit, changeRows, columnsFor, fileMarks, fillColumns, fillGrid, freeColor, githubName, inOrder, matchFiles, moveTo, nextMessage, placeOf, projectOf, repoName, resizeFill, restore, sortRepos, textChange, treeRows, type SortInfo } from './workspace';

const info: Record<string, SortInfo> = {
  a: { name: 'orders', project: 1, branch: 'TASK-10', changes: 0, lastCommit: 30 },
  b: { name: 'Auth', project: 0, branch: 'TASK-9', changes: 4, lastCommit: 10 },
  c: { name: 'docker', project: 0, branch: 'develop', changes: 4, lastCommit: 20 },
};
const sorted = (sort: Parameters<typeof sortRepos>[1]) => sortRepos(['a', 'b', 'c'], sort, (p) => info[p]).join('');

describe('message prepared by Git', () => {
  it('fills the box and leaves with its commit', () => {
    expect(nextMessage('', null, "Merge branch 'side'")).toBe("Merge branch 'side'");
    expect(nextMessage("Merge branch 'side'", "Merge branch 'side'", null)).toBe('');
    expect(nextMessage('Revert a', 'Revert a', 'Revert b')).toBe('Revert b');
  });
  it('never touches what the user wrote or erased', () => {
    expect(nextMessage('mine', null, 'Revert a')).toBe('mine');
    expect(nextMessage('Revert a, edited', 'Revert a', null)).toBe('Revert a, edited');
    expect(nextMessage('', 'Revert a', 'Revert a')).toBe('');
    expect(nextMessage('mine', null, null)).toBe('mine');
  });
});

it('commits with something staged, or to finish a merge, but never with conflicts', () => {
  const can = (staged: number, conflicts: number, operation: string | null) => canCommit({ staged: Array(staged), conflicts: Array(conflicts), operation } as unknown as Parameters<typeof canCommit>[0]);
  expect([can(1, 0, null), can(0, 0, 'merge')]).toEqual([true, true]);
  expect([can(0, 0, null), can(0, 0, 'revert'), can(1, 1, 'merge')]).toEqual([false, false, false]);
});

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
    expect(s.settings).toEqual({ theme: 'dark', codeTheme: 'ayu', language: 'en', fontSize: 13, autoFetch: 0, autoUpdate: true, sidebar: true, sidebarWidth: 256, dockHeight: 280, changesTree: false, commitsTree: false });
  });

  it('keeps valid data and repairs the rest', () => {
    const s = restore({
      projects: [{ path: '/w/shop' }, {}],
      tabs: [{ id: 't', name: 'TASK-1', repos: ['/r', '/r', 3], sort: 'bad', layout: 'bad', sizes: { rows: [1, -1], columns: [] }, cards: { '/r': { span: 9, height: 300, terminal: true, terminalHeight: 5 } } }],
      activeTab: 'gone',
      settings: { language: 'es', fontSize: 99, autoFetch: 7, autoUpdate: false, sidebarWidth: 20, dockHeight: 'x' },
    });
    expect(s.projects.map((p) => p.name)).toEqual(['shop']);
    expect(s.tabs[0]).toMatchObject({ repos: ['/r'], sort: 'custom', layout: 'auto', sizes: null, cards: { '/r': { span: 3, height: 300, terminal: false, terminalHeight: 90 } } });
    expect(s.activeTab).toBe('t');
    expect(s.settings).toMatchObject({ language: 'es', fontSize: 18, autoFetch: 0, autoUpdate: false, sidebarWidth: 180, dockHeight: 280 });
  });
});

describe('projects', () => {
  it('gives each one its own color, also to those saved without it', () => {
    expect(restore({ projects: [{ path: '/a' }, { path: '/b', color: 99 }, { path: '/c', color: 0 }] }).projects.map((p) => p.color)).toEqual([0, 1, 0]);
    expect(freeColor([{ color: 0 }, { color: 2 }])).toBe(1);
    expect(freeColor([])).toBe(0);
  });

  it('says where a repository comes from', () => {
    const { projects } = restore({ projects: [{ path: '/w/shop' }, { path: '/w/shop/services' }] });
    expect(projectOf(projects, '/w/shop/services/api')?.path).toBe('/w/shop/services');
    expect(projectOf(projects, '/w/shopping')).toBeUndefined();
    expect(repoName({ name: 'brave-otter', main: '/w/My shop' })).toBe('My shop · brave-otter');
    expect(repoName({ name: 'api', main: null })).toBe('api');
    const place = (path: string) => placeOf(path, { path: '/w/shop' });
    expect([place('/w/shop'), place('/w/shop/api'), place('/w/shop/.claude/worktrees/brave-otter')]).toEqual(['', '', '.claude/worktrees']);
  });
});

it('uses one to three columns', () => {
  expect([300, 700, 800, 1200, 3000].map(columnsFor)).toEqual([1, 1, 2, 3, 3]);
});

describe('cards that fill the window', () => {
  it('picks the columns', () => {
    const auto = (width: number) => [1, 2, 3, 4, 5, 6, 9].map((n) => fillColumns('auto', n, width)).join('');
    expect(auto(1400)).toBe('1222222');
    expect(auto(600)).toBe('1222222');
    expect(auto(400)).toBe('1111111');
    expect([1400, 600, 300].map((w) => fillColumns('three', 1, w))).toEqual([3, 2, 1]);
  });

  const card = { collapsed: false, terminal: false };
  const shut = { ...card, collapsed: true };
  const grid = (cards: (typeof card)[], columns: number, height = 812) => ({ cards, columns, sizes: null, width: 1000, height });

  it('leaves no holes', () => {
    const three = fillGrid(grid([card, card, card], 2));
    expect(three.cells.map((c) => c.column)).toEqual(['1 / 2', '2 / 3', '1 / 3']);
    expect(three.rows).toBe('minmax(280px, 500fr) minmax(280px, 500fr)');
    expect(fillGrid(grid(Array(5).fill(card), 3)).cells.map((c) => c.column)).toEqual(['1 / 2', '2 / 4', '4 / 5', '1 / 3', '3 / 5']);
    expect(fillGrid(grid([shut, shut, { ...card, terminal: true }, shut], 2)).rows).toBe('auto minmax(440px, 500fr)');
  });

  it('resizes a card and its neighbors from any corner', () => {
    const input = grid(Array(4).fill(card), 2);
    const size = (index: number, x: number, y: number, dx: number, dy: number) => {
      const { rows, columns, grown } = resizeFill(input, [400, 400], index, x, y, dx, dy);
      return { rows: rows.map((r) => Math.round(r * 800)), columns: columns.map((c) => c.map((w) => Math.round(w * 1012))), grown };
    };
    expect(size(0, 1, 1, 100, 50)).toEqual({ rows: [450, 350], columns: [[606, 406], []], grown: false });
    expect(size(3, -1, -1, -100, -50)).toEqual({ rows: [350, 450], columns: [[], [406, 606]], grown: false });
    // The row below stops at a useful height and the grid grows instead.
    expect(size(0, 1, 1, 9999, 300)).toEqual({ rows: [700, 280], columns: [[760, 252], []], grown: true });
    expect(size(3, 0, -1, 0, -300)).toEqual({ rows: [280, 700], columns: [[], []], grown: true });
    // The outer edges of the window do not move.
    expect(size(0, -1, -1, 50, 50)).toEqual({ rows: [], columns: [[], []], grown: false });
  });

  it('never shows a row too low, even with sizes saved before', () => {
    const sizes = { rows: [0.75, 0.25], columns: [], grown: false };
    expect(fillGrid({ ...grid([card, card], 1), sizes }).rows).toBe('minmax(280px, 750fr) minmax(280px, 250fr)');
  });

  it('makes one row taller when the grid scrolls', () => {
    const input = grid(Array(4).fill(card), 1);
    expect(fillGrid(input).cells[3].edges.bottom).toBe(true);
    const sizes = resizeFill(input, [280, 280, 280, 280], 1, 0, 1, 0, 120);
    expect(fillGrid({ ...input, sizes }).rows.match(/\d+(?=px)/g)).toEqual(['280', '400', '280', '280']);
    // With another number of rows the sizes no longer apply.
    expect(fillGrid({ ...input, cards: [card], sizes }).rows).toBe('minmax(280px, 1000fr)');
  });

  it('skips the collapsed rows', () => {
    const sizes = resizeFill(grid([card, shut, card], 1), [340, 82, 340], 0, 0, 1, 0, 40);
    expect([sizes.rows[0] > sizes.rows[2], fillGrid(grid([card, shut, shut], 1)).cells[0].edges.bottom]).toEqual([true, false]);
  });
});

it('has the same placeholders in English and Spanish', () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, [en, es]] of Object.entries(messages)) {
    expect(es, key).toBeTruthy();
    expect(holes(es), key).toEqual(holes(en));
  }
});

describe('sidebar order', () => {
  it('keeps what was moved and adds the rest at the end', () => {
    expect(inOrder(['a', 'b', 'c', 'd'], ['c', 'gone', 'a'], (x) => x)).toEqual(['c', 'a', 'b', 'd']);
    expect(inOrder(['b', 'a'], [], (x) => x)).toEqual(['b', 'a']);
  });
});

describe('files', () => {
  it('has an icon for each kind of file', () => {
    const names = { 'a/main.go': 'go', 'go.mod': 'go-mod', 'x.component.ts': 'angular', 'x.spec.ts': 'test-ts', 'x.d.ts': 'typescript-def', '.env.local': 'tune', 'Dockerfile.dev': 'docker', 'docker-compose.yml': 'docker', 'ci.yml': 'yaml', 'README.md': 'readme', constructor: 'file', unknown: 'file', 'a.zsh': 'console' };
    for (const [path, icon] of Object.entries(names)) {
      expect(iconName(path), path).toBe(icon);
      expect(drawing(icon), icon).toBeTruthy();
    }
  });

  it('finds by name first, ignoring case and accents', () => {
    const files = ['src/user/list.ts', 'docs/usuario.md', 'src/list/Ñandú.ts', 'src/list.ts', 'README.md'];
    expect(matchFiles(files, 'LIST')).toEqual(['src/list.ts', 'src/user/list.ts', 'src/list/Ñandú.ts']);
    expect(matchFiles(files, 'nandu src')).toEqual(['src/list/Ñandú.ts']);
    expect(matchFiles(files, ' ')).toEqual([]);
    expect(matchFiles(files, 'e', 1)).toHaveLength(1);
  });

  it('draws only the content of open folders', () => {
    const entry = (name: string, folder = false) => ({ name, folder, ignored: false });
    const folders = { '': [entry('b10.ts'), entry('b9.ts'), entry('src', true), entry('app', true)], src: [entry('x.ts')], app: [entry('y.ts')] };
    expect(treeRows(folders, new Set(['src'])).map((r) => `${r.depth}${r.path}`)).toEqual(['0app', '0src', '1src/x.ts', '0b9.ts', '0b10.ts']);
  });

  it('lists changes by folder, joining those that only hold another', () => {
    const files = ['src/app/b.ts', 'README.md', 'src/app/deep/er/a.ts', 'src/app/a.ts', 'nested/'].map((path) => ({ path }));
    const rows = (closed: string[] = []) => changeRows(files, new Set(closed)).map((r) => `${r.depth}${r.name}${r.folder ? `(${r.files.length})` : `#${r.index}`}`);
    expect(rows()).toEqual(['0src/app(3)', '1deep/er(1)', '2a.ts#2', '1a.ts#3', '1b.ts#0', '0nested/#4', '0README.md#1']);
    expect(rows(['src/app'])).toEqual(['0src/app(3)', '0nested/#4', '0README.md#1']);
  });

  it('marks changed files and the folders around them', () => {
    const change = { path: 'src/app/a.ts', from: null, kind: 'modified' as const };
    const marks = fileMarks({ staged: [], changes: [change], conflicts: [] } as unknown as Parameters<typeof fileMarks>[0]);
    expect(marks.files.get('src/app/a.ts')).toBe('modified');
    expect([...marks.folders]).toEqual(['src', 'src/app']);
  });

  it('replaces only what formatting changed', () => {
    for (const [from, to] of [['a  b', 'a b'], ['', 'x'], ['aaa', 'aa'], ['abc', 'axc'], ['x', '']]) {
      const [start, end, text] = textChange(from, to)!;
      expect(from.slice(0, start) + text + from.slice(end)).toBe(to);
    }
    expect(textChange('one\n  two\nthree', 'one\ntwo\nthree')).toEqual([4, 6, '']);
    expect(textChange('a', 'a')).toBeNull();
  });
});

describe('name on GitHub', () => {
  it('comes from the folder', () => {
    expect(githubName('/code/term-vlv')).toBe('term-vlv');
    expect(githubName('/code/Catálogo de año (nuevo)')).toBe('Catalogo-de-ano-nuevo');
    expect(githubName('/code/site.example_2')).toBe('site.example_2');
    expect(githubName('/code/日本')).toBe('');
  });
});

describe('pins and open files', () => {
  it('keeps pins and open files after a restart, pinned ones first', () => {
    const saved = restore({
      tabs: [
        { id: 'a', name: 'a', repos: [] },
        { id: 'b', name: 'b', repos: ['/r'], pinned: true, cards: { '/r': { pinned: true } } },
      ],
      files: [{ repo: '/r', path: 'x' }, { repo: '/r' }, { repo: '/r', path: 'y', pinned: true }],
      activeFile: { repo: '/r', path: 'x' },
    });
    expect(saved.tabs.map((t) => t.id)).toEqual(['b', 'a']);
    expect(saved.tabs[0].cards['/r'].pinned).toBe(true);
    expect(saved.files.map((f) => f.path)).toEqual(['y', 'x']);
    expect(saved.activeFile?.path).toBe('x');
  });

  it('reads state saved before pins existed', () => {
    const saved = restore({ tabs: [{ id: 'a', repos: [] }] });
    expect(saved.tabs[0].pinned).toBe(false);
    expect(saved.files).toEqual([]);
    expect(saved.activeFile).toBeNull();
  });
});
