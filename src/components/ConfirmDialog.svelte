<script lang="ts">
  import type { Confirm } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
  import Modal from './Modal.svelte';

  let { confirm }: { confirm: Confirm } = $props();
</script>

<Modal label={confirm.title} onclose={() => confirm.answer(false)}>
  <div class="content">
    <h2>{confirm.title}</h2>
    {#each confirm.body as line (line)}<p>{line}</p>{/each}
    <div class="row">
      <span class="grow"></span>
      <!-- svelte-ignore a11y_autofocus -->
      <button autofocus onclick={() => confirm.answer(false)}>{t('cancel')}</button>
      <button class="danger" onclick={() => confirm.answer(true)}>{confirm.action}</button>
      {#if confirm.safe}<button class="primary" onclick={() => confirm.answer('safe')}>{confirm.safe}</button>{/if}
    </div>
  </div>
</Modal>

<style>
  .content { padding: 18px; display: grid; gap: 10px; }
  h2 { font-size: 15px; overflow-wrap: anywhere; }
  .row { margin-top: 6px; }
</style>
