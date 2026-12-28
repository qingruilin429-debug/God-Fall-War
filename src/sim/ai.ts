import { emptyInput } from './data';
import type { GameEngine } from './engine';
import type { AiDifficulty, FighterState, PlayerInput } from './types';

interface AiMemory {
  planTimer: number;
  strafeDir: number;
  seqQueue: ('A' | 'X' | 'Y' | 'B')[];
  pressCooldown: number;
}

interface TierTuning {
  evoKeyDelayMin: number;
  evoKeyDelaySpan: number;
  skill4KeyDelay: number;
  escapeChance: number;
  escapeCooldown: number;
  waterChance: number;
  dodgeChance: number;
  attackDelay: number;
  seqGap: number;
  allowRoutes: boolean;
  allowEvo: boolean;
  wakeupDelayExtra: number;
}

const AI_TUNING: Record<AiDifficulty, TierTuning> = {
  // 新手档: 仅供适应练习（慢节奏、少闪避、极慢QTE/脱身、不进化不抢连招）
  rookie: {
    evoKeyDelayMin: 56,
    evoKeyDelaySpan: 24,
    skill4KeyDelay: 42,
    escapeChance: 0.004,
    escapeCooldown: 48,
    waterChance: 0.01,
    dodgeChance: 0.006,
    attackDelay: 52,
    seqGap: 20,
    allowRoutes: false,
    allowEvo: false,
    wakeupDelayExtra: 22,
  },
  // 中等档: 公平对练与巫神复制体标准
  normal: {
    evoKeyDelayMin: 34,
    evoKeyDelaySpan: 18,
    skill4KeyDelay: 26,
    escapeChance: 0.014,
    escapeCooldown: 30,
    waterChance: 0.035,
    dodgeChance: 0.022,
    attackDelay: 28,
    seqGap: 14,
    allowRoutes: true,
    allowEvo: true,
    wakeupDelayExtra: 12,
  },
  // 困难档: 原先的满强度节奏
  hard: {
    evoKeyDelayMin: 16,
    evoKeyDelaySpan: 12,
    skill4KeyDelay: 14,
    escapeChance: 0.038,
    escapeCooldown: 16,
    waterChance: 0.08,
    dodgeChance: 0.045,
    attackDelay: 12,
    seqGap: 9,
    allowRoutes: true,
    allowEvo: true,
    wakeupDelayExtra: 6,
  },
};

export class SimpleFightAI {
  private mem = new Map<string, AiMemory>();
  private slotOverrides = new Map<string, AiDifficulty>();
  public difficulty: AiDifficulty = 'rookie';

  public setDifficulty(diff: AiDifficulty): void {
    this.difficulty = diff;
  }

  public setSlotDifficulty(slotId: string, diff: AiDifficulty): void {
    this.slotOverrides.set(slotId, diff);
  }

  public clearSlotOverrides(): void {
    this.slotOverrides.clear();
  }

  public reset(): void {
    this.mem.clear();
  }

