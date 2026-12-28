export type GameMode = 'training' | '1v1' | '2v2';
export type AiDifficulty = 'rookie' | 'normal' | 'hard';

/** Live 3D weapon-blade segment & torso capsule sampled from posed mech meshes each frame. */
export interface ModelHitbox {
  gx: number;
  gy: number;
  gz: number;
  tx: number;
  ty: number;
  tz: number;
  ptx: number;
  pty: number;
  ptz: number;
  bx: number;
  by: number;
  bz: number;
  hx: number;
  hy: number;
  hz: number;
  bodyRadius: number;
}

export type FaceButton = 'A' | 'X' | 'Y' | 'B';
export type SequenceButton = 'X' | 'Y' | 'B';
export type DirectionMod = 'neutral' | 'forward' | 'back' | 'side';

export type FormId =
  | 'mortal'
  | 'prometheus_1'
  | 'zeus_1'
  | 'poseidon_1'
  | 'hecate_1'
  | 'prometheus_2'
  | 'zeus_2'
  | 'poseidon_2'
  | 'hecate_2';

export type DeityFamily = 'mortal' | 'fire' | 'thunder' | 'water' | 'witch';

/** Extensible ranged skill archetype. */
export type RangedBehavior = 'bolt' | 'meteor' | 'volley' | 'wave' | 'summon';

/** Per-class skill performance & VFX overrides so every deity feels mechanically distinct! */
export interface ClassSkillOverride {
  name?: string;
  startup?: number;
  active?: number;
  baseRecovery?: number;
  damage?: number;
  range?: number;
  width?: number;
  lungeSpeed?: number;
  knockback?: number;
  colorHex?: number;
  /** Per-skill cooldown override for this deity (frames @ 60Hz) */
  cooldownFrames?: number;
  /** Dodge cooldown multiplier */
  rangedBehavior?: RangedBehavior;
  projectileSpeed?: number;
  projectileRadius?: number;
  projectileCount?: number;
  chainRangedStyle?: 'twin' | 'pillar' | 'funnel';
}

export type SkillId =
  | 'A1'
  | 'A2'
  | 'A3'
  | 'S1_RANGED'
  | 'S2_PARRY'
  | 'S3_DASH'
  | 'S4_PROMETHEUS'
  | 'S4_ZEUS'
  | 'S4_POSEIDON'
  | 'S4_HECATE'
  | 'C1_RANGED'
  | 'C2_PARRY'
  | 'C3_DASH'
  | 'FIN_ALPHA'
  | 'FIN_BETA'
  | 'FIN_GAMMA'
  | 'FIN_DELTA'
  | 'FIN_OMEGA';

export type ComboRouteId = 'alpha' | 'beta' | 'gamma' | 'delta' | 'omega';

export type ClashRouteId = 'alpha' | 'beta' | 'gamma' | 'delta';
export type ClashAnchorSlot = 'hilt' | 'blade_tip' | 'hand_l' | 'hand_r' | 'eye' | 'chest';

export interface ClashState {
  phase: 'intro' | 'duel' | 'combo_exec';
  attackerId: string;
  defenderId: string;
  timer: number;
  maxTimer: number;
  selectedRoute: ClashRouteId | null;
  atkButtons: FaceButton[];
  atkIndex: number;
  atkAnchors: ClashAnchorSlot[];
  defButtons: FaceButton[];
  defIndex: number;
  defAnchors: ClashAnchorSlot[];
  execHitsDone: number;
  atkMissFlash: number;
  defMissFlash: number;
  lastShatterSlot?: ClashAnchorSlot | null;
  baseMidX?: number;
  baseMidZ?: number;
  baseDirX?: number;
  baseDirZ?: number;
}

export type HitReactKind =
  | 'light_l'
  | 'light_r'
  | 'heavy_gut'
  | 'stagger_back'
  | 'stagger_fwd'
  | 'ranged'
  | 'shock'
  | 'parry_break'
  | 'launch_arc'
  | 'launch_spin'
  | 'launch_blast';

