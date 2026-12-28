import type { ClashRouteId, ClassSkillOverride, ComboRouteDef, DeityFamily, FaceButton, FormDef, FormId, SkillDef, SkillId } from './types';

export const ARENA_RADIUS = 13.5;
export const BASE_MAX_HP = 2000;
export const BASE_MOVE_SPEED = 6.2;
export const FIXED_DT = 1 / 60;

/** Knockdown grounded delay before LT wake-up becomes active (~0.2s). */
export const KNOCKDOWN_WAKEUP_DELAY_FRAMES = 12;
export const KNOCKDOWN_AUTO_WAKEUP_FRAMES = 36;

/** Delay before hitstun escape QTE appears (1.0s @ 60Hz) and total 3-segment window (9.0s). */
export const HITSTUN_ESCAPE_DELAY_FRAMES = 36; // 0.6s @ 60Hz
export const HITSTUN_ESCAPE_WINDOW_FRAMES = 540;
export const HITSTUN_ESCAPE_SEGMENTS = 1;
export const HITSTUN_ESCAPE_COOLDOWN_FRAMES = 360;

/** Thunder passive hazard timing: 3.0s lifetime, 0.5s paralysis stun + 0.3s free window loop. */
export const THUNDER_HAZARD_LIFE_FRAMES = 180;
export const THUNDER_PARALYZE_STUN_FRAMES = 30;
export const THUNDER_PARALYZE_IMMUNE_FRAMES = 18;

/** Witch passive summon clone constants: HP 20, 20s CD starts ONLY after clone is killed! */
export const WITCH_MAX_MINIONS = 1;
export const WITCH_MINION_LIFE_FRAMES = 840;
export const WITCH_CLONE_HP = 20;
export const WITCH_CLONE_COOLDOWN_FRAMES = 1200; // 20.0s @ 60Hz

/** Water passive behind-enemy blink QTE window & cooldown. */
export const WATER_STEP_QTE_FRAMES = 150;
export const WATER_STEP_COOLDOWN_FRAMES = 420; // 7.0s @ 60Hz

/** Perfect dodge counter window (1.8s so players can comfortably dial a 3-button counter skill). */
export const COUNTER_WINDOW_FRAMES = 108;

/** Built-in cooldowns: X=4.0s (240f), Y=0s (no CD), B=1.3s (78f), LT=1.0s (60f), RT=9.0s (540f). */
export const SKILL_COOLDOWN_FRAMES = 240;
export const DODGE_COOLDOWN_FRAMES = 60; // 1.0s CD!
export const DASH_COOLDOWN_FRAMES = 78;  // 1.3s CD!
export const ULT_COOLDOWN_FRAMES = 540;  // 9.0s CD!

/** Input dial buffer for X/Y/B sequences (1.0s between presses for comfortable dialing). */
export const SEQ_BUFFER_TIMEOUT_FRAMES = 60;

/** Evolution QTE timers (crisp 3.0s window per segment for real tension & challenge!). */
export const EVO_QTE_TIMER_FRAMES = 180; // 3.0s per segment
export const EVO_QTE_WRONG_PENALTY_FRAMES = 15; // 0.25s penalty
export const BOND_QTE_TIMER_FRAMES = 360; // 6.0s for 2v2 joint cast

/** Evolution requires 3 fast QTE segments per tier. */
export const EVO_SEGMENTS_REQUIRED = 3;

