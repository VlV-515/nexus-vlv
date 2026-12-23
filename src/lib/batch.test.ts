import { expect, it } from 'vitest';
import { planCreate, planSwitch, planSync, runGroups, sharedBranches } from './batch';
import type { Branch, Status } from './types';

const branch = (name: string, more: Partial<Branch> = {}): Branch => ({ name, remote: false, current: false, busy: false, time: 0, author: '', subject: '', ...more });
const remote = (name: string) => branch(name, { remote: true });
const list = [branch('main', { current: true }), branch('develop'), branch('held', { busy: true }), remote('fork/release/1'), remote('origin/release/1')];

it('switches only where the branch exists', () => {
  expect(planSwitch(list, 'develop').target).toEqual({ name: 'develop', remote: false });
  expect(planSwitch(list, 'release/1').target).toEqual({ name: 'origin/release/1', remote: true });
  expect(['main', 'held', 'gone', ''].map((n) => planSwitch(list, n)).map((p) => [p.run, p.note])).toEqual([[false, 'batchAlready'], [false, 'inWorktree'], [false, 'batchMissing'], [false, 'batchPickBranch']]);
});

it('creates from the current branch or a shared one', () => {
  expect(planCreate(list, 'new', '', 'main')).toEqual({ run: true, note: 'startingAt', values: { name: 'main' } });
  expect(planCreate(list, 'new', 'develop', 'main').target?.name).toBe('develop');
  // Falls back to the remote one when there is no local branch.
  expect(planCreate(list, 'new', 'release/1', 'main').target?.name).toBe('origin/release/1');
  expect(planCreate(list, 'new', 'gone', 'main').run).toBe(false);
  expect([planCreate(list, 'develop', '', 'main').run, planCreate(list, 'release/1', '', 'main').run]).toEqual([false, false]);
});

it('says what a push would send', () => {
  const s = (more: Partial<Status>) => ({ branch: 'a', head: '1', upstream: 'origin/a', ahead: 0, behind: 0, hasRemote: true, ...more }) as Status;
  const push = (more: Partial<Status>) => planSync('push', s(more)).note;
  expect([push({}), push({ ahead: 2 }), push({ ahead: 2, behind: 1 }), push({ upstream: null }), push({ branch: null }), push({ hasRemote: false }), push({ head: null })]).toEqual(['batchNothing', 'batchPush', 'batchPushBehind', 'batchPublish', 'noBranch', 'batchNoRemote', 'noCommits']);
  expect([planSync('pull', s({})).run, planSync('pull', s({ upstream: null })).run, planSync('fetch', s({ branch: null })).run]).toEqual([true, false, true]);
});

it('counts in how many repositories each branch is', () => {
  expect(sharedBranches([[branch('develop'), remote('origin/develop')], [remote('origin/develop'), branch('a')]])).toEqual([{ name: 'develop', count: 2 }, { name: 'a', count: 1 }]);
});

it('never touches two worktrees of one repository at once', async () => {
  const running = new Set<string>();
  const done: string[] = [];
  await runGroups(['a1', 'a2', 'b1', 'c1', 'a3'], (x) => x[0], async (x) => {
    expect(running.has(x[0])).toBe(false);
    running.add(x[0]);
    await new Promise((r) => setTimeout(r, 2));
    running.delete(x[0]);
    done.push(x);
  }, 2);
  expect(done.toSorted()).toEqual(['a1', 'a2', 'a3', 'b1', 'c1']);
});