export type FighterStateKind =
  | 'idle'
  | 'move'
  | 'attack'
  | 'recovery'
  | 'dodge'
  | 'hitstun'
  | 'launch'
  | 'knockdown'
  | 'wakeup'
  | 'qte_evo'
  | 'qte_skill4'
  | 'parry_stance'
  | 'transform'
  | 'ko';

/** Per-frame input snapshot (network-friendly, deterministic). */
export interface PlayerInput {
  /** Left stick X (-1..1), relative to camera/screen right. */
  moveX: number;
  /** Left stick Y (-1..1), positive = forward/up. */
  moveY: number;
  /** Optional horizontal camera forward yaw (radians, +Z = 0, +X = +pi/2) for camera-relative player movement. */
  camYaw?: number;
  /** Edge-triggered button presses this tick. */
  pressA: boolean;
  pressX: boolean;
  pressY: boolean;
  /** True while Y (or keyboard I) is held continuously — extends parry stance up to 2.0s! */
  holdY?: boolean;
  pressB: boolean;
  pressLT: boolean;
  pressLB: boolean;
  /** RB / R1: Enter 3s mutual-freeze combo standoff (连招待读区间) when enemy is struck! */
  pressRB?: boolean;
  /** RT: Enter Skill 4 (evolution-unlocked specialty move) QTE dial */
  pressRT: boolean;
  /** L3 (press left stick): Trigger segmented evolution transformation QTE */
  pressL3: boolean;
  /** R3 (press right stick): Reset evolution path choice while keeping full resonance charge! */
  pressR3: boolean;
}

export interface FormDef {
  id: FormId;
  name: string;
  title: string;
  family: DeityFamily;
  tier: 0 | 1 | 2;
  /** Visual colors */
  primaryHex: number;
  accentHex: number;
  emissiveHex: number;
  cssColor: string;
  /** Pros & cons stat multipliers */
  maxHpMult: number;
  damageMult: number;
  moveSpeedMult: number;
  attackSpeedMult: number;
  dodgeCooldownMult: number;
  hitstunResist: number; // 0..0.4
  rangeMult: number;
  prosText: string;
  consText: string;
}

export interface SkillDef {
  id: SkillId;
  name: string;
  isCounter: boolean;
  isFinisher: boolean;
  sequence?: SequenceButton[];
  startup: number;   // frames @ 60Hz
  active: number;
  baseRecovery: number;
  damage: number;
  range: number;
  width: number;
  lungeSpeed: number;
  knockback: number;
  hitstun: number;
  launches: boolean;
  resonanceGain: number;
  fireAffinity: number;
  thunderAffinity: number;
  colorHex: number;
}

export interface ComboRouteDef {
  id: ComboRouteId;
  name: string;
  steps: SkillId[];
  finisher: SkillId;
  tier2Only?: boolean;
  hint: string;
  accentHex: number;
}

export interface QtePrompt {
  kind: 'evo' | 'escape' | 'bond' | 'skill4' | 'water_step';
  buttons: (FaceButton | 'LT')[];
  index: number;
  timer: number;     // frames remaining
  maxTimer: number;
  targetFamily?: DeityFamily;
  segment?: number;  // 0..2
  totalSegments?: number;
  partnerId?: string;
  label: string;
}

/** Lingering ground hazard: Thunder passive/domain, Fire flame trail, or Lava fissure! */
export interface LightningHazard {
  id: number;
  ownerId: string;
  team: 0 | 1;
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  kind?: 'thunder' | 'fire_trail' | 'zeus_domain' | 'lava_fissure';
  tickTimer?: number;
  dmg?: number;
}

/** Witch deity passive: autonomous soul puppet minion that attacks & coordinates! */
export interface SummonMinion {
  id: number;
  ownerId: string;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  life: number;     // counts down from 840 (14s)
  attackCooldown: number;
  swingFrames: number;
  flashFrames: number;
}