export const FORMS: Record<FormId, FormDef> = {
  mortal: {
    id: 'mortal',
    name: '觉醒者',
    title: '凡人素体',
    family: 'mortal',
    tier: 0,
    primaryHex: 0xcbd5e1,
    accentHex: 0x38bdf8,
    emissiveHex: 0x1e293b,
    cssColor: '#7dd3fc',
    maxHpMult: 1.0,
    damageMult: 1.0,
    moveSpeedMult: 1.0,
    attackSpeedMult: 1.0,
    dodgeCooldownMult: 1.0,
    hitstunResist: 0,
    rangeMult: 1.0,
    prosText: '均衡素体 · 连招套可导向火/雷/水/巫',
    consText: '无神明被动与武器特性',
  },
  prometheus_1: {
    id: 'prometheus_1',
    name: '普罗米修斯',
    title: '一阶 · 先知火神',
    family: 'fire',
    tier: 1,
    primaryHex: 0xf97316,
    accentHex: 0xfef08a,
    emissiveHex: 0x9a3412,
    cssColor: '#fb923c',
    maxHpMult: 1.08,
    damageMult: 1.28,
    moveSpeedMult: 1.0,
    attackSpeedMult: 1.0,
    dodgeCooldownMult: 1.0,
    hitstunResist: 0.25,
    rangeMult: 1.15,
    prosText: '性能均衡+伤害+28% · 灼烧 · 被动:脱离QTE变为爆炎打断',
    consText: '缺乏极致机动与控场',
  },
  zeus_1: {
    id: 'zeus_1',
    name: '宙斯',
    title: '一阶 · 苍穹雷神',
    family: 'thunder',
    tier: 1,
    primaryHex: 0x38bdf8,
    accentHex: 0xe0f2fe,
    emissiveHex: 0x1d4ed8,
    cssColor: '#60a5fa',
    maxHpMult: 0.94,
    damageMult: 1.42,
    moveSpeedMult: 1.04,
    attackSpeedMult: 0.92,
    dodgeCooldownMult: 1.1,
    hitstunResist: 0.05,
    rangeMult: 1.2,
    prosText: '伤害+42% · 技能极难闪避 · 被动:终点留3s落雷麻痹区',
    consText: '前后摇更长 · 技能CD 4.5s',
  },
  poseidon_1: {
    id: 'poseidon_1',
    name: '波塞冬',
    title: '一阶 · 怒涛海神',
    family: 'water',
    tier: 1,
    primaryHex: 0x06b6d4,
    accentHex: 0xa5f3fc,
    emissiveHex: 0x155e75,
    cssColor: '#22d3ee',
    maxHpMult: 0.98,
    damageMult: 0.88,
    moveSpeedMult: 1.28,
    attackSpeedMult: 1.22,
    dodgeCooldownMult: 0.65,
    hitstunResist: 0.05,
    rangeMult: 1.05,
    prosText: '极致灵活 · 突进CD 2.0s · 被动:QTE闪身背后加长僵直普攻',
    consText: '基础伤害-12% · 需高频连段',
  },
  hecate_1: {
    id: 'hecate_1',
    name: '赫卡忒',
    title: '一阶 · 冥月巫神',
    family: 'witch',
    tier: 1,
    primaryHex: 0xa855f7,
    accentHex: 0xf0abfc,
    emissiveHex: 0x581c87,
    cssColor: '#c084fc',
    maxHpMult: 0.96,
    damageMult: 0.96,
    moveSpeedMult: 1.05,
    attackSpeedMult: 1.02,
    dodgeCooldownMult: 1.05,
    hitstunResist: 0.1,
    rangeMult: 1.12,
    prosText: '召唤冥界傀儡协同作战 · 连招同步追击',
    consText: '技能CD 4.8s · 依赖傀儡站场',
  },
  prometheus_2: {
    id: 'prometheus_2',
    name: '焚天·普罗米修斯',
    title: '二阶 · 窃火神王',
    family: 'fire',
    tier: 2,
    primaryHex: 0xef4444,
    accentHex: 0xfde047,
    emissiveHex: 0x7f1d1d,
    cssColor: '#f87171',
    maxHpMult: 1.16,
    damageMult: 1.54,
    moveSpeedMult: 1.02,
    attackSpeedMult: 1.04,
    dodgeCooldownMult: 1.0,
    hitstunResist: 0.35,
    rangeMult: 1.3,
    prosText: '伤害+54% · 巨型炎爆 · 解锁神王连ω',
    consText: '依赖正面压制',
  },
  zeus_2: {
    id: 'zeus_2',
    name: '雷狱·宙斯',
    title: '二阶 · 万雷主宰',
    family: 'thunder',
    tier: 2,
    primaryHex: 0x818cf8,
    accentHex: 0xfef9c3,
    emissiveHex: 0x312e81,
    cssColor: '#a78bfa',
    maxHpMult: 0.9,
    damageMult: 1.72,
    moveSpeedMult: 1.1,
    attackSpeedMult: 0.96,
    dodgeCooldownMult: 1.08,
    hitstunResist: 0.08,
    rangeMult: 1.32,
    prosText: '伤害+72% · 大范围雷狱落雷 · 解锁神王连ω',
    consText: '前后摇重 · 生命上限-10%',
  },
  poseidon_2: {
    id: 'poseidon_2',
    name: '沧溟·波塞冬',
    title: '二阶 · 深海主宰',
    family: 'water',
    tier: 2,
    primaryHex: 0x0ea5e9,
    accentHex: 0x67e8f9,
    emissiveHex: 0x0c4a6e,
    cssColor: '#38bdf8',
    maxHpMult: 1.0,
    damageMult: 1.08,
    moveSpeedMult: 1.38,
    attackSpeedMult: 1.35,
    dodgeCooldownMult: 0.55,
    hitstunResist: 0.1,
    rangeMult: 1.18,
    prosText: '移速+38% · 攻速+35% · 突进CD 1.6s · 解锁神王连ω',
    consText: '单发伤害仍偏温和',
  },
  hecate_2: {
    id: 'hecate_2',
    name: '幽月·赫卡忒',
    title: '二阶 · 冥界女王',
    family: 'witch',
    tier: 2,
    primaryHex: 0x9333ea,
    accentHex: 0xf5d0fe,
    emissiveHex: 0x3b0764,
    cssColor: '#e879f9',
    maxHpMult: 1.02,
    damageMult: 1.18,
    moveSpeedMult: 1.1,
    attackSpeedMult: 1.08,
    dodgeCooldownMult: 1.0,
    hitstunResist: 0.15,
    rangeMult: 1.25,
    prosText: '双傀儡狂暴强化 · 协同斩爆发 · 解锁神王连ω',
    consText: '技能CD较长',
  },
};

