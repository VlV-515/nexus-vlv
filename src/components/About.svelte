<script lang="ts">
  import { CodeXml, Download, Scale, UserRound, X } from '@lucide/svelte';
  import { version } from '../../package.json';
  import logo from '../assets/logo.svg';
  import { api } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Modal from './Modal.svelte';

  const REPO = 'https://github.com/VlV-515/nexus-vlv';
  const links = $derived([
    { label: t('profile'), icon: UserRound, url: 'https://github.com/VlV-515' },
    { label: t('project'), icon: CodeXml, url: REPO },
    { label: 'SourceForge', icon: Download, url: 'https://sourceforge.net/projects/nexus-vlv/' },
    { label: t('license'), icon: Scale, url: `${REPO}/blob/main/LICENSE` },
  ]);
  const close = () => (app.dialog = null);
</script>

<Modal quiet label={t('about')} width="480px" onclose={close}>
  <button class="icon close" aria-label={t('close')} onclick={close}><X size={17} /></button>
  <div class="content">
    <img src={logo} alt="" width="112" height="112" />
    <h2>Nexus vlv</h2>
    <p class="muted selectable">{t('version')} {version}</p>
    <p class="tagline">{t('tagline')}</p>
    <hr />
    <p class="muted">{t('createdBy')} VlV</p>
    <div class="links">
      {#each links as link (link.url)}
        <button class="row" onclick={() => api.openUrl(link.url).catch((e) => app.fail(e))}><link.icon size={15} />{link.label}</button>
      {/each}
    </div>
    <p class="muted small">{t('copyright')}</p>
  </div>
</Modal>

<style>
  .close { position: absolute; top: 10px; right: 10px; }
  .content { display: grid; justify-items: center; text-align: center; padding: 28px 30px 22px; }
  h2 { font-size: 24px; line-height: 1.2; margin-top: 6px; }
  .tagline { margin-top: 12px; }
  hr { width: 60%; border: 0; border-top: 1px solid var(--line); margin: 20px 0 16px; }
  .links { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 20px; }
  .links button { background: var(--raised); padding: 7px 12px; }
  .links button:hover { background: var(--line); }
  .small { font-size: 0.92em; }
</style>
