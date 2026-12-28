import {
  ARENA_RADIUS,
  BASE_MAX_HP,
  BASE_MOVE_SPEED,
  BOND_QTE_TIMER_FRAMES,
  CLASH_COOLDOWN_FRAMES,
  CLASH_DUEL_FRAMES,
  CLASH_EXEC_FRAMES,
  CLASH_INTRO_FRAMES,
  CLASH_RANGE,
  CLASH_ROUTE_BY_BUTTON,
  CLASH_ROUTES,
  COMBO_ROUTES,
  COUNTER_WINDOW_FRAMES,
  DASH_COOLDOWN_FRAMES,
  DODGE_COOLDOWN_FRAMES,
  emptyInput,
  EVO_QTE_TIMER_FRAMES,
  EVO_SEGMENTS_REQUIRED,
  FIXED_DT,
  FORMS,
  HITSTUN_ESCAPE_COOLDOWN_FRAMES,
  HITSTUN_ESCAPE_DELAY_FRAMES,
  HITSTUN_ESCAPE_SEGMENTS,
  HITSTUN_ESCAPE_WINDOW_FRAMES,
  KNOCKDOWN_AUTO_WAKEUP_FRAMES,
  KNOCKDOWN_WAKEUP_DELAY_FRAMES,
  PARRY_STANCE_FRAMES,
  resolveSkillDef,
  ROUTE_TARGET_FAMILY,
  SKILL4_QTE_PATTERNS,
  SKILL4_QTE_TIMER_FRAMES,
  SKILL_COOLDOWN_FRAMES,
  SKILLS,
  THUNDER_HAZARD_LIFE_FRAMES,
  THUNDER_PARALYZE_IMMUNE_FRAMES,
  THUNDER_PARALYZE_STUN_FRAMES,
  ULT_COOLDOWN_FRAMES,
  WATER_STEP_COOLDOWN_FRAMES,
  WATER_STEP_QTE_FRAMES,
  WITCH_CLONE_COOLDOWN_FRAMES,
  WITCH_CLONE_HP,
} from './data';
import type {
  ClashAnchorSlot,
  ClashState,
  DeityFamily,
  DirectionMod,
  FaceButton,
  FighterState,
  FormId,
  GameMode,
  HitReactKind,
  LightningHazard,
  ModelHitbox,
  PlayerInput,
  Projectile,
  SimEvent,
  SkillId,
  SummonMinion,
} from './types';

type ActiveDeityFamily = Exclude<DeityFamily, 'mortal'>;

const DEITY_NAMES: Record<ActiveDeityFamily, string> = {
  fire: '普罗米修斯',
  thunder: '宙斯',
  water: '波塞冬',
  witch: '赫卡忒',
};

