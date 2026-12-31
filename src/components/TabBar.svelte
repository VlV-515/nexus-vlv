<script lang="ts">
  import { Download, PanelLeft, Pin, Plus, X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';

  let dragged = $state<string | null>(null);

  function select(node: HTMLInputElement) {
    node.focus();
    node.select();
  }
</script>

<div class={['bar', { alone: !app.settings.sidebar }]} data-tauri-drag-region>
  <button class="icon side" aria-pressed={app.settings.sidebar} aria-label={t('toggleSidebar')} title="{t('toggleSidebar')} (⌘B)" onclick={() => app.toggleSidebar()}><PanelLeft size={16} /></button>
  <div class="tabs" role="tablist">
    {#each app.tabs as tab (tab.id)}
      {const active = $derived(tab.id === app.tab.id)}
      <div
        class={['tab', { active }]}
       
        role="presentation"
        draggable={app.renaming !== tab.id}
        ondragstart={(e) => { dragged = tab.id; e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/plain', tab.name); }}
        ondragover={(e) => { if (dragged) { e.preventDefault(); if (dragged !== tab.id) app.moveTab(dragged, tab.id); } }}
        ondrop={(e) => e.preventDefault()}
        ondragend={() => (dragged = null)}
      >
        {#if app.renaming === tab.id}
          <input
            class="field"
            value={tab.name}
            aria-label={t('tabName')}
            spellcheck="false"
            {@attach select}
            onkeydown={(e) => {
              if (e.key === 'Enter') app.renameTab(tab.id, e.currentTarget.value);
              if (e.key === 'Escape') app.renaming = null;
            }}
            onblur={(e) => { if (app.renaming === tab.id) app.renameTab(tab.id, e.currentTarget.value); }}
          />
        {:else}
          <button role="tab" aria-selected={active} class="cut" title={t('renameTab')} onclick={() => (app.activeTab = tab.id)} ondblclick={() => (app.renaming = tab.id)}>{tab.name}</button>
          {#if tab.pinned}
            <button class="icon close pinned" aria-label="{t('unpin')}: {tab.name}" title="{t('unpin')} (⌘K ⌘↩)" onclick={() => app.toggleTabPin(tab.id)}><Pin size={13} /></button>
          {:else}
            <button class="icon close pin" aria-label="{t('pin')}: {tab.name}" title="{t('pin')} (⌘K ⌘↩)" onclick={() => app.toggleTabPin(tab.id)}><Pin size={13} /></button>
            <button class="icon close" aria-label={t('closeTab')} title={t('closeTab')} onclick={() => app.closeTab(tab.id)}><X size={13} /></button>
          {/if}
        {/if}
      </div>
    {/each}
  </div>
  <button class="icon" aria-label={t('newTab')} title="{t('newTab')} (⌘T)" onclick={() => app.addTab()}><Plus size={16} /></button>
  {#if app.update}
    <span class="grow"></span>
    <button class="update row" title={t('updateTitle', { version: app.update.version })} onclick={() => (app.dialog = 'update')}><Download size={14} />{app.update.phase === 'downloading' ? `${app.update.percent}%` : t('updateTo', { version: app.update.version })}</button>
  {/if}
</div>

<style>
  .bar { display: flex; align-items: center; gap: 4px; height: 40px; background: var(--panel); border-bottom: 1px solid var(--line); padding-right: 12px; }
  .side { margin-left: 6px; flex: none; }
  /* Room for the window buttons, which the sidebar no longer holds. */
  .alone { padding-left: 76px; }
  .update { flex: none; padding: 3px 10px; border: 1px solid var(--accent); color: var(--accent-ink); }
  .tabs { display: flex; height: 100%; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { display: flex; align-items: center; flex: none; max-width: 240px; padding-right: 4px; color: var(--muted); border-right: 1px solid var(--line); border-bottom: 2px solid transparent; }
  .tab [role='tab'] { height: 100%; padding: 0 4px 0 14px; border-radius: 0; }
  .tab [role='tab']:hover { background: none; color: var(--ink); }
  .active { background: var(--bg); color: var(--ink); border-bottom-color: var(--accent); }
  .close { opacity: 0; width: 20px; height: 20px; }
  .tab:hover .close, .active .close, .close:focus-visible, .pinned { opacity: 1; }
  /* Only on hover: always on screen it would look pinned. */
  .active:not(:hover) .pin:not(:focus-visible) { opacity: 0; }
  .field { width: 170px; margin: 0 6px; }
</style>
