<script lang="ts">
  import { CircleCheck, TriangleAlert, X } from '@lucide/svelte';
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n.svelte';
</script>

<div class="stack" role="status" aria-live="polite">
  {#each app.toasts.slice(-4) as toast (toast.id)}
    <div class={['toast', { error: toast.kind === 'error' }]}>
      <span class="sign">{#if toast.kind === 'error'}<TriangleAlert size={16} />{:else}<CircleCheck size={16} />{/if}</span>
      <div class="grow">
        <p>{toast.text}</p>
        {#if toast.detail}<pre class="selectable">{toast.detail}</pre>{/if}
      </div>
      <button class="icon" aria-label={t('close')} onclick={() => app.dismiss(toast.id)}><X size={14} /></button>
    </div>
  {/each}
</div>

<style>
  .stack { position: fixed; right: 14px; bottom: 14px; z-index: 50; display: grid; gap: 8px; width: min(420px, 90vw); }
  .toast { display: flex; gap: 9px; padding: 9px 8px 9px 12px; background: var(--raised); border: 1px solid var(--line); border-radius: 9px; box-shadow: var(--shadow); }
  .sign { color: var(--added); padding-top: 1px; }
  .error { border-color: var(--danger); }
  .error .sign { color: var(--danger); }
  p { font-weight: 550; padding-top: 1px; }
  pre { margin: 5px 0 0; max-height: 140px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.45 'Fira Code', ui-monospace, Menlo, monospace; color: var(--muted); }
</style>
