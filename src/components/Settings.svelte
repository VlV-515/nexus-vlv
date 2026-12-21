<script lang="ts">
  import { X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Modal from './Modal.svelte';

  const close = () => (app.dialog = null);
</script>

<Modal quiet label={t('settings')} width="520px" onclose={close}>
  <header class="row"><h2 class="grow">{t('settings')}</h2><button class="icon" aria-label={t('close')} onclick={close}><X size={17} /></button></header>
  <div class="form">
    <label for="language">{t('language')}</label>
    <select id="language" class="field" bind:value={app.settings.language}>
      <option value="en">🇺🇸 English</option>
      <option value="es">🇲🇽 Español</option>
    </select>
    <label for="theme">{t('theme')}</label>
    <select id="theme" class="field" bind:value={app.settings.theme}>
      {#each ['dark', 'light', 'system'] as const as theme (theme)}<option value={theme}>{t(`theme.${theme}`)}</option>{/each}
    </select>
    <label for="size">{t('fontSize')}</label>
    <div class="row"><input id="size" type="range" min="11" max="18" bind:value={app.settings.fontSize} class="grow" /><output for="size">{app.settings.fontSize} px</output></div>
    <label for="fetch">{t('autoFetch')}</label>
    <div>
      <select id="fetch" class="field" bind:value={app.settings.autoFetch}>
        <option value={0}>{t('off')}</option>
        {#each [5, 15, 30] as n (n)}<option value={n}>{t('everyMinutes', { n })}</option>{/each}
      </select>
      <p class="muted">{t('autoFetchNote')}</p>
    </div>
  </div>
</Modal>

<style>
  header { padding: 12px 10px 12px 20px; border-bottom: 1px solid var(--line); }
  h2 { font-size: 16px; }
  .form { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 16px 14px; padding: 20px; align-items: baseline; }
  input[type='range'] { accent-color: var(--accent); }
  output { width: 46px; text-align: right; font-variant-numeric: tabular-nums; }
  p { margin-top: 5px; font-size: 0.95em; }
</style>
