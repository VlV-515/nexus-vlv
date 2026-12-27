<script lang="ts">
  import { Globe, Lock } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import { githubName } from '../lib/workspace';
  import Modal from './Modal.svelte';

  const props: { repo: string } = $props();
  // The prop turns null as soon as the dialog closes.
  const repo = untrack(() => props.repo);
  let name = $state(githubName(repo));
  let visibility = $state<'private' | 'public'>('private');
  let error = $state('');
  let saving = $state(false);
  const status = $derived(app.repo(repo).status);
  const pending = $derived(app.changes(repo));

  const close = () => (app.publishing = null);
  async function publish() {
    if (saving || !name.trim()) return;
    saving = true;
    error = (await app.publish(repo, name.trim(), visibility === 'private')) ?? '';
    saving = false;
  }
</script>

<Modal label={t('publishGitHub')} onclose={close}>
  <form onsubmit={(e) => { e.preventDefault(); void publish(); }}>
    <h2>{t('publishGitHub')}</h2>
    <p class="muted">{t('publishWhat', { n: status?.ahead ?? 0, branch: status?.branch ?? '' })}{#if pending}{' '}{t('publishPending', { n: pending })}{/if}</p>
    <label class="name">
      <span>{t('publishName')}</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input class="field" autofocus bind:value={name} disabled={saving} spellcheck="false" autocapitalize="off" autocomplete="off" oninput={() => (error = '')} {@attach (n) => n.select()} />
    </label>
    <fieldset disabled={saving}>
      <legend>{t('publishVisibility')}</legend>
      {#each ['private', 'public'] as const as option (option)}
        <label class={['option', 'row', { chosen: visibility === option }]}>
          <input type="radio" name="visibility" value={option} bind:group={visibility} />
          {#if option === 'private'}<Lock size={15} />{:else}<Globe size={15} />{/if}
          <span class="what"><b>{t(`publish.${option}`)}</b><span class="muted">{t(`publish.${option}Note`)}</span></span>
        </label>
      {/each}
    </fieldset>
    {#if error}<p class="error selectable" role="alert">{error}</p>{/if}
    <div class="row">
      <span class="grow"></span>
      <button type="button" onclick={close}>{t(saving ? 'close' : 'cancel')}</button>
      <button class="primary" disabled={!name.trim() || saving}>{t(saving ? 'publishRunning' : 'publishRun')}</button>
    </div>
  </form>
</Modal>

<style>
  form { display: grid; gap: 12px; padding: 18px; }
  h2 { font-size: 15px; }
  .name { display: grid; gap: 4px; }
  fieldset { display: grid; gap: 6px; border: 0; margin: 0; padding: 0; }
  legend { padding: 0; margin-bottom: 4px; }
  .option { gap: 9px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 6px; }
  .chosen { border-color: var(--accent); }
  .what { display: grid; line-height: 1.4; }
  input[type='radio'] { accent-color: var(--accent); margin: 0; flex: none; }
  .error { color: var(--danger); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 140px; overflow: auto; }
</style>
