/** What can be done with a repository, shared by its card and the sidebar. */
import type { MenuItem } from '../components/MenuList.svelte';
import { api } from './api';
import { app, type RepoState } from './app.svelte';
import { t } from './i18n.svelte';

/** Remote actions that make sense now. */
export function remoteActions({ status, busy }: RepoState) {
  const ready = !busy && !!status?.hasRemote;
  return {
    /** Whether the branch exists on the remote. */
    published: !!status?.upstream || !status?.hasRemote,
    fetch: ready,
    pull: ready && !!status.upstream,
    push: ready && !!status.branch && !!status.head,
    /** Without a remote, the repository itself can be published. */
    local: !!status && !status.hasRemote,
    create: !busy && !!status && !status.hasRemote && !!status.branch && !!status.head,
  };
}

/** Entries that are the same everywhere. */
export function commonItems(path: string): MenuItem[] {
  const { status, error } = app.repo(path);
  return [
    { label: t('viewFiles'), run: () => app.openFiles(path), disabled: !!error },
    { label: t('refresh'), run: () => app.refresh(path) },
    { label: t('discardAll'), run: () => app.discard(path, status!.changes), disabled: !!error || !status?.changes.length, danger: true },
    { label: t('reveal'), run: () => api.reveal(path).catch((e) => app.fail(e, path)), divider: true },
    { label: t('copyPath'), run: () => app.copy(path, t('copied')) },
  ];
}

/** Everything for a repository in the sidebar, whether or not it is in the tab. */
export function sidebarItems(path: string): MenuItem[] {
  const repo = app.repo(path);
  const { status, error } = repo;
  const can = remoteActions(repo);
  const counted = (label: string, n = 0) => (n ? `${label} (${n})` : label);
  return [
    { label: t('switchBranch'), run: () => (app.branchPicker = path), disabled: !!error || !status },
    { label: t('fetch'), run: () => app.fetch(path), disabled: !!error || !can.fetch, divider: true },
    { label: counted(t('pull'), status?.behind), run: () => app.pull(path), disabled: !!error || !can.pull },
    can.local
      ? { label: `${t('publishGitHub')}…`, run: () => (app.publishing = path), disabled: !!error || !can.create }
      : { label: counted(t(can.published ? 'push' : 'publish'), status?.ahead), run: () => app.push(path), disabled: !!error || !can.push },
    { label: t('openTerminal'), run: () => app.addGlobal(path), disabled: !!error, divider: true },
    ...commonItems(path),
    ...(app.tab.repos.includes(path) ? [{ label: t(app.card(path).pinned ? 'unpinCard' : 'pinCard'), keys: app.current === path ? '⌘K ↩' : undefined, run: () => app.toggleCardPin(path), divider: true }] : []),
    { label: t(app.tab.repos.includes(path) ? 'removeFromTab' : 'addToTab'), run: () => app.toggleRepo(path), disabled: !!app.tab.cards[path]?.pinned, divider: !app.tab.repos.includes(path) },
  ];
}
