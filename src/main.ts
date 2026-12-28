import './styles.css';
import { SfxEngine } from './audio/sfx';
import { InputManager } from './input/controller';
import { OnlineClient } from './net/onlineClient';
import { Scene3D } from './render/scene3d';
import { SimpleFightAI } from './sim/ai';
import { emptyInput, FIXED_DT } from './sim/data';
import { GameEngine } from './sim/engine';
import type { AiDifficulty, GameMode, PlayerInput } from './sim/types';
import { Hud } from './ui/hud';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const engine = new GameEngine('training');
const ai = new SimpleFightAI();
const input = new InputManager();
const scene3d = new Scene3D(canvas);
const sfx = new SfxEngine();
const online = new OnlineClient();
let remoteInputs = new Map<string, PlayerInput>();
let myOnlineSlotId: string | null = null;
let inOnlineMatch = false;
let isOnlineHost = false;

let localNickname = '觉醒者';
const resetMatch = (mode: GameMode = engine.mode) => {
  ai.reset();
  engine.reset(mode);
  const p1 = engine.getFighter('p1');
  if (p1 && !inOnlineMatch) p1.name = localNickname;
};
const handleResetRequest = () => {
  if (inOnlineMatch) {
    if (isOnlineHost) online.restartMatch();
    return;
  }
  resetMatch(engine.mode);
};
input.onResetRequested = handleResetRequest;
input.onToggleCameraRequested = () => {
  const p1 = engine.getFighter('p1');
  const next = scene3d.toggleCameraMode(p1);
  if (p1) {
    p1.lastActionLabel = next === 'free' ? '视角: 自由 (以人物为中心旋转 · 右摇杆/拖拽)' : '视角: 锁定';
    p1.lastActionTimer = 150;
  }
};
input.onToggleLockRequested = () => {
  engine.toggleLockOn();
};
input.onSwitchTargetRequested = (dir) => {
  if (engine.lockOnEnabled && scene3d.cameraMode === 'locked') {
    const p1 = engine.getFighter('p1');
    if (p1) engine.switchTarget(p1, dir);
  }
};

const CYCLE_FORMS = [
  'mortal',
  'prometheus_1',
  'zeus_1',
  'poseidon_1',
  'hecate_1',
  'prometheus_2',
  'zeus_2',
  'poseidon_2',
  'hecate_2',
] as const;

const hud = new Hud(hudRoot, {
  onSelectMode: (mode) => {
    if (inOnlineMatch) return;
    resetMatch(mode);
  },
  onReset: handleResetRequest,
  onToggleMute: (muted) => sfx.setMuted(muted),
  onToggleCamera: () => input.onToggleCameraRequested?.(),
  onStartLocal: (mode, diff, nickname) => {
    inOnlineMatch = false;
    isOnlineHost = false;
    localNickname = nickname || '觉醒者';
    online.disconnect();
    hud.setMatchControlState(false, false);
    ai.clearSlotOverrides();
    ai.setDifficulty(diff);
    hud.syncDifficultyBtn(diff);
    resetMatch(mode);
  },
  onOnlineEnterMain: (url, name) => {
    online.enterMain(url, name);
  },
  onOnlineSetMode: (mode) => {
    if (isOnlineHost) online.setMode(mode);
  },
  onOnlineSpectate: () => {
    online.leaveToSpectate();
  },
  onOnlineKickSlot: (slotId) => {
    if (isOnlineHost) online.kickSlot(slotId);
  },
  onOnlineClaimHost: () => {
    online.claimHost();
  },
  onOnlineTransferHost: (token) => {
    if (isOnlineHost) online.transferHost(token);
  },
  getKeyBindings: () => input.getBindings(),
  onSetKeyBinding: (action, code) => {
    input.setBinding(action, code);
  },
  onResetKeyBindings: () => {
    input.resetBindings();
  },
  onSetRebinding: (active) => {
    input.isRebinding = active;
  },
  getGamepadBindings: () => input.getGamepadBindings(),
  onSetGamepadBinding: (action, btnIdx) => {
    input.setGamepadBinding(action, btnIdx);
  },
  onResetGamepadBindings: () => {
    input.resetGamepadBindings();
  },
  snapshotGamepadButtons: () => input.snapshotGamepadButtons(),
  pollPressedGamepadButton: () => input.pollNewlyPressedGamepadButton(),
  getGamepadLayout: () => input.gamepadLayoutPref,
  getEffectiveGamepadStyle: () => input.getEffectiveGamepadStyle(),
  onSetGamepadLayout: (pref) => input.setGamepadLayout(pref),
  onOnlineStart: () => {
    online.startMatch();
  },
  onOnlineRestart: () => {
    if (isOnlineHost) online.restartMatch();
  },
  onOnlineReturnLobby: () => {
    if (isOnlineHost) online.returnToLobby();
  },
  onOnlineSetBot: (slotId, enabled, diff) => {
    online.setBot(slotId, enabled, diff);
  },
  onOnlineSwitchSlot: (slotId) => {
    online.switchToSlot(slotId);
  },
  onOnlineSetStartConfig: (startAdvanced, slotId, startForm) => {
    online.setStartConfig(startAdvanced, slotId, startForm);
  },
  onCycleDifficulty: () => {
    const order: AiDifficulty[] = ['rookie', 'normal', 'hard'];
    const next = order[(order.indexOf(ai.difficulty) + 1) % order.length];
    ai.setDifficulty(next);
    const p1 = engine.getFighter('p1');
    if (p1) {
      const labelMap: Record<AiDifficulty, string> = { rookie: '新手(练习)', normal: '中等(分身级)', hard: '困难(满强度)' };
      p1.lastActionLabel = `AI难度已切换: ${labelMap[next]}`;
      p1.lastActionTimer = 140;
    }
    return next;
  },
  onCycleForm: () => {
    const p1 = engine.getFighter('p1');
    if (!p1) return;
    const idx = CYCLE_FORMS.indexOf(p1.form);
    const next = CYCLE_FORMS[(idx + 1) % CYCLE_FORMS.length];
    p1.form = next;
    p1.evoTier = next === 'mortal' ? 0 : next.endsWith('_2') ? 2 : 1;
    // Remove Witch clones cleanly when switching away from Witch in form preview!
    if (!next.startsWith('hecate')) {
      engine.fighters = engine.fighters.filter((c) => !(c.isClone && c.ownerId === p1.id));
    }
    p1.resonance = 100;
    p1.evoCooldown = 0;
    p1.skill1Cooldown = 0;
    p1.skill2Cooldown = 0;
    p1.skill3Cooldown = 0;
    p1.skill4Cooldown = 0;
    p1.lastActionLabel = `已切换形态预览: ${next}`;
    p1.lastActionTimer = 150;
  },
  onGrantResonance: () => {
    const p1 = engine.getFighter('p1');
    if (p1 && p1.evoTier < 2) {
      p1.resonance = 100;
      p1.evoCooldown = 0;
      p1.canTriggerEvo = true;
      p1.lastActionLabel = '共鸣已满 · 按 L3(左摇杆按下/键F) 开启分段进化!';
      p1.lastActionTimer = 180;
    }
  },
});

