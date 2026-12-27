import { emptyInput } from '../sim/data';
import type { PlayerInput } from '../sim/types';

/**
 * Xbox standard Gamepad layout (primary) + temporary keyboard debug mapping.
 *
 * Gamepad mapping:
 *  Left Stick : 3D side-step movement
 *  A (0)      : Normal attack (3-hit chain)
 *  B (1)      : Skill 3 (Dash lunge)
 *  X (2)      : Skill 1 (Ranged energy bolt)
 *  Y (3)      : Skill 2 (Melee parry/counter stance)
 *  LB (4)     : Switch lock-on target
 *  LT (6)     : Dodge pullback / Wake-up (after 0.2s knockdown delay)
 *  RT (7)     : Skill 4 QTE (unlocked after evolution!)
 *  L3 (10)    : Press Left Stick -> Segmented Evolution QTE
 *  R3 (11)    : Press Right Stick -> Reset class path (keep full resonance!)
 *  D-Pad ↑(12): Toggle camera mode (Locked combat cam <-> Free orbit cam)
 *  D-Pad ↓(13): Reset / refresh match (training arena!)
 *  Right Stick: Rotate camera smoothly when in Free camera mode
 *
 * Keyboard mapping (ergonomic layout, auto-detected):
 *  WASD / ↑↓←→ : Move / side-step
 *  J           : A (Normal 3-hit)
 *  U / K       : X (技1 远程)
 *  I           : Y (技2 弹反，可长按)
 *  O / L       : B (技3 突进)
 *  Space/Shift : LT (闪避 / 起身)
 *  R           : RT (大招)
 *  Q           : L3 (变身进化 QTE)
 *  F / V       : R3 (回退重选职业，保留满充能!)
 *  Tab / E     : LB (切换锁定目标)
 *  G / Z       : D-Pad → (开关敌人锁定)
 *  C           : D-Pad ↑ (切换锁定/自由视角)
 *  Backspace   : D-Pad ↓ (刷新 / 重开)
 */
export class InputManager {
  public gamepadConnected = false;
  public gamepadName = '';
  public activeDevice: 'keyboard' | 'gamepad' = 'keyboard';
  public rightStickX = 0;
  public rightStickY = 0;
  public onResetRequested?: () => void;
  public onToggleCameraRequested?: () => void;
  public onToggleLockRequested?: () => void;
  public onSwitchTargetRequested?: (dir: -1 | 1) => void;

  private prevButtons: boolean[] = [];
  private rStickLatched: -1 | 0 | 1 = 0;
  private keyDown = new Set<string>();
  private keyPressedQueue = new Set<string>();
  private activeGamepadIndex: number | null = null;

