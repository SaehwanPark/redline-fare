import type { ViewCommand } from '../shared/drive-view';
import { connectedPad } from './gamepad-menu';
import { MouseSteering } from './mouse-steering';
import { keyThrottle } from './key-throttle';
import { clamp, clamp01, expDamp } from '../shared/math';
import type { AssistConfig } from '../shared/presets';
import type { InputScheme, RawInputFrame, VehicleSnapshot } from '../shared/types';

export interface InputAdapterCallbacks {
  onReset?: () => void;
  onPauseToggle?: () => void;
  onPointerLockLost?: () => void;
  onDrivingModeKey?: (modeIndex: 0 | 1 | 2) => void;
  onCycleInputScheme?: () => void;
  onToggleTuningPanel?: () => void;
  onToggleAudioMute?: () => void;
  onAcceptOrRequestCall?: () => void;
  onToggleNav3d?: () => void;
  onToggleGarage?: () => void;
  onRear?: (held: boolean) => void;
  onView?: (command: ViewCommand) => void;
  onCycleTimeOfDay?: () => void;
  onUserGesture?: () => void;
  onMenuKey?: (key: KeyboardEvent) => boolean;
}

/**
 * Browser input adapter unifying keyboard, ETS2-style nonlinear mouse steering,
 * mouse freelook (auto-return), Pointer Lock recovery, and Gamepad API.
 * Reads directly into a caller-supplied RawInputFrame to avoid per-tick allocations.
 */
export class InputAdapter {
  private element: HTMLElement;
  private readonly callbacks: InputAdapterCallbacks;
  private readonly keysDown = new Set<string>();

  private scheme: InputScheme = 'keyboard';
  private readonly mouse = new MouseSteering();
  private useMouseAxis = false;
  private digitalSteer = true;
  private keyboardResponse = 100;
  private mouseResponse = 1;
  private lookResponse = 1;
  private freelookYaw = 0;
  private freelookPitch = 0;
  private draggingCanvas = false;
  private pendingShift: -1 | 0 | 1 = 0;
  private pointerLocked = false;
  private pedal = 0;
  private trigger = 0;
  private lastGamepadConnected = false;
  private inCircuit = false;
  private bumper = true;
  private rear = false;
  private ignoreHeldPad = false;

  constructor(element: HTMLElement, callbacks: InputAdapterCallbacks = {}) {
    this.element = element;
    this.callbacks = callbacks;
    this.attach();
  }

  setElement(element: HTMLElement): void {
    this.draggingCanvas = false;
    this.element = element;
  }

  get mousePosition(): number {
    return this.mouse.position;
  }

  getScheme(): InputScheme {
    return this.scheme;
  }

  setScheme(scheme: InputScheme): void {
    this.scheme = scheme;
    this.mouse.reset();
    this.useMouseAxis = false;
    this.digitalSteer = scheme !== 'mouse_steer';
    this.freelookYaw = 0;
    this.freelookPitch = 0;
    this.draggingCanvas = false;
    if (scheme !== 'mouse_steer' && document.pointerLockElement === this.element) {
      document.exitPointerLock();
    }
  }

  setSteeringAssist(assist: Readonly<AssistConfig>): void {
    this.mouse.assist = assist;
  }