/** Skill 4 (RT) specialty QTE timer (generous 4.5s window). */
export const SKILL4_QTE_TIMER_FRAMES = 270;

/** Parry stance duration for Skill 2 (Y). */
export const PARRY_STANCE_FRAMES = 26;

export const SKILL4_QTE_PATTERNS: Record<Exclude<DeityFamily, 'mortal'>, { tier1: ('X' | 'Y' | 'B' | 'A')[]; tier2: ('X' | 'Y' | 'B' | 'A')[] }> = {
  fire: { tier1: ['X', 'Y', 'B'], tier2: ['X', 'Y', 'B', 'A'] },
  thunder: { tier1: ['X', 'B', 'Y'], tier2: ['X', 'B', 'Y', 'A'] },
  water: { tier1: ['B', 'X', 'A'], tier2: ['B', 'X', 'Y', 'A'] },
  witch: { tier1: ['Y', 'X', 'B'], tier2: ['Y', 'X', 'A', 'B'] },
};

export const SKILLS: Record<SkillId, SkillDef> = {
  // === 3-Hit Normal Attack Chain (A -> A -> A) with clear reactable windup! ===
  A1: {
    id: 'A1',
    name: '普攻·一段',
    isCounter: false,
    isFinisher: false,
    startup: 8, // Fast 20f (0.33s) crisp opener!
    active: 12,
    baseRecovery: 12,
    damage: 10,
    range: 1.95,
    width: 0.72,
    lungeSpeed: 13.5, // 3x sweeping lunge (~1.5 body lengths!)
    knockback: 0.75,
    hitstun: 64,
    launches: false,
    resonanceGain: 9,
    fireAffinity: 1,
    thunderAffinity: 1,
    colorHex: 0xe2e8f0,
  },
  A2: {
    id: 'A2',
    name: '普攻·二段',
    isCounter: false,
    isFinisher: false,
    startup: 6, // Fast seamless 19f (0.32s) flowing right out of A1!
    active: 13,
    baseRecovery: 12,
    damage: 10,
    range: 2.05,
    width: 0.76,
    lungeSpeed: 14.4, // 3x sweeping lunge (~1.5 body lengths!)
    knockback: 0.9,
    hitstun: 78,
    launches: false,
    resonanceGain: 10,
    fireAffinity: 1,
    thunderAffinity: 2,
    colorHex: 0xbae6fd,
  },
  A3: {
    id: 'A3',
    name: '普攻·三段',
    isCounter: false,
    isFinisher: false,
    startup: 18, // Slow weighty 44f (0.73s) grand leap -> slam -> kneel!
    active: 26,
    baseRecovery: 20,
    damage: 12,
    range: 2.48, // +0.3 body-length reach over A1/A2 for neutral poke!
    width: 0.96,
    lungeSpeed: 15.6, // 3x sweeping lunge (~1.5 body lengths!)
    knockback: 1.15,
    hitstun: 70,
    launches: false,
    resonanceGain: 12,
    fireAffinity: 2,
    thunderAffinity: 1,
    colorHex: 0xfef08a,
  },

  // === Direct Face-Button Skills (X = Ranged, Y = Parry/Counter, B = Dash) ===
  S1_RANGED: {
    id: 'S1_RANGED',
    name: '技1·裂空弹 (远程)',
    isCounter: false,
    isFinisher: false,
    startup: 22, // ~0.37s visible charge windup
    active: 14,
    baseRecovery: 26,
    damage: 13,
    range: 12.0,
    width: 1.4,
    lungeSpeed: -6.0, // 3x recoil back
    knockback: 1.2,
    hitstun: 68,
    launches: false,
    resonanceGain: 18,
    fireAffinity: 4,
    thunderAffinity: 4,
    colorHex: 0x38bdf8,
  },
  S2_PARRY: {
    id: 'S2_PARRY',
    name: '技2·御影反 (反制平A)',
    isCounter: false,
    isFinisher: false,
    startup: 14, // clear defensive guard windup
    active: 14,
    baseRecovery: 24,
    damage: 13,
    range: 2.6,
    width: 1.4,
    lungeSpeed: 13.5, // 3x parry advance
    knockback: 4.5,
    hitstun: 72,
    launches: false,
    resonanceGain: 22,
    fireAffinity: 6,
    thunderAffinity: 2,
    colorHex: 0xfde047,
  },
  S3_DASH: {
    id: 'S3_DASH',
    name: '技3·破空突 (突进)',
    isCounter: false,
    isFinisher: false,
    startup: 20, // ~0.33s crouch telegraph before lunging forward!
    active: 16,
    baseRecovery: 24,
    damage: 13,
    range: 2.9,
    width: 1.15,
    lungeSpeed: 24.3, // scaled 0.6x for crisp control (~2.7 body lengths)
    knockback: 1.0,
    hitstun: 70,
    launches: false,
    resonanceGain: 18,
    fireAffinity: 2,
    thunderAffinity: 7,
    colorHex: 0x818cf8,
  },

  // === Evolution-Unlocked Skill 4 (Triggered via RT -> quick QTE!) ===
  S4_PROMETHEUS: {
    id: 'S4_PROMETHEUS',
    name: '技4·焚天陨火',
    isCounter: false,
    isFinisher: true,
    startup: 18,
    active: 14,
    baseRecovery: 28,
    damage: 38,
    range: 3.4,
    width: 2.6,
    lungeSpeed: 18.0,
    knockback: 10.5,
    hitstun: 76,
    launches: true,
    resonanceGain: 25,
    fireAffinity: 10,
    thunderAffinity: 0,
    colorHex: 0xf97316,
  },
  S4_ZEUS: {
    id: 'S4_ZEUS',
    name: '技4·万雷天罚',
    isCounter: false,
    isFinisher: true,
    startup: 24,
    active: 14,
    baseRecovery: 32,
    damage: 42,
    range: 3.8,
    width: 2.6,
    lungeSpeed: 54.0,
    knockback: 9.5,
    hitstun: 76,
    launches: true,
    resonanceGain: 25,
    fireAffinity: 0,
    thunderAffinity: 10,
    colorHex: 0x38bdf8,
  },
  S4_POSEIDON: {
    id: 'S4_POSEIDON',
    name: '技4·怒涛海啸',
    isCounter: false,
    isFinisher: true,
    startup: 13,
    active: 14,
    baseRecovery: 24,
    damage: 34,
    range: 3.6,
    width: 2.6,
    lungeSpeed: 66.0,
    knockback: 11.0,
    hitstun: 76,
    launches: true,
    resonanceGain: 25,
    fireAffinity: 0,
    thunderAffinity: 0,
    colorHex: 0x06b6d4,
  },
  S4_HECATE: {
    id: 'S4_HECATE',
    name: '技4·冥界群魂',
    isCounter: false,
    isFinisher: true,
    startup: 18,
    active: 14,
    baseRecovery: 28,
    damage: 36,
    range: 3.6,
    width: 2.6,
    lungeSpeed: 18.0,
    knockback: 9.2,
    hitstun: 76,
    launches: true,
    resonanceGain: 25,
    fireAffinity: 0,
    thunderAffinity: 0,
    colorHex: 0xa855f7,
  },

  // === Perfect-Dodge Counter Enhanced Versions (X / Y / B during counterWindow) ===
  C1_RANGED: {
    id: 'C1_RANGED',
    name: '反·神雷破 (强远程)',
    isCounter: true,
    isFinisher: false,
    startup: 12,
    active: 6,
    baseRecovery: 16,
    damage: 18,
    range: 14.0,
    width: 1.8,
    lungeSpeed: -6.0,
    knockback: 3.0,
    hitstun: 74,
    launches: false,
    resonanceGain: 32,
    fireAffinity: 3,
    thunderAffinity: 8,
    colorHex: 0x7dd3fc,
  },
  C2_PARRY: {
    id: 'C2_PARRY',
    name: '反·逆焰震 (强反爆)',
    isCounter: true,
    isFinisher: false,
    startup: 10,
    active: 8,
    baseRecovery: 18,
    damage: 20,
    range: 4.6,
    width: 3.4,
    lungeSpeed: 22.5,
    knockback: 7.0,
    hitstun: 76,
    launches: true,
    resonanceGain: 34,
    fireAffinity: 9,
    thunderAffinity: 3,
    colorHex: 0xfb923c,
  },
  C3_DASH: {
    id: 'C3_DASH',
    name: '反·瞬狱刺 (超突进)',
    isCounter: true,
    isFinisher: false,
    startup: 11,
    active: 9,
    baseRecovery: 16,
    damage: 19,
    range: 5.4,
    width: 2.2,
    lungeSpeed: 50.4,
    knockback: 4.2,
    hitstun: 74,
    launches: false,
    resonanceGain: 34,
    fireAffinity: 4,
    thunderAffinity: 8,
    colorHex: 0xc4b5fd,
  },

  // === Automatic Launch Finishers (appended when completing a route) ===
  FIN_ALPHA: {
    id: 'FIN_ALPHA',
    name: '终结·升天裂',
    isCounter: false,
    isFinisher: true,
    startup: 16,
    active: 8,
    baseRecovery: 20,
    damage: 22,
    range: 4.5,
    width: 2.8,
    lungeSpeed: 27.0,
    knockback: 8.8,
    hitstun: 48,
    launches: true,
    resonanceGain: 30,
    fireAffinity: 8,
    thunderAffinity: 3,
    colorHex: 0xfdba74,
  },
  FIN_BETA: {
    id: 'FIN_BETA',
    name: '终结·疾影坠',
    isCounter: false,
    isFinisher: true,
    startup: 15,
    active: 8,
    baseRecovery: 18,
    damage: 22,
    range: 4.9,
    width: 2.5,
    lungeSpeed: 42.0,
    knockback: 8.5,
    hitstun: 48,
    launches: true,
    resonanceGain: 30,
    fireAffinity: 2,
    thunderAffinity: 9,
    colorHex: 0x38bdf8,
  },
  FIN_GAMMA: {
    id: 'FIN_GAMMA',
    name: '终结·神罚落',
    isCounter: false,
    isFinisher: true,
    startup: 18,
    active: 9,
    baseRecovery: 22,
    damage: 25,
    range: 5.0,
    width: 3.4,
    lungeSpeed: 30.0,
    knockback: 10.8,
    hitstun: 52,
    launches: true,
    resonanceGain: 36,
    fireAffinity: 10,
    thunderAffinity: 4,
    colorHex: 0x06b6d4,
  },
  FIN_DELTA: {
    id: 'FIN_DELTA',
    name: '终结·冥月蚀',
    isCounter: false,
    isFinisher: true,
    startup: 16,
    active: 9,
    baseRecovery: 20,
    damage: 24,
    range: 5.2,
    width: 3.5,
    lungeSpeed: 27.0,
    knockback: 9.4,
    hitstun: 52,
    launches: true,
    resonanceGain: 36,
    fireAffinity: 0,
    thunderAffinity: 0,
    colorHex: 0xa855f7,
  },
  FIN_OMEGA: {
    id: 'FIN_OMEGA',
    name: '神王终章·创世崩',
    isCounter: false,
    isFinisher: true,
    startup: 16,
    active: 10,
    baseRecovery: 22,
    damage: 36,
    range: 6.2,
    width: 4.4,
    lungeSpeed: 39.0,
    knockback: 12.8,
    hitstun: 55,
    launches: true,
    resonanceGain: 0,
    fireAffinity: 8,
    thunderAffinity: 8,
    colorHex: 0xfef08a,
  },
};

