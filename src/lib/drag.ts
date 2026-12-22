/** Follows the pointer from a press until its release, reporting the distance moved. */
export function followPointer(event: PointerEvent, move: (dx: number, dy: number) => void, end?: () => void) {
  const handle = event.currentTarget as HTMLElement;
  const { clientX, clientY } = event;
  handle.setPointerCapture(event.pointerId);
  const onMove = (e: PointerEvent) => move(e.clientX - clientX, e.clientY - clientY);
  handle.addEventListener('pointermove', onMove);
  const stop = () => {
    handle.removeEventListener('pointermove', onMove);
    end?.();
  };
  handle.addEventListener('lostpointercapture', stop, { once: true });
}
