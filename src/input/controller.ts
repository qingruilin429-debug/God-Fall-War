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
export type KeyAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'attack'
  | 'ranged'
  | 'parry'
  | 'dash'
  | 'dodge'
  | 'ult'
  | 'evo'
  | 'rechoose'
  | 'clash'
  | 'switchTarget'
  | 'toggleLock'
  | 'toggleCam'
  | 'reset';

export type KeyBindings = Record<KeyAction, string>;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  attack: 'KeyJ',
  ranged: 'KeyU',
  parry: 'KeyI',
  dash: 'KeyO',
  dodge: 'Space',
  ult: 'KeyR',
  evo: 'KeyQ',
  rechoose: 'KeyF',
  clash: 'KeyE',
  switchTarget: 'Tab',
  toggleLock: 'KeyG',
  toggleCam: 'KeyC',
  reset: 'Backspace',
};

export function formatKeyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    Space: '空格',
    ShiftLeft: 'LShift',
    ShiftRight: 'RShift',
    ControlLeft: 'LCtrl',
    ControlRight: 'RCtrl',
    AltLeft: 'LAlt',
    AltRight: 'RAlt',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Backspace: '退格',
    Enter: '回车',
    Tab: 'Tab',
    Escape: 'Esc',
  };
  return map[code] ?? code;
}

export type GamepadAction =
  | 'attack'
  | 'ranged'
  | 'parry'
  | 'dash'
  | 'dodge'
  | 'ult'
  | 'switchTarget'
  | 'evo'
  | 'rechoose'
  | 'clash'
  | 'toggleCam'
  | 'reset'
  | 'toggleLock';

export type GamepadBindings = Record<GamepadAction, number>;

export const DEFAULT_GAMEPAD_BINDINGS: GamepadBindings = {
  attack: 0,      // A
  dash: 1,        // B
  ranged: 2,      // X
  parry: 3,       // Y
  switchTarget: 4,// LB
  dodge: 6,       // LT
  ult: 7,         // RT
  evo: 10,        // L3
  rechoose: 11,   // R3
  clash: 5,       // RB / R1 (Enter combo standoff QTE when enemy is hit!)
  toggleCam: 12,  // ↑
  reset: 13,      // ↓
  toggleLock: 15, // →
};

export type GamepadLayout = 'auto' | 'xbox' | 'ps';

export function detectGamepadStyle(gamepadName: string, pref: GamepadLayout = 'auto'): 'xbox' | 'ps' {
  if (pref === 'xbox' || pref === 'ps') return pref;
  const n = gamepadName.toLowerCase();
  if (
    n.includes('dualsense') ||
    n.includes('dualshock') ||
    n.includes('playstation') ||
    n.includes('sony') ||
    n.includes('054c')
  ) {
    return 'ps';
  }
  return 'xbox';
}

export function formatGamepadButton(idx: number, style: 'xbox' | 'ps' = 'xbox'): string {
  const map: Record<number, string> =
    style === 'ps'
      ? {
          0: '✕',
          1: '○',
          2: '□',
          3: '△',
          4: 'L1',
          5: 'R1',
          6: 'L2',
          7: 'R2',
          8: 'Create',
          9: 'Options',
          10: 'L3',
          11: 'R3',
          12: '方向↑',
          13: '方向↓',
          14: '方向←',
          15: '方向→',
        }
      : {
          0: 'A',
          1: 'B',
          2: 'X',
          3: 'Y',
          4: 'LB',
          5: 'RB',
          6: 'LT',
          7: 'RT',
          8: 'View',
          9: 'Menu',
          10: 'L3',
          11: 'R3',
          12: '方向↑',
          13: '方向↓',
          14: '方向←',
          15: '方向→',
        };
  return map[idx] ?? `键${idx}`;
}

export class InputManager {
  public gamepadConnected = false;
  public gamepadName = '';
  public activeDevice: 'keyboard' | 'gamepad' = 'keyboard';
  public isRebinding = false;
  public rightStickX = 0;
  public rightStickY = 0;
  public onResetRequested?: () => void;
  public onToggleCameraRequested?: () => void;
  public onToggleLockRequested?: () => void;
  public onSwitchTargetRequested?: (dir: -1 | 1) => void;