export interface Projectile {
  id: number;
  ownerId: string;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  hitstun: number;
  launches: boolean;
  life: number;
  colorHex: number;
  family: DeityFamily;
  tier?: 0 | 1 | 2;
  style?: RangedBehavior;
  /** True for Witch B homing orbs (purple-white, 2x move speed, breakable by A/Y!). */
  homing?: boolean;
  breakable?: boolean;
  /** True for Thunder T2 homing/chain lightning bolt. */
  chainJump?: boolean;
  /** True for Water T2 enlarged weapon water-dragon wave (3 body lengths). */
  isWaterDragon?: boolean;
  /** True for Fire+Witch fused homing soul-fire orb. */
  isSoulFire?: boolean;
  /** True for Water X red-flash impaling spear (1.5s stun). */
  isSpear?: boolean;
  /** Initial direction lock for straight Thunder T1 lightning beam path. */
  beamLength?: number;
  /** True for Zeus X weapon-anchored Y-shaped laser pillar (NOT a flying projectile!). */
  isLaserBeam?: boolean;
  beamYaw?: number;
  hitIds?: string[];
}

export interface FighterState {
  id: string;
  name: string;
  team: 0 | 1;
  isPlayerControlled: boolean;
  /** True for Witch summon clones (AI-controlled duplicate of owner, HP 20, 20s CD after death). */
  isClone?: boolean;
  ownerId?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians, facing angle in XZ plane (+Z = 0)
  hp: number;
  maxHp: number;
  form: FormId;
  targetId: string | null;

  state: FighterStateKind;
  stateFrame: number;
  stateDuration: number;

  // Combat / attack
  activeSkill: SkillId | null;
  activeDirMod: DirectionMod;
  /** Active startup windup frames for visual telegraphing in renderer */
  activeStartup: number;
  /** True when executing Step 2+ or auto-finisher inside a preset combo route (no windup/no recovery!) */
  inComboChain: boolean;
  /** Parry stance active (from Skill 2 / Y) */
  parryFrames: number;
  /** Built-in per-skill cooldowns (frames @ 60Hz, 120 = 2.0s). Normal A has no CD. */
  skill1Cooldown: number;
  skill2Cooldown: number;
  skill3Cooldown: number;
  /** Active Skill 4 (RT) QTE dial */
  skill4Qte: QtePrompt | null;
  skill4Cooldown: number;
  attackHitIds: string[];
  pendingAutoFinisher: SkillId | null;
  lastMoveWasOnRoute: boolean;
  offRouteRecovery: boolean;

  // A chain & X/Y/B sequence buffer
  aChainStep: number; // 0..3
  aChainTimer: number;
  seqBuffer: SequenceButton[];
  seqTimer: number;
  /** Fighting-game combo pre-input queue (holds up to 8 buttons so an entire 6-key route can be dialed ahead!). */
  comboInputQueue?: FaceButton[];
  comboInputTimer?: number;

  // Combo route progress
  routeId: ComboRouteId | null;
  routeStepIndex: number;
  routeTimer: number;
  comboCount: number;
  comboResetTimer: number;

  // Dodge / Counter / Wakeup
  dodgeCooldown: number;
  invulnFrames: number;
  counterWindow: number; // >0 => counter skill set active
  wakeupReadyFrame: number; // frames after knockdown begins (~12 = 0.2s)
  burnFrames: number;
  burnTickTimer: number;

  /** Hitstun escape QTE: delayed 1.0s before appearing, 3-segment flow (wrong press never resets!). */
  hitstunEscapeDelay: number;     // counts down from 60 before showing prompt
  hitstunEscapeWindow: number;    // counts down from 540 (9.0s)
  hitstunEscapeSegDone: number;   // 0..3
  hitstunEscapeCooldown: number;
  escapeQte: QtePrompt | null;

  /** Thunder hazard paralysis cycle: 0.5s stun (30f) -> 0.3s free (18f) -> repeat while inside! */
  paralysisStunFrames: number;
  paralysisImmuneFrames: number;

  /** Water passive: QTE prompt to blink behind target & launch an extended-stun normal! */
  waterStepQte: QtePrompt | null;
  waterStepCooldown: number;

