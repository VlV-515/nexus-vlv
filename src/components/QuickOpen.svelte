<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { splitPath } from '../lib/files';
  import { t } from '../lib/i18n.svelte';
  import { clamp, matchFiles } from '../lib/workspace';
  import FileIcon from './FileIcon.svelte';
  import Modal from './Modal.svelte';

  interface Entry {
    repo: string;
    path: string;
  }

  let query = $state('');
  let index = $state(0);
  /** Every file of the repositories on screen, by the text that is searched. */
  let all = $state.raw(new Map<string, Entry>());
  let list = $state<HTMLElement>();
  // With nothing typed, the open files, the one in use last.
  const recent = untrack(() => app.fileTabs.map(({ repo, path }) => ({ repo, path })));
  const found = $derived(query.trim() ? matchFiles([...all.keys()], query, 50).map((key) => all.get(key)!) : recent);

  function focus(node: HTMLInputElement) {
    node.focus();
  }

  onMount(() => {
    const repos = [...new Set([...app.tab.repos, ...(app.files ? [app.files.repo] : [])])];
    for (const repo of repos) {
      // A repository that cannot be read only leaves its files out.
      api.findFiles(repo).then(
        (files) => (all = new Map([...all, ...files.map((path) => [`${app.name(repo)}/${path}`, { repo, path }] as const)])),
        (error) => app.fail(error, repo),
      );
    }
  });

  const close = () => (app.quickOpen = false);

  async function use(entry: Entry | undefined) {
    if (!entry) return;
    close();
    app.diff = null;
    if (app.merge) {
      await app.closeMerge();
      if (app.merge) return;
    }
    app.openFiles(entry.repo, entry.path);
  }

  function onkeydown(e: KeyboardEvent) {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      e.preventDefault();
      index = clamp(index + step, 0, Math.max(0, found.length - 1));
      list?.children[index]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && !e.metaKey) {
      e.preventDefault();
      void use(found[index]);
    }
  }
</script>

<Modal label={t('goToFile')} width="600px" top onclose={close}>
  <div class="search">
    <input class="field" bind:value={query} placeholder={t('goToFile')} aria-label={t('goToFile')} spellcheck="false" role="combobox" aria-expanded="true" aria-controls="quick-list" aria-activedescendant={found[index] ? `quick-${index}` : undefined} {@attach focus} oninput={() => (index = 0)} {onkeydown} />
  </div>
  <div class="list" id="quick-list" role="listbox" aria-label={t('openFilesList')} bind:this={list}>
    {#each found as entry, i (`${entry.repo}\n${entry.path}`)}
      <button id="quick-{i}" role="option" tabindex="-1" aria-selected={i === index} class={['row', { on: i === index }]} title={entry.path} onclick={() => use(entry)}>
        <FileIcon path={entry.path} />
        <span>{splitPath(entry.path)[0]}</span>
        <span class="cut muted grow">{app.name(entry.repo)}{splitPath(entry.path)[1] ? ` / ${splitPath(entry.path)[1]}` : ''}</span>
      </button>
    {/each}
  </div>
  {#if query.trim() && !found.length}<p class="muted none">{t('noFiles')}</p>{/if}
</Modal>

<style>
  .search { padding: 8px; }
  .list { max-height: 50vh; overflow: auto; padding: 0 6px 6px; }
  .list button { width: 100%; text-align: left; gap: 8px; padding: 5px 8px; white-space: nowrap; }
  .on { background: var(--raised); box-shadow: inset 2px 0 var(--accent); }
  .none { padding: 2px 14px 12px; }
</style>