  private bindings: KeyBindings = this.loadBindings();
  private gpBindings: GamepadBindings = this.loadGamepadBindings();
  public gamepadLayoutPref: GamepadLayout = this.loadGamepadLayout();
  private prevButtons: boolean[] = [];
  private gpRebindPrev: boolean[] = [];
  private rStickLatched: -1 | 0 | 1 = 0;
  private keyDown = new Set<string>();
  private keyPressedQueue = new Set<string>();
  private activeGamepadIndex: number | null = null;

  private loadBindings(): KeyBindings {
    try {
      const raw = localStorage.getItem('myth_breaker_keybinds');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<KeyBindings>;
        return { ...DEFAULT_KEY_BINDINGS, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_KEY_BINDINGS };
  }

  public getBindings(): KeyBindings {
    return { ...this.bindings };
  }

  public setBinding(action: KeyAction, code: string): void {
    this.bindings[action] = code;
    try {
      localStorage.setItem('myth_breaker_keybinds', JSON.stringify(this.bindings));
    } catch {
      // ignore
    }
  }

  public resetBindings(): void {
    this.bindings = { ...DEFAULT_KEY_BINDINGS };
    try {
      localStorage.setItem('myth_breaker_keybinds', JSON.stringify(this.bindings));
    } catch {
      // ignore
    }
  }

  private loadGamepadBindings(): GamepadBindings {
    try {
      const raw = localStorage.getItem('myth_breaker_gpbinds');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GamepadBindings>;
        return { ...DEFAULT_GAMEPAD_BINDINGS, ...parsed };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_GAMEPAD_BINDINGS };
  }

  public getGamepadBindings(): GamepadBindings {
    return { ...this.gpBindings };
  }

  private loadGamepadLayout(): GamepadLayout {
    try {
      const v = localStorage.getItem('myth_breaker_gplayout');
      if (v === 'xbox' || v === 'ps' || v === 'auto') return v;
    } catch {
      // ignore
    }
    return 'auto';
  }

  public setGamepadLayout(pref: GamepadLayout): void {
    this.gamepadLayoutPref = pref;
    try {
      localStorage.setItem('myth_breaker_gplayout', pref);
    } catch {
      // ignore
    }
  }

  public getEffectiveGamepadStyle(): 'xbox' | 'ps' {
    return detectGamepadStyle(this.gamepadName, this.gamepadLayoutPref);
  }

  public setGamepadBinding(action: GamepadAction, btnIdx: number): void {
    this.gpBindings[action] = btnIdx;
    try {
      localStorage.setItem('myth_breaker_gpbinds', JSON.stringify(this.gpBindings));
    } catch {
      // ignore
    }
  }

  public resetGamepadBindings(): void {
    this.gpBindings = { ...DEFAULT_GAMEPAD_BINDINGS };
    try {
      localStorage.setItem('myth_breaker_gpbinds', JSON.stringify(this.gpBindings));
    } catch {
      // ignore
    }
  }

  public snapshotGamepadButtons(): void {
    const gp = this.getGamepad();
    this.gpRebindPrev = gp ? gp.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.4))) : [];
  }

  public pollNewlyPressedGamepadButton(): number | null {
    const gp = this.getGamepad();
    if (!gp) return null;
    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      const isDown = Boolean(b && (b.pressed || b.value > 0.45));
      const wasDown = Boolean(this.gpRebindPrev[i]);
      this.gpRebindPrev[i] = isDown;
      if (isDown && !wasDown) return i;
    }
    return null;
  }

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
      if (this.isRebinding) return;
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

    // Keyboard axes (customizable bindings!)
    const b = this.bindings;
    let kx = 0;
    let ky = 0;
    if (this.keyDown.has(b.left) || this.keyDown.has('ArrowLeft')) kx -= 1;
    if (this.keyDown.has(b.right) || this.keyDown.has('ArrowRight')) kx += 1;
    if (this.keyDown.has(b.up) || this.keyDown.has('ArrowUp')) ky += 1;
    if (this.keyDown.has(b.down) || this.keyDown.has('ArrowDown')) ky -= 1;

    inp.moveX = kx;
    inp.moveY = ky;
    inp.pressA = this.consumeKey(b.attack);
    inp.pressX = this.consumeKey(b.ranged) || (b.ranged === 'KeyU' && this.consumeKey('KeyK'));
    inp.pressY = this.consumeKey(b.parry);
    inp.holdY = this.keyDown.has(b.parry);
    inp.pressB = this.consumeKey(b.dash) || (b.dash === 'KeyO' && this.consumeKey('KeyL'));
    inp.pressLT = this.consumeKey(b.dodge) || (b.dodge === 'Space' && this.consumeKey('ShiftLeft'));
    inp.pressLB = this.consumeKey(b.switchTarget);
    inp.pressRB = this.consumeKey(b.clash);
    inp.pressRT = this.consumeKey(b.ult);
    inp.pressL3 = this.consumeKey(b.evo);
    inp.pressR3 = this.consumeKey(b.rechoose) || (b.rechoose === 'KeyF' && this.consumeKey('KeyV'));
    if (this.consumeKey(b.reset)) {
      this.onResetRequested?.();
    }
    if (this.consumeKey(b.toggleCam)) {
      this.onToggleCameraRequested?.();
    }
    if (this.consumeKey(b.toggleLock) || (b.toggleLock === 'KeyG' && this.consumeKey('KeyZ'))) {
      this.onToggleLockRequested?.();
    }

    this.rightStickX = 0;
    this.rightStickY = 0;

    // Primary Xbox Gamepad poll (uses customizable gpBindings!)
    const gp = this.getGamepad();
    if (gp && !this.isRebinding) {
      const gb = this.gpBindings;
      const deadzone = 0.18;
      const lx = Math.abs(gp.axes[0] ?? 0) > deadzone ? gp.axes[0] : 0;
      const ly = Math.abs(gp.axes[1] ?? 0) > deadzone ? -(gp.axes[1] ?? 0) : 0;
      if (Math.hypot(lx, ly) > 0) {
        inp.moveX = lx;
        inp.moveY = ly;
        this.activeDevice = 'gamepad';
      }

      const pressed = (idx: number, threshold = 0.35): boolean => {
        const btn = gp.buttons[idx];
        const isDown = Boolean(btn && (btn.pressed || btn.value > threshold));
        const wasDown = Boolean(this.prevButtons[idx]);
        this.prevButtons[idx] = isDown;
        if (isDown && !wasDown) this.activeDevice = 'gamepad';
        return isDown && !wasDown;
      };

      if (pressed(gb.attack)) inp.pressA = true;
      if (pressed(gb.dash)) inp.pressB = true;
      if (pressed(gb.ranged)) inp.pressX = true;
      if (pressed(gb.parry)) inp.pressY = true;
      const yBtn = gp.buttons[gb.parry];
      if (yBtn && (yBtn.pressed || yBtn.value > 0.35)) inp.holdY = true;
      if (pressed(gb.switchTarget)) inp.pressLB = true;
      if (pressed(gb.clash)) inp.pressRB = true;
      if (pressed(gb.dodge, 0.35)) inp.pressLT = true;
      if (pressed(gb.ult, 0.35)) inp.pressRT = true;
      const rx = Math.abs(gp.axes[2] ?? 0) > deadzone ? gp.axes[2] : 0;
      const ry = Math.abs(gp.axes[3] ?? 0) > deadzone ? gp.axes[3] : 0;
      this.rightStickX = rx;
      this.rightStickY = ry;

      if (pressed(gb.evo)) inp.pressL3 = true;
      if (pressed(gb.rechoose)) inp.pressR3 = true;
      if (pressed(gb.toggleCam)) this.onToggleCameraRequested?.();
      if (pressed(gb.reset)) this.onResetRequested?.();
      if (pressed(gb.toggleLock)) this.onToggleLockRequested?.();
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