const DEITY_COLORS: Record<ActiveDeityFamily, number> = {
  fire: 0xf97316,
  thunder: 0x38bdf8,
  water: 0x06b6d4,
  witch: 0xa855f7,
};

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function matchRouteCandidates(
  history: SkillId[],
  isTier2: boolean,
): { route: (typeof COMBO_ROUTES)[number]; completed: boolean } | null {
  if (history.length === 0) return null;
  for (const route of COMBO_ROUTES) {
    if (route.tier2Only && !isTier2) continue;
    if (history.length > route.steps.length) continue;
    let ok = true;
    for (let i = 0; i < history.length; i++) {
      if (route.steps[i] !== history[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return { route, completed: history.length === route.steps.length };
    }
  }
  return null;
}

export class GameEngine {
  public mode: GameMode = 'training';
  public tick = 0;
  public fighters: FighterState[] = [];
  public projectiles: Projectile[] = [];
  public hazards: LightningHazard[] = [];
  public minions: SummonMinion[] = [];
  public events: SimEvent[] = [];
  public hitstopFrames = 0;
  public slowMoFrames = 0;
  public shake = 0;
  public winnerTeam: -1 | 0 | 1 = -1;
  /** Active RB-triggered 3s mutual-freeze combo standoff (连招待读区间). */
  public clash: ClashState | null = null;
  public clashCooldown = 0;
  /** Toggleable player enemy lock-on (D-Pad → / key Q). */
  public lockOnEnabled = true;
  /** 1.5s (90f) ready countdown before combat goes live ("Wait... START!"). */
  public roundStartTimer = 90;
  public startHoldFrames = 0;
  /** Short 2.0s (120f) deity-descent + unique pose close-up + bookmark card + smooth landing! */
  public cinematicTimer = 0;
  public cinematicMax = 120;
  public cinematicFighterId: string | null = null;
  public cinematicTitle = '';
  public cinematicSub = '';
  public cinematicDesc = '';
  public cinematicFamily: 'fire' | 'thunder' | 'water' | 'witch' = 'fire';
  public cinematicColorHex = 0xfde047;
  private cinematicPendingKnockback = false;
  private cinematicPendingSkill4: { fighterId: string; skillId: SkillId } | null = null;
  private rngState = 1337;
  private nextProjId = 1;
  private nextHazardId = 1;
  private nextMinionId = 1;
  private routeHistories = new Map<string, SkillId[]>();
  private waterStepBonusHitstun = new Set<string>();
  /** Pending route evolution reward — ONLY granted if the attack actually lands on an opponent! */
  private pendingRouteEvoReward = new Map<string, ActiveDeityFamily | 'rechoose_picked'>();
  private modelHitboxes = new Map<string, ModelHitbox>();

  public updateModelHitboxes(map: Map<string, ModelHitbox>): void {
    this.modelHitboxes = map;
  }
  /** Latched horizontal camera yaw while holding pure A/D so lateral movement slides straight (平移) instead of arcing! */
  private playerStrafeYaw: number | null = null;

  constructor(mode: GameMode = 'training') {
    this.reset(mode);
  }

  private rand(): number {
    // Simple deterministic LCG so network replay/lockstep stays consistent.
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 0xffffffff;
  }

  public reset(mode: GameMode = this.mode): void {
    this.mode = mode;
    this.tick = 0;
    this.projectiles = [];
    this.hazards = [];
    this.minions = [];
    this.events = [];
    this.routeHistories.clear();
    this.pendingRouteEvoReward.clear();
    this.waterStepBonusHitstun.clear();
    this.nextProjId = 1;
    this.nextHazardId = 1;
    this.nextMinionId = 1;
    this.hitstopFrames = 0;
    this.slowMoFrames = 0;
    this.shake = 0;
    this.winnerTeam = -1;
    this.clash = null;
    this.clashCooldown = 0;
    this.roundStartTimer = 90; // 1.5s ready phase!
    this.startHoldFrames = 0;
    this.cinematicTimer = 0;
    this.cinematicFighterId = null;
    this.cinematicPendingKnockback = false;
    this.cinematicPendingSkill4 = null;
    this.rngState = mode === '1v1' ? 4242 : 7777;

    // Exact 8.0m starting separation across ALL modes!
    if (mode === 'training') {
      this.fighters = [
        this.makeFighter('p1', '你 · 觉醒者', 0, true, 0, -4.0, 0),
        this.makeFighter('e1', '木桩靶子', 1, false, 0, 4.0, Math.PI),
      ];
      this.fighters[0].targetId = 'e1';
      this.fighters[1].targetId = 'p1';
    } else if (mode === '1v1') {
      this.fighters = [
        this.makeFighter('p1', '你 · 觉醒者', 0, true, 0, -4.0, 0),
        this.makeFighter('e1', '对手 · 觉醒者', 1, false, 0, 4.0, Math.PI),
      ];
      this.fighters[0].targetId = 'e1';
      this.fighters[1].targetId = 'p1';
    } else {
      this.fighters = [
        this.makeFighter('p1', '你 · 觉醒者', 0, true, -2.0, -4.0, 0.2),
        this.makeFighter('a1', '队友 · 契约者', 0, false, 2.0, -4.0, -0.2),
        this.makeFighter('e1', '敌方A · 觉醒者', 1, false, -2.0, 4.0, Math.PI - 0.2),
        this.makeFighter('e2', '敌方B · 觉醒者', 1, false, 2.0, 4.0, Math.PI + 0.2),
      ];
      this.fighters[0].targetId = 'e1';
      this.fighters[1].targetId = 'e2';
      this.fighters[2].targetId = 'p1';
      this.fighters[3].targetId = 'a1';
    }
  }

  private makeFighter(
    id: string,
    name: string,
    team: 0 | 1,
    isPlayerControlled: boolean,
    x: number,
    z: number,
    yaw: number,
  ): FighterState {
    return {
      id,
      name,
      team,
      isPlayerControlled,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw,
      hp: BASE_MAX_HP,
      maxHp: BASE_MAX_HP,
      form: 'mortal',
      targetId: null,
      state: 'idle',
      stateFrame: 0,
      stateDuration: 0,
      activeSkill: null,
      activeDirMod: 'neutral',
      activeStartup: 0,
      inComboChain: false,
      parryFrames: 0,
      skill1Cooldown: 0,
      skill2Cooldown: 0,
      skill3Cooldown: 0,
      skill4Qte: null,
      skill4Cooldown: 0,
      attackHitIds: [],
      pendingAutoFinisher: null,
      lastMoveWasOnRoute: true,
      offRouteRecovery: false,
      aChainStep: 0,
      aChainTimer: 0,
      seqBuffer: [],
      seqTimer: 0,
      routeId: null,
      routeStepIndex: 0,
      routeTimer: 0,
      comboCount: 0,
      comboResetTimer: 0,
      dodgeCooldown: 0,
      invulnFrames: 0,
      counterWindow: 0,
      wakeupReadyFrame: KNOCKDOWN_WAKEUP_DELAY_FRAMES,
      burnFrames: 0,
      burnTickTimer: 0,
      hitstunEscapeDelay: 0,
      hitstunEscapeWindow: 0,
      hitstunEscapeSegDone: 0,
      hitstunEscapeCooldown: 0,
      escapeQte: null,
      paralysisStunFrames: 0,
      paralysisImmuneFrames: 0,
      waterStepQte: null,
      waterStepCooldown: 0,
      resonance: 0,
      affinityFire: 0,
      affinityThunder: 0,
      affinityWater: 0,
      affinityWitch: 0,
      evoTier: 0,
      evoTargetFamily: null,
      evoRechooseReady: false,
      evoPickActive: false,
      evoSegmentsDone: 0,
      evoQte: null,
      canTriggerEvo: false,
      evoCooldown: 0,
      bondQte: null,
      bondCooldown: 0,
      shieldHp: 0,
      flashFrames: 0,
      hitReact: 'light_l',
      hitDirX: 0,
      hitDirZ: 1,
      lastActionLabel: '',
      lastActionTimer: 0,
    };
  }

  public getFighter(id: string | null): FighterState | undefined {
    if (!id) return undefined;
    return this.fighters.find((f) => f.id === id);
  }

  public getLivingEnemies(f: FighterState): FighterState[] {
    return this.fighters.filter((o) => o.team !== f.team && o.state !== 'ko');
  }

  public getLivingTeammate(f: FighterState): FighterState | undefined {
    return this.fighters.find((o) => o.team === f.team && o.id !== f.id && !o.isClone && o.state !== 'ko');
  }

  public getLivingClone(ownerId: string): FighterState | undefined {
    return this.fighters.find((o) => o.isClone && o.ownerId === ownerId && o.state !== 'ko' && o.hp > 0);
  }

  public getLivingTeamClones(team: 0 | 1): FighterState[] {
    return this.fighters.filter((o) => o.isClone && o.team === team && o.state !== 'ko' && o.hp > 0);
  }

  public drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(ev: SimEvent): void {
    this.events.push(ev);
  }

  public step(inputs: Record<string, PlayerInput>): void {
    this.tick++;
    this.shake = Math.max(0, this.shake * 0.88 - 0.008);

    // During deity-descent close-up cinematic (~1.4s): ALL combat logic, hitboxes, damage, and timers freeze!
    // Renderer plays opponents at ultra-slow-motion (8%) for smooth visual continuity.
    if (this.cinematicTimer > 0) {
      this.cinematicTimer--;
      const evoFighter = this.getFighter(this.cinematicFighterId);
      if (evoFighter && this.cinematicTimer <= 0) {
        evoFighter.state = 'idle';
        evoFighter.stateFrame = 0;
        evoFighter.y = 0;
        evoFighter.vy = 0;
        evoFighter.invulnFrames = 32;
        if (this.cinematicPendingKnockback) {
          this.cinematicPendingKnockback = false;
          // Release dramatic blast wave outward right as gameplay resumes!
          for (const enemy of this.fighters) {
            if (enemy.team === evoFighter.team || enemy.state === 'ko') continue;
            const dx = enemy.x - evoFighter.x;
            const dz = enemy.z - evoFighter.z;
            const d = Math.hypot(dx, dz) || 1;
            if (d < 6.8) {
              enemy.state = 'launch';
              enemy.stateFrame = 0;
              this.setHitReaction(enemy, 'launch_blast', evoFighter.x, evoFighter.z);
              enemy.vy = 5.6;
              enemy.vx = (dx / d) * 11.2;
              enemy.vz = (dz / d) * 11.2;
            }
          }
          this.shake = 0.65;
        }
        this.cinematicFighterId = null;
        if (this.cinematicPendingSkill4) {
          const cast = this.cinematicPendingSkill4;
          this.cinematicPendingSkill4 = null;
          const caster = this.getFighter(cast.fighterId);
          if (caster && caster.state !== 'ko') {
            this.startAttack(caster, cast.skillId, 'neutral', true);
          }
        }
      }
      return;
    }

    if (this.clashCooldown > 0) this.clashCooldown--;

    // Active RB Combo Clash Standoff (intro slow-mo close-up -> 3s mutual freeze duel -> independent class combo!)
    if (this.clash) {
      this.stepClash(inputs);
      return;
    }

    if (this.hitstopFrames > 0) {
      // Keep pre-input combo queue LIVE during hitstop freeze frames (SF6 / DMC style)!
      for (const f of this.fighters) {
        const fi = inputs[f.id];
        if (fi?.pressRB && this.tryStartClash(f)) return;
        if (fi && (f.state === 'attack' || f.state === 'recovery' || f.state === 'dodge' || f.state === 'idle' || f.state === 'move')) {
          this.bufferComboInput(f, fi);
        }
      }
      this.hitstopFrames--;
      return;
    }

    if (this.slowMoFrames > 0) {
      this.slowMoFrames--;
      // Run simulation at half rate during dramatic slow-mo flash (still buffer inputs!)
      if (this.tick % 2 === 1) {
        for (const f of this.fighters) {
          const fi = inputs[f.id];
          if (fi && (f.state === 'attack' || f.state === 'recovery' || f.state === 'dodge' || f.state === 'idle' || f.state === 'move')) {
            this.bufferComboInput(f, fi);
          }
        }
        return;
      }
    }

    if (this.roundStartTimer > 0) {
      this.roundStartTimer--;
      if (this.roundStartTimer === 0) {
        this.startHoldFrames = 36;
      }
      return;
    }
    if (this.startHoldFrames > 0) {
      this.startHoldFrames--;
    }

    if (this.winnerTeam !== -1) {
      // Let particles/ko settle smoothly
      for (const f of this.fighters) {
        if (f.y > 0) {
          f.vy -= 38 * FIXED_DT;
          f.y = Math.max(0, f.y + f.vy * FIXED_DT);
        }
      }
      return;
    }

    for (const f of this.fighters) {
      const inp = inputs[f.id] ?? emptyInput();
      if (inp.pressRB && this.tryStartClash(f)) {
        return;
      }
      this.updateFighter(f, inp);
    }

    // Update flying ranged projectiles (Skill 1 / X)
    this.updateProjectiles();

    // Update Thunder lingering lightning hazards
    this.updateHazards();

    // Update Witch autonomous soul puppet minions (legacy cleanup) & shadow clone lifecycle!
    this.updateMinions();
    this.cleanupDeadOrOrphanClones();

    // Soft body separation so fighters never overlap awkwardly
    for (let i = 0; i < this.fighters.length; i++) {
      const a = this.fighters[i];
      if (a.state === 'ko') continue;
      for (let j = i + 1; j < this.fighters.length; j++) {
        const b = this.fighters[j];
        if (b.state === 'ko') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = 1.15;
        if (dist > 0.0001 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        }
      }
    }

    // Clamp inside circular 3D arena
    for (const f of this.fighters) {
      const d = Math.hypot(f.x, f.z);
      if (d > ARENA_RADIUS) {
        const scale = ARENA_RADIUS / d;
        f.x *= scale;
        f.z *= scale;
      }
    }

    // Check match victory (never ends in training mode; dummy auto-heals!)
    if (this.mode === 'training') {
      const dummy = this.getFighter('e1');
      if (dummy && (dummy.hp < 180 || dummy.state === 'ko')) {
        dummy.hp = dummy.maxHp;
        if (dummy.state === 'ko') {
          dummy.state = 'idle';
          dummy.stateFrame = 0;
          dummy.y = 0;
          dummy.vy = 0;
        }
      }
      const p1 = this.getFighter('p1');
      if (p1 && p1.hp < p1.maxHp) p1.hp = p1.maxHp;
    } else {
      const team0Alive = this.fighters.some((f) => f.team === 0 && !f.isClone && f.state !== 'ko');
      const team1Alive = this.fighters.some((f) => f.team === 1 && !f.isClone && f.state !== 'ko');
      if (!team0Alive) this.winnerTeam = 1;
      else if (!team1Alive) this.winnerTeam = 0;
    }
  }

  private ensureValidTarget(f: FighterState): FighterState | undefined {
    const cur = this.getFighter(f.targetId);
    if (cur && cur.team !== f.team && cur.state !== 'ko') return cur;
    const enemies = this.getLivingEnemies(f);
    if (enemies.length === 0) {
      f.targetId = null;
      return undefined;
    }
    enemies.sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z));
    f.targetId = enemies[0].id;
    return enemies[0];
  }

  public toggleLockOn(): boolean {
    this.lockOnEnabled = !this.lockOnEnabled;
    const p1 = this.getFighter('p1');
    if (p1) {
      if (this.lockOnEnabled) {
        this.ensureValidTarget(p1);
        this.setLabel(p1, '目标锁定: 开启 (右摇杆左右切目标)');
      } else {
        this.setLabel(p1, '目标锁定: 取消 (自由朝向)');
      }
    }
    return this.lockOnEnabled;
  }

  public switchTarget(f: FighterState, dir: -1 | 1 = 1): void {
    const enemies = this.getLivingEnemies(f);
    if (enemies.length <= 1) return;
    const curIdx = enemies.findIndex((e) => e.id === f.targetId);
    const base = curIdx < 0 ? 0 : curIdx;
    const next = enemies[(base + dir + enemies.length) % enemies.length];
    f.targetId = next.id;
    this.setLabel(f, `切换目标: ${next.name}`);
  }

  private getDirMod(moveX: number, moveY: number): DirectionMod {
    const mag = Math.hypot(moveX, moveY);
    if (mag < 0.35) return 'neutral';
    if (Math.abs(moveY) >= Math.abs(moveX)) {
      return moveY > 0 ? 'forward' : 'back';
    }
    return 'side';
  }

  private getPreferredEvoFamily(f: FighterState): ActiveDeityFamily {
    if (f.evoTargetFamily) return f.evoTargetFamily;
    const entries: [ActiveDeityFamily, number][] = [
      ['fire', f.affinityFire],
      ['thunder', f.affinityThunder],
      ['water', f.affinityWater],
      ['witch', f.affinityWitch],
    ];
    entries.sort((a, b) => b[1] - a[1]);
    return entries[0][0];
  }

  private getPressedFaceButton(inp: PlayerInput): FaceButton | null {
    if (inp.pressA) return 'A';
    if (inp.pressX) return 'X';
    if (inp.pressY) return 'Y';
    if (inp.pressB) return 'B';
    return null;
  }

  private setLabel(f: FighterState, text: string): void {
    f.lastActionLabel = text;
    f.lastActionTimer = 60;
  }

  private updateFighter(f: FighterState, inp: PlayerInput): void {
    if (f.state === 'ko') return;

    const form = FORMS[f.form];
    f.stateFrame++;
    if (f.invulnFrames > 0) f.invulnFrames--;
    if (f.dodgeCooldown > 0) f.dodgeCooldown--;
    if (f.counterWindow > 0) f.counterWindow--;
    if (f.flashFrames > 0) f.flashFrames--;
    if (f.aChainTimer > 0) {
      f.aChainTimer--;
      if (f.aChainTimer === 0) f.aChainStep = 0;
    }
    if (f.seqTimer > 0) {
      f.seqTimer--;
      if (f.seqTimer === 0) f.seqBuffer = [];
    }
    if (f.routeTimer > 0) {
      f.routeTimer--;
      if (f.routeTimer === 0) {
        f.routeId = null;
        f.routeStepIndex = 0;
        this.routeHistories.delete(f.id);
      }
    }
    if (f.comboResetTimer > 0) {
      f.comboResetTimer--;
      if (f.comboResetTimer === 0) f.comboCount = 0;
    }
    // Strict invariant: escape QTE ONLY exists while fighter is actually in hitstun or airborne launch!
    const inStaggerState = f.state === 'hitstun' || f.state === 'launch';
    if (!inStaggerState) {
      f.escapeQte = null;
      f.hitstunEscapeDelay = 0;
      f.hitstunEscapeWindow = 0;
      f.hitstunEscapeSegDone = 0;
    } else if (f.hitstunEscapeDelay > 0) {
      f.hitstunEscapeDelay--;
      if (f.hitstunEscapeDelay === 0 && !f.escapeQte && f.hitstunEscapeCooldown <= 0) {
        f.hitstunEscapeWindow = HITSTUN_ESCAPE_WINDOW_FRAMES;
        this.openEscapeSegment(f);
      }
    }
    if (f.hitstunEscapeWindow > 0 && inStaggerState) f.hitstunEscapeWindow--;
    if (f.hitstunEscapeCooldown > 0) f.hitstunEscapeCooldown--;
    if (f.paralysisImmuneFrames > 0) f.paralysisImmuneFrames--;
    if (f.paralysisStunFrames > 0) {
      f.paralysisStunFrames--;
      if (f.paralysisStunFrames === 0) {
        f.paralysisImmuneFrames = THUNDER_PARALYZE_IMMUNE_FRAMES;
      }
    }
    if (f.waterStepCooldown > 0) f.waterStepCooldown--;
    if (f.evoCooldown > 0) f.evoCooldown--;
    if (f.skill1Cooldown > 0) f.skill1Cooldown--;
    if (f.skill2Cooldown > 0) f.skill2Cooldown--;
    if (f.skill3Cooldown > 0) f.skill3Cooldown--;
    if (f.skill4Cooldown > 0) f.skill4Cooldown--;
    if (f.parryFrames > 0) f.parryFrames--;
    if (f.bondCooldown > 0) f.bondCooldown--;
    if (f.lastActionTimer > 0) f.lastActionTimer--;
    if ((f.state === 'idle' || f.state === 'move') && f.comboInputQueue && f.comboInputQueue.length > 0 && !this.hasStunnedEnemy(f)) {
      f.comboInputQueue = [];
      f.comboInputTimer = 0;
    }
    if (f.state === 'hitstun' || f.state === 'launch' || f.state === 'knockdown' || f.state === 'transform') {
      f.comboInputQueue = [];
      f.comboInputTimer = 0;
    } else if (!f.thunderCharge && f.comboInputTimer && f.comboInputTimer > 0) {
      f.comboInputTimer--;
      if (f.comboInputTimer === 0) f.comboInputQueue = [];
    }
    if (inp.pressLT && (f.state === 'attack' || f.state === 'recovery' || f.state === 'dodge')) {
      f.comboInputQueue = [];
      f.comboInputTimer = 0;
    }

    if ((f.redFlashFrames ?? 0) > 0) f.redFlashFrames!--;
    if ((f.blueFlashFrames ?? 0) > 0) f.blueFlashFrames!--;
    if (f.thunderCharge) {
      f.thunderCharge.frame = Math.min(f.thunderCharge.maxFrames, f.thunderCharge.frame + 1);
      if (f.state !== 'attack') f.thunderCharge = null;
    }
    if ((f.dragonFormFrames ?? 0) > 0) f.dragonFormFrames!--;
    if ((f.zeusDomainFrames ?? 0) > 0) {
      f.zeusDomainFrames!--;
      if (f.zeusDomainFrames === 0) f.zeusDomainFreeMove = true;
    }
    if ((f.blindFrames ?? 0) > 0) f.blindFrames!--;
    if ((f.lastHitByTimer ?? 0) > 0) {
      f.lastHitByTimer!--;
      if (f.lastHitByTimer === 0) {
        f.lastHitByFamily = null;
        f.lastHitById = null;
      }
    }
    if ((f.soulBurnFrames ?? 0) > 0) {
      f.soulBurnFrames!--;
      if (f.soulBurnFrames! % 30 === 0) {
        f.hp = Math.max(1, f.hp - 4);
        this.emit({ kind: 'burn_tick', x: f.x, y: f.y + 1.4, z: f.z, colorHex: 0xa855f7, text: '冥火-4' });
      }
    }
    if ((f.cloneMorphFrames ?? 0) > 0) {
      f.cloneMorphFrames!--;
      if (f.cloneMorphFrames === 0 && f.isClone && f.cloneOrigForm) {
        f.form = f.cloneOrigForm;
        f.maxHp = WITCH_CLONE_HP;
        f.hp = Math.min(f.hp, WITCH_CLONE_HP);
        this.setLabel(f, '复制体恢复原态');
      }
    }
    // Safety invariant: if a clone's owner switches away from Witch, dismiss the clone immediately!
    if (f.isClone && f.hp > 0 && f.ownerId) {
      const owner = this.getFighter(f.ownerId);
      if (!owner || owner.hp <= 0 || FORMS[owner.form].family !== 'witch') {
        f.hp = 0;
        f.state = 'ko';
        f.stateFrame = 0;
      }
    }
    // Thunder B (red-flash) OR Perfect-Dodge ABX first A (blue-flash) leap strike!
    // If target dodged during the red/blue flash window, strike lands on the EMPTY original pre-dodge position!
    if (f.pendingJumpStrike) {
      f.pendingJumpStrike.timer--;
      if (f.pendingJumpStrike.timer <= 0) {
        const js = f.pendingJumpStrike;
        const isBlue = Boolean(js.isBlueCounter);
        const tgt = this.getFighter(js.targetId) ?? this.getLivingEnemies(f)[0];
        f.pendingJumpStrike = null;
        f.thunderCharge = null;
        f.blueFlashFrames = 0;
        const hasLockedSpot = js.lockedX !== undefined && js.lockedZ !== undefined;
        if (hasLockedSpot) {
          // Whiffed onto the target's ORIGINAL pre-dodge spot!
          f.x = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, js.lockedX!));
          f.z = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, js.lockedZ!));
          f.y = 0;
          f.vy = 0;
          if (!isBlue) this.spawnLightningHazard(f, f.x, f.z, FORMS[f.form].tier >= 2);
          this.emit({
            kind: isBlue ? 'hit' : 'thunder_hazard',
            x: f.x,
            y: 1.4,
            z: f.z,
            colorHex: isBlue ? 0x38bdf8 : 0x94a3b8,
            fighterId: f.id,
            text: '闪避落空!',
            scale: 1.15,
          });
        } else if (tgt && tgt.state !== 'ko') {
          const tx = tgt.x - Math.sin(tgt.yaw) * 1.35;
          const tz = tgt.z - Math.cos(tgt.yaw) * 1.35;
          f.x = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, tx));
          f.z = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, tz));
          f.y = 0;
          f.vy = 0;
          f.yaw = Math.atan2(tgt.x - f.x, tgt.z - f.z);
          if (!isBlue) {
            this.spawnLightningHazard(f, tgt.x, tgt.z, FORMS[f.form].tier >= 2);
            const sDef = resolveSkillDef('S3_DASH', f.form);
            this.applyHit(f, tgt, sDef, Math.sin(f.yaw), Math.cos(f.yaw), { x: tgt.x, y: 1.35, z: tgt.z });
            this.emit({ kind: 'thunder_hazard', x: tgt.x, y: 1.6, z: tgt.z, colorHex: 0x38bdf8, fighterId: f.id, text: '天雷降临!', scale: 1.4 });
          } else {
            // Blue-flash counter leap A has priority 1 (< Parry 2) -> cleanly blocked & riposted by Y/I parry!
            const aDef = resolveSkillDef('A1', f.form);
            this.applyHit(f, tgt, { ...aDef, id: 'A1', isFinisher: false, isCounter: false }, Math.sin(f.yaw), Math.cos(f.yaw), { x: tgt.x, y: 1.35, z: tgt.z });
            this.emit({ kind: 'hit', x: tgt.x, y: 1.55, z: tgt.z, colorHex: 0x38bdf8, fighterId: f.id, text: '蓝光突袭!', scale: 1.25 });
          }
        }
        f.state = 'recovery';
        f.stateFrame = 0;
        f.stateDuration = 14;
        f.activeSkill = null;
      }
    }
    // Water T2 X: auto blink behind -> fierce kick -> violent cleave (enemy staggers FORWARD facing away!)
    if (f.pendingWaterFollowup) {
      f.pendingWaterFollowup.timer--;
      if (f.pendingWaterFollowup.timer <= 0) {
        const step = f.pendingWaterFollowup.step;
        const tgt = this.getFighter(f.pendingWaterFollowup.targetId);
        if (!tgt || tgt.state === 'ko' || tgt.invulnFrames > 0) {
          f.pendingWaterFollowup = null;
        } else {
          // Teleport behind victim (opposite victim's facing direction)
          const bx = tgt.x - Math.sin(tgt.yaw) * 1.35;
          const bz = tgt.z - Math.cos(tgt.yaw) * 1.35;
          f.x = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, bx));
          f.z = Math.max(-ARENA_RADIUS + 0.8, Math.min(ARENA_RADIUS - 0.8, bz));
          f.yaw = tgt.yaw; // same direction as victim's back -> hitting from behind!
          const fx = Math.sin(f.yaw);
          const fz = Math.cos(f.yaw);
          tgt.hp = Math.max(0, tgt.hp - (step === 1 ? 10 : 18));
          tgt.flashFrames = 10;
          tgt.state = 'hitstun';
          tgt.stateFrame = 0;
          tgt.stateDuration = step === 1 ? 28 : 44;
          // Force BACK-facing forward stumble (do NOT turn enemy to face water god!)
          tgt.hitReact = 'stagger_fwd';
          tgt.hitDirX = 0;
          tgt.hitDirZ = -1;
          tgt.vx = fx * (step === 1 ? 9.5 : 14.5);
          tgt.vz = fz * (step === 1 ? 9.5 : 14.5);
          this.hitstopFrames = step === 1 ? 4 : 6;
          this.shake = Math.max(this.shake, step === 1 ? 0.2 : 0.35);
          this.emit({
            kind: 'hit',
            x: tgt.x - fx * 0.2,
            y: tgt.y + 1.25,
            z: tgt.z - fz * 0.2,
            colorHex: 0x22d3ee,
            fighterId: f.id,
            targetId: tgt.id,
            text: step === 1 ? '猛踹!' : '潮汐背斩!',
            scale: step === 1 ? 1.15 : 1.45,
          });
          this.tryElementalReaction(f, tgt);
          if (step === 1) {
            f.pendingWaterFollowup = { timer: 16, targetId: tgt.id, step: 2 };
          } else {
            f.pendingWaterFollowup = null;
          }
        }
      }
    }
    f.inZeusDomain = false;

    // Burn DoT (Prometheus fire trait)
    if (f.burnFrames > 0) {
      f.burnFrames--;
      f.burnTickTimer++;
      if (f.burnTickTimer >= 30) {
        f.burnTickTimer = 0;
        const dmg = 3;
        f.hp = Math.max(1, f.hp - dmg);
        this.emit({ kind: 'burn_tick', x: f.x, y: f.y + 1.3, z: f.z, colorHex: 0xf97316, text: `🔥-${dmg}` });
      }
    }

    // Lock-on switch
    if (inp.pressLB) {
      this.switchTarget(f);
    }

    const target = this.ensureValidTarget(f);
    const toTargetX = target ? target.x - f.x : Math.sin(f.yaw);
    const toTargetZ = target ? target.z - f.z : Math.cos(f.yaw);
    const distToTarget = Math.hypot(toTargetX, toTargetZ) || 1;
    const fwdX = toTargetX / distToTarget;
    const fwdZ = toTargetZ / distToTarget;
    // Right vector relative to facing/target direction in XZ plane (yaw facing +Z has right = -X)
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Movement input basis: player moves relative to USER'S CAMERA view.
    // While holding pure lateral A/D (|moveX| > 0.12, |moveY| < 0.25), latch camera yaw on press-start
    // so sideways movement glides straight (平移) instead of curving in an arc as the locked camera swings!
    const isPureLateral = f.isPlayerControlled && Math.abs(inp.moveX) > 0.12 && Math.abs(inp.moveY) < 0.25;
    let activeMoveYaw = inp.camYaw;
    if (f.isPlayerControlled && typeof inp.camYaw === 'number' && Number.isFinite(inp.camYaw)) {
      if (isPureLateral) {
        if (this.playerStrafeYaw === null) this.playerStrafeYaw = inp.camYaw;
        activeMoveYaw = this.playerStrafeYaw;
      } else {
        this.playerStrafeYaw = null;
      }
    }
    const hasCamYaw = f.isPlayerControlled && typeof activeMoveYaw === 'number' && Number.isFinite(activeMoveYaw);
    const moveFwdX = hasCamYaw ? Math.sin(activeMoveYaw!) : fwdX;
    const moveFwdZ = hasCamYaw ? Math.cos(activeMoveYaw!) : fwdZ;
    const moveRightX = -moveFwdZ;
    const moveRightZ = moveFwdX;

    // Handle 2v2 Deity Bond co-op QTE overlay (non-blocking if player ignores it)
    if (f.bondQte) {
      f.bondQte.timer--;
      const expected = f.bondQte.buttons[f.bondQte.index];
      const hitExpected =
        (expected === 'LT' && inp.pressLT) ||
        (expected === 'A' && inp.pressA) ||
        (expected === 'X' && inp.pressX) ||
        (expected === 'Y' && inp.pressY) ||
        (expected === 'B' && inp.pressB);
      if (hitExpected) {
        f.bondQte.index++;
        this.emit({ kind: 'qte_step', x: f.x, y: f.y + 2.2, z: f.z, colorHex: 0xfde047, text: '羁绊!' });
        if (f.bondQte.index >= f.bondQte.buttons.length) {
          this.triggerDeityBond(f, f.bondQte.partnerId);
          f.bondQte = null;
        }
      } else if (f.bondQte.timer <= 0) {
        f.bondQte = null;
      }
    }

    // Update evolution readiness flag
    f.canTriggerEvo = f.evoTier < 2 && f.resonance >= 100 && f.evoCooldown <= 0;

    // Repeatable R3 class re-choose (keeps full resonance, clears target/segments until transformed!)
    if (
      inp.pressR3 &&
      f.evoTier === 0 &&
      f.state !== 'transform' &&
      f.state !== 'hitstun' &&
      f.state !== 'launch' &&
      f.state !== 'knockdown' &&
      (f.resonance >= 100 || f.evoSegmentsDone > 0 || f.evoTargetFamily !== null || f.state === 'qte_evo')
    ) {
      const wasEvoQte = f.state === 'qte_evo';
      f.evoQte = null;
      if (wasEvoQte) {
        f.state = 'idle';
        f.stateFrame = 0;
      }
      f.resonance = 100;
      f.evoSegmentsDone = 0;
      f.evoTargetFamily = null;
      f.evoCooldown = 0;
      f.evoRechooseReady = true;
      f.evoPickActive = false;
      this.emit({
        kind: 'evo_rechoose',
        x: f.x,
        y: f.y + 2.1,
        z: f.z,
        colorHex: 0xfde047,
        fighterId: f.id,
        text: '已回退选职! 按 L3 选职业(X火/Y雷/B水/A巫)',
        scale: 1.45,
      });
      this.setLabel(f, '已回退 · 按 L3(F) 选职业(X火/Y雷/B水/A巫)');
      if (wasEvoQte) return;
    }

    // L3 -> (X火 / Y雷 / B水 / A巫) Deity Picker when evoPickActive is open!
    if (f.evoPickActive) {
      let picked: Exclude<DeityFamily, 'mortal'> | null = null;
      if (inp.pressX) picked = 'fire';
      else if (inp.pressY) picked = 'thunder';
      else if (inp.pressB) picked = 'water';
      else if (inp.pressA) picked = 'witch';
      if (picked) {
        f.evoTargetFamily = picked;
        f.evoPickActive = false;
        f.evoRechooseReady = true; // still needs ANY 1 combo route before entering L3 -> 3-seg QTE!
        f.resonance = 100;
        this.emit({
          kind: 'evo_rechoose',
          x: f.x,
          y: f.y + 2.2,
          z: f.z,
          colorHex: DEITY_COLORS[picked],
          fighterId: f.id,
          text: `已指定 ${DEITY_NAMES[picked]}! 打出任意1套连招激活QTE`,
          scale: 1.5,
        });
        this.setLabel(f, `已指定 ${DEITY_NAMES[picked]} · 打任意1套连招解锁变身QTE`);
        return;
      }
      if (inp.pressLT || inp.pressL3) {
        f.evoPickActive = false;
      }
    }

    // Global 3-segment No-Reset Escape QTE handler (delayed 1.0s before opening!)
    if (f.escapeQte && f.state !== 'qte_evo' && f.state !== 'qte_skill4' && f.state !== 'transform') {
      f.escapeQte.timer = Math.max(0, f.hitstunEscapeWindow);
      const expected = f.escapeQte.buttons[f.escapeQte.index];
      const pressedCorrect =
        (expected === 'LT' && inp.pressLT) ||
        (expected === 'A' && inp.pressA) ||
        (expected === 'X' && inp.pressX) ||
        (expected === 'Y' && inp.pressY) ||
        (expected === 'B' && inp.pressB);
      if (pressedCorrect) {
        f.escapeQte.index++;
        this.emit({
          kind: 'qte_step',
          x: f.x,
          y: f.y + 2.0,
          z: f.z,
          colorHex: FORMS[f.form].family === 'fire' ? 0xf97316 : 0x38bdf8,
          text: `${expected}!`,
        });
        if (f.escapeQte.index >= f.escapeQte.buttons.length) {
          f.hitstunEscapeSegDone++;
          if (f.hitstunEscapeSegDone < HITSTUN_ESCAPE_SEGMENTS) {
            this.openEscapeSegment(f);
            this.emit({
              kind: 'qte_step',
              x: f.x,
              y: f.y + 2.3,
              z: f.z,
              colorHex: 0x38bdf8,
              text: `${f.hitstunEscapeSegDone}/${HITSTUN_ESCAPE_SEGMENTS}段!`,
            });
          } else {
            this.executeHitstunEscape(f, fwdX, fwdZ);
            return;
          }
        }
      } else if (f.hitstunEscapeWindow <= 0) {
        f.escapeQte = null;
        f.hitstunEscapeSegDone = 0;
      }
      // NOTE: wrong key presses NEVER reset or cancel the escape QTE!
    }

    // Water passive non-blocking QTE: blink behind target & execute extended-stun A1 normal!
    if (f.waterStepQte) {
      f.waterStepQte.timer--;
      const canAct =
        f.state !== 'qte_evo' &&
        f.state !== 'qte_skill4' &&
        f.state !== 'transform' &&
        f.state !== 'hitstun' &&
        f.state !== 'launch' &&
        f.state !== 'knockdown';
      if (canAct && !f.escapeQte) {
        const expected = f.waterStepQte.buttons[f.waterStepQte.index];
        const hitExpected =
          (expected === 'LT' && inp.pressLT) ||
          (expected === 'A' && inp.pressA) ||
          (expected === 'X' && inp.pressX) ||
          (expected === 'Y' && inp.pressY) ||
          (expected === 'B' && inp.pressB);
        if (hitExpected) {
          f.waterStepQte.index++;
          this.emit({
            kind: 'qte_step',
            x: f.x,
            y: f.y + 2.1,
            z: f.z,
            colorHex: 0x06b6d4,
            text: `${expected}!`,
          });
          if (f.waterStepQte.index >= f.waterStepQte.buttons.length) {
            this.executeWaterStepBlink(f);
            return;
          }
        }
      }
      if (f.waterStepQte && f.waterStepQte.timer <= 0) {
        f.waterStepQte = null;
      }
    }

    // Gravity for launched fighters (snappy fighting-game arc: ~0.33s airtime!)
    if (f.y > 0 || f.vy > 0) {
      f.vy -= 42 * FIXED_DT;
      f.y += f.vy * FIXED_DT;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        if (f.state === 'launch') {
          f.state = 'knockdown';
          f.stateFrame = 0;
          f.stateDuration = KNOCKDOWN_AUTO_WAKEUP_FRAMES;
          f.wakeupReadyFrame = KNOCKDOWN_WAKEUP_DELAY_FRAMES;
          f.vx *= 0.25;
          f.vz *= 0.25;
          this.shake = Math.max(this.shake, 0.28);
          this.setLabel(f, '倒地 · 0.2s后LT起身');
        }
      }
    }

    // State machine
    switch (f.state) {
      case 'qte_evo':
        this.updateEvoQteState(f, inp, toTargetX, toTargetZ, moveFwdX, moveFwdZ, moveRightX, moveRightZ);
        return;

      case 'qte_skill4':
        this.updateSkill4QteState(f, inp, moveFwdX, moveFwdZ, moveRightX, moveRightZ);
        return;

      case 'parry_stance':
        // Always keep facing the locked target during guard!
        if (target && (f.isPlayerControlled ? this.lockOnEnabled : true)) {
          const desiredYaw = Math.atan2(toTargetX, toTargetZ);
          f.yaw += normalizeAngle(desiredYaw - f.yaw) * 0.38;
        }
        // Parry SUCCESS riposte mode (parryFrames === 0): deflect (0..10f) -> vertical cleave w/ REAL damage (11..19f)!
        if (f.parryFrames === 0 && f.stateDuration > 0) {
          f.vx *= 0.85;
          f.vz *= 0.85;
          f.x += f.vx * FIXED_DT;
          f.z += f.vz * FIXED_DT;
          if (inp.pressLT && f.dodgeCooldown <= 0) {
            f.parryFrames = 0;
            this.startDodge(f, inp, moveFwdX, moveFwdZ, moveRightX, moveRightZ);
            return;
          }
          if (f.stateFrame === 10) {
            f.attackHitIds = [];
            f.vx = fwdX * 14.0;
            f.vz = fwdZ * 14.0;
          }
          if (f.stateFrame >= 11 && f.stateFrame <= 19) {
            const riposteDef = resolveSkillDef('S2_PARRY', f.form);
            this.checkAttackHits(f, { ...riposteDef, id: 'S2_PARRY', isCounter: true, isFinisher: false });
          }
          if (f.stateFrame >= f.stateDuration) {
            f.state = 'idle';
            f.stateFrame = 0;
          } else if (f.stateFrame >= 18) {
            this.handleCombatInputs(f, inp, fwdX, fwdZ, rightX, rightZ, true);
          }
          return;
        }
        // Allow guarded movement (60% speed) while holding Y/I parry!
        {
          const gMag = Math.hypot(inp.moveX, inp.moveY);
          const immobileParry = (f.zeusDomainFrames ?? 0) > 0 && !f.zeusDomainFreeMove;
          if (gMag > 0.12 && !immobileParry) {
            const n = Math.min(1, gMag);
            const gSpd = BASE_MOVE_SPEED * form.moveSpeedMult * 0.6 * n;
            const mx = moveFwdX * inp.moveY + moveRightX * inp.moveX;
            const mz = moveFwdZ * inp.moveY + moveRightZ * inp.moveX;
            const mlen = Math.hypot(mx, mz) || 1;
            f.vx = (mx / mlen) * gSpd;
            f.vz = (mz / mlen) * gSpd;
            f.x += f.vx * FIXED_DT;
            f.z += f.vz * FIXED_DT;
          } else {
            f.vx *= 0.82;
            f.vz *= 0.82;
            f.x += f.vx * FIXED_DT;
            f.z += f.vz * FIXED_DT;
          }
        }
        if (inp.pressLT && f.dodgeCooldown <= 0) {
          f.parryFrames = 0;
          this.startDodge(f, inp, moveFwdX, moveFwdZ, moveRightX, moveRightZ);
          return;
        }
        // Held Y stance: release Y early OR hit 2.0s cap -> exit stance cleanly!
        if (!inp.holdY || f.parryFrames <= 0 || f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
          f.parryFrames = 0;
        }
        return;

      case 'transform':
        f.vx *= 0.85;
        f.vz *= 0.85;
        if (f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
        }
        return;

      case 'hitstun':
        f.vx *= 0.9;
        f.vz *= 0.9;
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        if (f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
        }
        return;

      case 'launch':
        f.vx *= 0.96;
        f.vz *= 0.96;
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        return;

      case 'knockdown':
        f.vx *= 0.84;
        f.vz *= 0.84;
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        // Brief ~0.2s (12 frame) grounded delay before LT wake-up feels responsive & natural
        if (f.stateFrame >= f.wakeupReadyFrame && inp.pressLT) {
          this.startWakeup(f, moveRightX, moveRightZ, inp.moveX);
          return;
        }
        if (f.stateFrame >= f.stateDuration) {
          this.startWakeup(f, 0, 0, 0);
        }
        return;

      case 'wakeup':
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        f.vx *= 0.88;
        f.vz *= 0.88;
        if (f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
        }
        return;

      case 'dodge':
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        f.vx *= 0.93;
        f.vz *= 0.93;
        if (f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
        } else if (f.stateFrame >= 7 && f.counterWindow > 0) {
          // Allow instant cancel out of perfect dodge into counter skill dial!
          const hadQ = Boolean(f.comboInputQueue && f.comboInputQueue.length > 0);
          if (!this.handleCombatInputs(f, inp, fwdX, fwdZ, rightX, rightZ, true) && !hadQ) {
            this.bufferComboInput(f, inp);
          }
        } else {
          this.bufferComboInput(f, inp);
        }
        return;

      case 'attack':
        this.updateAttackState(f, inp, target, fwdX, fwdZ, rightX, rightZ);
        return;

      case 'recovery':
        f.x += f.vx * FIXED_DT;
        f.z += f.vz * FIXED_DT;
        f.vx *= 0.82;
        f.vz *= 0.82;
        // Dodge can cancel ANY skill's recovery (even off-route recovery)!
        if (inp.pressLT && f.dodgeCooldown <= 0) {
          this.startDodge(f, inp, fwdX, fwdZ, moveRightX, moveRightZ);
          return;
        }
        // If this was an ON-route cancel recovery, allow zero-lag next attack!
        if (!f.offRouteRecovery) {
          const hadQ = Boolean(f.comboInputQueue && f.comboInputQueue.length > 0);
          if (this.handleCombatInputs(f, inp, fwdX, fwdZ, rightX, rightZ, true)) {
            return;
          }
          if (!hadQ) this.bufferComboInput(f, inp);
        } else {
          this.bufferComboInput(f, inp);
        }
        if (f.stateFrame >= f.stateDuration) {
          f.state = 'idle';
          f.stateFrame = 0;
          f.offRouteRecovery = false;
        }
        return;

      case 'idle':
      case 'move':
      default:
        break;
    }

    // Lock-on facing rule: when lockOnEnabled, player stays facing locked enemy.
    // When lockOnEnabled is OFF, player rotates naturally toward movement direction!
    const moveMagForFacing = Math.hypot(inp.moveX, inp.moveY);
    if (f.isPlayerControlled && !this.lockOnEnabled) {
      if (moveMagForFacing > 0.14) {
        const mx = moveFwdX * inp.moveY + moveRightX * inp.moveX;
        const mz = moveFwdZ * inp.moveY + moveRightZ * inp.moveX;
        if (Math.hypot(mx, mz) > 0.05) {
          const desiredYaw = Math.atan2(mx, mz);
          f.yaw += normalizeAngle(desiredYaw - f.yaw) * 0.24;
        }
      }
    } else if (target && (f.isPlayerControlled || (this.mode !== 'training' && moveMagForFacing > 0.12))) {
      const desiredYaw = Math.atan2(toTargetX, toTargetZ);
      f.yaw += normalizeAngle(desiredYaw - f.yaw) * 0.34;
    }

    // Trigger Evolution picker OR segmented QTE mode via L3 (press left stick / keyboard F/V)
    if (inp.pressL3 && f.canTriggerEvo) {
      if (f.evoTier === 0 && f.evoRechooseReady && !f.evoTargetFamily) {
        f.evoPickActive = true;
        this.setLabel(f, '请按 X火 / Y雷 / B水 / A巫 指定进化神明!');
        return;
      }
      if (f.evoTier === 0 && f.evoRechooseReady && f.evoTargetFamily) {
        this.setLabel(f, `已指定 ${DEITY_NAMES[f.evoTargetFamily]} · 请先打完任意1套连招激活变身QTE!`);
        return;
      }
      this.startEvoQteSegment(f);
      return;
    }

    // Trigger Skill 4 (RT) QTE dial — unlocked after Tier-1 evolution!
    if (inp.pressRT) {
      if (f.evoTier >= 1 && f.skill4Cooldown <= 0) {
        this.startSkill4Qte(f);
        return;
      } else if (f.evoTier === 0) {
        this.setLabel(f, '需先按 L3(F) 进化解锁技能4!');
        this.emitCdBlocked(f, 'RT');
      } else {
        this.setLabel(f, `技能4冷却中 (${(f.skill4Cooldown / 60).toFixed(1)}s)`);
        this.emitCdBlocked(f, 'RT');
      }
    }

    // Dodge (LT) - no block in this game!
    if (inp.pressLT) {
      if (f.dodgeCooldown <= 0) {
        this.startDodge(f, inp, fwdX, fwdZ, moveRightX, moveRightZ);
        return;
      } else {
        this.setLabel(f, `闪避冷却中 (${(f.dodgeCooldown / 60).toFixed(1)}s)`);
        this.emitCdBlocked(f, 'LT');
      }
    }

    // Attack / Sequence dial inputs
    if (this.handleCombatInputs(f, inp, fwdX, fwdZ, rightX, rightZ, false)) {
      return;
    }

    // 3D movement with ROOT-MOTION stride-phase propulsion (push-off bursts, transition glides — NOT sliding!)
    const immobile = (f.zeusDomainFrames ?? 0) > 0 && !f.zeusDomainFreeMove;
    const mag = Math.hypot(inp.moveX, inp.moveY);
    if (mag > 0.12 && !immobile) {
      const n = Math.min(1, mag);
      const slowMult = (f.soulBurnFrames ?? 0) > 0 ? 0.65 : 1.0;
      const freq = form.family === 'water' ? 8.0 : form.family === 'fire' ? 6.4 : form.family === 'witch' ? 5.2 : 7.0;
      const prevPhase = f.walkPhase ?? 0;
      f.walkPhase = prevPhase + freq * FIXED_DT;
      // Stride push-off curve: peaks strongly when stance foot drives back, slows smoothly during step transfer!
      const stepPulse =
        form.family === 'witch'
          ? 1.0
          : 0.56 + 0.86 * Math.pow(0.5 + 0.5 * Math.sin(f.walkPhase * 2 - 0.5), 1.45);
      const speed = BASE_MOVE_SPEED * form.moveSpeedMult * n * slowMult * stepPulse;
      const mx = moveFwdX * inp.moveY + moveRightX * inp.moveX;
      const mz = moveFwdZ * inp.moveY + moveRightZ * inp.moveX;
      const mlen = Math.hypot(mx, mz) || 1;
      f.vx = (mx / mlen) * speed;
      f.vz = (mz / mlen) * speed;
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
      f.state = 'move';
    } else {
      f.vx *= 0.72;
      f.vz *= 0.72;
      f.state = 'idle';
    }
  }

  private emitCdBlocked(f: FighterState, key: string): void {
    this.shake = Math.max(this.shake, 0.14);
    this.emit({
      kind: 'cd_blocked',
      x: f.x,
      y: f.y + 2.0,
      z: f.z,
      colorHex: 0xfb7185,
      fighterId: f.id,
      text: key,
    });
  }

  private wouldContinueComboRoute(f: FighterState, skillId: SkillId): boolean {
    if (f.routeTimer <= 0) return false;
    const prevHist = this.routeHistories.get(f.id) ?? [];
    if (prevHist.length === 0) return false;
    return matchRouteCandidates([...prevHist, skillId], f.evoTier >= 2) !== null;
  }

  public canStartClash(f: FighterState): FighterState | null {
    if (this.clash || this.clashCooldown > 0 || this.roundStartTimer > 0 || this.winnerTeam !== -1) return null;
    if (f.isClone || f.state === 'ko' || f.state === 'hitstun' || f.state === 'launch' || f.state === 'knockdown' || f.state === 'transform' || f.state === 'qte_evo') {
      return null;
    }
    let best: FighterState | null = null;
    let bestDist = CLASH_RANGE;
    for (const o of this.fighters) {
      if (o.team === f.team || o.state === 'ko' || o.isClone) continue;
      const isStruck = o.state === 'hitstun' || o.state === 'launch' || o.paralysisStunFrames > 0 || o.flashFrames > 0;
      if (!isStruck) continue;
      const d = Math.hypot(o.x - f.x, o.z - f.z);
      if (d <= bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  }

  private tryStartClash(attacker: FighterState): boolean {
    const defender = this.canStartClash(attacker);
    if (!defender) return false;

    // Position fighters cleanly face-to-face at crisp dueling distance (2.6m)
    const dx = defender.x - attacker.x;
    const dz = defender.z - attacker.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    const midX = (attacker.x + defender.x) * 0.5;
    const midZ = (attacker.z + defender.z) * 0.5;
    const halfGap = 1.3;
    const clampArena = (x: number, z: number): [number, number] => {
      const len = Math.hypot(x, z);
      if (len > ARENA_RADIUS - 1.2) {
        const s = (ARENA_RADIUS - 1.2) / len;
        return [x * s, z * s];
      }
      return [x, z];
    };
    const [ax, az] = clampArena(midX - nx * halfGap, midZ - nz * halfGap);
    const [vx, vz] = clampArena(midX + nx * halfGap, midZ + nz * halfGap);

    attacker.x = ax;
    attacker.z = az;
    attacker.y = 0;
    attacker.vx = 0;
    attacker.vy = 0;
    attacker.vz = 0;
    attacker.yaw = Math.atan2(vx - ax, vz - az);
    attacker.state = 'idle';
    attacker.stateFrame = 0;
    attacker.activeSkill = null;
    attacker.pendingAutoFinisher = null;
    attacker.pendingJumpStrike = null;
    attacker.pendingWaterFollowup = null;
    attacker.thunderCharge = null;
    attacker.comboInputQueue = [];
    attacker.comboInputTimer = 0;
    attacker.clashRole = 'attacker';
    attacker.clashLocked = true;
    attacker.clashExecRoute = null;
    attacker.clashExecProgress = 0;
    attacker.targetId = defender.id;
    attacker.invulnFrames = 320;

    defender.x = vx;
    defender.z = vz;
    defender.y = 0;
    defender.vx = 0;
    defender.vy = 0;
    defender.vz = 0;
    defender.yaw = Math.atan2(ax - vx, az - vz);
    defender.state = 'hitstun';
    defender.stateFrame = 0;
    defender.stateDuration = CLASH_INTRO_FRAMES + CLASH_DUEL_FRAMES + 60;
    defender.activeSkill = null;
    defender.pendingAutoFinisher = null;
    defender.pendingJumpStrike = null;
    defender.pendingWaterFollowup = null;
    defender.thunderCharge = null;
    defender.escapeQte = null;
    defender.hitstunEscapeDelay = 0;
    defender.hitstunEscapeWindow = 0;
    defender.clashRole = 'defender';
    defender.clashLocked = true;
    defender.clashExecRoute = null;
    defender.clashExecProgress = 0;
    defender.targetId = attacker.id;
    defender.invulnFrames = 320;

    // Generate 3 random escape QTE keys + body/weapon anchors on attacker (hilt, blade_tip, eye, hand_l, hand_r)
    const pool: FaceButton[] = ['A', 'B', 'X', 'Y'];
    const defButtons: FaceButton[] = [];
    for (let i = 0; i < 3; i++) {
      let pick = pool[Math.floor(this.rand() * pool.length)];
      if (i > 0 && pick === defButtons[i - 1]) {
        pick = pool[(pool.indexOf(pick) + 1) % pool.length];
      }
      defButtons.push(pick);
    }
    const anchorPool: ClashAnchorSlot[] = ['hilt', 'blade_tip', 'eye', 'hand_r', 'hand_l'];
    const defAnchors: ClashAnchorSlot[] = [];
    for (let i = 0; i < 3; i++) {
      const idx = Math.floor(this.rand() * anchorPool.length);
      defAnchors.push(anchorPool.splice(idx, 1)[0]);
    }
    // 4 weak points on the guarding defender
    const atkAnchors: ClashAnchorSlot[] = ['eye', 'chest', 'hand_l', 'hand_r'];

    this.clash = {
      phase: 'intro',
      attackerId: attacker.id,
      defenderId: defender.id,
      timer: CLASH_INTRO_FRAMES,
      maxTimer: CLASH_INTRO_FRAMES,
      selectedRoute: null,
      atkButtons: [],
      atkIndex: 0,
      atkAnchors,
      defButtons,
      defIndex: 0,
      defAnchors,
      execHitsDone: 0,
      atkMissFlash: 0,
      defMissFlash: 0,
      lastShatterSlot: null,
      baseMidX: (ax + vx) * 0.5,
      baseMidZ: (az + vz) * 0.5,
      baseDirX: nx,
      baseDirZ: nz,
    };
    this.hitstopFrames = 0;
    this.slowMoFrames = 0;
    this.shake = 0.22;
    this.setLabel(attacker, '连招待读 · 破绽锁定!');
    this.setLabel(defender, '互相定身 · 准备脱身QTE!');
    this.emit({
      kind: 'clash_start',
      x: midX,
      y: 1.5,
      z: midZ,
      colorHex: 0xfde047,
      fighterId: attacker.id,
      targetId: defender.id,
      text: '连招待读!',
      scale: 1.5,
    });
    return true;
  }

  private clearClash(attacker?: FighterState, defender?: FighterState): void {
    if (attacker) {
      attacker.clashRole = null;
      attacker.clashLocked = false;
      attacker.clashExecRoute = null;
      attacker.clashExecProgress = 0;
      attacker.invulnFrames = Math.min(attacker.invulnFrames, 20);
    }
    if (defender) {
      defender.clashRole = null;
      defender.clashLocked = false;
      defender.clashExecRoute = null;
      defender.clashExecProgress = 0;
      defender.invulnFrames = Math.min(defender.invulnFrames, 36);
    }
    this.clash = null;
    this.clashCooldown = CLASH_COOLDOWN_FRAMES;
  }

  private stepClash(inputs: Record<string, PlayerInput>): void {
    const c = this.clash;
    if (!c) return;
    const atk = this.getFighter(c.attackerId);
    const def = this.getFighter(c.defenderId);
    if (!atk || !def || atk.state === 'ko' || def.state === 'ko') {
      this.clearClash(atk, def);
      return;
    }

    if (c.atkMissFlash > 0) c.atkMissFlash--;
    if (c.defMissFlash > 0) c.defMissFlash--;
    c.timer--;

    // Keep both fighters facing each other tightly during standoff
    atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
    def.yaw = Math.atan2(atk.x - def.x, atk.z - def.z);
    atk.y = 0;
    def.y = 0;
    atk.stateFrame++;
    def.stateFrame++;

    if (c.phase === 'intro') {
      if (c.timer <= 0) {
        c.phase = 'duel';
        c.timer = CLASH_DUEL_FRAMES;
        c.maxTimer = CLASH_DUEL_FRAMES;
        this.setLabel(atk, '按 A火 / B雷 / X水 / Y巫 选职业连招!');
        this.setLabel(def, '3s内按 3 键脱身!');
      }
      return;
    }

    if (c.phase === 'duel') {
      const aInp = inputs[atk.id] ?? emptyInput();
      const dInp = inputs[def.id] ?? emptyInput();
      const aBtn = this.getPressedFaceButton(aInp);
      const dBtn = this.getPressedFaceButton(dInp);

      // Process Defender 3-key escape QTE (appears one by one on attacker's hilt/blade/hand/eye)
      if (dBtn) {
        const expectedDef = c.defButtons[c.defIndex];
        if (dBtn === expectedDef) {
          c.defIndex++;
          this.emit({
            kind: 'qte_step',
            x: atk.x,
            y: 1.75,
            z: atk.z,
            colorHex: 0x38bdf8,
            fighterId: def.id,
            text: `破解 ${c.defIndex}/3`,
          });
          if (c.defIndex >= 3) {
            // Defender escapes faster than Attacker finishes 4 keys!
            // Attacker AUTOMATICALLY dodges away with ZERO dodge CD!
            const backX = -Math.sin(atk.yaw);
            const backZ = -Math.cos(atk.yaw);
            const midX = (atk.x + def.x) * 0.5;
            const midZ = (atk.z + def.z) * 0.5;
            this.clearClash(atk, def);
            atk.state = 'dodge';
            atk.stateFrame = 0;
            atk.stateDuration = 16;
            atk.dodgeCooldown = 0; // ZERO dodge cooldown!
            atk.invulnFrames = 24;
            atk.vx = backX * 26.0;
            atk.vz = backZ * 26.0;
            def.state = 'idle';
            def.stateFrame = 0;
            def.invulnFrames = 38;
            def.vx = -backX * 6.0;
            def.vz = -backZ * 6.0;
            this.shake = 0.25;
            this.setLabel(atk, '被脱身 · 自动闪避 (无CD)');
            this.setLabel(def, '脱身反制成功!');
            this.emit({
              kind: 'clash_escape',
              x: midX,
              y: 1.5,
              z: midZ,
              colorHex: 0x38bdf8,
              fighterId: def.id,
              targetId: atk.id,
              text: '脱身成功! 攻方自动闪避',
              scale: 1.5,
            });
            return;
          }
        } else {
          c.defMissFlash = 14;
          this.emit({ kind: 'clash_miss', x: def.x, y: 1.6, z: def.z, colorHex: 0xf43f5e, fighterId: def.id });
        }
      }

      // Process Attacker 4-key class combo QTE (1st key selects class route, next 3 random from ABXY)
      if (aBtn) {
        if (!c.selectedRoute) {
          const routeId = CLASH_ROUTE_BY_BUTTON[aBtn];
          const routeMeta = CLASH_ROUTES[routeId];
          const pool: FaceButton[] = ['A', 'B', 'X', 'Y'];
          const seq: FaceButton[] = [aBtn];
          for (let i = 0; i < 3; i++) {
            let pick = pool[Math.floor(this.rand() * pool.length)];
            if (pick === seq[seq.length - 1]) {
              pick = pool[(pool.indexOf(pick) + 1 + Math.floor(this.rand() * 2)) % pool.length];
            }
            seq.push(pick);
          }
          c.selectedRoute = routeId;
          c.atkButtons = seq;
          c.atkIndex = 1; // Shatters weak point #1!
          c.lastShatterSlot = c.atkAnchors[0];
          this.shake = Math.max(this.shake, 0.2);
          this.setLabel(atk, `破绽击碎 1/4 · ${routeMeta.shortName}!`);
          this.emit({
            kind: 'clash_shatter',
            x: def.x,
            y: 1.6,
            z: def.z,
            colorHex: routeMeta.accentHex,
            fighterId: atk.id,
            targetId: def.id,
            text: `破绽碎! ${routeMeta.shortName}`,
            scale: 1.3,
          });
        } else {
          const expectedAtk = c.atkButtons[c.atkIndex];
          const routeMeta = CLASH_ROUTES[c.selectedRoute];
          if (aBtn === expectedAtk) {
            c.lastShatterSlot = c.atkAnchors[c.atkIndex] ?? 'chest';
            c.atkIndex++;
            this.shake = Math.max(this.shake, 0.22 + c.atkIndex * 0.04);
            this.setLabel(atk, `破绽击碎 ${c.atkIndex}/4!`);
            this.emit({
              kind: 'clash_shatter',
              x: def.x,
              y: 1.3 + (c.atkIndex % 2) * 0.35,
              z: def.z,
              colorHex: routeMeta.accentHex,
              fighterId: atk.id,
              targetId: def.id,
              text: `破绽碎 ${c.atkIndex}/4!`,
              scale: 1.35,
            });
            if (c.atkIndex >= 4) {
              // Attacker WINS the clash -> enter independent class combo animation!
              c.phase = 'combo_exec';
              c.timer = CLASH_EXEC_FRAMES;
              c.maxTimer = CLASH_EXEC_FRAMES;
              c.execHitsDone = 0;
              atk.clashExecRoute = c.selectedRoute;
              def.clashExecRoute = c.selectedRoute;
              atk.clashExecProgress = 0;
              def.clashExecProgress = 0;
              // Grant evolution affinity & resonance for choosing this class combo!
              atk.resonance = Math.min(100, atk.resonance + 24);
              if (routeMeta.family === 'fire') atk.affinityFire += 14;
              else if (routeMeta.family === 'thunder') atk.affinityThunder += 14;
              else if (routeMeta.family === 'water') atk.affinityWater += 14;
              else if (routeMeta.family === 'witch') atk.affinityWitch += 14;
              if (atk.evoTier === 0 && atk.evoRechooseReady && atk.evoTargetFamily) {
                atk.evoRechooseReady = false;
                atk.resonance = 100;
              }
              this.setLabel(atk, `${routeMeta.name}!`);
              this.emit({
                kind: 'clash_win',
                x: def.x,
                y: 1.7,
                z: def.z,
                colorHex: routeMeta.accentHex,
                fighterId: atk.id,
                targetId: def.id,
                text: `${routeMeta.name}!`,
                scale: 1.7,
                routeId: c.selectedRoute,
              });
              return;
            }
          } else {
            c.atkMissFlash = 14;
            this.emit({ kind: 'clash_miss', x: atk.x, y: 1.6, z: atk.z, colorHex: 0xf43f5e, fighterId: atk.id });
          }
        }
      }

      if (c.timer <= 0) {
        // 3s expired without winner -> break mutually apart cleanly
        const backX = -Math.sin(atk.yaw);
        const backZ = -Math.cos(atk.yaw);
        this.clearClash(atk, def);
        atk.state = 'idle';
        atk.stateFrame = 0;
        def.state = 'idle';
        def.stateFrame = 0;
        atk.vx = backX * 7.5;
        atk.vz = backZ * 7.5;
        def.vx = -backX * 7.5;
        def.vz = -backZ * 7.5;
        this.emit({
          kind: 'clash_timeout',
          x: (atk.x + def.x) * 0.5,
          y: 1.5,
          z: (atk.z + def.z) * 0.5,
          colorHex: 0x94a3b8,
          text: '对峙解除',
        });
      }
      return;
    }

    // Phase 3: Independent Class Combo Execution Animation (4 TRUE contact hits over 2.3s!)
    const routeId = c.selectedRoute ?? 'alpha';
    const meta = CLASH_ROUTES[routeId];
    const p = 1 - c.timer / Math.max(1, c.maxTimer);
    atk.clashExecRoute = routeId;
    def.clashExecRoute = routeId;
    atk.clashExecProgress = p;
    def.clashExecProgress = p;

    // Drive REAL world-space contact positions relative to the saved duel axis!
    const mx = c.baseMidX ?? (atk.x + def.x) * 0.5;
    const mz = c.baseMidZ ?? (atk.z + def.z) * 0.5;
    const fx = c.baseDirX ?? 0;
    const fz = c.baseDirZ ?? 1;
    const rx = -fz;
    const rz = fx;
    const lerpN = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
    const smooth = (t: number) => {
      const k = Math.max(0, Math.min(1, t));
      return k * k * (3 - 2 * k);
    };
    const placeLocal = (f: FighterState, fwd: number, side: number, h: number) => {
      const wx = mx + fx * fwd + rx * side;
      const wz = mz + fz * fwd + rz * side;
      const dLen = Math.hypot(wx, wz);
      if (dLen > ARENA_RADIUS - 0.9) {
        const s = (ARENA_RADIUS - 0.9) / dLen;
        f.x = wx * s;
        f.z = wz * s;
      } else {
        f.x = wx;
        f.z = wz;
      }
      f.y = Math.max(0, h);
    };

    if (routeId === 'alpha') {
      // FIRE · 焚天断狱斩: charge straight in -> rising uppercut launch -> mid-air cross slashes -> meteor slam!
      if (p < 0.22) {
        const t = smooth(p / 0.22);
        placeLocal(atk, lerpN(-1.25, -0.02, t), 0, 0);
        placeLocal(def, lerpN(1.25, 0.95, t), 0, 0);
      } else if (p < 0.44) {
        const t = smooth((p - 0.22) / 0.22);
        placeLocal(atk, lerpN(-0.02, 0.08, t), lerpN(0, -0.25, t), lerpN(0, 1.05, t));
        placeLocal(def, lerpN(0.95, 1.05, t), 0, lerpN(0, 1.38, t));
      } else if (p < 0.66) {
        const t = smooth((p - 0.44) / 0.22);
        placeLocal(atk, lerpN(0.08, 0.16, t), lerpN(-0.25, 0.28, t), lerpN(1.05, 1.15, t));
        placeLocal(def, lerpN(1.05, 1.12, t), 0, lerpN(1.38, 1.25, t));
      } else if (p < 0.88) {
        const t = (p - 0.66) / 0.22;
        const arcY = t < 0.45 ? lerpN(1.15, 2.75, t / 0.45) : lerpN(2.75, 0, smooth((t - 0.45) / 0.55));
        placeLocal(atk, lerpN(0.16, 0.18, t), lerpN(0.28, 0, t), arcY);
        placeLocal(def, lerpN(1.12, 1.15, t), 0, t < 0.5 ? 1.25 : lerpN(1.25, 0, smooth((t - 0.5) / 0.5)));
      } else {
        placeLocal(atk, 0.18, 0, 0);
        placeLocal(def, 1.15, 0, 0);
      }
      atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
      def.yaw = Math.atan2(atk.x - def.x, atk.z - def.z);
    } else if (routeId === 'beta') {
      // THUNDER · 苍穹裂空闪: triangle Z-blink teleports around defender + sky dive plunge!
      placeLocal(def, 0.65, 0, p > 0.66 && p < 0.88 ? Math.sin(((p - 0.66) / 0.22) * Math.PI) * 0.55 : 0);
      if (p < 0.18) {
        placeLocal(atk, -1.55, 0, 0);
      } else if (p < 0.38) {
        // Blink to LEFT flank right against defender!
        placeLocal(atk, 0.68, -1.05, 0);
      } else if (p < 0.6) {
        // Blink to RIGHT flank right against defender!
        placeLocal(atk, 0.68, 1.05, 0);
      } else if (p < 0.78) {
        // Blink directly BEHIND defender!
        placeLocal(atk, 1.68, 0, 0);
      } else {
        // Blink HIGH ABOVE & DIVE straight down into front-center!
        const t = smooth((p - 0.78) / 0.12);
        placeLocal(atk, lerpN(0.62, -0.38, t), 0, lerpN(2.95, 0, t));
      }
      atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
      def.yaw = Math.atan2(atk.x - def.x, atk.z - def.z);
    } else if (routeId === 'gamma') {
      // WATER · 怒涛回澜旋: continuous 360° orbital dance hugging 1.08m around defender -> back-kick!
      placeLocal(def, 0.65, 0, 0);
      if (p < 0.22) {
        const t = smooth(p / 0.22);
        placeLocal(atk, lerpN(-1.25, -0.42, t), lerpN(0, -0.18, t), 0);
        atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
        def.yaw = Math.atan2(atk.x - def.x, atk.z - def.z);
      } else if (p < 0.66) {
        const orbitT = (p - 0.22) / 0.44;
        const ang = Math.PI + orbitT * Math.PI; // -fwd -> side -> straight behind (+fwd)
        const dist = 1.06;
        placeLocal(atk, 0.65 + Math.cos(ang) * dist, Math.sin(ang) * dist, Math.sin(orbitT * Math.PI) * 0.42);
        atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
        def.yaw = Math.atan2(fx, fz); // starts turning defender away!
      } else {
        // Right behind defender delivering back-kick & forward tidal blast!
        const t = smooth((p - 0.66) / 0.22);
        placeLocal(atk, lerpN(1.62, 1.48, t), 0, Math.sin(t * Math.PI) * 0.35);
        placeLocal(def, lerpN(0.65, 0.15, t), 0, 0);
        atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
        // Victim faces AWAY from water god!
        def.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
      }
    } else {
      // WITCH · 冥月噬魂阵: levitates victim 1.8m high while casting orbs from 2.9m, then swoops in for scythe reap!
      const defY = p < 0.2 ? lerpN(0, 1.75, smooth(p / 0.2)) : p < 0.86 ? 1.75 : lerpN(1.75, 0, smooth((p - 0.86) / 0.14));
      placeLocal(def, 0.65, 0, defY);
      if (p < 0.68) {
        const t = smooth(p / 0.25);
        placeLocal(atk, lerpN(-1.3, -2.15, t), 0, lerpN(0.25, 1.05, t));
      } else if (p < 0.88) {
        // Rapid occult swoop straight into 1.05m mid-air contact beside defender for reaping scythe!
        const t = smooth((p - 0.68) / 0.16);
        placeLocal(atk, lerpN(-2.15, -0.35, t), lerpN(0, 0.35, t), lerpN(1.05, 1.62, t));
      } else {
        const t = smooth((p - 0.88) / 0.12);
        placeLocal(atk, -0.35, 0.35, lerpN(1.62, 0.25, t));
      }
      atk.yaw = Math.atan2(def.x - atk.x, def.z - atk.z);
      def.yaw = Math.atan2(atk.x - def.x, atk.z - def.z);
    }

    const hitPoints = [0.22, 0.44, 0.66, 0.88];
    const nextHitIdx = c.execHitsDone;
    if (nextHitIdx < hitPoints.length && p >= hitPoints[nextHitIdx]) {
      const dmg = Math.round(meta.hitDamages[nextHitIdx] * FORMS[atk.form].damageMult);
      def.hp = Math.max(0, def.hp - dmg);
      def.flashFrames = 12;
      atk.comboCount++;
      atk.comboResetTimer = 180;
      c.execHitsDone++;
      this.shake = Math.max(this.shake, 0.3 + nextHitIdx * 0.12);
      // Elemental status on final strike
      if (nextHitIdx === 3) {
        if (meta.family === 'fire') def.burnFrames = Math.max(def.burnFrames, 240);
        else if (meta.family === 'thunder') def.paralysisStunFrames = Math.max(def.paralysisStunFrames, 54);
        else if (meta.family === 'witch') def.soulBurnFrames = Math.max(def.soulBurnFrames ?? 0, 270);
      }
      this.emit({
        kind: nextHitIdx === 3 ? 'launch' : 'hit',
        x: def.x,
        y: def.y + 1.15 + (nextHitIdx % 2) * 0.3,
        z: def.z,
        colorHex: meta.accentHex,
        fighterId: atk.id,
        targetId: def.id,
        text: `${meta.hitLabels[nextHitIdx]} -${dmg}`,
        scale: nextHitIdx === 3 ? 1.85 : 1.32,
        routeId,
        hitStep: nextHitIdx,
      });
    }

    if (c.timer <= 0) {
      const fx = Math.sin(atk.yaw);
      const fz = Math.cos(atk.yaw);
      this.clearClash(atk, def);
      atk.state = 'idle';
      atk.stateFrame = 0;
      if (def.hp <= 0) {
        def.state = 'ko';
        def.stateFrame = 0;
        def.vy = 7.2;
        def.vx = fx * 11.5;
        def.vz = fz * 11.5;
        this.emit({ kind: 'ko', x: def.x, y: 1.5, z: def.z, colorHex: 0xf43f5e, text: 'KO!', scale: 2.0 });
      } else if (meta.family === 'water') {
        // Water combo ends knocking victim forward facing AWAY!
        def.state = 'hitstun';
        def.stateFrame = 0;
        def.stateDuration = 54;
        def.hitReact = 'stagger_fwd';
        def.hitDirX = 0;
        def.hitDirZ = -1;
        def.vx = fx * 15.5;
        def.vz = fz * 15.5;
      } else {
        def.state = 'launch';
        def.stateFrame = 0;
        this.setHitReaction(def, 'launch_blast', atk.x, atk.z);
        def.vy = 7.8;
        def.vx = fx * 12.2;
        def.vz = fz * 12.2;
      }
      // Match victory check happens on next tick naturally
    }
  }

  private hasStunnedEnemy(f: FighterState): boolean {
    if (f.attackHitIds.length > 0) return true;
    return this.fighters.some(
      (o) =>
        o.team !== f.team &&
        o.state !== 'ko' &&
        (o.state === 'hitstun' || o.state === 'launch' || o.paralysisStunFrames > 0),
    );
  }

  private bufferComboInput(f: FighterState, inp: PlayerInput): void {
    // Only record pre-inputs while an opponent is actually struck / stunned / launched!
    if (!this.hasStunnedEnemy(f)) return;
    const pushQ = (b: 'A' | 'X' | 'Y' | 'B') => {
      if (!f.comboInputQueue) f.comboInputQueue = [];
      if (f.comboInputQueue.length < 8) {
        f.comboInputQueue.push(b);
        f.comboInputTimer = 150; // 2.5s rolling window reset on each queued button!
      }
    };
    if (inp.pressA) pushQ('A');
    if (inp.pressX) pushQ('X');
    if (inp.pressY) pushQ('Y');
    if (inp.pressB) pushQ('B');
  }

  private handleCombatInputs(
    f: FighterState,
    inp: PlayerInput,
    _fwdX: number,
    _fwdZ: number,
    _rightX: number,
    _rightZ: number,
    isCancelWindow: boolean,
  ): boolean {
    const dirMod = this.getDirMod(inp.moveX, inp.moveY);
    const isCounter = f.counterWindow > 0;

    // Strict FIFO pre-input queue: NEVER let a fresh key jump ahead of earlier queued keys!
    // If anything is already queued, append live presses to the tail first, then ALWAYS pop the head.
    let effInp = inp;
    let fromQueue = false;
    const hasQueue = Boolean(f.comboInputQueue && f.comboInputQueue.length > 0);
    if (hasQueue) {
      this.bufferComboInput(f, inp);
      const nextBtn = f.comboInputQueue!.shift()!;
      f.comboInputTimer = f.comboInputQueue!.length > 0 ? 150 : 0;
      effInp = {
        ...inp,
        pressA: nextBtn === 'A',
        pressX: nextBtn === 'X',
        pressY: nextBtn === 'Y',
        pressB: nextBtn === 'B',
      };
      fromQueue = true;
    }

    // 1. Direct skill buttons: per-deity built-in CD when standalone, IGNORED when continuing a combo route!
    // Witch exception: S1 summons a shadow clone (HP 20); unavailable while alive, 20s CD starts AFTER death!
    if (effInp.pressX) {
      const isWitchSummon = FORMS[f.form].family === 'witch';
      if (isWitchSummon && this.getLivingClone(f.id)) {
        this.setLabel(f, '复制体在场中 (击杀后进入20s CD)');
        this.emitCdBlocked(f, 'X');
        return false;
      }
      const bypassCd = !isWitchSummon && (isCounter || this.wouldContinueComboRoute(f, 'S1_RANGED'));
      if (f.skill1Cooldown > 0 && !bypassCd) {
        this.setLabel(f, isWitchSummon ? `复制体冷却中 (${(f.skill1Cooldown / 60).toFixed(1)}s)` : `技1冷却中 (${(f.skill1Cooldown / 60).toFixed(1)}s)`);
        this.emitCdBlocked(f, 'X');
        return false;
      }
      if (isCounter) f.counterWindow = 0;
      if (!isWitchSummon) {
        f.skill1Cooldown = resolveSkillDef('S1_RANGED', f.form).cooldownFrames ?? SKILL_COOLDOWN_FRAMES;
      }
      this.startAttack(f, isCounter ? 'C1_RANGED' : 'S1_RANGED', dirMod, isCancelWindow || fromQueue);
      return true;
    }
    if (effInp.pressY) {
      const bypassCd = isCounter || this.wouldContinueComboRoute(f, 'S2_PARRY');
      if (f.skill2Cooldown > 0 && !bypassCd) {
        this.setLabel(f, `技2冷却中 (${(f.skill2Cooldown / 60).toFixed(1)}s)`);
        this.emitCdBlocked(f, 'Y');
        return false;
      }
      if (isCounter) f.counterWindow = 0;
      f.skill2Cooldown = 0; // Y parry has NO cooldown!
      this.startAttack(f, isCounter ? 'C2_PARRY' : 'S2_PARRY', dirMod, isCancelWindow || fromQueue);
      return true;
    }
    if (effInp.pressB) {
      const dragonFreeDash = (f.dragonFormFrames ?? 0) > 0 && FORMS[f.form].family === 'water';
      const bypassCd = dragonFreeDash || isCounter || this.wouldContinueComboRoute(f, 'S3_DASH');
      if (f.skill3Cooldown > 0 && !bypassCd) {
        this.setLabel(f, `技3冷却中 (${(f.skill3Cooldown / 60).toFixed(1)}s)`);
        this.emitCdBlocked(f, 'B');
        return false;
      }
      if (isCounter) f.counterWindow = 0;
      if (!dragonFreeDash) {
        f.skill3Cooldown = resolveSkillDef('S3_DASH', f.form).cooldownFrames ?? DASH_COOLDOWN_FRAMES;
      }
      this.startAttack(f, isCounter ? 'C3_DASH' : 'S3_DASH', dirMod, isCancelWindow || fromQueue);
      return true;
    }

    // 2. Single normal attack button A:
    // After Perfect Dodge (counterWindow > 0), the FIRST A of ABX performs a BLUE-FLASH LEAP to enemy's face!
    // (Blue-flash has priority < Parry so Y/I blocks & ripostes it; dodging during blue-flash grants ABX counter!)
    if (effInp.pressA) {
      if (isCounter && f.aChainStep === 0 && !f.pendingJumpStrike) {
        f.aChainStep = 1;
        f.aChainTimer = 180;
        f.blueFlashFrames = 26;
        f.vy = 7.4;
        f.state = 'attack';
        f.stateFrame = 0;
        f.stateDuration = 28;
        f.activeSkill = 'A1';
        f.activeStartup = 22;
        f.pendingJumpStrike = { timer: 22, targetId: f.targetId, isBlueCounter: true };
        f.counterWindow = Math.max(f.counterWindow, 90);
        this.emit({
          kind: 'red_flash',
          x: f.x,
          y: f.y + 1.9,
          z: f.z,
          colorHex: 0x38bdf8,
          fighterId: f.id,
          text: '蓝光! 跃击反打',
          scale: 1.25,
        });
        return true;
      }
      const nextStep = f.aChainTimer > 0 && f.aChainStep < 3 ? f.aChainStep + 1 : 1;
      const skillId: SkillId = nextStep === 1 ? 'A1' : nextStep === 2 ? 'A2' : 'A3';
      f.aChainStep = nextStep;
      f.aChainTimer = 180; // 3.0s normal chain memory!
      this.startAttack(f, skillId, dirMod, isCancelWindow);
      return true;
    }

    return false;
  }

  private startAttack(
    f: FighterState,
    skillId: SkillId,
    dirMod: DirectionMod,
    _isCancel: boolean,
  ): void {
    const form = FORMS[f.form];
    const def = resolveSkillDef(skillId, f.form);

    // Check preset combo route matching across ALL candidate routes simultaneously!
    // (So routes sharing the same A1 starter — α, β, and γ — all branch cleanly!)
    let onRoute = true;
    let routeCompleted = false;
    let routeFinisher: SkillId | null = null;
    let routeStepNow = 0;
    let routeSwitchedLabel: string | null = null;
    if (!def.isFinisher && !def.isCounter) {
      const isTier2 = f.evoTier >= 2;
      const prevHist = f.routeTimer > 0 ? this.routeHistories.get(f.id) ?? [] : [];
      const tryHist = [...prevHist, skillId];
      let matched = matchRouteCandidates(tryHist, isTier2);
      let finalHist = tryHist;

      if (!matched && prevHist.length > 0) {
        // Fallback: check if this single move starts a fresh route from step 0
        const fresh = matchRouteCandidates([skillId], isTier2);
        if (fresh) {
          matched = fresh;
          finalHist = [skillId];
        }
      }

      if (matched) {
        const route = matched.route;
        f.routeId = route.id;
        f.routeStepIndex = finalHist.length;
        f.routeTimer = 95;
        onRoute = true;
        routeStepNow = finalHist.length;
        if (matched.completed) {
          routeCompleted = true;
          routeFinisher = route.finisher;
          f.routeId = null;
          f.routeStepIndex = 0;
          f.routeTimer = 0;
          this.routeHistories.delete(f.id);
          // Defer evolution progress until the combo finisher ACTUALLY lands on an opponent!
          const targetFam = ROUTE_TARGET_FAMILY[route.id];
          if (f.evoTier === 0 && f.evoRechooseReady && f.evoTargetFamily) {
            this.pendingRouteEvoReward.set(f.id, 'rechoose_picked');
          } else if (targetFam) {
            this.pendingRouteEvoReward.set(f.id, targetFam);
          }
          // Team Witch clone synergy: finishing ANY combo route coordinates allied clones (works in 2v2!)
          if (!f.isClone) {
            this.triggerTeamCloneSynergy(f);
          }
          this.emit({
            kind: 'route_finish',
            x: f.x,
            y: f.y + 2.0,
            z: f.z,
            colorHex: route.accentHex,
            fighterId: f.id,
            text: `${route.name}!`,
            routeId: route.id,
          });
        } else {
          this.routeHistories.set(f.id, finalHist);
          this.emit({
            kind: 'route_step',
            x: f.x,
            y: f.y + 1.8,
            z: f.z,
            colorHex: route.accentHex,
            fighterId: f.id,
            text: `${route.name} (${finalHist.length}/${route.steps.length})`,
          });
        }
      } else {
        // Truly off-route: incurs noticeable recovery lag!
        onRoute = false;
        f.routeId = null;
        f.routeStepIndex = 0;
        f.routeTimer = 0;
        this.routeHistories.delete(f.id);
      }
    }

    // Keep routeSwitchedLabel referenced cleanly
    void routeSwitchedLabel;
    // Step 1 (starter) keeps its clear reactable windup; once INSIDE a combo route (Step 2+ or auto-finisher),
    // BOTH startup AND recovery vanish for seamless, high-speed chained execution!
    const inComboChain = Boolean(def.isFinisher || (onRoute && routeStepNow >= 2));

    // Reset A-chain whenever a sequence skill or finisher executes so routes like β (A → 技3 → A → 技1) chain cleanly!
    if (!skillId.startsWith('A')) {
      f.aChainStep = 0;
      f.aChainTimer = 0;
    }

    const speedMult = form.attackSpeedMult;
    const isNormalMove = skillId === 'A1' || skillId === 'A2' || skillId === 'A3';
    const isThunderChargeMove =
      !inComboChain &&
      form.family === 'thunder' &&
      (skillId === 'S1_RANGED' || skillId === 'C1_RANGED' || skillId === 'S3_DASH' || skillId === 'C3_DASH');
    // Fast snappy Water vs weighty Fire/Thunder; inside combo routes, steps fire swiftly (4f startup, crisp 0.84x active)!
    const startup = isThunderChargeMove
      ? 90
      : inComboChain && !isNormalMove
        ? 4
        : inComboChain
          ? Math.max(4, Math.round(def.startup / speedMult) - 2)
          : Math.max(isNormalMove ? 4 : 10, Math.round(def.startup / speedMult));
    const rawActive = Math.max(isNormalMove ? 9 : 13, Math.round(def.active / speedMult));
    const active = inComboChain ? Math.max(8, Math.round(rawActive * 0.84)) : rawActive;

    f.state = 'attack';
    f.stateFrame = 0;
    f.stateDuration = startup + active;
    f.activeSkill = skillId;
    f.activeDirMod = dirMod;
    f.activeStartup = startup;
    f.inComboChain = inComboChain;
    f.attackHitIds = [];
    f.lastMoveWasOnRoute = onRoute;
    f.pendingAutoFinisher = routeCompleted ? routeFinisher : null;

    if (inComboChain) {
      this.emit({
        kind: 'combo_chain',
        x: f.x,
        y: f.y + 1.25,
        z: f.z,
        colorHex: form.tier > 0 ? form.accentHex : 0xfde047,
        fighterId: f.id,
        scale: def.isFinisher ? 1.55 : 1.05,
        routeId: f.routeId ?? undefined,
      });
    }

    // Inside a combo route, Y (S2_PARRY) becomes an OFFENSIVE lunging bash strike (NO passive parry stance)!
    if (!inComboChain && (skillId === 'S2_PARRY' || skillId === 'C2_PARRY')) {
      f.parryFrames = Math.max(PARRY_STANCE_FRAMES, startup + active + 6);
    } else {
      f.parryFrames = 0;
    }

    // Team Witch clone synergy: ANY allied fighter (self OR 2v2 teammate!) using parry/dash coordinates clones!
    if (
      !f.isClone &&
      (skillId === 'S2_PARRY' || skillId === 'S3_DASH' || skillId === 'C2_PARRY' || skillId === 'C3_DASH')
    ) {
      this.triggerTeamCloneSynergy(f);
    }

    // Clear stale water bonus if another attack replaces it
    if (skillId !== 'A1') {
      this.waterStepBonusHitstun.delete(f.id);
    }

    // Face target immediately on attack start (only when locked on or AI!)
    const target = this.getFighter(f.targetId);
    if (target && (!f.isPlayerControlled || this.lockOnEnabled)) {
      f.yaw = Math.atan2(target.x - f.x, target.z - f.z);
    }

    // Red-flash warnings & Thunder 1.5s uninterruptible charge window (skipped inside combo chains for zero-drop flow!)
    if (!inComboChain && (skillId === 'S3_DASH' || skillId === 'C3_DASH') && form.family === 'thunder') {
      f.thunderCharge = { skill: 'B', frame: 0, maxFrames: 90 };
      f.redFlashFrames = 90;
      f.vy = 11.2;
      f.pendingJumpStrike = { timer: 90, targetId: f.targetId };
      this.emit({ kind: 'red_flash', x: f.x, y: f.y + 1.9, z: f.z, colorHex: 0xef4444, fighterId: f.id, text: '蓄力1.5s! 天雷跃击 (闪避返CD)' });
    } else if (!inComboChain && (skillId === 'S1_RANGED' || skillId === 'C1_RANGED') && form.family === 'water') {
      f.redFlashFrames = 60;
      this.emit({ kind: 'red_flash', x: f.x, y: f.y + 1.7, z: f.z, colorHex: 0xef4444, fighterId: f.id, text: '红光! 仅可闪避' });
    } else if (!inComboChain && (skillId === 'S1_RANGED' || skillId === 'C1_RANGED') && form.family === 'thunder') {
      f.thunderCharge = { skill: 'X', frame: 0, maxFrames: 90 };
      this.setLabel(f, '雷掌蓄力 1.5s (霸体 · 闪避返CD)');
    }

    // Water T2 Dragon Form: EVERY attack shoots a 3-body-length water dragon wave!
    if ((f.dragonFormFrames ?? 0) > 0 && form.family === 'water' && form.tier >= 2 && skillId !== 'S4_POSEIDON') {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: f.id,
        team: f.team,
        x: f.x + fx * 1.1,
        y: f.y + 1.2,
        z: f.z + fz * 1.1,
        vx: fx * 18.0,
        vz: fz * 18.0,
        radius: 1.05,
        damage: 14,
        hitstun: 36,
        launches: false,
        life: 16, // ~3 body lengths forward!
        colorHex: 0x22d3ee,
        family: 'water',
        tier: 2,
        style: 'wave',
        isWaterDragon: true,
      });
    }

    // Witch B: stand still in place and fire 5 purple-white homing breakable orbs from chest!
    if ((skillId === 'S3_DASH' || skillId === 'C3_DASH') && form.family === 'witch') {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      const rx = -fz;
      const rz = fx;
      for (let i = 0; i < 5; i++) {
        const ang = (i - 2) * 0.42;
        const spd = BASE_MOVE_SPEED * 2.0;
        const vx = (fx * Math.cos(ang) + rx * Math.sin(ang)) * spd;
        const vz = (fz * Math.cos(ang) + rz * Math.sin(ang)) * spd;
        this.projectiles.push({
          id: this.nextProjId++,
          ownerId: f.id,
          team: f.team,
          x: f.x + fx * 0.9 + rx * (i - 2) * 0.35,
          y: f.y + 1.35 + (Math.random() - 0.5) * 0.4,
          z: f.z + fz * 0.9 + rz * (i - 2) * 0.35,
          vx,
          vz,
          radius: 0.48,
          damage: 10,
          hitstun: 26,
          launches: false,
          life: 240,
          colorHex: 0xa855f7,
          family: 'witch',
          tier: form.tier,
          style: 'summon',
          homing: true,
          breakable: true,
        });
      }
      f.vx = 0;
      f.vz = 0;
      this.setLabel(f, '幽魂光球×5 (追踪·可击碎)');
    }

    // Apply directional lunge tweaks:
    // B-Dash (S3_DASH / C3_DASH) ALWAYS rushes straight toward the locked opponent's face (except Witch orb cast & Thunder leap)!
    let lunge = def.lungeSpeed;
    if (inComboChain && skillId === 'S1_RANGED') lunge = 4.5;
    else if (inComboChain && skillId === 'S2_PARRY') lunge = 14.5;

    const isDashCast = skillId === 'S3_DASH' || skillId === 'C3_DASH';
    if (isDashCast && (form.family === 'witch' || form.family === 'thunder')) {
      f.vx = 0;
      f.vz = 0;
    } else if (isDashCast) {
      const t = this.getFighter(f.targetId);
      let fx = Math.sin(f.yaw);
      let fz = Math.cos(f.yaw);
      if (t && t.state !== 'ko') {
        const dx = t.x - f.x;
        const dz = t.z - f.z;
        const dlen = Math.hypot(dx, dz) || 1;
        fx = dx / dlen;
        fz = dz / dlen;
        f.yaw = Math.atan2(fx, fz);
      }
      f.vx = fx * Math.abs(lunge);
      f.vz = fz * Math.abs(lunge);
    } else {
      if (dirMod === 'forward') lunge *= 1.32;
      else if (dirMod === 'back') lunge *= -0.55;
      else if (dirMod === 'side') lunge *= 0.8;

      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      const rx = -fz;
      const rz = fx;
      const sideStrafe = dirMod === 'side' ? (this.tick % 2 === 0 ? 4.2 : -4.2) : 0;
      f.vx = fx * lunge + rx * sideStrafe;
      f.vz = fz * lunge + rz * sideStrafe;
    }

    const dirTag = dirMod === 'neutral' ? '' : dirMod === 'forward' ? '·前突' : dirMod === 'back' ? '·后撤' : '·侧闪';
    const chainTag = inComboChain ? ' [瞬发连]' : !onRoute ? ' [破绽]' : '';
    this.setLabel(f, routeSwitchedLabel ?? `${def.name}${dirTag}${chainTag}`);
  }

  private updateAttackState(
    f: FighterState,
    inp: PlayerInput,
    _target: FighterState | undefined,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
  ): void {
    const def = f.activeSkill ? resolveSkillDef(f.activeSkill, f.form) : null;
    if (!def) {
      f.state = 'idle';
      return;
    }

    const form = FORMS[f.form];
    const startup = f.activeStartup || Math.max(10, Math.round(def.startup / form.attackSpeedMult));
    const active = Math.max(13, Math.round(def.active / form.attackSpeedMult));

    // Move during lunge phase (keep forward dash active during attack frames!)
    f.x += f.vx * FIXED_DT;
    f.z += f.vz * FIXED_DT;
    const drag = f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH' ? 0.92 : 0.84;
    f.vx *= drag;
    f.vz *= drag;

    // Ranged projectile / summon clone skills trigger at the start of active frames!
    if ((f.activeSkill === 'S1_RANGED' || f.activeSkill === 'C1_RANGED') && f.stateFrame === startup) {
      if (f.thunderCharge?.skill === 'X') {
        f.thunderCharge = null;
        this.emit({ kind: 'thunder_hazard', x: f.x, y: f.y + 1.3, z: f.z, colorHex: 0x7dd3fc, fighterId: f.id, text: '雷掌释放!', scale: 1.7 });
      }
      if (def.rangedBehavior === 'summon') {
        const fx = Math.sin(f.yaw);
        const fz = Math.cos(f.yaw);
        this.spawnWitchClone(f, f.x + fx * 1.9, f.z + fz * 1.9);
      } else {
        this.spawnProjectile(f, def);
      }
    }

    // Fire B: leave lingering 4s flame trail (12 dmg/s) along dash path!
    if (
      (f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH') &&
      form.family === 'fire' &&
      f.stateFrame >= startup &&
      f.stateFrame % 4 === 0
    ) {
      this.hazards.push({
        id: this.nextHazardId++,
        ownerId: f.id,
        team: f.team,
        x: f.x,
        z: f.z,
        radius: form.tier >= 2 ? 1.55 : 1.25,
        life: 240, // 4.0s
        maxLife: 240,
        kind: 'fire_trail',
        tickTimer: 0,
        dmg: 12,
      });
    }

    // Skill 4 (RT) V2 deity ultimates!
    if (f.activeSkill === 'S4_PROMETHEUS' && f.stateFrame === startup) {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      const steps = form.tier >= 2 ? 4 : 3;
      for (let k = 1; k <= steps; k++) {
        this.hazards.push({
          id: this.nextHazardId++,
          ownerId: f.id,
          team: f.team,
          x: f.x + fx * k * 1.9,
          z: f.z + fz * k * 1.9,
          radius: form.tier >= 2 ? 2.2 : 1.65,
          life: form.tier >= 2 ? 180 : 120,
          maxLife: form.tier >= 2 ? 180 : 120,
          kind: 'lava_fissure',
          tickTimer: 0,
          dmg: form.tier >= 2 ? 22 : 16,
        });
      }
      this.setLabel(f, form.tier >= 2 ? '熔核裂谷!' : '岩浆地裂!');
    } else if (f.activeSkill === 'S4_POSEIDON' && f.stateFrame === startup) {
      f.dragonFormFrames = 300; // 5.0s Dragon Form: dash zero-CD + ALL skills zero recovery!
      this.setLabel(f, form.tier >= 2 ? '化身游龙(5s·水龙赋能)!' : '化身游龙(5s·无CD无后摇)!');
    } else if (f.activeSkill === 'S4_ZEUS' && f.stateFrame === startup) {
      const isT2 = form.tier >= 2;
      f.zeusDomainFrames = 300; // 5.0s
      f.zeusDomainFreeMove = isT2;
      this.hazards.push({
        id: this.nextHazardId++,
        ownerId: f.id,
        team: f.team,
        x: f.x,
        z: f.z,
        radius: isT2 ? 4.8 : 3.6, // 4 body lengths (T2) / 3 body lengths (T1)
        life: 300, // 5.0s
        maxLife: 300,
        kind: 'zeus_domain',
        tickTimer: 0,
        dmg: isT2 ? 14 : 9,
      });
      this.setLabel(f, isT2 ? '雷狱天域(4身位·可移动)!' : '雷霆领域(3身位·6键脱身)!');
    } else if (f.activeSkill === 'S4_HECATE' && f.stateFrame === startup) {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      let clone = this.getLivingClone(f.id);
      if (!clone) {
        this.spawnWitchClone(f, f.x + fx * 1.9, f.z + fz * 1.9);
        clone = this.getLivingClone(f.id);
      }
      if (clone) {
        const others: ('fire' | 'thunder' | 'water')[] = ['fire', 'thunder', 'water'];
        const pick = others[Math.floor(this.rand() * others.length)];
        const t = form.tier >= 2 ? 2 : 1;
        const formMap: Record<'fire' | 'thunder' | 'water', FormId> = {
          fire: t === 2 ? 'prometheus_2' : 'prometheus_1',
          thunder: t === 2 ? 'zeus_2' : 'zeus_1',
          water: t === 2 ? 'poseidon_2' : 'poseidon_1',
        };
        clone.cloneOrigForm = f.form;
        clone.form = formMap[pick];
        clone.cloneMorphFrames = 720; // 12.0s!
        clone.maxHp = 100; // 100 HP during ultimate morph!
        clone.hp = 100;
        this.emit({ kind: 'witch_summon', x: clone.x, y: clone.y + 1.5, z: clone.z, colorHex: DEITY_COLORS[pick], fighterId: f.id, text: `分身化形·${DEITY_NAMES[pick]} (100HP)!`, scale: 1.4 });
      }
      this.triggerTeamCloneSynergy(f);
    }

    // Active melee hitbox frames — A2 starts at startup+3 (easeOutCubic ≈ 42% up-swing, RIGHT across chest!)
    const isNormal = f.activeSkill === 'A1' || f.activeSkill === 'A2' || f.activeSkill === 'A3';
    const isA2Move = f.activeSkill === 'A2';
    const isDashMove = f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH';
    const hitStart = isA2Move
      ? startup + 3
      : isNormal
        ? startup + 1
        : startup;
    const hitEnd = isA2Move
      ? startup + Math.floor(active * 0.82)
      : isNormal
        ? startup + Math.floor(active * 0.72)
        : startup + active;

    // B-Dash (S3_DASH / C3_DASH): intercept enemy on contact -> STOP dashing & perform immediate cleave!
    if (isDashMove && f.stateFrame >= startup && f.attackHitIds.length === 0) {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      for (const victim of this.fighters) {
        if (victim.team === f.team || victim.state === 'ko' || victim.invulnFrames > 0) continue;
        if (victim.state === 'knockdown' || victim.state === 'wakeup') continue;
        const dx = victim.x - f.x;
        const dz = victim.z - f.z;
        const dist = Math.hypot(dx, dz);
        const fwdDist = dx * fx + dz * fz;
        if (dist <= 1.85 && fwdDist >= -0.35) {
          // Encountered enemy -> brake dash IMMEDIATELY, cleave right here!
          f.vx = 0;
          f.vz = 0;
          f.attackHitIds.push(victim.id);
          const hp = { x: victim.x - fx * 0.28, y: victim.y + 1.28, z: victim.z - fz * 0.28 };
          this.applyHit(f, victim, def, fx, fz, hp);
          f.stateDuration = Math.min(f.stateDuration, f.stateFrame + 8);
          break;
        }
      }
    }

    // Standalone Y/I parry guard is strictly DEFENSIVE (never whiffs an offensive hitbox before blocking!);
    // keep parryFrames alive throughout the entire windup & hold + allow slow guarded movement & target tracking!
    const isStandaloneParry =
      !f.inComboChain && (f.activeSkill === 'S2_PARRY' || f.activeSkill === 'C2_PARRY');
    if (isStandaloneParry) {
      if (inp.holdY && f.parryFrames < 4) f.parryFrames = 4;
      if (_target && (f.isPlayerControlled ? this.lockOnEnabled : true)) {
        const dyaw = Math.atan2(_target.x - f.x, _target.z - f.z);
        f.yaw += normalizeAngle(dyaw - f.yaw) * 0.38;
      }
      const gMag = Math.hypot(inp.moveX, inp.moveY);
      const immobileParry = (f.zeusDomainFrames ?? 0) > 0 && !f.zeusDomainFreeMove;
      if (gMag > 0.12 && !immobileParry) {
        const camYaw = inp.camYaw ?? 0;
        const mfx = Math.sin(camYaw);
        const mfz = Math.cos(camYaw);
        const mrx = -mfz;
        const mrz = mfx;
        const mx = mfx * inp.moveY + mrx * inp.moveX;
        const mz = mfz * inp.moveY + mrz * inp.moveX;
        const mlen = Math.hypot(mx, mz) || 1;
        const gSpd = BASE_MOVE_SPEED * form.moveSpeedMult * 0.6 * Math.min(1, gMag);
        f.vx = (mx / mlen) * gSpd;
        f.vz = (mz / mlen) * gSpd;
      }
    }

    if (
      !isDashMove &&
      !isStandaloneParry &&
      f.activeSkill !== 'S1_RANGED' &&
      f.activeSkill !== 'C1_RANGED' &&
      f.stateFrame >= hitStart &&
      f.stateFrame <= hitEnd
    ) {
      this.checkAttackHits(f, def);
    }

    // Seamless cancel as soon as a hit confirms OR projectile launches OR late active frames!
    const hitConfirmed = f.attackHitIds.length > 0;
    const projLaunched =
      (f.activeSkill === 'S1_RANGED' || f.activeSkill === 'C1_RANGED') && f.stateFrame >= startup + 1;
    // Thunder 1.5s charge: dodge-cancel ANY time to abort & refund 60% of that skill's cooldown!
    if (f.thunderCharge && inp.pressLT && f.dodgeCooldown <= 0) {
      const chSkill = f.thunderCharge.skill;
      if (chSkill === 'X') {
        f.skill1Cooldown = Math.round(f.skill1Cooldown * 0.4);
      } else {
        f.skill3Cooldown = Math.round(f.skill3Cooldown * 0.4);
      }
      f.thunderCharge = null;
      f.pendingJumpStrike = null;
      f.redFlashFrames = 0;
      f.activeSkill = null;
      f.pendingAutoFinisher = null;
      f.inComboChain = false;
      this.emit({ kind: 'escape_success', x: f.x, y: f.y + 1.5, z: f.z, colorHex: 0x38bdf8, fighterId: f.id, text: '蓄力取消·返还60%CD', scale: 1.15 });
      this.startDodge(f, inp, fwdX, fwdZ, rightX, rightZ, false);
      return;
    }

    // Dodge (LT) can cancel ANY attack's follow-through / late active / recovery!
    // Canceling right out of normal A1/A2/A3 performs a MINI BACK-HOP (2 A-lengths, NO CD)!
    const canDodgeCancel =
      inp.pressLT &&
      !f.thunderCharge &&
      (isNormal || f.dodgeCooldown <= 0) &&
      (hitConfirmed || projLaunched || f.stateFrame >= startup + Math.floor(active * 0.4));
    if (canDodgeCancel) {
      f.activeSkill = null;
      f.pendingAutoFinisher = null;
      f.inComboChain = false;
      this.startDodge(f, inp, fwdX, fwdZ, rightX, rightZ, isNormal);
      return;
    }

    // Inside a combo route, BOTH Y (S2_PARRY) and X (S1_RANGED) land an instant stun-extending shock hit so combos never drop!
    if (
      f.inComboChain &&
      f.stateFrame === startup &&
      (f.activeSkill === 'S2_PARRY' || f.activeSkill === 'C2_PARRY' || f.activeSkill === 'S1_RANGED' || f.activeSkill === 'C1_RANGED')
    ) {
      const fx = Math.sin(f.yaw);
      const fz = Math.cos(f.yaw);
      const reach = f.activeSkill === 'S1_RANGED' || f.activeSkill === 'C1_RANGED' ? 4.8 : 3.6;
      for (const victim of this.fighters) {
        if (victim.team === f.team || victim.state === 'ko' || victim.invulnFrames > 0) continue;
        if (f.attackHitIds.includes(victim.id)) continue;
        const d = Math.hypot(victim.x - f.x, victim.z - f.z);
        if (d <= reach) {
          f.attackHitIds.push(victim.id);
          this.applyHit(f, victim, def, fx, fz, { x: victim.x, y: victim.y + 1.3, z: victim.z });
          this.emit({
            kind: 'hit',
            x: victim.x,
            y: victim.y + 1.35,
            z: victim.z,
            colorHex: f.activeSkill === 'S2_PARRY' || f.activeSkill === 'C2_PARRY' ? 0xfde047 : form.accentHex,
            fighterId: f.id,
            targetId: victim.id,
            text: f.activeSkill === 'S2_PARRY' || f.activeSkill === 'C2_PARRY' ? '破甲震击!' : '瞬裂连!',
            scale: 1.4,
          });
        }
      }
    }

    const cancelReadyFrame =
      f.activeSkill === 'A1'
        ? startup + Math.floor(active * 0.46)
        : f.activeSkill === 'A2'
          ? startup + Math.floor(active * 0.56)
          : isNormal
            ? startup + Math.floor(active * 0.68)
            : f.inComboChain
              ? startup + Math.floor(active * 0.34)
              : startup + Math.floor(active * 0.46);
    if (
      ((hitConfirmed && (!isNormal || f.stateFrame >= cancelReadyFrame)) || projLaunched || f.stateFrame >= cancelReadyFrame) &&
      f.lastMoveWasOnRoute &&
      !f.pendingAutoFinisher
    ) {
      const hadQ = Boolean(f.comboInputQueue && f.comboInputQueue.length > 0);
      if (this.handleCombatInputs(f, inp, fwdX, fwdZ, rightX, rightZ, true)) {
        return;
      }
      if (!hadQ) this.bufferComboInput(f, inp);
    } else {
      this.bufferComboInput(f, inp);
    }

    // Water Dragon Form: ALL skills exit with ZERO recovery lag!
    const dragonNoLag = (f.dragonFormFrames ?? 0) > 0 && form.family === 'water';
    if (f.stateFrame >= f.stateDuration && dragonNoLag) {
      f.state = 'idle';
      f.stateFrame = 0;
      f.offRouteRecovery = false;
      f.activeSkill = null;
      return;
    }

    // Reset chain visual flag when exiting attack
    if (f.stateFrame >= f.stateDuration) {
      // Thunder passive: S3_DASH endpoint leaves a lingering 3s lightning hazard!
      if ((f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH') && form.family === 'thunder') {
        this.spawnLightningHazard(f, f.x, f.z, false);
      }
      this.waterStepBonusHitstun.delete(f.id);
      const wasInCombo = f.inComboChain;
      f.inComboChain = false;
      if (f.pendingAutoFinisher) {
        const fin = f.pendingAutoFinisher;
        f.pendingAutoFinisher = null;
        // Invite teammate in 2v2 for Deity Bond joint QTE!
        this.maybeInviteTeammateBond(f, '连招合击');
        this.startAttack(f, fin, 'neutral', true);
        return;
      }

      if (
        (f.activeSkill === 'S2_PARRY' || f.activeSkill === 'C2_PARRY') &&
        inp.holdY &&
        !wasInCombo
      ) {
        // Hold Y to sustain crossed-chest parry guard up to 2.0s (120f total)!
        const holdRemain = Math.max(1, 120 - f.stateDuration);
        f.state = 'parry_stance';
        f.stateFrame = 0;
        f.stateDuration = holdRemain;
        f.parryFrames = holdRemain;
        f.activeSkill = null;
        f.offRouteRecovery = false;
        this.setLabel(f, '持续格挡中 (松开Y/I结束)');
        return;
      }

      if (f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH') {
        if (f.attackHitIds.length > 0) {
          // Dash connected & cleaved -> exit cleanly with zero lag!
          f.state = 'idle';
          f.stateFrame = 0;
          f.offRouteRecovery = false;
        } else {
          // Dash whiffed (didn't meet anyone): NO cleave, 0.50s (30f) recovery (dodge LT cancels it!)
          f.vx *= 0.2;
          f.vz *= 0.2;
          f.state = 'recovery';
          f.stateFrame = 0;
          f.stateDuration = 30;
          f.offRouteRecovery = true;
          this.setLabel(f, '突进落空 · 后摇0.5s (LT闪避取消)');
        }
      } else if (f.lastMoveWasOnRoute) {
        // Following combo route: smooth follow-through blend, still cancelable on frame 0!
        f.state = 'recovery';
        f.stateFrame = 0;
        f.stateDuration = 14;
        f.offRouteRecovery = false;
      } else {
        // Off-route move: noticeable recovery lag!
        f.state = 'recovery';
        f.stateFrame = 0;
        f.stateDuration = Math.round(def.baseRecovery * 0.9) + 16;
        f.offRouteRecovery = true;
        this.emit({
          kind: 'off_route',
          x: f.x,
          y: f.y + 1.8,
          z: f.z,
          colorHex: 0x94a3b8,
          fighterId: f.id,
          text: '非连招·后摇',
        });
      }
      f.activeSkill = null;
    }
  }

  /** Exact minimum squared distance + closest contact point on segment CD (victim torso). */
  private segSegDistClosest(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
  ): { distSq: number; cx: number; cy: number; cz: number } {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = dx - cx, vy = dy - cy, vz = dz - cz;
    const wx = ax - cx, wy = ay - cy, wz = az - cz;
    const a = ux * ux + uy * uy + uz * uz;
    const b = ux * vx + uy * vy + uz * vz;
    const c = vx * vx + vy * vy + vz * vz;
    const d = ux * wx + uy * wy + uz * wz;
    const e = vx * wx + vy * wy + vz * wz;
    const denom = a * c - b * b;
    let sN: number, sD = denom;
    let tN: number, tD = denom;
    if (denom < 1e-7) {
      sN = 0; sD = 1; tN = e; tD = c;
    } else {
      sN = b * e - c * d;
      tN = a * e - b * d;
      if (sN < 0) { sN = 0; tN = e; tD = c; }
      else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
    }
    if (tN < 0) {
      tN = 0;
      if (-d < 0) sN = 0;
      else if (-d > a) sN = sD;
      else { sN = -d; sD = a; }
    } else if (tN > tD) {
      tN = tD;
      if (-d + b < 0) sN = 0;
      else if (-d + b > a) sN = sD;
      else { sN = -d + b; sD = a; }
    }
    const sc = Math.abs(sN) < 1e-7 ? 0 : sN / sD;
    const tc = Math.abs(tN) < 1e-7 ? 0 : tN / tD;
    const px = wx + sc * ux - tc * vx;
    const py = wy + sc * uy - tc * vy;
    const pz = wz + sc * uz - tc * vz;
    return {
      distSq: px * px + py * py + pz * pz,
      cx: cx + tc * vx,
      cy: cy + tc * vy,
      cz: cz + tc * vz,
    };
  }

  /** Game combat priority: FIN/S4 (6) > Red-Flash (5) > 突进B (4) > 远程X (3) > 格挡Y (2) > 普攻A (1). */
  private getMovePriority(skillId: SkillId, family?: DeityFamily): number {
    if (skillId.startsWith('FIN_') || skillId.startsWith('S4_')) return 6;
    if (family === 'thunder' && (skillId === 'S3_DASH' || skillId === 'C3_DASH')) return 5;
    if (family === 'water' && (skillId === 'S1_RANGED' || skillId === 'C1_RANGED')) return 5;
    if (skillId === 'S3_DASH' || skillId === 'C3_DASH') return 4;
    if (skillId === 'S1_RANGED' || skillId === 'C1_RANGED') return 3;
    if (skillId === 'S2_PARRY' || skillId === 'C2_PARRY') return 2;
    return 1;
  }

  private checkAttackHits(attacker: FighterState, def: (typeof SKILLS)[SkillId]): void {
    const aForm = FORMS[attacker.form];
    const rMult = Math.min(1.12, aForm.rangeMult);
    const range = def.range * rMult;
    const width = def.width * rMult;
    const fx = Math.sin(attacker.yaw);
    const fz = Math.cos(attacker.yaw);
    const rx = -fz;
    const rz = fx;
    const atkBox = this.modelHitboxes.get(attacker.id);
    const isA3 = def.id === 'A3';
    const isA2 = def.id === 'A2';
    const isNormal = def.id === 'A1' || isA2 || isA3;
    // A3 leaping overhead heavy cleave has +0.3 body-length (~0.32m) reach & slightly fuller edge!
    const bladeRadius = isA3 ? 0.22 : isA2 ? 0.16 : isNormal ? 0.12 : def.isFinisher ? 0.36 : 0.22;
    const extraReach = isA3 ? 0.32 : 0;

    // Allow normal A or parry Y to SHATTER breakable Witch homing orbs!
    if (attacker.state === 'attack' && (def.id === 'A1' || def.id === 'A2' || def.id === 'A3' || def.id === 'S2_PARRY')) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (!p.breakable || p.team === attacker.team) continue;
        if (Math.hypot(p.x - attacker.x, p.z - attacker.z) <= 2.6) {
          this.emit({ kind: 'hit', x: p.x, y: p.y, z: p.z, colorHex: 0xddd6fe, fighterId: attacker.id, text: '击碎!' });
          this.projectiles.splice(i, 1);
        }
      }
    }

    for (const victim of this.fighters) {
      if (victim.team === attacker.team || victim.state === 'ko') continue;
      if (attacker.attackHitIds.includes(victim.id)) continue;
      // Grounded knockdown & wake-up protection (prevents infinite ground loops!)
      if (victim.invulnFrames > 0 || victim.state === 'knockdown' || victim.state === 'wakeup') continue;

      const vicBox = this.modelHitboxes.get(victim.id);
      let hit = false;
      let hitPoint: { x: number; y: number; z: number } | undefined;
      // Front-facing parry SHIELD FACE check: any normal attack touching the raised guard plane triggers Parry immediately!
      if (
        victim.parryFrames > 0 &&
        !def.isFinisher &&
        this.getMovePriority(def.id, aForm.family) <= 2
      ) {
        const vfx = Math.sin(victim.yaw);
        const vfz = Math.cos(victim.yaw);
        const shieldX = victim.x + vfx * 0.52;
        const shieldZ = victim.z + vfz * 0.52;
        const shieldY = victim.y + 1.25;
        const shieldR = 1.48;
        if (atkBox) {
          const sd = this.segSegDistClosest(
            atkBox.gx, atkBox.gy, atkBox.gz,
            atkBox.tx, atkBox.ty, atkBox.tz,
            shieldX, shieldY - 0.55, shieldZ,
            shieldX, shieldY + 0.55, shieldZ,
          );
          if (sd.distSq <= shieldR * shieldR) {
            hit = true;
            hitPoint = { x: sd.cx, y: sd.cy, z: sd.cz };
          }
        }
        if (!hit) {
          const adx = attacker.x - shieldX;
          const adz = attacker.z - shieldZ;
          const toAtkDist = Math.hypot(adx, adz);
          if (toAtkDist <= range + 0.65 && (victim.x - attacker.x) * fx + (victim.z - attacker.z) * fz >= -0.25) {
            hit = true;
            hitPoint = { x: shieldX, y: shieldY, z: shieldZ };
          }
        }
      }
      if (!hit && def.id === 'FIN_GAMMA') {
        // Centerline guarantee for Water combo finisher so the final slam never whiffs off-axis!
        const dx = victim.x - attacker.x;
        const dz = victim.z - attacker.z;
        const dist = Math.hypot(dx, dz);
        const fwdDist = dx * fx + dz * fz;
        if (dist <= 4.4 && fwdDist >= -0.4) {
          hit = true;
          hitPoint = { x: victim.x, y: victim.y + 1.32, z: victim.z };
        }
      }
      if (!hit && atkBox && vicBox) {
        // Extend live blade tip along blade direction for A3 overhead reach bonus (+0.3 body length)!
        const bdx = atkBox.tx - atkBox.gx;
        const bdy = atkBox.ty - atkBox.gy;
        const bdz = atkBox.tz - atkBox.gz;
        const blen = Math.hypot(bdx, bdy, bdz) || 1;
        const tx = atkBox.tx + (bdx / blen) * extraReach;
        const ty = atkBox.ty + (bdy / blen) * extraReach;
        const tz = atkBox.tz + (bdz / blen) * extraReach;
        const ptx = atkBox.ptx + (bdx / blen) * extraReach;
        const pty = atkBox.pty + (bdy / blen) * extraReach;
        const ptz = atkBox.ptz + (bdz / blen) * extraReach;

        // True 3D weapon-blade segment (and swept tip arc!) vs victim slim torso capsule!
        const threshold = vicBox.bodyRadius + bladeRadius;
        const threshSq = threshold * threshold;
        const live = this.segSegDistClosest(
          atkBox.gx, atkBox.gy, atkBox.gz,
          tx, ty, tz,
          vicBox.bx, vicBox.by, vicBox.bz,
          vicBox.hx, vicBox.hy, vicBox.hz,
        );
        const swept = this.segSegDistClosest(
          ptx, pty, ptz,
          tx, ty, tz,
          vicBox.bx, vicBox.by, vicBox.bz,
          vicBox.hx, vicBox.hy, vicBox.hz,
        );
        if (live.distSq <= threshSq || swept.distSq <= threshSq) {
          hit = true;
          const best = live.distSq <= swept.distSq ? live : swept;
          // Push contact point outward toward attacker blade surface so sparks pop ON the armor!
          hitPoint = {
            x: best.cx - fx * (vicBox.bodyRadius * 0.72),
            y: best.cy,
            z: best.cz - fz * (vicBox.bodyRadius * 0.72),
          };
        }
      } else {
        // Headless fallback slim arc check (no giant cylinder!)
        const dx = victim.x - attacker.x;
        const dz = victim.z - attacker.z;
        const fwdDist = dx * fx + dz * fz;
        const sideDist = Math.abs(dx * rx + dz * rz);
        hit = fwdDist >= 0.1 && fwdDist <= range && sideDist <= width;
      }

      if (hit) {
        // === 《异人之下》式 拼刀判定 (Weapon Clash!) ===
        const victimActiveAttack =
          victim.state === 'attack' &&
          victim.activeSkill !== null &&
          (victim.inComboChain || victim.stateFrame >= victim.activeStartup);
        if (victimActiveAttack && victim.activeSkill) {
          const vDef = resolveSkillDef(victim.activeSkill, victim.form);
          const aPri = this.getMovePriority(def.id, aForm.family);
          const vPri = this.getMovePriority(vDef.id, FORMS[victim.form].family);
          if (aPri < vPri) {
            // Lower priority move loses cleanly to higher priority (e.g. A1 cannot interrupt B-dash or Red-Flash!)
            continue;
          }
          if (aPri === vPri && aPri < 6) {
            // Even priority simultaneous strike -> CLASH (拼刀)! Both recoil cleanly!
            attacker.attackHitIds.push(victim.id);
            victim.attackHitIds.push(attacker.id);
            const mx = (attacker.x + victim.x) * 0.5;
            const my = Math.max(attacker.y, victim.y) + 1.35;
            const mz = (attacker.z + victim.z) * 0.5;
            attacker.vx = -fx * 5.2;
            attacker.vz = -fz * 5.2;
            victim.vx = fx * 5.2;
            victim.vz = fz * 5.2;
            attacker.state = 'recovery';
            attacker.stateFrame = 0;
            attacker.stateDuration = 18;
            attacker.offRouteRecovery = false;
            victim.state = 'recovery';
            victim.stateFrame = 0;
            victim.stateDuration = 18;
            victim.offRouteRecovery = false;
            this.hitstopFrames = 6;
            this.shake = Math.max(this.shake, 0.36);
            this.emit({
              kind: 'parry_success',
              x: mx,
              y: my,
              z: mz,
              colorHex: 0xfef08a,
              fighterId: attacker.id,
              targetId: victim.id,
              text: '拼刀!',
              scale: 1.5,
            });
            continue;
          }
          // Higher-priority finisher/counter powers right through with super armor!
        }

        attacker.attackHitIds.push(victim.id);
        this.applyHit(attacker, victim, def, fx, fz, hitPoint);
      }
    }
  }

  private spawnProjectile(f: FighterState, def: ReturnType<typeof resolveSkillDef>): void {
    const form = FORMS[f.form];
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    const rx = -fz;
    const rz = fx;
    const isChain = f.inComboChain;
    const style = def.rangedBehavior ?? 'bolt';
    const baseSpeed = def.projectileSpeed ?? (def.isCounter ? 20.5 : 16.5);
    const speed = isChain ? Math.max(baseSpeed, 22.5) : baseSpeed;

    // V2 Eight-Role Distinct Ranged Attacks:
    // Thunder X = WEAPON-ANCHORED Y-SHAPED LASER LIGHTNING PILLAR (NOT a flying projectile!)
    if (form.family === 'thunder') {
      const beamLen = form.tier >= 2 ? 13.5 : 9.8;
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: f.id,
        team: f.team,
        x: f.x + fx * 0.95,
        y: f.y + 1.35,
        z: f.z + fz * 0.95,
        vx: fx,
        vz: fz,
        radius: form.tier >= 2 ? 1.15 : 0.78,
        damage: Math.round(def.damage * form.damageMult),
        hitstun: form.tier >= 2 ? 120 : def.hitstun,
        launches: def.isCounter,
        life: form.tier >= 2 ? 32 : 26,
        colorHex: form.tier >= 2 ? 0xfef9c3 : 0x38bdf8,
        family: 'thunder',
        tier: form.tier,
        style: 'volley',
        chainJump: form.tier >= 2,
        beamLength: beamLen,
        isLaserBeam: true,
        beamYaw: f.yaw,
        hitIds: [],
      });
      return;
    }

    // Fire T1 = giant high-dmg fireball; Fire T2 = 3 fireballs in a fan!
    // Water = red-flash impaling trident spear (1.5s stun + T2 auto-followup kick & cleave)!
    let angles: number[] = [0];
    if (form.family === 'fire') {
      angles = form.tier >= 2 ? [-0.28, 0, 0.28] : [0];
    } else if (style === 'volley' && form.family === 'mortal') {
      angles = isChain ? [-0.14, 0.14] : [0];
    } else if (isChain && form.family !== 'water') {
      angles = [-0.16, 0.16];
    }

    const baseRad =
      form.family === 'fire' ? (form.tier >= 2 ? 1.35 : 1.72) : (def.projectileRadius ?? (def.isCounter ? 1.25 : 0.92));
    for (const ang of angles) {
      const pvx = (fx * Math.cos(ang) + rx * Math.sin(ang)) * speed;
      const pvz = (fz * Math.cos(ang) + rz * Math.sin(ang)) * speed;
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: f.id,
        team: f.team,
        x: f.x + fx * 1.15,
        y: f.y + (style === 'meteor' ? 1.55 : 1.35),
        z: f.z + fz * 1.15,
        vx: pvx,
        vz: pvz,
        radius: isChain && style !== 'meteor' ? baseRad * 0.85 : baseRad,
        damage: Math.round(def.damage * form.damageMult * (form.family === 'fire' && form.tier < 2 ? 1.28 : angles.length > 1 ? 0.72 : 1.0)),
        hitstun: form.family === 'water' ? 90 : def.hitstun,
        launches: def.isCounter || (style === 'meteor' && !isChain && form.tier < 2),
        life: isChain ? 50 : 95,
        colorHex: form.tier > 0 ? form.accentHex : isChain ? 0xfde047 : def.colorHex,
        family: form.family,
        tier: form.tier,
        style,
        homing: false,
        chainJump: false,
        isSpear: form.family === 'water',
      });
    }
  }

  private updateProjectiles(): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life--;
      if (p.isLaserBeam) {
        // Keep laser origin anchored live to caster's weapon position along cast yaw!
        const owner = this.getFighter(p.ownerId);
        const yaw = p.beamYaw ?? Math.atan2(p.vx, p.vz);
        const lfx = Math.sin(yaw);
        const lfz = Math.cos(yaw);
        p.vx = lfx;
        p.vz = lfz;
        if (owner) {
          p.x = owner.x + lfx * 0.95;
          p.y = owner.y + 1.35;
          p.z = owner.z + lfz * 0.95;
        }
      } else {
        // Homing steering for Witch B purple-white orbs!
        if (p.homing) {
          const enemies = this.fighters.filter((e) => e.team !== p.team && e.state !== 'ko');
          if (enemies.length > 0) {
            enemies.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
            const tgt = enemies[0];
            const spd = Math.hypot(p.vx, p.vz) || BASE_MOVE_SPEED * 2;
            const tdx = tgt.x - p.x;
            const tdz = tgt.z - p.z;
            const td = Math.hypot(tdx, tdz) || 1;
            const steer = 0.14;
            const nx = p.vx / spd + (tdx / td) * steer;
            const nz = p.vz / spd + (tdz / td) * steer;
            const nlen = Math.hypot(nx, nz) || 1;
            p.vx = (nx / nlen) * spd;
            p.vz = (nz / nlen) * spd;
          }
        }
        p.x += p.vx * FIXED_DT;
        p.z += p.vz * FIXED_DT;
      }

      let hit = false;
      let hitVictim: FighterState | null = null;
      for (const victim of this.fighters) {
        if (victim.team === p.team || victim.state === 'ko' || victim.invulnFrames > 0) continue;
        if (p.isLaserBeam && p.hitIds?.includes(victim.id)) continue;
        let inHitZone = false;
        if (p.isLaserBeam) {
          const len = p.beamLength ?? 9.8;
          const lfx = p.vx;
          const lfz = p.vz;
          const lrx = -lfz;
          const lrz = lfx;
          const forkZ = len * 0.54;
          const spread = (p.tier ?? 0) >= 2 ? 3.2 : 2.1;
          const fxNode = p.x + lfx * forkZ;
          const fzNode = p.z + lfz * forkZ;
          const exL = p.x + lfx * len - lrx * spread;
          const ezL = p.z + lfz * len - lrz * spread;
          const exR = p.x + lfx * len + lrx * spread;
          const ezR = p.z + lfz * len + lrz * spread;
          const thrSq = (p.radius + 0.55) * (p.radius + 0.55);
          inHitZone =
            this.segSegDistClosest(p.x, 0, p.z, fxNode, 0, fzNode, victim.x, 0, victim.z, victim.x, 0, victim.z).distSq <= thrSq ||
            this.segSegDistClosest(fxNode, 0, fzNode, exL, 0, ezL, victim.x, 0, victim.z, victim.x, 0, victim.z).distSq <= thrSq ||
            this.segSegDistClosest(fxNode, 0, fzNode, exR, 0, ezR, victim.x, 0, victim.z, victim.x, 0, victim.z).distSq <= thrSq;
        } else {
          inHitZone = Math.hypot(victim.x - p.x, victim.z - p.z) <= p.radius + 0.65;
        }
        if (inHitZone) {
          if (p.isLaserBeam) {
            if (!p.hitIds) p.hitIds = [];
            p.hitIds.push(victim.id);
          }
          // Skill 2 (Y/I) Parry Shield now blocks RANGED attacks too (except red-flash Water spear)!
          if (victim.parryFrames > 0 && !p.isSpear) {
            victim.invulnFrames = Math.max(victim.invulnFrames, 24);
            victim.counterWindow = COUNTER_WINDOW_FRAMES;
            victim.resonance = Math.min(100, victim.resonance + 16);
            this.emit({
              kind: 'parry_success',
              x: p.isLaserBeam ? victim.x : p.x,
              y: victim.y + 1.35,
              z: p.isLaserBeam ? victim.z : p.z,
              colorHex: 0x38bdf8,
              fighterId: victim.id,
              text: '格挡远程!',
              scale: 1.3,
            });
            if (!p.isLaserBeam) {
              hit = true;
              hitVictim = null;
            }
            break;
          }
          // Priority rule: 突进B (4) > 远程X (3), EXCEPT if the dash endpoint CANNOT reach any enemy!
          const isDashing =
            victim.state === 'attack' &&
            (victim.activeSkill === 'S3_DASH' || victim.activeSkill === 'C3_DASH');
          if (isDashing) {
            const remainFrames = Math.max(0, victim.stateDuration - victim.stateFrame);
            const vSpd = Math.hypot(victim.vx, victim.vz);
            const vfx = vSpd > 0.1 ? victim.vx / vSpd : Math.sin(victim.yaw);
            const vfz = vSpd > 0.1 ? victim.vz / vSpd : Math.cos(victim.yaw);
            const travel = vSpd * (remainFrames * FIXED_DT) * 0.6;
            const ex = victim.x + vfx * travel;
            const ez = victim.z + vfz * travel;
            let dashCanReachEnemy = false;
            for (const other of this.fighters) {
              if (other.team === victim.team || other.state === 'ko') continue;
              const segDistSq = this.segSegDistClosest(
                victim.x, 0, victim.z,
                ex, 0, ez,
                other.x, 0, other.z,
                other.x, 0, other.z,
              ).distSq;
              if (segDistSq <= 2.15 * 2.15) {
                dashCanReachEnemy = true;
                break;
              }
            }
            if (dashCanReachEnemy) {
              // Dash WILL connect -> B beats X with armor breakthrough!
              this.emit({
                kind: 'hit',
                x: p.x,
                y: p.y,
                z: p.z,
                colorHex: 0xfde047,
                fighterId: victim.id,
                text: '突进霸体!',
                scale: 1.0,
              });
              hit = true;
              break;
            }
            // Otherwise dash endpoint cannot hit anyone -> interrupted normally by ranged projectile!
          }

          const owner = this.getFighter(p.ownerId);
          if (owner && owner.evoTier < 2) {
            owner.resonance = Math.min(100, owner.resonance + 18);
            owner.affinityFire += p.family === 'fire' ? 6 : 3;
            owner.affinityThunder += p.family === 'thunder' ? 6 : 3;
            if (p.family === 'water') owner.affinityWater += 6;
            if (p.family === 'witch') owner.affinityWitch += 6;
          }
          victim.hp = Math.max(0, victim.hp - p.damage);
          victim.flashFrames = 10;
          if (p.family === 'fire') victim.burnFrames = Math.max(victim.burnFrames, 150);
          if (p.isSoulFire) victim.soulBurnFrames = 300; // +1.5s longer than normal burn + 35% slow!
          if (victim.state === 'qte_evo' || victim.evoQte) {
            victim.evoQte = null;
            victim.evoPickActive = false;
            victim.evoCooldown = Math.max(victim.evoCooldown, 36);
          }
          victim.state = p.launches ? 'launch' : 'hitstun';
          victim.stateFrame = 0;
          // Water X impaling spear inflicts crisp 1.5s (90f) stun; Thunder T2 inflicts 2.0s (120f) paralysis!
          if (p.isSpear) {
            victim.stateDuration = 90;
            if (owner && (p.tier ?? 0) >= 2) {
              owner.pendingWaterFollowup = { timer: 10, targetId: victim.id, step: 1 };
            }
          } else if (p.chainJump) {
            victim.stateDuration = 120;
            victim.paralysisStunFrames = 120;
            // Chain-jump lightning to another nearby enemy!
            for (const other of this.fighters) {
              if (other.id === victim.id || other.team === p.team || other.state === 'ko') continue;
              if (Math.hypot(other.x - victim.x, other.z - victim.z) <= 5.5) {
                other.hp = Math.max(0, other.hp - Math.round(p.damage * 0.65));
                other.paralysisStunFrames = 120;
                other.state = 'hitstun';
                other.stateFrame = 0;
                other.stateDuration = 120;
                this.setHitReaction(other, 'shock', victim.x, victim.z);
                this.emit({ kind: 'thunder_hazard', x: other.x, y: other.y + 1.5, z: other.z, colorHex: 0x38bdf8, text: '连锁麻痹 2s!' });
                break;
              }
            }
          } else {
            victim.stateDuration = Math.min(46, Math.max(32, Math.round(p.hitstun * 0.56)));
          }
          if (owner) {
            this.tryElementalReaction(owner, victim);
          }
          this.setHitReaction(
            victim,
            p.launches ? 'launch_arc' : p.family === 'thunder' ? 'shock' : 'ranged',
            p.x,
            p.z,
          );
          if (p.launches) victim.vy = 6.2;
          this.maybeOpenEscapeQte(victim);
          this.emit({
            kind: 'projectile_hit',
            x: p.isLaserBeam ? victim.x : p.x,
            y: p.isLaserBeam ? victim.y + 1.3 : p.y,
            z: p.isLaserBeam ? victim.z : p.z,
            colorHex: p.colorHex,
            fighterId: p.ownerId,
            targetId: victim.id,
            text: `${p.damage}`,
            scale: p.isLaserBeam ? 1.65 : 1.25,
          });
          if (!p.isLaserBeam) {
            hit = true;
          }
          hitVictim = victim;
          break;
        }
      }

      if (hit || p.life <= 0 || Math.hypot(p.x, p.z) > ARENA_RADIUS + 4) {
        const owner = this.getFighter(p.ownerId);
        if (hit && owner && hitVictim) {
          this.maybeOpenWaterStepQte(owner, hitVictim);
        }
        if (p.family === 'thunder' && owner) {
          this.spawnLightningHazard(owner, p.x, p.z, false);
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private applyHit(
    attacker: FighterState,
    victim: FighterState,
    def: (typeof SKILLS)[SkillId],
    fx: number,
    fz: number,
    hitPoint?: { x: number; y: number; z: number },
  ): void {
    // Skill 2 (Y) Parry Counter! Blocks attacks with priority <= Y (普攻A & Y); 突进B / 红光技 break through!
    if (victim.parryFrames > 0 && !def.isFinisher && this.getMovePriority(def.id, FORMS[attacker.form].family) <= 2) {
      victim.parryFrames = 0;
      victim.activeSkill = null;
      victim.state = 'parry_stance';
      victim.stateFrame = 0;
      victim.stateDuration = 28; // 0.47s: deflect aside (0..10f) -> fierce vertical downward cleave (10..28f)!
      victim.attackHitIds = [];
      victim.invulnFrames = 30;
      victim.counterWindow = COUNTER_WINDOW_FRAMES;
      victim.resonance = Math.min(100, victim.resonance + 26);
      attacker.activeSkill = null;
      attacker.pendingAutoFinisher = null;
      attacker.inComboChain = false;
      attacker.state = 'hitstun';
      attacker.stateFrame = 0;
      attacker.stateDuration = 48; // exactly 0.80s @ 60Hz!
      this.setHitReaction(attacker, 'parry_break', victim.x, victim.z);
      attacker.vx = -fx * 8.5;
      attacker.vz = -fz * 8.5;
      this.hitstopFrames = 7;
      this.slowMoFrames = 22;
      this.shake = 0.38;
      this.emit({
        kind: 'parry_success',
        x: hitPoint?.x ?? (attacker.x + victim.x) * 0.5,
        y: hitPoint?.y ?? victim.y + 1.4,
        z: hitPoint?.z ?? (attacker.z + victim.z) * 0.5,
        colorHex: 0x38bdf8,
        fighterId: victim.id,
        text: '格挡成功! 反打激活',
        scale: 1.5,
      });
      this.setLabel(victim, '格挡弹反 → 反打套激活!');
      return;
    }

    const aForm = FORMS[attacker.form];
    const vForm = FORMS[victim.form];

    const isWaterDragonNormal =
      (attacker.dragonFormFrames ?? 0) > 0 &&
      aForm.family === 'water' &&
      (def.id === 'A1' || def.id === 'A2' || def.id === 'A3');
    const isPerfectCounter = attacker.counterWindow > 0;
    const damage = Math.round(
      def.damage *
        aForm.damageMult *
        (attacker.lastMoveWasOnRoute ? 1.0 : 0.85) *
        (isWaterDragonNormal ? 3.0 : 1.0) *
        (isPerfectCounter ? 1.55 : 1.0),
    );
    // Shield absorbs damage first (from 2v2 same-deity bond)
    let remaining = damage;
    if (victim.shieldHp > 0) {
      const absorbed = Math.min(victim.shieldHp, remaining);
      victim.shieldHp -= absorbed;
      remaining -= absorbed;
    }
    victim.hp = Math.max(0, victim.hp - remaining);
    victim.flashFrames = 8;

    // Fire deity Prometheus applies burn (T2 applies burn on EVERY normal attack A1/A2/A3 too!)
    if (
      aForm.family === 'fire' &&
      (def.isFinisher || def.isCounter || def.sequence || (aForm.tier >= 2 && (def.id === 'A1' || def.id === 'A2' || def.id === 'A3')))
    ) {
      victim.burnFrames = Math.max(victim.burnFrames, aForm.tier >= 2 ? 210 : 150);
    }

    // Tier-2 Awakened Normal Attack Elemental Traits!
    if (aForm.tier >= 2 && (def.id === 'A1' || def.id === 'A2' || def.id === 'A3')) {
      if (aForm.family === 'fire') {
        this.emit({ kind: 'burn_tick', x: victim.x, y: victim.y + 1.55, z: victim.z, colorHex: 0xf97316, text: '炎灼!' });
      } else if (aForm.family === 'thunder') {
        // Chain lightning jumps to nearby enemy (or discharges arc off victim in 1v1!)
        const others = this.fighters.filter(
          (o) => o.id !== victim.id && o.team !== attacker.team && o.state !== 'ko' && Math.hypot(o.x - victim.x, o.z - victim.z) <= 5.2,
        );
        if (others.length > 0) {
          for (const tgt of others) {
            tgt.hp = Math.max(0, tgt.hp - 6);
            tgt.flashFrames = 6;
            this.emit({ kind: 'thunder_hazard', x: tgt.x, y: tgt.y + 1.4, z: tgt.z, colorHex: 0x7dd3fc, fighterId: attacker.id, text: '连锁雷-6', scale: 1.05 });
          }
        } else {
          this.emit({ kind: 'thunder_hazard', x: victim.x, y: victim.y + 1.5, z: victim.z, colorHex: 0xe0f2fe, fighterId: attacker.id, text: '雷链!', scale: 0.9 });
        }
      }
    }

    // Grant deferred combo-route evolution reward ONLY when hit actually connects!
    const pendingReward = this.pendingRouteEvoReward.get(attacker.id);
    if (pendingReward && def.isFinisher) {
      this.pendingRouteEvoReward.delete(attacker.id);
      if (pendingReward === 'rechoose_picked' && attacker.evoTier === 0 && attacker.evoTargetFamily) {
        const pickedFam = attacker.evoTargetFamily;
        attacker.evoRechooseReady = false;
        attacker.resonance = 100;
        attacker.evoCooldown = 0;
        this.emit({
          kind: 'evo_rechoose',
          x: attacker.x,
          y: attacker.y + 2.3,
          z: attacker.z,
          colorHex: DEITY_COLORS[pickedFam],
          fighterId: attacker.id,
          text: `${DEITY_NAMES[pickedFam]} QTE 就绪! 按 L3(F) 搓 3 段变身`,
          scale: 1.55,
        });
      } else if (pendingReward !== 'rechoose_picked') {
        if (pendingReward === 'fire') attacker.affinityFire += 16;
        else if (pendingReward === 'thunder') attacker.affinityThunder += 16;
        else if (pendingReward === 'water') attacker.affinityWater += 16;
        else if (pendingReward === 'witch') attacker.affinityWitch += 16;
        if (attacker.evoTier === 0) {
          attacker.evoTargetFamily = pendingReward;
          if (attacker.evoRechooseReady) {
            attacker.evoRechooseReady = false;
            attacker.resonance = 100;
            this.emit({
              kind: 'evo_rechoose',
              x: attacker.x,
              y: attacker.y + 2.3,
              z: attacker.z,
              colorHex: DEITY_COLORS[pendingReward],
              fighterId: attacker.id,
              text: `已切换转职目标 → ${DEITY_NAMES[pendingReward]}! (按L3变身)`,
              scale: 1.5,
            });
          }
        }
      }
    }

    // Cancel victim's active move cleanly when staggered (finishers keep super armor!)
    const victimActiveDefPre = victim.activeSkill ? resolveSkillDef(victim.activeSkill, victim.form) : null;
    if (!(victim.state === 'attack' && Boolean(victimActiveDefPre?.isFinisher) && !def.isFinisher)) {
      victim.activeSkill = null;
      victim.pendingAutoFinisher = null;
      victim.inComboChain = false;
    }

    // Update attacker combo & resonance / deity affinity
    attacker.comboCount++;
    attacker.comboResetTimer = 120;
    if (attacker.evoTier < 2) {
      attacker.resonance = Math.min(100, attacker.resonance + def.resonanceGain);
      attacker.affinityFire += def.fireAffinity;
      attacker.affinityThunder += def.thunderAffinity;
      if (aForm.family === 'water') attacker.affinityWater += 4;
      if (aForm.family === 'witch') attacker.affinityWitch += 4;
    }

    // Water passive: landing a hit opens the behind-enemy blink QTE!
    this.maybeOpenWaterStepQte(attacker, victim);

    // Cross-elemental reaction check (2v2 teammates & Witch morphed clone!)
    this.tryElementalReaction(attacker, victim);

    // Interrupt victim's evolution QTE cleanly so it never overlaps with escape QTE (keep locked segments!)
    if (victim.state === 'qte_evo' || victim.evoQte) {
      victim.evoQte = null;
      victim.evoPickActive = false;
      victim.evoCooldown = Math.max(victim.evoCooldown, 36);
      this.emit({
        kind: 'qte_fail',
        x: victim.x,
        y: victim.y + 2.2,
        z: victim.z,
        colorHex: 0xf87171,
        text: `被打断 (保留${victim.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段)`,
      });
    }

    // Smooth silky combo flow: skip stop-start hitstop & harsh shake on mid-combo filler hits!
    // Save chunky freeze-frames & big shake strictly for finishers, ultimates, and standalone heavies.
    const isHeavy = def.isFinisher || def.isCounter || def.launches || def.id === 'A3';
    const isUltHit = def.id.startsWith('S4_');
    const isMidCombo = attacker.inComboChain && !def.isFinisher && !isUltHit;
    const tierBoost = aForm.tier === 2 ? 1 : 0;
    this.hitstopFrames = isMidCombo
      ? 0
      : isUltHit
        ? 7
        : def.isFinisher
          ? 5 + tierBoost
          : isHeavy
            ? 3
            : 1;
    this.shake = Math.max(
      this.shake,
      isMidCombo
        ? 0.06
        : isUltHit
          ? 0.42
          : def.isFinisher
            ? 0.26 + tierBoost * 0.06
            : isHeavy
              ? 0.16
              : 0.08,
    );
    attacker.vx *= 0.25;
    attacker.vz *= 0.25;

    const hx = hitPoint?.x ?? victim.x - fx * 0.32;
    const hy = hitPoint?.y ?? victim.y + 1.28;
    const hz = hitPoint?.z ?? victim.z - fz * 0.32;
    const hitScale = isUltHit
      ? 2.6
      : isHeavy
        ? 1.45 + tierBoost * 0.42
        : 1.0 + tierBoost * 0.35;
    this.emit({
      kind: def.launches ? 'launch' : 'hit',
      x: hx,
      y: hy,
      z: hz,
      colorHex: aForm.tier > 0 ? aForm.accentHex : def.colorHex,
      fighterId: attacker.id,
      targetId: victim.id,
      text: `${damage}`,
      scale: hitScale,
    });

    if (victim.hp <= 0) {
      victim.state = 'ko';
      victim.stateFrame = 0;
      victim.escapeQte = null;
      victim.hitstunEscapeDelay = 0;
      victim.hitstunEscapeSegDone = 0;
      victim.waterStepQte = null;
      victim.vy = 5.8;
      victim.vx = fx * 8.0;
      victim.vz = fz * 8.0;
      this.emit({
        kind: 'ko',
        x: victim.x,
        y: victim.y + 1.5,
        z: victim.z,
        colorHex: 0xfef08a,
        text: 'KO!',
        scale: 2.2,
      });
      return;
    }

    // Finishers, S4 ultimates, AND Thunder X/B 1.5s charge have Super Armor (霸体)!
    // Thunder charge can ONLY be broken by an ultimate (S4_*).
    const isUltBreak = def.id.startsWith('S4_');
    const victimChargingThunder = Boolean(victim.thunderCharge);
    const victimActiveDef = victim.activeSkill ? resolveSkillDef(victim.activeSkill, victim.form) : null;
    const victimHasArmor =
      (victimChargingThunder && !isUltBreak) ||
      (victim.state === 'attack' && Boolean(victimActiveDef?.isFinisher) && !def.isFinisher);
    if (victimChargingThunder && isUltBreak) {
      victim.thunderCharge = null;
      victim.pendingJumpStrike = null;
      victim.redFlashFrames = 0;
    }
    if (victimHasArmor) {
      this.emit({
        kind: 'hit',
        x: (attacker.x + victim.x) * 0.5,
        y: victim.y + 1.4,
        z: (attacker.z + victim.z) * 0.5,
        colorHex: victimChargingThunder ? 0x38bdf8 : 0xfde047,
        fighterId: attacker.id,
        targetId: victim.id,
        text: victimChargingThunder ? '雷体霸体!' : '霸体',
        scale: victimChargingThunder ? 1.35 : 1.0,
      });
      return;
    }

    // EVERY non-launch ground hit guarantees at least 1.0s (61 frames) of hitstun!
    // Water blink-behind A1 inflicts extended 86f (~1.43s) hitstun!
    const kbResist = vForm.hitstunResist;
    const isWaterBlinkHit = this.waterStepBonusHitstun.delete(attacker.id);
    if (def.launches) {
      victim.state = 'launch';
      victim.stateFrame = 0;
      const launchKind: HitReactKind =
        def.id.startsWith('S4_')
          ? 'launch_blast'
          : def.id === 'FIN_GAMMA' || def.id === 'FIN_OMEGA' || aForm.family === 'water'
            ? 'launch_spin'
            : 'launch_arc';
      this.setHitReaction(victim, launchKind, attacker.x, attacker.z);
      victim.vy = 7.0;
      victim.vx = fx * def.knockback * (1 - kbResist * 0.4);
      victim.vz = fz * def.knockback * (1 - kbResist * 0.4);
      this.maybeOpenEscapeQte(victim);
      this.setLabel(victim, '击飞!');
    } else if (victim.state === 'launch' && victim.y > 0.25) {
      // Airborne juggle re-pop! Keeps floating combo crisp without snapping victim upright mid-air!
      victim.vy = Math.max(victim.vy, 4.6);
      victim.vx = fx * Math.max(2.2, def.knockback * 1.1);
      victim.vz = fz * Math.max(2.2, def.knockback * 1.1);
      this.setHitReaction(victim, 'launch_arc', attacker.x, attacker.z);
      this.maybeOpenEscapeQte(victim);
    } else {
      victim.state = 'hitstun';
      victim.stateFrame = 0;
      // Hitstun scaled to match fast A1/A2 vs slow heavy A3!
      const remainingAttack = Math.max(0, attacker.stateDuration - attacker.stateFrame);
      const isA1 = def.id === 'A1';
      const isA2Hit = def.id === 'A2';
      const isA3Hit = def.id === 'A3';
      const isComboKeepStun =
        attacker.inComboChain &&
        (def.id === 'S2_PARRY' || def.id === 'C2_PARRY' || def.id === 'S1_RANGED' || def.id === 'C1_RANGED');
      const baseStun = isWaterBlinkHit
        ? 52
        : isComboKeepStun
          ? Math.max(62, remainingAttack + 44) // Holds enemy reliably locked throughout combo route!
          : isA3Hit
            ? Math.max(52, remainingAttack + 30)
            : isA2Hit
              ? Math.max(48, remainingAttack + 38) // Holds victim reliably through A3's slow 18-20f leap startup!
              : isA1
                ? Math.max(30, remainingAttack + 20)
                : Math.max(remainingAttack + 24, Math.min(54, Math.round(def.hitstun * 0.65)));
      victim.stateDuration = attacker.counterWindow > 0 ? baseStun + 18 : baseStun;
      const reactKind: HitReactKind =
        def.id === 'A3'
          ? 'stagger_back'
          : aForm.family === 'thunder'
            ? 'shock'
            : def.id === 'S3_DASH' || def.id === 'C3_DASH' || def.damage >= 90
              ? 'heavy_gut'
              : def.id === 'A2'
                ? 'light_r'
                : attacker.comboCount % 2 === 0
                  ? 'light_r'
                  : 'light_l';
      // Water T2 & Witch T2 A3: elemental stream blasts & spins enemy around to face the OPPOSITE direction!
      const isReverseStreamA3 = isA3Hit && aForm.tier >= 2 && (aForm.family === 'water' || aForm.family === 'witch');
      if (isReverseStreamA3) {
        victim.yaw = normalizeAngle(victim.yaw + Math.PI);
        victim.hitReact = 'stagger_fwd';
        victim.hitDirX = 0;
        victim.hitDirZ = -1;
        this.emit({
          kind: aForm.family === 'water' ? 'water_blink' : 'witch_summon',
          x: victim.x,
          y: victim.y + 1.35,
          z: victim.z,
          colorHex: aForm.family === 'water' ? 0x22d3ee : 0xc084fc,
          fighterId: attacker.id,
          text: aForm.family === 'water' ? '逆流冲转!' : '暗月逆流!',
          scale: 1.35,
        });
      } else {
        this.setHitReaction(victim, reactKind, attacker.x, attacker.z);
      }
      const kbPower =
        isReverseStreamA3
          ? 21.5
          : def.id === 'A3'
            ? 18.5
            : def.id === 'A1' || def.id === 'A2'
              ? def.knockback * 3.0
            : def.knockback * 3.2;
      victim.vx = fx * kbPower * (1 - kbResist * 0.45);
      victim.vz = fz * kbPower * (1 - kbResist * 0.45);
      this.maybeOpenEscapeQte(victim);
    }
  }

  private setHitReaction(victim: FighterState, kind: HitReactKind, fromX: number, fromZ: number): void {
    victim.hitReact = kind;
    const dx = fromX - victim.x;
    const dz = fromZ - victim.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) {
      victim.hitDirX = 0;
      victim.hitDirZ = 1;
      return;
    }
    const nx = dx / d;
    const nz = dz / d;
    const vFwdX = Math.sin(victim.yaw);
    const vFwdZ = Math.cos(victim.yaw);
    const vRightX = -vFwdZ;
    const vRightZ = vFwdX;
    victim.hitDirX = nx * vRightX + nz * vRightZ;
    victim.hitDirZ = nx * vFwdX + nz * vFwdZ;
    // Turn struck opponent/dummy to face the incoming blow direction!
    if (!victim.isPlayerControlled) {
      victim.yaw = Math.atan2(dx, dz);
      victim.hitDirX = 0;
      victim.hitDirZ = 1;
    }
  }

  private maybeOpenEscapeQte(victim: FighterState): void {
    if (victim.hitstunEscapeCooldown <= 0 && !victim.escapeQte && victim.hitstunEscapeDelay <= 0) {
      victim.hitstunEscapeDelay = HITSTUN_ESCAPE_DELAY_FRAMES;
      victim.hitstunEscapeSegDone = 0;
    }
  }

  /** 6 Exciting Cross-Elemental Reactions (2v2 teammates & Witch morphed clone!). */
  private tryElementalReaction(attacker: FighterState, victim: FighterState): void {
    const aFam = FORMS[attacker.form].family;
    if (aFam === 'mortal' || victim.state === 'ko') return;
    const prevFam = victim.lastHitByFamily ?? null;
    const prevId = victim.lastHitById ?? null;
    const prevTimer = victim.lastHitByTimer ?? 0;

    // Refresh elemental tag for 2.5s (150f)
    victim.lastHitByFamily = aFam;
    victim.lastHitById = attacker.id;
    victim.lastHitByTimer = 150;

    if (!prevFam || prevFam === 'mortal' || prevFam === aFam || prevTimer <= 0 || prevId === attacker.id) {
      return;
    }

    // Consume reaction window so it doesn't spam on every frame!
    victim.lastHitByFamily = null;
    victim.lastHitByTimer = 0;

    const pair = [prevFam, aFam].sort().join('+');
    const partner = this.getFighter(prevId);
    attacker.resonance = Math.min(100, attacker.resonance + 15);
    if (partner) partner.resonance = Math.min(100, partner.resonance + 15);

    if (pair === 'fire+thunder') {
      // 超载天爆: +40 true dmg + strong AOE launch!
      victim.hp = Math.max(0, victim.hp - 40);
      victim.state = 'launch';
      victim.stateFrame = 0;
      victim.vy = 7.4;
      this.setHitReaction(victim, 'launch_blast', attacker.x, attacker.z);
      this.shake = Math.max(this.shake, 0.45);
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0xf97316, fighterId: attacker.id, text: '超载天爆! +40', scale: 1.7 });
    } else if (pair === 'fire+water') {
      // 蒸汽湮灭: +35 dmg + 2.5s BLIND (NO stagger! Heavy 3-body-length fog for victim, light mist for caster!)
      victim.hp = Math.max(0, victim.hp - 35);
      victim.blindFrames = 150;
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0xe0f2fe, fighterId: attacker.id, targetId: victim.id, text: '蒸汽湮灭! 致盲迷雾', scale: 1.6 });
    } else if (pair === 'fire+witch') {
      // 冥焰噬魂: NO clone heal -> Soul-Fire Burn (+1.5s longer than normal burn + 35% movement slow!)
      victim.soulBurnFrames = 300;
      victim.burnFrames = Math.max(victim.burnFrames, 240);
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0xc084fc, fighterId: attacker.id, text: '冥焰噬魂! 减速长灼', scale: 1.6 });
    } else if (pair === 'thunder+water') {
      // 全域感电: spreads 0.8s paralysis across 4.5m!
      for (const e of this.fighters) {
        if (e.team === attacker.team || e.state === 'ko') continue;
        if (Math.hypot(e.x - victim.x, e.z - victim.z) <= 4.5) {
          e.paralysisStunFrames = Math.max(e.paralysisStunFrames, 48);
          e.state = 'hitstun';
          e.stateFrame = 0;
          e.stateDuration = Math.max(e.stateDuration, 48);
          this.setHitReaction(e, 'shock', victim.x, victim.z);
        }
      }
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0x38bdf8, fighterId: attacker.id, text: '全域感电! 连锁麻痹', scale: 1.65 });
    } else if (pair === 'thunder+witch') {
      // 雷傀过载: extends stun +0.6s & detonates thunder ring!
      victim.stateDuration += 36;
      victim.hp = Math.max(0, victim.hp - 22);
      this.spawnLightningHazard(attacker, victim.x, victim.z, false);
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0x818cf8, fighterId: attacker.id, text: '雷傀过载! 延僵+22', scale: 1.6 });
    } else if (pair === 'water+witch') {
      // 潮月镜像: simultaneous pincer bonus strike (+24 dmg)!
      victim.hp = Math.max(0, victim.hp - 24);
      this.setHitReaction(victim, 'stagger_fwd', attacker.x, attacker.z);
      this.emit({ kind: 'element_reaction', x: victim.x, y: victim.y + 1.8, z: victim.z, colorHex: 0x67e8f9, fighterId: attacker.id, text: '潮月镜像! 包夹+24', scale: 1.6 });
    }
  }

  private openEscapeSegment(f: FighterState, isDomainTrap = false): void {
    const pool: FaceButton[] = ['A', 'X', 'Y', 'B'];
    const len = isDomainTrap ? 6 : 2;
    const buttons: (FaceButton | 'LT')[] = [];
    for (let i = 0; i < len; i++) {
      let pick: FaceButton | 'LT' = pool[Math.floor(this.rand() * pool.length)];
      if (i > 0 && pick === buttons[i - 1]) {
        pick = pool[(pool.indexOf(pick as FaceButton) + 1) % pool.length];
      }
      if (!isDomainTrap && i === len - 1 && this.rand() < 0.35) pick = 'LT';
      buttons.push(pick);
    }
    const isFire = FORMS[f.form].family === 'fire';
    const maxT = isDomainTrap ? 270 : HITSTUN_ESCAPE_WINDOW_FRAMES;
    f.hitstunEscapeWindow = Math.max(f.hitstunEscapeWindow, maxT);
    f.escapeQte = {
      kind: 'escape',
      buttons,
      index: 0,
      timer: maxT,
      maxTimer: maxT,
      segment: 0,
      totalSegments: 1,
      label: isDomainTrap
        ? '雷域束缚! 按 6 键脱身 (错键不重置)'
        : isFire
          ? '爆炎反震 QTE (2键 · 错键不重置)'
          : '脱离 QTE (2键 · 错键不重置)',
    };
  }

  private startDodge(
    f: FighterState,
    inp: PlayerInput,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    isMiniDodge = false,
  ): void {
    const form = FORMS[f.form];
    // Dodge matches direction key purely: Left/Right = pure Left/Right (no diagonal back);
    // Forward/Back/Neutral = straight away from the locked enemy!
    let dx = -fwdX;
    let dz = -fwdZ;
    if (Math.abs(inp.moveX) > 0.25 && Math.abs(inp.moveY) <= 0.35) {
      dx = rightX * Math.sign(inp.moveX);
      dz = rightZ * Math.sign(inp.moveX);
    } else if (isMiniDodge) {
      dx = -fwdX;
      dz = -fwdZ;
    }

    // Check Perfect Dodge: enemy attacking nearby OR flashing RED/BLUE warning!
    // Dodging during ANY red/blue flash locks the enemy's strike onto f's ORIGINAL pre-dodge position (whiff!)
    // and grants ABX counter window!
    let perfect = false;
    for (const enemy of this.fighters) {
      if (enemy.team === f.team || enemy.state === 'ko') continue;
      if ((enemy.redFlashFrames ?? 0) > 0 || (enemy.blueFlashFrames ?? 0) > 0) {
        perfect = true;
        if (enemy.pendingJumpStrike && enemy.pendingJumpStrike.lockedX === undefined) {
          enemy.pendingJumpStrike.lockedX = f.x;
          enemy.pendingJumpStrike.lockedZ = f.z;
        }
        if (enemy.pendingWaterFollowup && enemy.pendingWaterFollowup.targetId === f.id) {
          enemy.pendingWaterFollowup = null;
        }
        continue;
      }
      if (enemy.state !== 'attack' || !enemy.activeSkill) continue;
      const def = resolveSkillDef(enemy.activeSkill, enemy.form);
      const eForm = FORMS[enemy.form];
      const dist = Math.hypot(enemy.x - f.x, enemy.z - f.z);
      const threatRange = def.range * eForm.rangeMult + 1.4;
      if (dist <= threatRange && enemy.stateFrame >= Math.max(1, def.startup - 6)) {
        perfect = true;
        break;
      }
    }

    if (isMiniDodge) {
      // Mini back-hop after normal A: short distance (~2 A-steps), quick vertical hop, ZERO cooldown!
      f.state = 'dodge';
      f.stateFrame = 0;
      f.stateDuration = 14;
      f.invulnFrames = 14;
      f.vy = 4.6;
      f.vx = dx * 15.5;
      f.vz = dz * 15.5;
      this.setLabel(f, '后跳小闪 (无CD)');
      return;
    }

    // Standard dodge (~4.4m crisp athletic evade, 1.0s CD!)
    const dodgeDistSpeed =
      form.family === 'water' ? 30.2 : form.family === 'witch' ? 27.9 : form.family === 'fire' ? 24.8 : form.family === 'thunder' ? 26.1 : 27.0;
    f.state = 'dodge';
    f.stateFrame = 0;
    f.stateDuration = 16;
    f.invulnFrames = perfect ? 28 : 18;
    f.dodgeCooldown = DODGE_COOLDOWN_FRAMES;
    f.vx = dx * (perfect ? dodgeDistSpeed * 1.18 : dodgeDistSpeed);
    f.vz = dz * (perfect ? dodgeDistSpeed * 1.18 : dodgeDistSpeed);

    if (perfect) {
      f.counterWindow = COUNTER_WINDOW_FRAMES;
      this.slowMoFrames = 26;
      this.shake = Math.max(this.shake, 0.25);
      f.resonance = Math.min(100, f.resonance + 12);
      this.emit({
        kind: 'perfect_dodge',
        x: f.x,
        y: f.y + 1.6,
        z: f.z,
        colorHex: 0xfef08a,
        fighterId: f.id,
        text: '完美闪避! 反打连招激活',
        scale: 1.6,
      });
      this.setLabel(f, '完美闪避 → 反打套已解锁!');
    } else {
      this.setLabel(f, '后撤闪避 (拉开距离)');
    }
  }

  private startWakeup(f: FighterState, rightX: number, rightZ: number, moveX: number): void {
    f.state = 'wakeup';
    f.stateFrame = 0;
    f.stateDuration = 48; // ~0.80s crisp human get-up: brace -> sit-up -> deep crouch -> stand!
    f.invulnFrames = 48 + 60; // 1.0s (60f) golden invulnerability AFTER standing up!
    const dir = Math.abs(moveX) > 0.2 ? Math.sign(moveX) : 0;
    f.vx = rightX * dir * 4.8;
    f.vz = rightZ * dir * 4.8;
    this.emit({
      kind: 'wakeup',
      x: f.x,
      y: 0.6,
      z: f.z,
      colorHex: 0xbae6fd,
      fighterId: f.id,
      text: 'LT 起身',
    });
    this.setLabel(f, '单膝起身');
  }

  private executeHitstunEscape(f: FighterState, fwdX: number, fwdZ: number): void {
    f.escapeQte = null;
    f.hitstunEscapeWindow = 0;
    f.hitstunEscapeDelay = 0;
    f.hitstunEscapeSegDone = 0;
    f.hitstunEscapeCooldown = HITSTUN_ESCAPE_COOLDOWN_FRAMES;

    // Fire Passive (Prometheus): INSTEAD of back-dashing, unleash 爆炎反震 interrupting all enemies within 5.5m!
    if (FORMS[f.form].family === 'fire') {
      f.y = 0;
      f.vy = 0;
      f.vx = 0;
      f.vz = 0;
      f.state = 'idle';
      f.stateFrame = 0;
      f.invulnFrames = 32;
      this.hitstopFrames = 5;
      this.shake = Math.max(this.shake, 0.48);

      for (const o of this.fighters) {
        if (o.team === f.team || o.state === 'ko') continue;
        const dx = o.x - f.x;
        const dz = o.z - f.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d <= 5.5) {
          let remaining = 24;
          if (o.shieldHp > 0) {
            const abs = Math.min(o.shieldHp, remaining);
            o.shieldHp -= abs;
            remaining -= abs;
          }
          o.hp = Math.max(0, o.hp - remaining);
          o.flashFrames = 12;
          o.burnFrames = Math.max(o.burnFrames, 150);
          // Interrupt attacks & combos
          o.activeSkill = null;
          o.pendingAutoFinisher = null;
          o.inComboChain = false;
          o.routeId = null;
          o.routeStepIndex = 0;
          o.routeTimer = 0;
          this.routeHistories.delete(o.id);
          if (o.hp <= 0) {
            o.state = 'ko';
            o.stateFrame = 0;
            o.escapeQte = null;
            o.waterStepQte = null;
            this.emit({ kind: 'ko', x: o.x, y: o.y + 1.5, z: o.z, colorHex: 0xfef08a, text: 'KO!', scale: 2.0 });
          } else {
            o.state = 'launch';
            o.stateFrame = 0;
            this.setHitReaction(o, 'launch_blast', f.x, f.z);
            o.vy = 6.8;
            o.vx = (dx / d) * 10.5;
            o.vz = (dz / d) * 10.5;
          }
        }
      }

      this.emit({
        kind: 'fire_burst_escape',
        x: f.x,
        y: f.y + 1.4,
        z: f.z,
        colorHex: 0xf97316,
        fighterId: f.id,
        text: '爆炎反震! 打断周身敌军',
        scale: 2.0,
      });
      this.setLabel(f, '爆炎反震! (火神被动打断)');
      return;
    }

    // Other families: instantly blink/dash ~5.8m backward away from threat + brief invulnerability!
    const distDash = 5.8;
    f.x -= fwdX * distDash;
    f.z -= fwdZ * distDash;
    f.y = 0;
    f.vy = 0;
    const arenaD = Math.hypot(f.x, f.z);
    if (arenaD > ARENA_RADIUS) {
      const s = ARENA_RADIUS / arenaD;
      f.x *= s;
      f.z *= s;
    }

    f.state = 'dodge';
    f.stateFrame = 0;
    f.stateDuration = 16;
    f.invulnFrames = 38;
    f.vx = -fwdX * 5.0;
    f.vz = -fwdZ * 5.0;
    this.shake = Math.max(this.shake, 0.28);

    // Push back nearby attackers slightly so neutral resets cleanly
    for (const o of this.fighters) {
      if (o.team === f.team || o.state === 'ko') continue;
      const dx = o.x - f.x;
      const dz = o.z - f.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 4.5) {
        o.vx += (dx / d) * 7.5;
        o.vz += (dz / d) * 7.5;
      }
    }

    this.emit({
      kind: 'escape_success',
      x: f.x,
      y: 1.4,
      z: f.z,
      colorHex: 0x38bdf8,
      fighterId: f.id,
      text: '瞬闪脱离! (+3身位)',
      scale: 1.55,
    });
    this.setLabel(f, '瞬闪脱离成功! (+3身位)');
  }

  private maybeOpenWaterStepQte(attacker: FighterState, target: FighterState): void {
    if (FORMS[attacker.form].family !== 'water') return;
    if (attacker.waterStepQte || attacker.waterStepCooldown > 0) return;
    if (target.id === attacker.id || target.state === 'ko') return;
    const pool: FaceButton[] = ['X', 'Y', 'B'];
    const b1 = pool[Math.floor(this.rand() * pool.length)];
    const b2 = pool[(pool.indexOf(b1) + 1 + Math.floor(this.rand() * 2)) % pool.length];
    attacker.waterStepQte = {
      kind: 'water_step',
      buttons: [b1, b2],
      index: 0,
      timer: WATER_STEP_QTE_FRAMES,
      maxTimer: WATER_STEP_QTE_FRAMES,
      targetFamily: 'water',
      partnerId: target.id,
      label: '溯流暗刺 · 瞬闪背后',
    };
  }

  private executeWaterStepBlink(f: FighterState): void {
    const target = this.getFighter(f.waterStepQte?.partnerId ?? f.targetId) ?? this.ensureValidTarget(f);
    f.waterStepQte = null;
    f.waterStepCooldown = WATER_STEP_COOLDOWN_FRAMES;
    if (!target || target.state === 'ko') return;

    let bx = target.x - Math.sin(target.yaw) * 1.9;
    let bz = target.z - Math.cos(target.yaw) * 1.9;
    const bd = Math.hypot(bx, bz);
    if (bd > ARENA_RADIUS - 0.5) {
      const s = (ARENA_RADIUS - 0.5) / bd;
      bx *= s;
      bz *= s;
    }
    f.x = bx;
    f.z = bz;
    f.y = 0;
    f.vy = 0;
    f.targetId = target.id;
    f.yaw = Math.atan2(target.x - f.x, target.z - f.z);
    f.invulnFrames = Math.max(f.invulnFrames, 16);

    this.emit({
      kind: 'water_blink',
      x: f.x,
      y: f.y + 1.5,
      z: f.z,
      colorHex: 0x06b6d4,
      fighterId: f.id,
      targetId: target.id,
      text: '溯流暗刺!',
      scale: 1.5,
    });

    // Execute A1 normal attack that counts toward combo routes & inflicts extended 86f hitstun!
    f.aChainStep = 1;
    f.aChainTimer = 55;
    this.startAttack(f, 'A1', 'forward', true);
    this.waterStepBonusHitstun.add(f.id);
    this.setLabel(f, '溯流暗刺 · 破背加长僵直!');
  }

  private spawnLightningHazard(owner: FighterState, x: number, z: number, isLarge: boolean): void {
    const form = FORMS[owner.form];
    if (form.family !== 'thunder') return;
    // Prevent nearly identical overlapping hazards from multi-projectile volleys on the same tick
    const dup = this.hazards.some(
      (h) =>
        h.ownerId === owner.id &&
        h.life > THUNDER_HAZARD_LIFE_FRAMES - 12 &&
        Math.hypot(h.x - x, h.z - z) < 1.2,
    );
    if (dup) return;
    let hx = x;
    let hz = z;
    const d = Math.hypot(hx, hz);
    if (d > ARENA_RADIUS - 0.5) {
      const s = (ARENA_RADIUS - 0.5) / d;
      hx *= s;
      hz *= s;
    }
    this.hazards.push({
      id: this.nextHazardId++,
      ownerId: owner.id,
      team: owner.team,
      x: hx,
      z: hz,
      radius: isLarge || form.tier >= 2 ? 2.0 : 1.45,
      life: THUNDER_HAZARD_LIFE_FRAMES,
      maxLife: THUNDER_HAZARD_LIFE_FRAMES,
    });
  }

  private updateHazards(): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life--;
      h.tickTimer = (h.tickTimer ?? 0) + 1;

      // T2 Zeus domain follows owner freely!
      if (h.kind === 'zeus_domain') {
        const owner = this.getFighter(h.ownerId);
        if (owner && owner.zeusDomainFreeMove && owner.state !== 'ko') {
          h.x = owner.x;
          h.z = owner.z;
        }
      }

      if (h.kind === 'fire_trail') {
        if (h.tickTimer % 30 === 0) {
          for (const enemy of this.fighters) {
            if (enemy.team === h.team || enemy.state === 'ko' || enemy.invulnFrames > 0) continue;
            if (Math.hypot(enemy.x - h.x, enemy.z - h.z) <= h.radius) {
              const dmg = Math.round((h.dmg ?? 12) * 0.5);
              enemy.hp = Math.max(0, enemy.hp - dmg);
              enemy.burnFrames = Math.max(enemy.burnFrames, 90);
              this.emit({ kind: 'burn_tick', x: enemy.x, y: enemy.y + 1.2, z: enemy.z, colorHex: 0xf97316, text: `火带-${dmg}` });
            }
          }
        }
        if (h.life <= 0) this.hazards.splice(i, 1);
        continue;
      }

      if (h.kind === 'lava_fissure') {
        if (h.tickTimer === 6 || h.tickTimer === 48) {
          for (const enemy of this.fighters) {
            if (enemy.team === h.team || enemy.state === 'ko' || enemy.invulnFrames > 0) continue;
            if (Math.hypot(enemy.x - h.x, enemy.z - h.z) <= h.radius) {
              enemy.hp = Math.max(0, enemy.hp - (h.dmg ?? 18));
              enemy.state = 'launch';
              enemy.stateFrame = 0;
              enemy.vy = h.radius > 1.8 ? 8.2 : 6.6;
              this.setHitReaction(enemy, 'launch_blast', h.x, h.z);
              this.emit({ kind: 'launch', x: enemy.x, y: 1.5, z: enemy.z, colorHex: 0xf97316, text: `岩浆 ${h.dmg ?? 18}` });
            }
          }
        }
        if (h.life <= 0) this.hazards.splice(i, 1);
        continue;
      }

      if (h.kind === 'zeus_domain') {
        for (const enemy of this.fighters) {
          if (enemy.team === h.team || enemy.state === 'ko' || enemy.invulnFrames > 0) continue;
          if (Math.hypot(enemy.x - h.x, enemy.z - h.z) <= h.radius) {
            enemy.inZeusDomain = true;
            if (enemy.state !== 'hitstun' || enemy.stateDuration < 40) {
              enemy.state = 'hitstun';
              enemy.stateFrame = 0;
              enemy.stateDuration = 60;
              this.setHitReaction(enemy, 'shock', h.x, h.z);
            }
            if (!enemy.escapeQte && enemy.hitstunEscapeCooldown <= 0) {
              this.openEscapeSegment(enemy, true); // 6-key escape QTE!
            }
            if (h.tickTimer % 36 === 0) {
              enemy.hp = Math.max(0, enemy.hp - (h.dmg ?? 10));
              this.emit({ kind: 'thunder_hazard', x: enemy.x, y: 1.8, z: enemy.z, colorHex: 0x38bdf8, text: `雷域-${h.dmg ?? 10}` });
            }
          }
        }
        if (h.life <= 0) this.hazards.splice(i, 1);
        continue;
      }
      for (const enemy of this.fighters) {
        if (enemy.team === h.team || enemy.state === 'ko' || enemy.invulnFrames > 0) continue;
        const d = Math.hypot(enemy.x - h.x, enemy.z - h.z);
        if (d <= h.radius && enemy.paralysisStunFrames <= 0 && enemy.paralysisImmuneFrames <= 0) {
          let remaining = 4;
          if (enemy.shieldHp > 0) {
            const abs = Math.min(enemy.shieldHp, remaining);
            enemy.shieldHp -= abs;
            remaining -= abs;
          }
          enemy.hp = Math.max(0, enemy.hp - remaining);
          enemy.flashFrames = 6;
          enemy.paralysisStunFrames = THUNDER_PARALYZE_STUN_FRAMES;
          if (enemy.state === 'qte_evo' || enemy.evoQte) {
            enemy.evoQte = null;
            enemy.evoPickActive = false;
            enemy.evoCooldown = Math.max(enemy.evoCooldown, 36);
          }
          const activeDef = enemy.activeSkill ? resolveSkillDef(enemy.activeSkill, enemy.form) : null;
          if (
            !activeDef?.isFinisher &&
            enemy.state !== 'transform' &&
            enemy.state !== 'knockdown' &&
            enemy.state !== 'launch'
          ) {
            enemy.state = 'hitstun';
            enemy.stateFrame = 0;
            enemy.stateDuration = THUNDER_PARALYZE_STUN_FRAMES;
            this.setHitReaction(enemy, 'shock', h.x, h.z);
            enemy.activeSkill = null;
            enemy.pendingAutoFinisher = null;
            enemy.inComboChain = false;
          }
          this.maybeOpenEscapeQte(enemy);
          this.emit({
            kind: 'thunder_hazard',
            x: enemy.x,
            y: enemy.y + 1.9,
            z: enemy.z,
            colorHex: 0x38bdf8,
            fighterId: h.ownerId,
            targetId: enemy.id,
            text: '麻痹!',
            scale: 1.0,
          });
          if (enemy.hp <= 0) {
            enemy.state = 'ko';
            enemy.stateFrame = 0;
            enemy.escapeQte = null;
            enemy.waterStepQte = null;
            this.emit({ kind: 'ko', x: enemy.x, y: enemy.y + 1.5, z: enemy.z, colorHex: 0xfef08a, text: 'KO!', scale: 2.0 });
          }
        }
      }
      if (h.life <= 0) {
        this.hazards.splice(i, 1);
      }
    }
  }

  private spawnWitchClone(owner: FighterState, x: number, z: number): void {
    if (this.getLivingClone(owner.id)) return;
    const cx = Math.max(-ARENA_RADIUS + 1, Math.min(ARENA_RADIUS - 1, x));
    const cz = Math.max(-ARENA_RADIUS + 1, Math.min(ARENA_RADIUS - 1, z));
    const clone = this.makeFighter(
      `clone_${this.nextMinionId++}`,
      `${owner.name}·影分身`,
      owner.team,
      false,
      cx,
      cz,
      owner.yaw,
    );
    clone.isClone = true;
    clone.ownerId = owner.id;
    clone.form = owner.form;
    clone.evoTier = owner.evoTier;
    clone.hp = WITCH_CLONE_HP;
    clone.maxHp = WITCH_CLONE_HP;
    clone.targetId = owner.targetId;
    clone.invulnFrames = 24;
    this.fighters.push(clone);
    this.emit({
      kind: 'witch_summon',
      x: cx,
      y: 1.2,
      z: cz,
      colorHex: 0xa855f7,
      fighterId: owner.id,
      text: '冥影分身!',
      scale: 1.15,
    });
  }

  private triggerTeamCloneSynergy(actor: FighterState): void {
    if (actor.isClone) return;
    const teamClones = this.getLivingTeamClones(actor.team);
    if (teamClones.length === 0) return;
    const preferred = this.getFighter(actor.targetId);
    const enemies = this.getLivingEnemies(actor);
    if (enemies.length === 0) return;
    const target =
      preferred && preferred.team !== actor.team && preferred.state !== 'ko' ? preferred : enemies[0];

    for (const clone of teamClones) {
      if (clone.state === 'hitstun' || clone.state === 'launch' || clone.state === 'knockdown' || clone.state === 'attack') continue;
      clone.targetId = target.id;
      // Flank smoothly on the opposite side of the target from actor for true pincer synergy!
      const ax = actor.x - target.x;
      const az = actor.z - target.z;
      const d = Math.hypot(ax, az) || 1;
      clone.x = target.x - (ax / d) * 2.2;
      clone.z = target.z - (az / d) * 2.2;
      clone.yaw = Math.atan2(target.x - clone.x, target.z - clone.z);
      if (clone.skill3Cooldown <= 0) {
        clone.skill3Cooldown = resolveSkillDef('S3_DASH', clone.form).cooldownFrames ?? 180;
        this.startAttack(clone, 'S3_DASH', 'neutral', true);
      } else {
        this.startAttack(clone, 'A1', 'neutral', true);
      }
      this.setLabel(clone, '协同袭!');
      this.emit({
        kind: 'witch_summon',
        x: clone.x,
        y: clone.y + 1.2,
        z: clone.z,
        colorHex: 0xc084fc,
        fighterId: actor.id,
        text: actor.id === clone.ownerId ? '分身协击!' : '队友协击!',
        scale: 0.9,
      });
    }
  }

  private cleanupDeadOrOrphanClones(): void {
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (!f.isClone) continue;
      const owner = this.getFighter(f.ownerId ?? null);
      const dead = f.hp <= 0 || f.state === 'ko';
      const orphan = !owner || owner.state === 'ko';
      if (dead || orphan) {
        if (dead && owner && owner.state !== 'ko') {
          // 20s CD starts RIGHT NOW after the clone is killed!
          owner.skill1Cooldown = WITCH_CLONE_COOLDOWN_FRAMES;
          this.setLabel(owner, '复制体被击杀 · 20s冷却开始');
        }
        this.emit({
          kind: 'witch_summon',
          x: f.x,
          y: f.y + 1.1,
          z: f.z,
          colorHex: 0x7e22ce,
          fighterId: f.ownerId,
          text: dead ? '分身溃散 · 20s CD' : undefined,
          scale: 0.85,
        });
        const removedId = f.id;
        this.fighters.splice(i, 1);
        // Clear any fighter locked onto the despawned clone
        for (const other of this.fighters) {
          if (other.targetId === removedId) {
            other.targetId = owner && owner.state !== 'ko' ? owner.id : null;
          }
        }
      }
    }
  }

  private updateMinions(): void {
    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      m.life--;
      if (m.attackCooldown > 0) m.attackCooldown--;
      if (m.swingFrames > 0) m.swingFrames--;
      if (m.flashFrames > 0) m.flashFrames--;

      const owner = this.getFighter(m.ownerId);
      if (m.life <= 0 || m.hp <= 0 || !owner || owner.state === 'ko') {
        this.minions.splice(i, 1);
        continue;
      }

      const enemies = this.fighters.filter((e) => e.team !== m.team && e.state !== 'ko');
      if (enemies.length === 0) continue;
      enemies.sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z));
      const target = enemies[0];

      const dx = target.x - m.x;
      const dz = target.z - m.z;
      const dist = Math.hypot(dx, dz) || 1;
      m.yaw = Math.atan2(dx, dz);
      m.y = 0.35 + Math.sin(this.tick * 0.12 + m.id) * 0.12;

      if (dist > 1.85) {
        const speed = 5.4;
        m.x += (dx / dist) * speed * FIXED_DT;
        m.z += (dz / dist) * speed * FIXED_DT;
      }

      const arenaD = Math.hypot(m.x, m.z);
      if (arenaD > ARENA_RADIUS - 0.5) {
        const s = (ARENA_RADIUS - 0.5) / arenaD;
        m.x *= s;
        m.z *= s;
      }

      if (dist <= 2.2 && m.attackCooldown <= 0) {
        m.swingFrames = 14;
        m.attackCooldown = 55;
        if (target.invulnFrames <= 0) {
          const dmg = 5;
          let remaining = dmg;
          if (target.shieldHp > 0) {
            const abs = Math.min(target.shieldHp, remaining);
            target.shieldHp -= abs;
            remaining -= abs;
          }
          target.hp = Math.max(0, target.hp - remaining);
          target.flashFrames = 6;
          if (target.state === 'idle' || target.state === 'move' || target.state === 'recovery') {
            target.state = 'hitstun';
            target.stateFrame = 0;
            target.stateDuration = 22;
            this.setHitReaction(target, m.id % 2 === 0 ? 'light_r' : 'light_l', m.x, m.z);
          }
          if (owner.evoTier < 2) {
            owner.resonance = Math.min(100, owner.resonance + 6);
          }
          this.emit({
            kind: 'hit',
            x: target.x,
            y: target.y + 1.35,
            z: target.z,
            colorHex: 0xc084fc,
            fighterId: owner.id,
            targetId: target.id,
            text: `${dmg}`,
            scale: 0.9,
          });
          if (target.hp <= 0) {
            target.state = 'ko';
            target.stateFrame = 0;
            target.escapeQte = null;
            target.waterStepQte = null;
            this.emit({ kind: 'ko', x: target.x, y: target.y + 1.5, z: target.z, colorHex: 0xfef08a, text: 'KO!', scale: 2.0 });
          }
        }
      }
    }
  }

  private startEvoQteSegment(f: FighterState): void {
    const family = this.getPreferredEvoFamily(f);
    f.evoTargetFamily = family;
    const seg = f.evoSegmentsDone;
    // Random QTE per attempt! Seg 1 & 2 = 3 buttons, Seg 3 (final) = 4 buttons.
    const length = seg >= 2 ? 4 : 3;
    const pool: FaceButton[] = ['A', 'X', 'Y', 'B'];
    const buttons: FaceButton[] = [];
    for (let i = 0; i < length; i++) {
      let pick = pool[Math.floor(this.rand() * pool.length)];
      // Avoid boring 3-in-a-row repeats
      if (i >= 2 && buttons[i - 1] === pick && buttons[i - 2] === pick) {
        pick = pool[(pool.indexOf(pick) + 1) % pool.length];
      }
      buttons.push(pick);
    }

    f.state = 'qte_evo';
    f.stateFrame = 0;
    f.stateDuration = EVO_QTE_TIMER_FRAMES + 20;
    // Evolution channeling is fully interruptible by enemies (completed segments stay locked!)
    f.invulnFrames = 0;
    f.evoQte = {
      kind: 'evo',
      buttons,
      index: 0,
      timer: EVO_QTE_TIMER_FRAMES,
      maxTimer: EVO_QTE_TIMER_FRAMES,
      targetFamily: family,
      segment: seg,
      totalSegments: EVO_SEGMENTS_REQUIRED,
      label: `${DEITY_NAMES[family]}共鸣 · 第 ${seg + 1}/${EVO_SEGMENTS_REQUIRED} 段`,
    };
    this.setLabel(f, `神明共鸣 QTE (${seg + 1}/${EVO_SEGMENTS_REQUIRED}) · 可移动`);
    // Invite teammate in 2v2 for joint deity-bond QTE!
    this.maybeInviteTeammateBond(f, '共鸣护法');
  }

  private updateEvoQteState(
    f: FighterState,
    inp: PlayerInput,
    toTargetX: number,
    toTargetZ: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
  ): void {
    if (!f.evoQte) {
      f.state = 'idle';
      return;
    }

    // Allow slow, deliberate 3D movement while channeling evolution QTE (0.42x speed)!
    const form = FORMS[f.form];
    const mag = Math.hypot(inp.moveX, inp.moveY);
    if (mag > 0.12) {
      const speed = BASE_MOVE_SPEED * form.moveSpeedMult * 0.42 * Math.min(1, mag);
      const mx = fwdX * inp.moveY + rightX * inp.moveX;
      const mz = fwdZ * inp.moveY + rightZ * inp.moveX;
      const mlen = Math.hypot(mx, mz) || 1;
      f.vx = (mx / mlen) * speed;
      f.vz = (mz / mlen) * speed;
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
    } else {
      f.vx *= 0.72;
      f.vz *= 0.72;
    }
    if (f.isPlayerControlled || (this.mode !== 'training' && mag > 0.12)) {
      const desiredYaw = Math.atan2(toTargetX, toTargetZ);
      f.yaw += normalizeAngle(desiredYaw - f.yaw) * 0.25;
    }

    f.evoQte.timer--;
    const pressed = this.getPressedFaceButton(inp);
    if (pressed) {
      const expected = f.evoQte.buttons[f.evoQte.index];
      if (pressed === expected) {
        f.evoQte.index++;
        this.emit({
          kind: 'qte_step',
          x: f.x,
          y: f.y + 2.2,
          z: f.z,
          colorHex: DEITY_COLORS[f.evoTargetFamily ?? 'fire'],
          text: `${pressed}!`,
        });
        if (f.evoQte.index >= f.evoQte.buttons.length) {
          this.completeEvoSegment(f);
          return;
        }
      } else {
        // Wrong button IMMEDIATELY exits evolution QTE! Player must press L3 again to retry with new random QTE.
        f.evoQte = null;
        f.evoCooldown = 36;
        f.state = 'idle';
        this.emit({
          kind: 'qte_fail',
          x: f.x,
          y: f.y + 2.2,
          z: f.z,
          colorHex: 0xf87171,
          text: `按错退出! (保留${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段)`,
        });
        this.setLabel(f, `按错退出 · 保留${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段 (再按L3/F重试)`);
        return;
      }
    }

    // Press Dodge (LT) to immediately exit evolution QTE, KEEP locked segment progress, and dodge back if off CD!
    if (inp.pressLT) {
      f.evoQte = null;
      f.evoCooldown = 24;
      if (f.dodgeCooldown <= 0) {
        this.startDodge(f, inp, fwdX, fwdZ, rightX, rightZ);
        this.setLabel(f, `闪避退出 (保留${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段)`);
      } else {
        f.state = 'idle';
        this.setLabel(f, `退出共鸣 (保留${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段)`);
      }
      return;
    }

    if (f.evoQte.timer <= 0) {
      f.evoQte = null;
      f.evoCooldown = 45;
      f.state = 'idle';
      this.setLabel(f, `共鸣超时 (保留${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED}段)`);
    }
  }

  private completeEvoSegment(f: FighterState): void {
    const family = f.evoTargetFamily ?? this.getPreferredEvoFamily(f);
    f.evoSegmentsDone++;
    f.evoQte = null;
    f.resonance = Math.max(0, f.resonance - 35); // keeps it fast to chain next segment!

    if (f.evoSegmentsDone >= EVO_SEGMENTS_REQUIRED) {
      this.performEvolution(f, family);
    } else {
      f.state = 'idle';
      f.invulnFrames = 0;
      f.evoCooldown = 14;
      // Keep resonance ready if player wants to push straight into the next segment!
      f.resonance = 100;
      this.emit({
        kind: 'evo_segment',
        x: f.x,
        y: f.y + 1.8,
        z: f.z,
        colorHex: DEITY_COLORS[family],
        fighterId: f.id,
        text: `进化进度 ${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED} 段已锁定!`,
        scale: 1.4,
      });
      this.setLabel(f, `已锁定 ${f.evoSegmentsDone}/${EVO_SEGMENTS_REQUIRED} 段 · 再按L3(F)继续`);
    }
  }

  private startSkill4Qte(f: FighterState): void {
    const rawFam = FORMS[f.form].family;
    const family: ActiveDeityFamily = rawFam === 'mortal' ? 'fire' : rawFam;
    const pats = SKILL4_QTE_PATTERNS[family];
    const buttons = f.evoTier >= 2 ? pats.tier2 : pats.tier1;
    const labels: Record<ActiveDeityFamily, string> = {
      fire: '技4 · 焚天陨火 搓招!',
      thunder: '技4 · 万雷天罚 搓招!',
      water: '技4 · 怒涛海啸 搓招!',
      witch: '技4 · 冥界群魂 搓招!',
    };
    f.state = 'qte_skill4';
    f.stateFrame = 0;
    f.stateDuration = SKILL4_QTE_TIMER_FRAMES + 10;
    f.vx = 0;
    f.vz = 0;
    f.skill4Qte = {
      kind: 'skill4',
      buttons: [...buttons],
      index: 0,
      timer: SKILL4_QTE_TIMER_FRAMES,
      maxTimer: SKILL4_QTE_TIMER_FRAMES,
      targetFamily: family,
      label: labels[family],
    };
    this.setLabel(f, '技能4 搓招中...');
  }

  private updateSkill4QteState(
    f: FighterState,
    inp: PlayerInput,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
  ): void {
    if (!f.skill4Qte) {
      f.state = 'idle';
      return;
    }
    // Allow moving smoothly while dialing Skill 4 QTE (0.62x speed)!
    const form = FORMS[f.form];
    const mag = Math.hypot(inp.moveX, inp.moveY);
    if (mag > 0.12) {
      const speed = BASE_MOVE_SPEED * form.moveSpeedMult * 0.62 * Math.min(1, mag);
      const mx = fwdX * inp.moveY + rightX * inp.moveX;
      const mz = fwdZ * inp.moveY + rightZ * inp.moveX;
      const mlen = Math.hypot(mx, mz) || 1;
      f.vx = (mx / mlen) * speed;
      f.vz = (mz / mlen) * speed;
      f.x += f.vx * FIXED_DT;
      f.z += f.vz * FIXED_DT;
    } else {
      f.vx *= 0.72;
      f.vz *= 0.72;
    }
    f.skill4Qte.timer--;
    const pressed = this.getPressedFaceButton(inp);
    if (pressed) {
      const expected = f.skill4Qte.buttons[f.skill4Qte.index];
      if (pressed === expected) {
        f.skill4Qte.index++;
        const rawT = f.skill4Qte.targetFamily;
        const tFam: ActiveDeityFamily = rawT && rawT !== 'mortal' ? rawT : 'fire';
        this.emit({
          kind: 'qte_step',
          x: f.x,
          y: f.y + 2.2,
          z: f.z,
          colorHex: DEITY_COLORS[tFam],
          text: `${pressed}!`,
        });
        if (f.skill4Qte.index >= f.skill4Qte.buttons.length) {
          const skillMap: Record<ActiveDeityFamily, SkillId> = {
            fire: 'S4_PROMETHEUS',
            thunder: 'S4_ZEUS',
            water: 'S4_POSEIDON',
            witch: 'S4_HECATE',
          };
          const castTextMap: Record<ActiveDeityFamily, string> = {
            fire: '★ 焚天陨火!',
            thunder: '★ 万雷天罚!',
            water: '★ 怒涛海啸!',
            witch: '★ 冥界群魂!',
          };
          const sid = skillMap[tFam];
          f.skill4Qte = null;
          f.skill4Cooldown = ULT_COOLDOWN_FRAMES; // 9.0s (540f)!
          this.emit({
            kind: 'skill4_cast',
            x: f.x,
            y: f.y + 1.8,
            z: f.z,
            colorHex: DEITY_COLORS[tFam],
            fighterId: f.id,
            text: castTextMap[tFam],
            scale: 2.0,
          });
          // Dedicated 2.0s (120f) Skill 4 close-up cinematic animation in 1v1/training; simplified in 2v2!
          if (this.mode !== '2v2') {
            this.cinematicMax = 120;
            this.cinematicTimer = 120;
            this.cinematicFighterId = f.id;
            this.cinematicTitle = castTextMap[tFam].replace('★ ', '');
            this.cinematicSub = `${DEITY_NAMES[tFam]} · 觉醒奥义`;
            this.cinematicDesc = tFam === 'fire' ? '裂地熔核 · 轰天炎瀑' : tFam === 'thunder' ? '万雷天域 · 绝境雷狱' : tFam === 'water' ? '化身游龙 · 无CD瞬斩' : '星界化形 · 双神共鸣';
            this.cinematicFamily = tFam;
            this.cinematicColorHex = DEITY_COLORS[tFam];
            this.cinematicPendingKnockback = false;
            this.cinematicPendingSkill4 = { fighterId: f.id, skillId: sid };
            f.state = 'transform';
            f.stateFrame = 0;
            f.stateDuration = 120;
            f.invulnFrames = 140;
            f.vx = 0;
            f.vz = 0;
            this.shake = Math.max(this.shake, 0.42);
            return;
          }
          this.startAttack(f, sid, 'neutral', true);
          return;
        }
      } else {
        f.skill4Qte.timer -= 18;
      }
    }
    if (inp.pressLT || f.skill4Qte.timer <= 0) {
      f.skill4Qte = null;
      f.skill4Cooldown = 45;
      f.state = 'idle';
      this.setLabel(f, '技能4已取消');
    }
  }

  private performEvolution(f: FighterState, family: ActiveDeityFamily): void {
    const nextTier = (f.evoTier + 1) as 1 | 2;
    const formMap: Record<ActiveDeityFamily, [typeof f.form, typeof f.form]> = {
      fire: ['prometheus_1', 'prometheus_2'],
      thunder: ['zeus_1', 'zeus_2'],
      water: ['poseidon_1', 'poseidon_2'],
      witch: ['hecate_1', 'hecate_2'],
    };
    const nextFormId = formMap[family][nextTier - 1];

    const prevRatio = f.hp / f.maxHp;
    const formDef = FORMS[nextFormId];
    f.form = nextFormId;
    f.evoTier = nextTier;
    f.evoTargetFamily = family;
    f.evoRechooseReady = false;
    f.evoSegmentsDone = 0;
    f.resonance = nextTier === 2 ? 100 : 25;
    f.evoCooldown = nextTier === 2 ? 99999 : 60;
    f.maxHp = Math.round(BASE_MAX_HP * formDef.maxHpMult);
    // Preserve ratio + small god-ascension vitality surge
    f.hp = Math.min(f.maxHp, Math.round(f.maxHp * Math.min(1, prevRatio + 0.12)));

    f.state = 'transform';
    f.stateFrame = 0;
    f.stateDuration = this.cinematicMax;
    f.invulnFrames = this.cinematicMax + 30;
    this.hitstopFrames = 0;
    this.slowMoFrames = 0;
    this.shake = 0.35;

    // Trigger short 2.0s global-freeze deity-descent + unique pose close-up + bookmark card + landing!
    const descMap: Record<ActiveDeityFamily, string> = {
      fire: '绯红熔核巨剑 · 被动: 脱离QTE爆炎打断',
      thunder: '苍雷磁轨双叉戟 · 被动: 终点留3s落雷麻痹区',
      water: '潮汐银锋三叉戟 · 被动: QTE闪身背后加长僵直',
      witch: '高达星界法杖 · 被动: 召唤双冥魂傀儡协击',
    };
    this.cinematicMax = 150;
    this.cinematicTimer = this.cinematicMax;
    f.stateDuration = this.cinematicMax;
    f.invulnFrames = this.cinematicMax + 35;
    this.cinematicFighterId = f.id;
    this.cinematicTitle = formDef.name;
    this.cinematicSub = `${formDef.title} · 已转职为`;
    this.cinematicDesc = descMap[family];
    this.cinematicFamily = family;
    this.cinematicColorHex = formDef.accentHex;
    this.cinematicPendingKnockback = true;

    this.emit({
      kind: 'evo_complete',
      x: f.x,
      y: f.y + 1.8,
      z: f.z,
      colorHex: formDef.accentHex,
      fighterId: f.id,
      text: `${formDef.title} · ${formDef.name} 降临!`,
      scale: 2.2,
    });
    this.setLabel(f, `神格觉醒 · ${formDef.name}!`);
  }

  private maybeInviteTeammateBond(initiator: FighterState, reason: string): void {
    if (this.mode !== '2v2') return;
    const mate = this.getLivingTeammate(initiator);
    if (!mate || mate.bondQte || mate.bondCooldown > 0) return;
    mate.bondQte = {
      kind: 'bond',
      buttons: ['X', 'Y', 'LT'],
      index: 0,
      timer: BOND_QTE_TIMER_FRAMES,
      maxTimer: BOND_QTE_TIMER_FRAMES,
      partnerId: initiator.id,
      label: `神明羁绊 · ${reason} (联合搓招)`,
    };
  }

  private triggerDeityBond(f: FighterState, partnerId?: string): void {
    const partner = this.getFighter(partnerId ?? null);
    f.bondCooldown = 260;
    const fFam: DeityFamily = FORMS[f.form].family;
    const pFam: DeityFamily = partner ? FORMS[partner.form].family : 'mortal';

    const isCrossElement =
      (fFam === 'fire' && pFam === 'thunder') || (fFam === 'thunder' && pFam === 'fire');

    if (isCrossElement) {
      // 天火雷劫: massive overload burst!
      const cx = partner ? (f.x + partner.x) * 0.5 : f.x;
      const cz = partner ? (f.z + partner.z) * 0.5 : f.z;
      for (const e of this.fighters) {
        if (e.team === f.team || e.state === 'ko') continue;
        e.hp = Math.max(0, e.hp - 48);
        e.flashFrames = 14;
        e.burnFrames = 120;
        e.state = 'launch';
        e.stateFrame = 0;
        this.setHitReaction(e, 'launch_blast', cx, cz);
        e.vy = 7.4;
        const dx = e.x - cx;
        const dz = e.z - cz;
        const d = Math.hypot(dx, dz) || 1;
        e.vx = (dx / d) * 11;
        e.vz = (dz / d) * 11;
        if (e.hp <= 0) {
          e.state = 'ko';
          this.emit({ kind: 'ko', x: e.x, y: 1.5, z: e.z, colorHex: 0xfef08a, text: 'KO!', scale: 2 });
        }
      }
      f.resonance = Math.min(100, f.resonance + 40);
      if (partner) partner.resonance = Math.min(100, partner.resonance + 40);
      this.shake = 0.72;
      this.slowMoFrames = 26;
      this.emit({
        kind: 'bond_trigger',
        x: cx,
        y: 2.0,
        z: cz,
        colorHex: 0xfef08a,
        text: '神明羁绊 · 天火雷劫!',
        scale: 2.4,
      });
    } else {
      // 双神庇佑: shields + resonance boost!
      f.shieldHp = Math.min(260, f.shieldHp + 160);
      f.resonance = Math.min(100, f.resonance + 45);
      if (partner) {
        partner.shieldHp = Math.min(260, partner.shieldHp + 160);
        partner.resonance = Math.min(100, partner.resonance + 45);
      }
      this.emit({
        kind: 'bond_trigger',
        x: f.x,
        y: 2.0,
        z: f.z,
        colorHex: 0x60a5fa,
        text: '神明羁绊 · 双神庇佑!',
        scale: 1.8,
      });
    }
  }
}
