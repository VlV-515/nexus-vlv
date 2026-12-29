<script lang="ts">
  import { GitBranch, Palette, SlidersHorizontal, X } from '@lucide/svelte';
  import { api, asError } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { AYU, CODE_THEMES, codeColor } from '../lib/code-themes';
  import { t } from '../lib/i18n.svelte';
  import type { LoginItem } from '../lib/types';
  import Modal from './Modal.svelte';

  const TABS = [
    { id: 'general', icon: SlidersHorizontal },
    { id: 'theme', icon: Palette },
    { id: 'git', icon: GitBranch },
  ] as const;
  let tab = $state<(typeof TABS)[number]['id']>('general');
  let tabs: HTMLElement;

  // macOS keeps this one: it can also be changed in System Settings.
  let login = $state<LoginItem | null>(null);
  let loginError = $state('');
  api.loginItem().then((now) => (login = now), () => (login = null));
  async function openAtLogin(box: HTMLInputElement) {
    loginError = '';
    try {
      login = await api.setLoginItem(box.checked);
    } catch (error) {
      const e = asError(error);
      loginError = [app.errorText(e), e.detail].filter(Boolean).join(': ');
    }
    box.checked = login !== 'off' && login !== null;
  }

  const themes = [{ id: AYU, name: 'Ayu' }, ...Object.entries(CODE_THEMES).map(([id, { name }]) => ({ id, name }))];
  const close = () => (app.dialog = null);

  function onkeydown(e: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (TABS.findIndex((x) => x.id === tab) + step + TABS.length) % TABS.length;
    tab = TABS[next].id;
    tabs.querySelectorAll('button')[next].focus();
  }
</script>

<Modal quiet label={t('settings')} width="620px" onclose={close}>
  <header class="row"><h2 class="grow">{t('settings')}</h2><button class="icon" aria-label={t('close')} title="{t('close')} (Esc)" onclick={close}><X size={17} /></button></header>
  <div class="tabs row" role="tablist" tabindex="-1" aria-label={t('settings')} bind:this={tabs} {onkeydown}>
    {#each TABS as { id, icon: Icon } (id)}
      <button id="tab-{id}" class="row" role="tab" aria-selected={tab === id} aria-controls="settings-panel" tabindex={tab === id ? 0 : -1} onclick={() => (tab = id)}><Icon size={15} />{t(`settings.${id}`)}</button>
    {/each}
  </div>
  <div id="settings-panel" class="form" role="tabpanel" aria-labelledby="tab-{tab}">
    {#if tab === 'general'}
      <label for="language">{t('language')}</label>
      <select id="language" class="field" bind:value={app.settings.language}>
        <option value="en">🇺🇸 English</option>
        <option value="es">🇲🇽 Español</option>
      </select>
      <label for="login">{t('openAtLogin')}</label>
      <div>
        <input id="login" type="checkbox" checked={login === 'on' || login === 'approval'} disabled={login === null} onchange={(e) => void openAtLogin(e.currentTarget)} />
        {#if login === 'approval'}<p class="muted">{t('loginApproval')}</p>{/if}
        {#if loginError}<p class="wrong" role="alert">{loginError}</p>{/if}
      </div>
      <label for="update">{t('autoUpdate')}</label>
      <div>
        <input id="update" type="checkbox" bind:checked={app.settings.autoUpdate} />
        <p class="muted">{t('autoUpdateNote')}</p>
        <button class="look" disabled={app.checking} onclick={() => void app.checkUpdate(true)}>{t(app.checking ? 'updateChecking' : 'updateCheck')}</button>
      </div>
    {:else if tab === 'theme'}
      <label for="theme">{t('appColor')}</label>
      <select id="theme" class="field" bind:value={app.settings.theme}>
        {#each ['dark', 'light', 'system'] as const as theme (theme)}<option value={theme}>{t(`theme.${theme}`)}</option>{/each}
      </select>
      <label for="size">{t('fontSize')}</label>
      <div class="row"><input id="size" type="range" min="11" max="18" bind:value={app.settings.fontSize} class="grow" /><output for="size">{app.settings.fontSize} px</output></div>
      <fieldset>
        <legend>{t('codeColor')}</legend>
        <p class="muted">{t('codeColorNote')}</p>
        <div class="themes">
          {#each themes as { id, name } (id)}
            {const color = $derived((part: Parameters<typeof codeColor>[1]) => codeColor(id, part))}
            <label class={{ chosen: app.settings.codeTheme === id }}>
              <span class="sample" aria-hidden="true" style:background={color('bg')} style:color={color('ink')}>
                <i style:color={color('comment')}>// total</i><br />
                <span style:color={color('keyword')}>const</span> tax = <span style:color={color('constant')}>16</span>;<br />
                <span style:color={color('function')}>print</span>(<span style:color={color('string')}>'ok'</span>);
              </span>
              <span class="row name"><input type="radio" name="code-theme" value={id} bind:group={app.settings.codeTheme} /><span class="cut">{name}</span></span>
            </label>
          {/each}
        </div>
      </fieldset>
    {:else}
      <label for="fetch">{t('autoFetch')}</label>
      <div>
        <select id="fetch" class="field" bind:value={app.settings.autoFetch}>
          <option value={0}>{t('off')}</option>
          {#each [5, 15, 30] as n (n)}<option value={n}>{t('everyMinutes', { n })}</option>{/each}
        </select>
        <p class="muted">{t('autoFetchNote')}</p>
      </div>
    {/if}
  </div>
</Modal>

<style>
  header { padding: 12px 10px 8px 20px; }
  h2 { font-size: 16px; }
  .tabs { gap: 4px; padding: 0 14px; border-bottom: 1px solid var(--line); }
  .tabs button { padding: 7px 10px; border-radius: 6px 6px 0 0; color: var(--muted); }
  .tabs [aria-selected='true'] { color: var(--ink); box-shadow: inset 0 -2px var(--accent); }
  /* The window keeps its size when changing tabs. */
  .form { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 16px 14px; padding: 20px; align-items: baseline; align-content: start; height: min(520px, 68vh); overflow: auto; }
  input[type='range'], input[type='checkbox'], input[type='radio'] { accent-color: var(--accent); }
  input[type='checkbox'] { width: 16px; height: 16px; margin: 0; vertical-align: middle; }
  output { width: 46px; text-align: right; font-variant-numeric: tabular-nums; }
  p { margin-top: 5px; font-size: 0.95em; }
  .look { margin-top: 8px; border: 1px solid var(--line); padding: 4px 11px; }
  .wrong { color: var(--danger); }
  fieldset { grid-column: 1 / -1; border: 0; margin: 0; padding: 0; }
  legend { padding: 0; }
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 10px; margin-top: 10px; }
  .themes label { border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .themes label:hover { border-color: var(--muted); }
  .themes .chosen { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .themes label:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
  .sample { display: block; padding: 8px 10px; font: 12px/1.5 'Fira Code', ui-monospace, Menlo, monospace; white-space: nowrap; overflow: hidden; }
  .name { padding: 5px 9px; }
  .name input { margin: 0; }
  .name input:focus-visible { outline: none; }
</style>
