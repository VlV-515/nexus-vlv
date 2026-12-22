<script lang="ts" module>
  export type Edges = Record<'left' | 'right' | 'top' | 'bottom', boolean>;
</script>

<script lang="ts">
  import { t } from '../lib/i18n.svelte';

  /** Edges and corners that resize a card. `x` and `y` say which edge moves: -1 left or top, 1 right or bottom. */
  interface Props {
    edges: Edges;
    ondrag: (event: PointerEvent, x: number, y: number) => void;
    onreset: () => void;
  }
  let { edges, ondrag, onreset }: Props = $props();

  const handles = $derived(
    [-1, 0, 1].flatMap((y) =>
      [-1, 0, 1].map((x) => {
        const across = x === -1 ? edges.left : x === 1 && edges.right;
        const along = y === -1 ? edges.top : y === 1 && edges.bottom;
        const cursor = across && along ? (x === y ? 'nwse' : 'nesw') : across ? 'ew' : 'ns';
        return { x, y, cursor, shown: across || along, corner: !!x && !!y };
      }),
    ),
  );
</script>

{#each handles as { x, y, cursor, shown, corner } (`${x} ${y}`)}
  {#if shown}
    <!-- The card menu has the same actions for the keyboard. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <span class={[corner ? 'corner' : 'edge', { left: x < 0, right: x > 0, top: y < 0, bottom: y > 0 }]} style:cursor="{cursor}-resize" title={t('resizePanel')} onpointerdown={(e) => { if (!e.button) ondrag(e, x, y); }} ondblclick={onreset}></span>
  {/if}
{/each}

<style>
  /* They sit in the gap between cards, so they do not cover scroll bars. */
  span { position: absolute; z-index: 3; touch-action: none; --out: -7px; }
  .edge { inset: 8px; }
  .edge.left { left: var(--out); right: auto; width: 8px; }
  .edge.right { right: var(--out); left: auto; width: 8px; }
  .edge.top { top: var(--out); bottom: auto; height: 8px; }
  .edge.bottom { bottom: var(--out); top: auto; height: 8px; }
  .corner { width: 15px; height: 15px; z-index: 4; }
  .corner.left { left: var(--out); }
  .corner.right { right: var(--out); }
  .corner.top { top: var(--out); }
  .corner.bottom { bottom: var(--out); }
  span::after { content: ''; position: absolute; opacity: 0; }
  .edge::after { background: var(--accent); border-radius: 1px; }
  .edge.left::after, .edge.right::after { inset: 0 3px; }
  .edge.top::after, .edge.bottom::after { inset: 3px 0; }
  .corner::after { inset: 4px; border: 0 solid var(--muted); }
  .corner.left::after { border-left-width: 2px; }
  .corner.right::after { border-right-width: 2px; }
  .corner.top::after { border-top-width: 2px; }
  .corner.bottom::after { border-bottom-width: 2px; }
  .corner.left.top::after { border-top-left-radius: 7px; }
  .corner.right.top::after { border-top-right-radius: 7px; }
  .corner.left.bottom::after { border-bottom-left-radius: 7px; }
  .corner.right.bottom::after { border-bottom-right-radius: 7px; }
  :global(.size:hover) > .corner::after { opacity: 0.7; }
  span:hover::after, span:active::after { opacity: 1; border-color: var(--accent); }
</style>
