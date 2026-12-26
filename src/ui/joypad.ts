export type Stick = { x: number; y: number; radius: number };

// Each pad captures one pointer independently. Coordinates are CSS pixels, positive down/right.
export function bindJoyPad(
  pad: HTMLElement,
  thumb: HTMLElement,
  onMove: (stick: Stick) => void,
  onGrab: () => void,
  signal: AbortSignal,
) {
  let pointerId: number | null = null;
  let centreX = 0,
    centreY = 0,
    radius = 0;

  function draw(x: number, y: number) {
    thumb.style.transform = `translate(${x}px,${y}px)`;
    onMove({ x, y, radius });
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointerId) return;
    const { x, y } = clampStick(event.clientX - centreX, event.clientY - centreY, radius);
    draw(x, y);
  }
  function reset() {
    const active = pointerId;
    if (active === null) return;
    pointerId = null;
    pad.classList.remove('held');
    draw(0, 0);
    if (pad.hasPointerCapture(active)) pad.releasePointerCapture(active);
  }
  pad.addEventListener(
    'pointerdown',
    (event) => {
      event.preventDefault();
      if (event.button !== 0 || pointerId !== null) return;
      const rect = pad.getBoundingClientRect();
      centreX = rect.left + rect.width / 2;
      centreY = rect.top + rect.height / 2;
      radius = Math.max(0, (rect.width - thumb.offsetWidth) / 2 - 5);
      pad.setPointerCapture(event.pointerId);
      pointerId = event.pointerId;
      pad.classList.add('held');
      onGrab();
      move(event);
    },
    { signal },
  );
  pad.addEventListener('pointermove', move, { signal });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(
      name,
      (event) => {
        if (event.pointerId === pointerId) reset();
      },
      { signal },
    );
  }
  pad.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  signal.addEventListener('abort', reset, { once: true });
  return { reset };
}

export function clampStick(dx: number, dy: number, radius: number) {
  if (radius <= 0) return { x: 0, y: 0 };
  const scale = radius / Math.max(radius, Math.hypot(dx, dy));
  return { x: dx * scale, y: dy * scale };
}
