/** Pure rules for actions over every repository of a tab: what each one would do, or why it is left out. */
import type { Key } from './i18n.svelte';
import type { Branch, Status } from './types';

export const BATCH_ACTIONS = ['switch', 'create', 'fetch', 'pull', 'push'] as const;
export type BatchAction = (typeof BATCH_ACTIONS)[number];

export interface Plan {
  /** `false` leaves the repository as it is. */
  run: boolean;
  note: Key;
  values?: Record<string, string | number>;
  /** Branch to switch to, or to start from. */
  target?: { name: string; remote: boolean };
}

const skip = (note: Key, values?: Plan['values']): Plan => ({ run: false, note, values });

/** `origin/feature/x` is `feature/x`. */
export const shortName = (b: Pick<Branch, 'name' | 'remote'>) => (b.remote ? b.name.slice(b.name.indexOf('/') + 1) : b.name);

/** The branch on a remote, `origin` first. */
function onRemote(branches: Branch[], name: string) {
  const found = branches.filter((b) => b.remote && shortName(b) === name);
  return found.find((b) => b.name.startsWith('origin/')) ?? found[0];
}

export function planSwitch(branches: Branch[], name: string): Plan {
  if (!name) return skip('batchPickBranch');
  const local = branches.find((b) => !b.remote && b.name === name);
  if (local?.current) return skip('batchAlready', { name });
  if (local?.busy) return skip('inWorktree');
  if (local) return { run: true, note: 'batchSwitch', values: { name }, target: { name, remote: false } };
  const remote = onRemote(branches, name);
  if (remote) return { run: true, note: 'batchTrack', values: { name: remote.name }, target: { name: remote.name, remote: true } };
  return skip('batchMissing', { name });
}

/** `base` is empty to start from the branch each repository is on. */
export function planCreate(branches: Branch[], name: string, base: string, current: string): Plan {
  if (!name) return skip('batchNameBranch');
  if (branches.some((b) => !b.remote && b.name === name)) return skip('batchExists', { name });
  // Another one with that name would get in its way on the first push.
  const remote = onRemote(branches, name);
  if (remote) return skip('batchExists', { name: remote.name });
  if (!base) return { run: true, note: 'startingAt', values: { name: current } };
  const from = branches.find((b) => b.name === base) ?? onRemote(branches, base);
  if (!from) return skip('batchMissing', { name: base });
  return { run: true, note: 'startingAt', values: { name: from.name }, target: { name: from.name, remote: from.remote } };
}

export function planSync(action: 'fetch' | 'pull' | 'push', s: Status): Plan {
  if (!s.hasRemote) return skip('batchNoRemote');
  if (action === 'fetch') return { run: true, note: 'fetch' };
  if (!s.branch) return skip('noBranch');
  if (action === 'pull') return s.upstream ? { run: true, note: 'batchPull', values: { name: s.upstream } } : skip('batchUnpublished');
  if (!s.head) return skip('noCommits');
  if (!s.upstream) return { run: true, note: 'batchPublish', values: { name: s.branch } };
  if (!s.ahead) return skip('batchNothing');
  return { run: true, note: s.behind ? 'batchPushBehind' : 'batchPush', values: { n: s.ahead, name: s.upstream, behind: s.behind } };
}

/** Names found in any repository, with how many have each: the most shared first. */
export function sharedBranches(lists: Branch[][], full = false): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const list of lists) for (const name of new Set(list.map((b) => (full ? b.name : shortName(b))))) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Runs the groups at the same time, a few at once, and what is inside each one in order. */
export async function runGroups<T>(items: T[], group: (item: T) => string, work: (item: T) => Promise<void>, atOnce = 4) {
  const byKey = new Map<string, T[]>();
  for (const item of items) byKey.set(group(item), [...(byKey.get(group(item)) ?? []), item]);
  const groups = [...byKey.values()];
  const worker = async () => {
    for (let next = groups.shift(); next; next = groups.shift()) for (const item of next) await work(item);
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}