let lastTime = performance.now();
let accumulator = 0;

online.onRoomUpdate = (state) => {
  isOnlineHost = Boolean(state && (state.hostId === online.clientId || (state.hostToken && state.hostToken === online.playerToken)));
  hud.setOnlineState(state, online.clientId, online.errorText, online.playerToken);
  hud.setMatchControlState(inOnlineMatch, isOnlineHost);
};
online.onReturnLobby = (room) => {
  inOnlineMatch = false;
  remoteInputs.clear();
  isOnlineHost = room.hostId === online.clientId || Boolean(room.hostToken && room.hostToken === online.playerToken);
  hud.setMatchControlState(false, isOnlineHost);
  hud.setOnlineState(room, online.clientId, '', online.playerToken);
  hud.openLobby();
};
online.onMatchStart = (payload) => {
  inOnlineMatch = true;
  remoteInputs.clear();
  isOnlineHost = Boolean(
    online.roomState &&
      (online.roomState.hostId === online.clientId ||
        (online.roomState.hostToken && online.roomState.hostToken === online.playerToken)),
  );
  ai.clearSlotOverrides();
  for (const s of payload.slots) {
    if (s.kind === 'bot' && s.diff) {
      ai.setSlotDifficulty(s.slotId, s.diff);
    }
  }
  const mine = payload.slots.find((s) => s.token === online.playerToken || s.clientId === online.clientId);
  myOnlineSlotId = mine ? mine.slotId : null; // null => Spectator watching live!
  hud.setMatchControlState(true, isOnlineHost);
  hud.closeLobby();
  resetMatch(payload.mode);
  for (const f of engine.fighters) {
    f.isPlayerControlled = myOnlineSlotId ? f.id === myOnlineSlotId : f.id === 'p1';
    const slot = payload.slots.find((s) => s.slotId === f.id);
    if (slot?.name && slot.kind !== 'empty') {
      f.name = slot.name;
    }
    if (payload.startAdvanced) {
      const sf = slot?.startForm ?? 'mortal';
      if (sf && sf !== 'mortal') {
        f.form = sf;
        f.evoTier = sf.endsWith('_2') ? 2 : 1;
        f.resonance = f.evoTier === 1 ? 100 : 0;
        f.canTriggerEvo = false;
        f.skill1Cooldown = 0;
        f.skill2Cooldown = 0;
        f.skill3Cooldown = 0;
        f.skill4Cooldown = 0;
      }
    }
  }
};
online.onRemoteInput = (slotId, _tick, inp) => {
  if (slotId !== myOnlineSlotId) {
    remoteInputs.set(slotId, inp);
  }
};