/**
 * Class-specific skill performance & VFX overrides!
 * Same button (X / Y / B) feels dramatically different per deity:
 * - Mortal (觉醒者): Balanced beam bolt / standard parry / standard dash
 * - Fire (普罗米修斯): Slower heavy startup, huge magma meteor & blast pillars, armored fire dash
 * - Thunder (宙斯): Ultra-fast startup, multi-bolt funnel volleys, rapid lightning flash-dash
 * - Future deities (e.g. Hades / Poseidon): set rangedBehavior: 'summon' to spawn minions!
 */
export const CLASS_SKILL_PROFILES: Record<DeityFamily, Partial<Record<SkillId, ClassSkillOverride>>> = {
  mortal: {
    S1_RANGED: { rangedBehavior: 'bolt', projectileSpeed: 16.5, projectileRadius: 0.9, projectileCount: 1, chainRangedStyle: 'twin' },
  },
  fire: {
    A1: { damage: 12, range: 2.25, lungeSpeed: 15.5, startup: 9, active: 13 },
    A2: { damage: 13, range: 2.35, lungeSpeed: 16.2, startup: 7, active: 14 },
    A3: { damage: 16, range: 2.85, lungeSpeed: 18.5, startup: 20, active: 28 },
    S1_RANGED: {
      name: '窃火陨球 (均衡高伤)',
      startup: 20,
      baseRecovery: 20,
      damage: 15,
      colorHex: 0xf97316,
      rangedBehavior: 'meteor',
      projectileSpeed: 15.5,
      projectileRadius: 1.42,
      projectileCount: 1,
      cooldownFrames: 240, // 4.0s
      chainRangedStyle: 'pillar',
    },
    S2_PARRY: {
      name: '炎盾反震 (无CD)',
      startup: 13,
      damage: 15,
      width: 2.7,
      colorHex: 0xfb923c,
      cooldownFrames: 0, // 无CD
    },
    S3_DASH: {
      name: '炽焰裂地斩 (留4s火带)',
      startup: 16,
      damage: 15,
      width: 2.3,
      lungeSpeed: 22.5,
      colorHex: 0xef4444,
      cooldownFrames: 78, // 1.3s CD
    },
  },
  thunder: {
    A1: { damage: 13, range: 2.18, lungeSpeed: 14.5, startup: 10, active: 13 },
    A2: { damage: 14, range: 2.28, lungeSpeed: 15.2, startup: 8, active: 14 },
    A3: { damage: 18, range: 2.72, lungeSpeed: 17.0, startup: 22, active: 28 },
    S1_RANGED: {
      name: '雷掌天光 (1.5s蓄力·霸体)',
      startup: 90, // 1.5s uninterruptible charge window (dodge-cancel refunds 60% CD!)
      baseRecovery: 28,
      damage: 28,
      colorHex: 0x38bdf8,
      rangedBehavior: 'volley',
      projectileSpeed: 42.0,
      projectileRadius: 1.28,
      projectileCount: 1,
      cooldownFrames: 270, // 4.5s
      chainRangedStyle: 'funnel',
    },
    S2_PARRY: {
      name: '苍雷反掣 (无CD)',
      startup: 16,
      baseRecovery: 28,
      damage: 18,
      range: 4.3,
      colorHex: 0x7dd3fc,
      cooldownFrames: 0, // 无CD
    },
    S3_DASH: {
      name: '天雷跃击 (1.5s蓄力·红光霸体)',
      startup: 90, // 1.5s uninterruptible red-eye charge leap (dodge-cancel refunds 60% CD!)
      baseRecovery: 24,
      damage: 30,
      range: 5.4,
      width: 2.9,
      lungeSpeed: 4.0,
      colorHex: 0x818cf8,
      cooldownFrames: 288, // 4.8s high-value red-flash skill!
    },
  },
  water: {
    A1: { damage: 8, range: 2.05, lungeSpeed: 17.8, startup: 6, active: 10 },
    A2: { damage: 8, range: 2.15, lungeSpeed: 18.6, startup: 5, active: 11 },
    A3: { damage: 10, range: 2.58, lungeSpeed: 21.0, startup: 14, active: 22 },
    S1_RANGED: {
      name: '定海投枪 (红光1s·僵直1.5s)',
      startup: 60, // 1.0s red-flash warning — ONLY dodgeable with LT!
      baseRecovery: 18,
      damage: 14,
      colorHex: 0x06b6d4,
      rangedBehavior: 'wave',
      projectileSpeed: 32.0,
      projectileRadius: 1.1,
      projectileCount: 1,
      cooldownFrames: 270, // 4.5s high-value red-flash skill!
      chainRangedStyle: 'twin',
    },
    S2_PARRY: {
      name: '回澜卸力 (无CD)',
      startup: 9,
      baseRecovery: 14,
      damage: 12,
      range: 3.6,
      colorHex: 0x22d3ee,
      cooldownFrames: 0, // 无CD
    },
    S3_DASH: {
      name: '疾流穿刺 (1.3s CD)',
      startup: 12,
      baseRecovery: 13,
      damage: 11,
      range: 4.8,
      lungeSpeed: 31.5,
      colorHex: 0x67e8f9,
      cooldownFrames: 78, // 1.3s CD
    },
  },
  witch: {
    A1: { damage: 10, range: 2.42, lungeSpeed: 11.5, startup: 8, active: 12 },
    A2: { damage: 10, range: 2.52, lungeSpeed: 12.0, startup: 6, active: 13 },
    A3: { damage: 13, range: 2.95, lungeSpeed: 13.5, startup: 17, active: 25 },
    S1_RANGED: {
      name: '冥影分身 (HP20·死后20s CD)',
      startup: 22,
      baseRecovery: 24,
      damage: 5,
      colorHex: 0xa855f7,
      rangedBehavior: 'summon',
      cooldownFrames: 0, // Locked while clone is alive; 20s (1200f) CD starts when clone dies!
    },
    S2_PARRY: {
      name: '幽月庇护 (无CD)',
      startup: 13,
      baseRecovery: 24,
      damage: 13,
      range: 3.9,
      colorHex: 0xc084fc,
      cooldownFrames: 0, // 无CD
    },
    S3_DASH: {
      name: '幽魂光球×5 (追踪·可击碎)',
      startup: 20,
      baseRecovery: 20,
      damage: 10,
      range: 4.4,
      lungeSpeed: 0, // stands in place firing 5 homing purple-white orbs from chest!
      colorHex: 0xe879f9,
      cooldownFrames: 180, // 3.0s balanced CD
    },
  },
};