  // Evolution (segmented QTE + R3 repeatable class re-choose!)
  resonance: number;         // 0..100
  affinityFire: number;
  affinityThunder: number;
  affinityWater: number;
  affinityWitch: number;
  evoTier: 0 | 1 | 2;
  evoTargetFamily: Exclude<DeityFamily, 'mortal'> | null;
  /** True after pressing R3: keeps full resonance so L3 picks deity (X/Y/B/A) then any combo activates QTE! */
  evoRechooseReady: boolean;
  /** True while choosing target deity via X(火)/Y(雷)/B(水)/A(巫) right after R3 -> L3. */
  evoPickActive: boolean;
  evoSegmentsDone: number;   // 0..3 persisted even if interrupted!
  evoQte: QtePrompt | null;
  canTriggerEvo: boolean;
  evoCooldown: number;

  // 2v2 Deity Bond QTE
  bondQte: QtePrompt | null;
  bondCooldown: number;
  shieldHp: number;

  // Animation helpers
  flashFrames: number;
  hitReact: HitReactKind;
  hitDirX: number; // local right component (+1 hit from right, -1 hit from left)
  hitDirZ: number; // local front component (+1 hit from front, -1 hit from behind)
  lastActionLabel: string;
  lastActionTimer: number;

  // V2 combat states & cross-elemental reactions
  walkPhase?: number;
  redFlashFrames?: number;
  blueFlashFrames?: number;
  dragonFormFrames?: number;
  zeusDomainFrames?: number;
  zeusDomainFreeMove?: boolean;
  blindFrames?: number;
  soulBurnFrames?: number;
  cloneMorphFrames?: number;
  cloneOrigForm?: FormId;
  lastHitByFamily?: DeityFamily | null;
  lastHitByTimer?: number;
  lastHitById?: string | null;
  pendingJumpStrike?: {
    timer: number;
    targetId: string | null;
    isBlueCounter?: boolean;
    lockedX?: number;
    lockedZ?: number;
  } | null;
  pendingWaterFollowup?: { timer: number; targetId: string; step: number } | null;
  thunderCharge?: { skill: 'X' | 'B'; frame: number; maxFrames: number } | null;
  inZeusDomain?: boolean;
  /** RB Clash standoff role & animation flags */
  clashRole?: 'attacker' | 'defender' | null;
  clashLocked?: boolean;
  clashExecRoute?: ClashRouteId | null;
  clashExecProgress?: number;
}

export type SimEventKind =
  | 'hit'
  | 'launch'
  | 'perfect_dodge'
  | 'route_step'
  | 'route_finish'
  | 'off_route'
  | 'qte_step'
  | 'qte_fail'
  | 'escape_success'
  | 'evo_segment'
  | 'evo_complete'
  | 'bond_trigger'
  | 'parry_success'
  | 'projectile_hit'
  | 'skill4_cast'
  | 'combo_chain'
  | 'cd_blocked'
  | 'fire_burst_escape'
  | 'thunder_hazard'
  | 'water_blink'
  | 'witch_summon'
  | 'evo_rechoose'
  | 'ko'
  | 'wakeup'
  | 'burn_tick'
  | 'element_reaction'
  | 'red_flash'
  | 'clash_start'
  | 'clash_shatter'
  | 'clash_win'
  | 'clash_escape'
  | 'clash_timeout'
  | 'clash_miss';

export interface SimEvent {
  kind: SimEventKind;
  x: number;
  y: number;
  z: number;
  colorHex: number;
  fighterId?: string;
  targetId?: string;
  text?: string;
  scale?: number;
  routeId?: ComboRouteId;
  hitStep?: number;
}

export interface HudSnapshot {
  mode: GameMode;
  tick: number;
  winnerTeam: -1 | 0 | 1;
  slowMoFrames: number;
  shake: number;
  fighters: FighterState[];
  announcements: { id: number; text: string; color: string; ttl: number }[];
  gamepadConnected: boolean;
  gamepadName: string;
  networkStatus: string;
}