const showCrashBanner = (err: unknown) => {
  const msg = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack ?? ''}` : String(err);
  let el = document.getElementById('crash-banner');
  if (!el) {
    el = document.createElement('pre');
    el.id = 'crash-banner';
    el.style.cssText = 'position:fixed;inset:auto 12px 12px 12px;max-height:42vh;overflow:auto;z-index:9999;background:rgba(127,29,29,0.95);color:#fef2f2;padding:12px 16px;border:2px solid #fca5a5;border-radius:8px;font:12px/1.45 monospace;white-space:pre-wrap;pointer-events:auto;';
    document.body.appendChild(el);
  }
  el.textContent = `[GAME ERROR]\n${msg}`;
};
window.addEventListener('error', (e) => showCrashBanner(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => showCrashBanner(e.reason));

function frame(now: number): void {
  try {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += dt;

    while (accumulator >= FIXED_DT) {
      accumulator -= FIXED_DT;

      const inputs: Record<string, PlayerInput> = {};
      for (const f of engine.fighters) {
        if (inOnlineMatch && myOnlineSlotId && f.id === myOnlineSlotId) {
          const pInp = input.poll();
          pInp.camYaw = scene3d.getCameraForwardYaw();
          inputs[f.id] = pInp;
          online.sendInput(f.id, engine.tick, pInp);
        } else if (inOnlineMatch && remoteInputs.has(f.id)) {
          inputs[f.id] = remoteInputs.get(f.id)!;
        } else if (inOnlineMatch && f.id !== myOnlineSlotId) {
          inputs[f.id] = ai.compute(engine, f);
        } else if (f.isPlayerControlled && !inOnlineMatch) {
          const pInp = input.poll();
          pInp.camYaw = scene3d.getCameraForwardYaw();
          inputs[f.id] = pInp;
        } else if (engine.mode === 'training' && !f.isClone) {
          inputs[f.id] = emptyInput();
        } else {
          inputs[f.id] = ai.compute(engine, f);
        }
      }

      engine.updateModelHitboxes(scene3d.getModelHitboxes());
      engine.step(inputs);
      const events = engine.drainEvents();
      if (events.length > 0) {
        scene3d.spawnEvents(events);
        hud.pushEvents(events);
        for (const ev of events) {
          sfx.playEvent(ev.kind, ev.scale ?? 1);
          if (ev.kind === 'evo_complete' || ev.kind === 'bond_trigger') {
            input.rumble(0.85, 0.55, 220);
          } else if (ev.kind === 'hit' || ev.kind === 'launch') {
            if (ev.fighterId === 'p1' || ev.targetId === 'p1') {
              input.rumble(ev.kind === 'launch' ? 0.6 : 0.28, 0.2, 80);
            }
          } else if (ev.kind === 'perfect_dodge') {
            if (ev.fighterId === 'p1') input.rumble(0.35, 0.55, 110);
          } else if (ev.kind === 'cd_blocked') {
            if (ev.fighterId === 'p1') input.rumble(0.18, 0.35, 65);
          }
        }
      }
    }

    scene3d.rotateFreeCamera(input.rightStickX, input.rightStickY, dt);
    const cineActive = engine.cinematicTimer > 0 && engine.cinematicFighterId !== null;
    const cineProgress = cineActive ? 1 - engine.cinematicTimer / engine.cinematicMax : 0;
    scene3d.render(engine.fighters, engine.shake, dt, engine.projectiles, engine.hazards, engine.minions, {
      active: cineActive,
      progress: cineProgress,
      fighterId: engine.cinematicFighterId,
      colorHex: engine.cinematicColorHex,
      family: engine.cinematicFamily,
    }, engine.lockOnEnabled, engine.clash);
    const localPlayer = engine.fighters.find((f) => f.isPlayerControlled) ?? engine.fighters[0];
    const clashReady = Boolean(localPlayer && engine.canStartClash(localPlayer));
    hud.update(
      engine.mode,
      engine.fighters,
      engine.winnerTeam,
      input.gamepadConnected,
      input.gamepadName,
      (x, y, z) => scene3d.projectToScreen(x, y, z),
      () => resetMatch(engine.mode),
      engine.minions.filter((m) => m.ownerId === 'p1').length,
      {
        active: cineActive,
        title: engine.cinematicTitle,
        sub: engine.cinematicSub,
        desc: engine.cinematicDesc,
        colorHex: engine.cinematicColorHex,
        progress: cineProgress,
      },
      scene3d.cameraMode,
      engine.roundStartTimer,
      engine.startHoldFrames,
      input.activeDevice,
      engine.clash,
      (fid) => scene3d.getClashAnchors(fid),
      clashReady,
    );
  } catch (err) {
    showCrashBanner(err);
    console.error('[GAME LOOP ERROR]', err);
    return;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
