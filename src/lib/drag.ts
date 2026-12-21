/** Follows the pointer from a press until its release, reporting the distance moved. */
export function followPointer(event: PointerEvent, move: (dx: number, dy: number) => void) {
  const handle = event.currentTarget as HTMLElement;
  const { clientX, clientY } = event;
  handle.setPointerCapture(event.pointerId);
  const onMove = (e: PointerEvent) => move(e.clientX - clientX, e.clientY - clientY);
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', onMove), { once: true });
}
