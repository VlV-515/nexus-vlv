<script lang="ts">
  import { Download, RefreshCw, X } from '@lucide/svelte';
  import { version } from '../../package.json';
  import { app, type AppUpdate } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Modal from './Modal.svelte';

  let { update }: { update: AppUpdate } = $props();
  /** The notes are Markdown, and are shown as plain text. */
  const notes = $derived(update.notes.replace(/^#+ /gm, '').replaceAll('**', ''));
  const close = () => (app.dialog = null);
</script>

<Modal quiet label={t('updateTitle', { version: update.version })} width="560px" onclose={close}>
  <div class="content">
    <header class="row"><h2 class="grow">{t('updateTitle', { version: update.version })}</h2><button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={close}><X size={17} /></button></header>
    <p class="muted">{t('updateFrom', { version })}</p>
    {#if notes}<div class="notes selectable">{notes}</div>{/if}
    {#if update.phase === 'downloading'}<progress max="100" value={update.percent} aria-label={t('updateDownloading', { n: update.percent })}></progress>{/if}
    <div class="row">
      <span class="muted grow">{update.phase === 'downloading' ? t('updateDownloading', { n: update.percent }) : t('updateRestart')}</span>
      <button onclick={close}>{t(update.phase === 'downloading' ? 'close' : 'later')}</button>
      <button class="primary row" disabled={update.phase === 'downloading' || update.phase === 'installing'} onclick={() => void app.installUpdate()}>
        {#if update.phase === 'installing'}<RefreshCw size={15} class="spin" />{:else}<Download size={15} />{/if}{t('updateNow')}
      </button>
    </div>
  </div>
</Modal>

<style>
  .content { padding: 14px 18px 18px; display: grid; gap: 10px; }
  h2 { font-size: 16px; }
  .notes { max-height: 45vh; overflow: auto; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); white-space: pre-wrap; overflow-wrap: anywhere; }
  progress { width: 100%; accent-color: var(--accent); }
</style>