  setControlResponse(keyboard: number, mouse: number, freelook: number): void {
    this.keyboardResponse = keyboard;
    this.mouseResponse = mouse / 100;
    this.lookResponse = freelook / 100;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLockIfNeeded(): void {
    if (this.scheme !== 'mouse_steer') return;
    if (document.pointerLockElement === this.element) return;
    try {
      const result = this.element.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Browsers may reject pointer lock outside user gesture or in restricted iframes.
        });
      }
    } catch {
      // Ignore safely in headless/restricted contexts.
    }
  }

  /** Release the cursor for a modal without treating it as a lost lock. */
  suspend(): void {
    this.clearKeys();
    this.bumper = true;
    if (this.inCircuit) this.resetForCircuit();
    if (document.pointerLockElement === this.element) {
      this.pointerLocked = false;
      document.exitPointerLock();
    }
  }

  private lookBack(held: boolean) {
    if (held === this.rear) return;
    this.rear = held;
    this.callbacks.onRear?.(held);
  }
  clearKeys(): void {
    this.lookBack(false);
    this.keysDown.clear();
    this.pedal = this.trigger = 0;
    this.mouse.reset();
    this.useMouseAxis = false;
    this.digitalSteer = this.scheme !== 'mouse_steer';
    this.pendingShift = 0;
    this.draggingCanvas = false;
  }

  /** Zero-allocation read of current inputs into `out`. */
  readInto(out: RawInputFrame, dt: number): void {
    this.trigger = 0;
    let brake = this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0;
    const steerLeft = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const steerRight = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0;
    let handbrake = this.keysDown.has('Space') ? 1 : 0;

    let steer = steerLeft - steerRight;
    let isDigitalSteer = true;

    // Optional Gamepad API polling (Xbox / PlayStation standard mapping)
    const pad = this.readActiveGamepad();
    this.lookBack(this.keysDown.has('KeyZ') || !!pad?.buttons[10]?.pressed);
    const bumper = !!pad?.buttons[4]?.pressed;
    if (bumper && !this.bumper) this.callbacks.onView?.('cycle');
    this.bumper = bumper;
    if (this.ignoreHeldPad && (!pad || !hasDrivingInput(pad))) this.ignoreHeldPad = false;
    if (pad !== null && !this.ignoreHeldPad) {
      const padSteer = applyDeadzone(-(pad.axes[0] ?? 0), 0.12);
      const padThrottle = pad.buttons[7]?.value ?? 0;
      const padBrake = pad.buttons[6]?.value ?? 0;
      const padHandbrake = pad.buttons[0]?.pressed || pad.buttons[1]?.pressed ? 1 : 0;
      if (Math.abs(padSteer) > 0 || padThrottle > 0.05 || padBrake > 0.05 || padHandbrake > 0) {
        if (Math.abs(padSteer) > 0) {
          steer = padSteer;
          isDigitalSteer = false;
        }
        this.trigger = clamp01(padThrottle);
        brake = Math.max(brake, clamp01(padBrake));
        handbrake = Math.max(handbrake, padHandbrake);
        this.lastGamepadConnected = true;
      }
    }

    // Keep showing mouse movement during a key or wheel correction. Once
    // released, only a fresh horizontal movement can steer the car again.
    if (steer !== 0) this.useMouseAxis = false;
    else if (!this.useMouseAxis && this.mouse.position !== 0) this.mouse.reset();
    if (this.useMouseAxis) {
      steer = this.mouse.steer;
      isDigitalSteer = false;
    }

    // Smoothly return freelook to center when mouse button isn't actively held
    if (!this.draggingCanvas) {
      this.freelookYaw = expDamp(this.freelookYaw, 0, 7.5, dt);
      this.freelookPitch = expDamp(this.freelookPitch, 0, 7.5, dt);
    }

    out.throttle = this.trigger;
    out.brake = brake;
    out.steer = clamp(steer, -1, 1);
    out.handbrake = handbrake;
    out.mouseSteerNorm = this.mouse.position;
    out.freelookYaw = this.freelookYaw;
    out.freelookPitch = this.freelookPitch;
    // Keep the return curve of the device that made the turn. A neutral
    // wheel or a released key must not switch to the menu's default curve.
    if (steer !== 0) this.digitalSteer = isDigitalSteer;
    out.isDigitalSteer = this.digitalSteer;
    out.keyboardResponse = this.keyboardResponse;
    out.gearShiftRequest = this.pendingShift;
    this.pendingShift = 0;
  }

  // The browser samples gamepads once per frame, but a frame may advance zero or many ticks.
  advanceTick(out: RawInputFrame, vehicle: Readonly<VehicleSnapshot>): void {
    if (this.scheme === 'mouse_steer') {
      this.mouse.advance();
      out.mouseSteerNorm = this.mouse.position;
      if (this.useMouseAxis) out.steer = this.mouse.steer;
    }
    const held = this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp');
    this.pedal = held && out.brake === 0 ? keyThrottle(this.pedal, vehicle, out.steer) : 0;
    out.throttle = Math.max(this.trigger, this.pedal);
  }

  hasGamepadActive(): boolean {
    return this.lastGamepadConnected;
  }

  dispose(): void {
    this.lookBack(false);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  readActiveGamepad(): Gamepad | null {
    return connectedPad();
  }

  // A controller may still be held when a player confirms a menu item
  // or recovers. Require neutral once before applying another input.
  resetForCircuit(): void {
    this.inCircuit = true;
    this.freelookYaw = this.freelookPitch = 0;
    const pad = connectedPad();
    this.ignoreHeldPad = pad !== null && hasDrivingInput(pad);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // Browser shortcuts such as Find must never accept a ride or change the scene.
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    // Do not steal typing keys from HUD inputs or tuning sliders
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.isContentEditable ||
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA')
    ) {
      return;
    }

    if (this.callbacks.onMenuKey?.(event)) return;
    this.callbacks.onUserGesture?.();
    if (
      event.code === 'ArrowUp' ||
      event.code === 'ArrowDown' ||
      event.code === 'ArrowLeft' ||
      event.code === 'ArrowRight' ||
      event.code === 'Space'
    ) {
      event.preventDefault();
    }

    if (event.repeat && !this.keysDown.has(event.code)) return;
    if (event.code === 'KeyS' || event.code === 'ArrowDown') this.pedal = 0;
    this.keysDown.add(event.code);
    if (event.repeat) return;

    if (import.meta.env.DEV && event.code === 'KeyT') this.callbacks.onToggleTuningPanel?.();
    switch (event.code) {
      case 'KeyR':
        this.callbacks.onReset?.();
        break;
      case 'KeyP':
      case 'Escape':
        this.callbacks.onPauseToggle?.();
        break;
      case 'Digit1':
        this.callbacks.onDrivingModeKey?.(0);
        break;
      case 'Digit2':
        this.callbacks.onDrivingModeKey?.(1);
        break;
      case 'Digit3':
        this.callbacks.onDrivingModeKey?.(2);
        break;
      case 'KeyE':
        this.pendingShift = 1;
        break;
      case 'KeyQ':
        this.pendingShift = -1;
        break;
      case 'KeyC':
        this.callbacks.onCycleInputScheme?.();
        break;

      case 'KeyM':
        this.callbacks.onToggleAudioMute?.();
        break;
      case 'KeyF':
        this.callbacks.onAcceptOrRequestCall?.();
        break;
      case 'KeyN':
        this.callbacks.onToggleNav3d?.();
        break;
      case 'KeyG':
        this.callbacks.onToggleGarage?.();
        break;
      case 'KeyI':
        this.callbacks.onView?.('meter');
        break;
      case 'KeyV':
        this.callbacks.onView?.('cycle');
        break;
      case 'BracketLeft':
        this.callbacks.onView?.('narrower');
        break;
      case 'BracketRight':
        this.callbacks.onView?.('wider');
        break;
      case 'Backslash':
        this.callbacks.onView?.('reset');
        break;
      case 'KeyL':
        this.callbacks.onCycleTimeOfDay?.();
        break;
      default:
        break;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
    if (!this.keysDown.has('KeyW') && !this.keysDown.has('ArrowUp')) this.pedal = 0;
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    this.callbacks.onUserGesture?.();
    // Keep the drag origin even if the mouse crosses the HUD or lock is denied.
    const steer = this.scheme === 'mouse_steer' && event.button === 0;
    const look = this.scheme === 'mouse_freelook' && (event.button === 0 || event.button === 2);
    this.draggingCanvas = event.target === this.element && (steer || look);
    if (this.draggingCanvas && steer) this.requestPointerLockIfNeeded();
  };

  private readonly handleContextMenu = (event: MouseEvent): void => {
    if (this.scheme === 'mouse_freelook' && event.target === this.element && event.button === 2)
      event.preventDefault();
  };

  private readonly handleMouseUp = (): void => {
    this.draggingCanvas = false;
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!event.buttons) this.draggingCanvas = false;
    if (this.scheme === 'mouse_steer' && (this.pointerLocked || this.draggingCanvas)) {
      if (event.movementX) this.useMouseAxis = true;
      this.mouse.move(event.movementX, this.mouseResponse);
      return;
    }
    if (this.scheme === 'mouse_freelook' && this.draggingCanvas) {
      this.freelookYaw = clamp(
        this.freelookYaw - event.movementX * 0.0045 * this.lookResponse,
        -1.65,
        1.65,
      );
      this.freelookPitch = clamp(
        this.freelookPitch - event.movementY * 0.003 * this.lookResponse,
        -0.35,
        0.55,
      );
    }
  };

  private readonly handlePointerLockChange = (): void => {
    const lockedNow = document.pointerLockElement === this.element;
    const wasLocked = this.pointerLocked;
    this.pointerLocked = lockedNow;
    if (wasLocked && !lockedNow && this.scheme === 'mouse_steer') {
      this.clearKeys();
      this.callbacks.onPointerLockLost?.();
    }
  };

  private readonly handleWindowBlur = (): void => {
    this.clearKeys();
  };
}

function applyDeadzone(value: number, deadzone: number): number {
  const abs = Math.abs(value);
  if (abs <= deadzone) return 0;
  return Math.sign(value) * ((abs - deadzone) / (1 - deadzone));
}

function hasDrivingInput(pad: Gamepad) {
  return (
    Math.abs(pad.axes[0] ?? 0) > 0.12 ||
    (pad.buttons[6]?.value ?? 0) > 0.05 ||
    (pad.buttons[7]?.value ?? 0) > 0.05 ||
    !!pad.buttons[0]?.pressed ||
    !!pad.buttons[1]?.pressed
  );
}
