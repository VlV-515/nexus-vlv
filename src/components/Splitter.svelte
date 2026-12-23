<script lang="ts">
  import { followPointer } from '../lib/drag';
  import { clamp } from '../lib/workspace';

  /** Edge that resizes a panel by dragging, with the arrow keys, or back to `normal`, or what `onreset` does, with a double click. */
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    normal: number;
    /** The panel is to the left of the edge, or below it. */
    side: 'left' | 'below';
    onreset?: () => void;
  }
  let { label, value = $bindable(), min, max, normal, side, onreset }: Props = $props();
  const set = (next: number) => (value = Math.round(clamp(next, min, max)));

  /** What is on screen can be smaller than the saved size in a small window. */
  function size(event: Event) {
    const panel = (event.currentTarget as HTMLElement).parentElement!;
    return side === 'left' ? panel.offsetWidth : panel.offsetHeight;
  }
  function drag(event: PointerEvent) {
    const start = size(event);
    followPointer(event, (dx, dy) => set(start + (side === 'left' ? dx : -dy)));
  }
  function keys(event: KeyboardEvent) {
    const steps: Record<string, number> = side === 'left' ? { ArrowLeft: -16, ArrowRight: 16 } : { ArrowDown: -16, ArrowUp: 16 };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    set(size(event) + step);
  }
</script>

<!-- A focusable separator is the ARIA pattern for a resizable edge. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class={side}
  role="separator"
  tabindex="0"
  title={label}
  aria-label={label}
  aria-orientation={side === 'left' ? 'vertical' : 'horizontal'}
  aria-valuenow={value}
  aria-valuemin={min}
  aria-valuemax={max}
  onpointerdown={drag}
  ondblclick={() => (onreset ? onreset() : set(normal))}
  onkeydown={keys}
></div>

<style>
  div { position: absolute; z-index: 5; touch-action: none; }
  .left { top: 0; bottom: 0; right: -4px; width: 8px; cursor: col-resize; }
  .below { left: 0; right: 0; top: -4px; height: 8px; cursor: row-resize; }
  div::after { content: ''; position: absolute; background: var(--accent); opacity: 0; }
  .left::after { inset: 0 3px; }
  .below::after { inset: 3px 0; }
  div:hover::after, div:active::after, div:focus-visible::after { opacity: 1; }
  div:focus-visible { outline: none; }
</style>
