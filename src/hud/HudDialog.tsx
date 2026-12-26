import { moveInMenu, watchPad } from '../input/gamepad-menu';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

interface HudDialogProps {
  readonly titleId: string;
  readonly children: ComponentChildren;
  onDismiss(): void;
  initialFocus?: string;
  onPad?(dialog: HTMLDialogElement, pressed: number): void;
}

export function HudDialog({ titleId, children, onDismiss, initialFocus, onPad }: HudDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const navigation = useRef(onPad);
  navigation.current = onPad;
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Native modal focus makes the scene switcher and driving controls inert.
    dialog.showModal();
    // A scrollable garage is itself focusable in some browsers.
    dialog
      .querySelector<HTMLElement>(initialFocus ?? 'button')
      ?.focus({ preventScroll: !initialFocus });
    const unwatch = watchPad((pressed) =>
      navigation.current
        ? navigation.current(dialog, pressed)
        : moveInMenu(
            dialog,
            pressed,
            () => dismiss.current(),
            () => dialog.querySelector('button')?.focus(),
          ),
    );
    return () => {
      unwatch();
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      class="hud-modal-backdrop hud-interactive"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        // Leave Tab, Space, Escape and scrolling to the browser inside the modal.
        if (!['KeyP', 'KeyG', 'KeyM', 'KeyR'].includes(event.code)) event.stopPropagation();
      }}
    >
      {children}
    </dialog>
  );
}