export function resolveSkillDef(skillId: SkillId, formId: FormId): SkillDef & ClassSkillOverride {
  const base = SKILLS[skillId];
  const fam = FORMS[formId].family;
  const ov = CLASS_SKILL_PROFILES[fam]?.[skillId];
  return ov ? { ...base, ...ov } : base;
}

export const NORMAL_SKILL_LIST: SkillId[] = ['S1_RANGED', 'S2_PARRY', 'S3_DASH'];
export const COUNTER_SKILL_LIST: SkillId[] = ['C1_RANGED', 'C2_PARRY', 'C3_DASH'];

/** 4-Class RB Clash Standoff Combo Definitions (A=Fire, B=Thunder, X=Water, Y=Witch). */
export const CLASH_INTRO_FRAMES = 48;    // 0.8s slow-mo close-up
export const CLASH_DUEL_FRAMES = 180;    // 3.0s mutual-freeze QTE standoff
export const CLASH_EXEC_FRAMES = 138;    // 2.3s independent class combo animation
export const CLASH_RANGE = 7.8;          // max distance to initiate RB standoff after hitting enemy
export const CLASH_COOLDOWN_FRAMES = 45; // brief lockout after clash ends

export const CLASH_ROUTE_BY_BUTTON: Record<FaceButton, ClashRouteId> = {
  A: 'alpha',
  B: 'beta',
  X: 'gamma',
  Y: 'delta',
};