  constructor() {
    window.addEventListener('gamepadconnected', (e) => {
      this.activeGamepadIndex = e.gamepad.index;
      this.gamepadConnected = true;
      this.gamepadName = e.gamepad.id;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.gamepadConnected = false;
        this.gamepadName = '';
      }
    });
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      this.activeDevice = 'keyboard';
      if (!this.keyDown.has(e.code)) {
        this.keyPressedQueue.add(e.code);
      }
      this.keyDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keyDown.delete(e.code);
    });
  }

  public rumble(strong = 0.45, weak = 0.25, duration = 90): void {
    const gp = this.getGamepad();
    const act = gp?.vibrationActuator as
      | { playEffect?: (type: string, opts: object) => Promise<void> }
      | undefined;
    if (act?.playEffect) {
      act.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        weakMagnitude: weak,
        strongMagnitude: strong,
      }).catch(() => {});
    }
  }

  private getGamepad(): Gamepad | null {
    const list = navigator.getGamepads?.() ?? [];
    if (this.activeGamepadIndex !== null && list[this.activeGamepadIndex]) {
      return list[this.activeGamepadIndex];
    }
    for (const gp of list) {
      if (gp && gp.connected) {
        this.activeGamepadIndex = gp.index;
        this.gamepadConnected = true;
        this.gamepadName = gp.id;
        return gp;
      }
    }
    this.gamepadConnected = false;
    this.gamepadName = '';
    return null;
  }

  private consumeKey(code: string): boolean {
    if (this.keyPressedQueue.has(code)) {
      this.keyPressedQueue.delete(code);
      return true;
    }
    return false;
  }

  public poll(): PlayerInput {
    const inp = emptyInput();

    // Keyboard fallback axes
    let kx = 0;
    let ky = 0;
    if (this.keyDown.has('KeyA') || this.keyDown.has('ArrowLeft')) kx -= 1;
    if (this.keyDown.has('KeyD') || this.keyDown.has('ArrowRight')) kx += 1;
    if (this.keyDown.has('KeyW') || this.keyDown.has('ArrowUp')) ky += 1;
    if (this.keyDown.has('KeyS') || this.keyDown.has('ArrowDown')) ky -= 1;

    inp.moveX = kx;
    inp.moveY = ky;
    inp.pressA = this.consumeKey('KeyJ');
    inp.pressX = this.consumeKey('KeyU') || this.consumeKey('KeyK');
    inp.pressY = this.consumeKey('KeyI');
    inp.holdY = this.keyDown.has('KeyI');
    inp.pressB = this.consumeKey('KeyO') || this.consumeKey('KeyL');
    inp.pressLT = this.consumeKey('Space') || this.consumeKey('ShiftLeft');
    inp.pressLB = this.consumeKey('Tab') || this.consumeKey('KeyE');
    inp.pressRT = this.consumeKey('KeyR');
    inp.pressL3 = this.consumeKey('KeyQ');
    inp.pressR3 = this.consumeKey('KeyF') || this.consumeKey('KeyV');
    if (this.consumeKey('Backspace')) {
      this.onResetRequested?.();
    }
    if (this.consumeKey('KeyC')) {
      this.onToggleCameraRequested?.();
    }
    if (this.consumeKey('KeyG') || this.consumeKey('KeyZ')) {
      this.onToggleLockRequested?.();
    }

    this.rightStickX = 0;
    this.rightStickY = 0;

    // Primary Xbox Gamepad poll
    const gp = this.getGamepad();
    if (gp) {
      const deadzone = 0.18;
      const lx = Math.abs(gp.axes[0] ?? 0) > deadzone ? gp.axes[0] : 0;
      const ly = Math.abs(gp.axes[1] ?? 0) > deadzone ? -(gp.axes[1] ?? 0) : 0;
      if (Math.hypot(lx, ly) > 0) {
        inp.moveX = lx;
        inp.moveY = ly;
        this.activeDevice = 'gamepad';
      }

      const pressed = (idx: number, threshold = 0.35): boolean => {
        const b = gp.buttons[idx];
        const isDown = Boolean(b && (b.pressed || b.value > threshold));
        const wasDown = Boolean(this.prevButtons[idx]);
        this.prevButtons[idx] = isDown;
        if (isDown && !wasDown) this.activeDevice = 'gamepad';
        return isDown && !wasDown;
      };

      if (pressed(0)) inp.pressA = true;
      if (pressed(1)) inp.pressB = true;
      if (pressed(2)) inp.pressX = true;
      if (pressed(3)) inp.pressY = true;
      const yBtn = gp.buttons[3];
      if (yBtn && (yBtn.pressed || yBtn.value > 0.35)) inp.holdY = true;
      if (pressed(4)) inp.pressLB = true;
      if (pressed(6, 0.35)) inp.pressLT = true;
      if (pressed(7, 0.35)) inp.pressRT = true;
      const rx = Math.abs(gp.axes[2] ?? 0) > deadzone ? gp.axes[2] : 0;
      const ry = Math.abs(gp.axes[3] ?? 0) > deadzone ? gp.axes[3] : 0;
      this.rightStickX = rx;
      this.rightStickY = ry;

      if (pressed(10)) inp.pressL3 = true;
      if (pressed(11)) inp.pressR3 = true;
      if (pressed(12)) this.onToggleCameraRequested?.();
      if (pressed(13)) this.onResetRequested?.();
      if (pressed(15)) this.onToggleLockRequested?.(); // D-Pad → : toggle enemy lock-on!
      // Right Stick Left/Right flick switches lock-on target (with hysteresis!)
      if (rx > 0.65 && this.rStickLatched !== 1) {
        this.rStickLatched = 1;
        this.onSwitchTargetRequested?.(1);
      } else if (rx < -0.65 && this.rStickLatched !== -1) {
        this.rStickLatched = -1;
        this.onSwitchTargetRequested?.(-1);
      } else if (Math.abs(rx) < 0.35) {
        this.rStickLatched = 0;
      }
    }

    this.keyPressedQueue.clear();
    return inp;
  }
}
