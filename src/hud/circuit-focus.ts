// A dynamically mounted dialog may miss the browser's initial autofocus pass.
// A stable ref runs once on entry and preserves subsequent keyboard/pad choices.
export function focusPrimary(button: HTMLButtonElement | null) {
  button?.focus({ preventScroll: true });
}