export interface ClashRouteMeta {
  id: ClashRouteId;
  button: FaceButton;
  family: Exclude<DeityFamily, 'mortal'>;
  name: string;
  shortName: string;
  desc: string;
  accentHex: number;
  cssColor: string;
  hitDamages: [number, number, number, number];
  hitLabels: [string, string, string, string];
}

export const CLASH_ROUTES: Record<ClashRouteId, ClashRouteMeta> = {
  alpha: {
    id: 'alpha',
    button: 'A',
    family: 'fire',
    name: '火 · 焚天断狱斩',
    shortName: '焚天斩',
    desc: '炽焰升空重劈 → 熔岩地裂连斩 → 炎爆击飞 (附加灼烧)',
    accentHex: 0xf97316,
    cssColor: '#fb923c',
    hitDamages: [30, 36, 40, 54],
    hitLabels: ['炽焰挑斩', '炎刃十字', '熔火压劈', '焚天爆裂!'],
  },
  beta: {
    id: 'beta',
    button: 'B',
    family: 'thunder',
    name: '雷 · 苍穹裂空闪',
    shortName: '裂空闪',
    desc: '雷影瞬穿突刺 → 落雷连斩 → 天罚轰顶击飞 (附加麻痹)',
    accentHex: 0x38bdf8,
    cssColor: '#7dd3fc',
    hitDamages: [28, 34, 42, 58],
    hitLabels: ['雷影穿刺', '电光二连', '苍穹坠雷', '裂空天罚!'],
  },
  gamma: {
    id: 'gamma',
    button: 'X',
    family: 'water',
    name: '水 · 怒涛回澜旋',
    shortName: '回澜旋',
    desc: '旋澜横扫 → 背身疾流穿刺 → 潮汐反踢击飞 (背向踉跄)',
    accentHex: 0x06b6d4,
    cssColor: '#22d3ee',
    hitDamages: [26, 32, 38, 52],
    hitLabels: ['旋澜切水', '疾流穿心', '回澜背踹', '怒涛奔涌!'],
  },
  delta: {
    id: 'delta',
    button: 'Y',
    family: 'witch',
    name: '巫 · 冥月噬魂阵',
    shortName: '噬魂阵',
    desc: '冥月浮空束缚 → 紫魂光球齐射 → 镰影收割击飞 (冥火减速)',
    accentHex: 0xa855f7,
    cssColor: '#c084fc',
    hitDamages: [28, 34, 38, 56],
    hitLabels: ['冥月束缚', '紫魂贯体', '幽影双斩', '噬魂终结!'],
  },
};