  public compute(engine: GameEngine, f: FighterState): PlayerInput {
    const inp = emptyInput();
    if (f.state === 'ko') return inp;

    // Clones always operate at 'normal' (中等) tier regardless of match difficulty!
    const tier: AiDifficulty = f.isClone ? 'normal' : (this.slotOverrides.get(f.id) ?? this.difficulty);
    const cfg = AI_TUNING[tier];

    let m = this.mem.get(f.id);
    if (!m) {
      m = { planTimer: 0, strafeDir: Math.random() > 0.5 ? 1 : -1, seqQueue: [], pressCooldown: 0 };
      this.mem.set(f.id, m);
    }

    m.planTimer++;
    if (m.pressCooldown > 0) m.pressCooldown--;

    // Handle active RB Combo Clash standoff QTE for AI bots!
    if (engine.clash && engine.clash.phase === 'duel') {
      const c = engine.clash;
      const pressFace = (b: 'A' | 'B' | 'X' | 'Y') => {
        if (b === 'A') inp.pressA = true;
        else if (b === 'B') inp.pressB = true;
        else if (b === 'X') inp.pressX = true;
        else if (b === 'Y') inp.pressY = true;
      };
      if (f.id === c.defenderId && m.pressCooldown <= 0) {
        const expected = c.defButtons[c.defIndex];
        if (expected && Math.random() < (tier === 'hard' ? 0.08 : tier === 'normal' ? 0.045 : 0.02)) {
          pressFace(expected);
          m.pressCooldown = tier === 'hard' ? 28 : tier === 'normal' ? 42 : 68;
        }
        return inp;
      }
      if (f.id === c.attackerId && m.pressCooldown <= 0) {
        if (!c.selectedRoute) {
          const opts: ('A' | 'B' | 'X' | 'Y')[] = ['A', 'B', 'X', 'Y'];
          pressFace(opts[Math.floor(Math.random() * opts.length)]);
          m.pressCooldown = tier === 'hard' ? 18 : 28;
        } else {
          const expected = c.atkButtons[c.atkIndex];
          if (expected) pressFace(expected);
          m.pressCooldown = tier === 'hard' ? 18 : tier === 'normal' ? 26 : 38;
        }
        return inp;
      }
    }

    // Complete 2v2 deity-bond QTE automatically after a human-like beat
    if (f.bondQte && m.planTimer % (tier === 'hard' ? 18 : 30) === 0) {
      const btn = f.bondQte.buttons[f.bondQte.index];
      if (btn === 'LT') inp.pressLT = true;
      else if (btn === 'A') inp.pressA = true;
      else if (btn === 'X') inp.pressX = true;
      else if (btn === 'Y') inp.pressY = true;
      else if (btn === 'B') inp.pressB = true;
      return inp;
    }

    // Evolution QTE (noticeably slower on rookie/normal!)
    if (f.state === 'qte_evo' && f.evoQte) {
      if (m.pressCooldown <= 0) {
        const btn = f.evoQte.buttons[f.evoQte.index];
        if (btn === 'A') inp.pressA = true;
        else if (btn === 'X') inp.pressX = true;
        else if (btn === 'Y') inp.pressY = true;
        else if (btn === 'B') inp.pressB = true;
        m.pressCooldown = cfg.evoKeyDelayMin + Math.floor(Math.random() * cfg.evoKeyDelaySpan);
      }
      return inp;
    }

    // Water passive blink-behind QTE
    if (
      f.waterStepQte &&
      !f.escapeQte &&
      f.state !== 'hitstun' &&
      f.state !== 'launch' &&
      f.state !== 'knockdown' &&
      m.pressCooldown <= 0 &&
      Math.random() < cfg.waterChance
    ) {
      const btn = f.waterStepQte.buttons[f.waterStepQte.index];
      if (btn === 'LT') inp.pressLT = true;
      else if (btn === 'A') inp.pressA = true;
      else if (btn === 'X') inp.pressX = true;
      else if (btn === 'Y') inp.pressY = true;
      else if (btn === 'B') inp.pressB = true;
      m.pressCooldown = cfg.escapeCooldown;
      return inp;
    }

    // Hitstun escape QTE (rare & slow on rookie/normal, active on hard!)
    if (f.state === 'hitstun' && f.escapeQte && m.pressCooldown <= 0 && Math.random() < cfg.escapeChance) {
      const btn = f.escapeQte.buttons[f.escapeQte.index];
      if (btn === 'LT') inp.pressLT = true;
      else if (btn === 'A') inp.pressA = true;
      else if (btn === 'X') inp.pressX = true;
      else if (btn === 'Y') inp.pressY = true;
      else if (btn === 'B') inp.pressB = true;
      m.pressCooldown = cfg.escapeCooldown;
      return inp;
    }

    // Wake up after knockdown delay
    if (f.state === 'knockdown' && f.stateFrame >= f.wakeupReadyFrame + cfg.wakeupDelayExtra) {
      inp.pressLT = true;
      inp.moveX = m.strafeDir;
      return inp;
    }

    // Skill 4 QTE (RT)
    if (f.state === 'qte_skill4' && f.skill4Qte) {
      if (m.pressCooldown <= 0) {
        const btn = f.skill4Qte.buttons[f.skill4Qte.index];
        if (btn === 'A') inp.pressA = true;
        else if (btn === 'X') inp.pressX = true;
        else if (btn === 'Y') inp.pressY = true;
        else if (btn === 'B') inp.pressB = true;
        m.pressCooldown = cfg.skill4KeyDelay;
      }
      return inp;
    }

    // Trigger evolution when safe & ready (never for clones or rookie bots!)
    const target = engine.getFighter(f.targetId);
    const dist = target ? Math.hypot(target.x - f.x, target.z - f.z) : 99;
    if (!f.isClone && cfg.allowEvo && f.canTriggerEvo && dist > 4.2 && f.state !== 'attack') {
      inp.pressL3 = true;
      return inp;
    }

    if (!target) return inp;

    if (m.planTimer % 70 === 0) m.strafeDir = -m.strafeDir;

    // Clones coordinate cooperatively at 'normal' tier around owner/teammate's target!
    if (f.isClone) {
      const owner = engine.getFighter(f.ownerId ?? null);
      if (dist > 2.4) {
        inp.moveY = 1.0;
        const sideCross = owner
          ? (owner.x - target.x) * (f.z - target.z) - (owner.z - target.z) * (f.x - target.x)
          : m.strafeDir;
        inp.moveX = (sideCross >= 0 ? 1 : -1) * 0.5;
      } else {
        inp.moveX = m.strafeDir * 0.45;
      }
      if (target.state === 'attack' && dist < 3.2 && f.dodgeCooldown <= 0 && Math.random() < cfg.dodgeChance) {
        inp.pressLT = true;
        inp.moveX = m.strafeDir;
        return inp;
      }
      if (m.seqQueue.length > 0 && m.pressCooldown <= 0) {
        const next = m.seqQueue.shift()!;
        if (next === 'A') inp.pressA = true;
        else if (next === 'Y') inp.pressY = true;
        else if (next === 'B') inp.pressB = true;
        m.pressCooldown = cfg.seqGap;
        return inp;
      }
      if (m.pressCooldown <= 0 && f.state !== 'hitstun' && f.state !== 'recovery') {
        if (dist > 3.5 && f.skill3Cooldown <= 0 && Math.random() < 0.04) {
          inp.pressB = true;
          m.pressCooldown = cfg.attackDelay;
        } else if (dist <= 2.6) {
          const roll = Math.random();
          if (roll < 0.045) {
            m.seqQueue = ['A', 'A', 'A'];
          } else if (roll < 0.07 && f.skill3Cooldown <= 0) {
            m.seqQueue = ['A', 'B'];
          } else if (roll < 0.09 && f.skill2Cooldown <= 0 && target.state === 'attack') {
            inp.pressY = true;
            m.pressCooldown = cfg.attackDelay;
          }
        }
      }
      return inp;
    }

    // Dodge incoming attacks (scales strongly with tier!)
    if (target.state === 'attack' && dist < 3.4 && f.dodgeCooldown <= 0 && Math.random() < cfg.dodgeChance) {
      inp.pressLT = true;
      inp.moveX = m.strafeDir;
      return inp;
    }

    // Approach & 3D side-step
    const approachDist = tier === 'rookie' ? 2.6 : 3.2;
    if (dist > approachDist) {
      inp.moveY = tier === 'rookie' ? 0.65 : 0.9;
      inp.moveX = m.strafeDir * (tier === 'rookie' ? 0.25 : 0.45);
    } else if (dist < 1.6) {
      inp.moveY = -0.25;
      inp.moveX = m.strafeDir * 0.7;
    } else {
      inp.moveX = m.strafeDir * (tier === 'rookie' ? 0.35 : 0.55);
    }

    // Drain queued combo presses smoothly
    if (m.seqQueue.length > 0 && m.pressCooldown <= 0) {
      const next = m.seqQueue.shift()!;
      if (next === 'A') inp.pressA = true;
      else if (next === 'X') inp.pressX = true;
      else if (next === 'Y') inp.pressY = true;
      else if (next === 'B') inp.pressB = true;
      m.pressCooldown = cfg.seqGap;
      return inp;
    }

    // Pick actions appropriate for current difficulty tier!
    if (m.pressCooldown <= 0 && f.state !== 'hitstun' && f.state !== 'recovery') {
      if (tier === 'rookie') {
        // Gentle practice bot: occasional single A, rare poke, generous pauses!
        if (dist <= 2.5 && Math.random() < 0.022) {
          inp.pressA = true;
          m.pressCooldown = cfg.attackDelay;
        } else if (dist > 4.6 && Math.random() < 0.008) {
          inp.pressX = true;
          m.pressCooldown = cfg.attackDelay + 18;
        }
        return inp;
      }

      const hasClone = f.form.startsWith('hecate_') && Boolean(engine.getLivingClone(f.id));
      if (f.form.startsWith('hecate_') && !hasClone && f.skill1Cooldown <= 0 && dist > 2.8 && Math.random() < 0.035) {
        inp.pressX = true;
        m.pressCooldown = cfg.attackDelay + 16;
      } else if (dist > 5.0 && !(f.form.startsWith('hecate_') && hasClone) && Math.random() < 0.022) {
        inp.pressX = true;
        m.pressCooldown = cfg.attackDelay + 16;
      } else if (dist > 3.8 && Math.random() < (tier === 'hard' ? 0.028 : 0.016)) {
        inp.pressB = true;
        m.pressCooldown = cfg.attackDelay + 12;
      } else if (dist <= 2.8) {
        const roll = Math.random();
        if (cfg.allowRoutes && roll < (tier === 'hard' ? 0.018 : 0.009)) {
          m.seqQueue = ['A', 'A', 'X', 'B'];
        } else if (cfg.allowRoutes && roll < (tier === 'hard' ? 0.032 : 0.016)) {
          m.seqQueue = ['A', 'B', 'A', 'X'];
        } else if (cfg.allowRoutes && roll < (tier === 'hard' ? 0.042 : 0.021)) {
          m.seqQueue = ['A', 'X', 'Y'];
        } else if (cfg.allowRoutes && roll < (tier === 'hard' ? 0.05 : 0.025)) {
          m.seqQueue = ['A', 'A', 'A', 'Y', 'B'];
        } else if (target.state === 'attack' && roll < (tier === 'hard' ? 0.095 : 0.045)) {
          inp.pressY = true;
          m.pressCooldown = cfg.attackDelay + 10;
        } else if (roll < (tier === 'hard' ? 0.075 : 0.04)) {
          inp.pressA = true;
          m.pressCooldown = cfg.attackDelay;
        }
      }
    }

    return inp;
  }
}
