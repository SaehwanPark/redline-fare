export function connectedPad(): Gamepad | null {
  try {
    const pads = navigator.getGamepads?.();
    if (pads) for (let i = 0; i < pads.length; i++) if (pads[i]?.connected) return pads[i]!;
  } catch {
    // Embeds can block gamepads independently of keyboard and mouse access.
  }
  return null;
}

function padState(pad: Gamepad) {
  let buttons = 0;
  for (let i = 0; i < 16; i++) if (pad.buttons[i]?.pressed) buttons |= 1 << i;
  const x = pad.axes[0] ?? 0,
    y = pad.axes[1] ?? 0;
  if (Math.abs(y) > 0.62 && Math.abs(y) > Math.abs(x)) buttons |= 1 << (y < 0 ? 12 : 13);
  else if (Math.abs(x) > 0.62) buttons |= 1 << (x < 0 ? 14 : 15);
  return buttons;
}

export function watchPad(action: (pressed: number) => void) {
  // A button held across a screen change belongs to the previous menu.
  const initial = connectedPad();
  let last = initial ? padState(initial) : 0,
    request = 0,
    live = true;
  function poll() {
    request = 0;
    if (!live) return;
    const pad = connectedPad();
    if (!pad) {
      last = 0;
      return;
    }
    const buttons = padState(pad);
    const pressed = buttons & ~last;
    last = buttons;
    if (pressed && document.visibilityState === 'visible' && document.hasFocus()) action(pressed);
    if (live) request = requestAnimationFrame(poll);
  }
  function connect() {
    if (!request) request = requestAnimationFrame(poll);
  }
  window.addEventListener('gamepadconnected', connect);
  if (initial) connect();
  return () => {
    live = false;
    window.removeEventListener('gamepadconnected', connect);
    cancelAnimationFrame(request);
  };
}

type Field = HTMLButtonElement | HTMLSelectElement | HTMLInputElement;
const group = (el: Field) =>
  el.closest(
    '.title-links,.language-picker,.ct-music,.ct-choice,.ct-disciplines,.ct-roster,.ct-routes,.ct-driver-options',
  ) ?? el;

// Group radio-style buttons into one row. A stick edge makes a single change
// so a held direction never races through a vehicle or upgrade selection.
export function moveInMenu(root: Element, pressed: number, back: () => void, primary: () => void) {
  if (pressed & 2) {
    back();
    return;
  }
  const fields = Array.from(
    root.querySelectorAll<Field>('button:enabled,select:enabled,input:enabled:not([hidden])'),
  );
  const active = fields.find((f) => f === document.activeElement);
  if (pressed & 1) {
    if (!active) primary();
    else if (active instanceof HTMLSelectElement) shift(active, 1);
    else active.click();
    return;
  }
  if (!(pressed & 0xf000)) return;
  const rows: Field[][] = [];
  for (const field of fields) {
    const prev = rows.at(-1);
    if (prev && group(prev[0]!) === group(field)) prev.push(field);
    else rows.push([field]);
  }
  if (!rows.length) return;
  let row = active ? rows.findIndex((r) => r.includes(active)) : -1;
  const dx = pressed & 0x4000 ? -1 : pressed & 0x8000 ? 1 : 0;
  const dy = pressed & 0x1000 ? -1 : pressed & 0x2000 ? 1 : 0;
  let target: Field | undefined;
  if (active && dx) {
    if (active instanceof HTMLInputElement && active.type === 'range') {
      if (dx > 0) active.stepUp();
      else active.stepDown();
      active.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (active instanceof HTMLSelectElement) {
      shift(active, dx);
      return;
    }
    const current = rows[row]!;
    target = current[(current.indexOf(active) + dx + current.length) % current.length];
    if (target?.hasAttribute('aria-pressed')) target.click();
  } else {
    if (row < 0)
      row =
        dy < 0
          ? rows.length - 1
          : Math.max(
              0,
              rows.findIndex((r) => r[0]?.closest('.ct-routes')),
            );
    else row = (row + dy + rows.length) % rows.length;
    const current = rows[row]!;
    target = current.find((f) => f.getAttribute('aria-pressed') === 'true') ?? current[0];
  }
  if (target) {
    target.focus();
    target.setAttribute('data-pad', '');
  }
}
function shift(select: HTMLSelectElement, direction: number) {
  const n = select.options.length;
  select.selectedIndex = (select.selectedIndex + n + direction) % n;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}