/** 4 Class-linked combo routes shown in the combo table (initiated by RB after hitting an enemy!). */
export const COMBO_ROUTES: ComboRouteDef[] = [
  {
    id: 'alpha',
    name: '火 · 焚天断狱斩 (→普罗米修斯)',
    steps: ['A1', 'A2', 'S1_RANGED', 'S3_DASH'],
    finisher: 'FIN_ALPHA',
    hint: 'RB → A → 随机3键(ABXY) · 炎爆灼烧',
    accentHex: 0xf97316,
  },
  {
    id: 'beta',
    name: '雷 · 苍穹裂空闪 (→宙斯)',
    steps: ['S3_DASH', 'S1_RANGED', 'S2_PARRY', 'S3_DASH'],
    finisher: 'FIN_BETA',
    hint: 'RB → B → 随机3键(ABXY) · 天罚麻痹',
    accentHex: 0x38bdf8,
  },
  {
    id: 'gamma',
    name: '水 · 怒涛回澜旋 (→波塞冬)',
    steps: ['S1_RANGED', 'S2_PARRY', 'S3_DASH', 'A1'],
    finisher: 'FIN_GAMMA',
    hint: 'RB → X → 随机3键(ABXY) · 背向反击',
    accentHex: 0x06b6d4,
  },
  {
    id: 'delta',
    name: '巫 · 冥月噬魂阵 (→赫卡忒)',
    steps: ['S2_PARRY', 'S1_RANGED', 'A1', 'S3_DASH'],
    finisher: 'FIN_DELTA',
    hint: 'RB → Y → 随机3键(ABXY) · 冥火减速',
    accentHex: 0xa855f7,
  },
];

export const ROUTE_TARGET_FAMILY: Partial<Record<ComboRouteDef['id'], Exclude<DeityFamily, 'mortal'>>> = {
  alpha: 'fire',
  beta: 'thunder',
  gamma: 'water',
  delta: 'witch',
};

export function emptyInput() {
  return {
    moveX: 0,
    moveY: 0,
    pressA: false,
    pressX: false,
    pressY: false,
    holdY: false,
    pressB: false,
    pressLT: false,
    pressLB: false,
    pressRB: false,
    pressRT: false,
    pressL3: false,
    pressR3: false,
  };
}
