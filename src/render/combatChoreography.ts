import type { ClashRouteId, ClashState, DeityFamily, FighterState } from '../sim/types';

export interface BonePose {
  lArmX: number;
  lArmY?: number;
  lArmZ: number;
  rArmX: number;
  rArmY?: number;
  rArmZ: number;
  lForeX: number;
  lForeY?: number;
  rForeX: number;
  rForeY?: number;
  lLegX: number;
  rLegX: number;
  lLegZ: number;
  rLegZ: number;
  lKneeX: number;
  rKneeX: number;
  spineX: number;
  spineY: number;
}

export interface CombatPoseOutput {
  bodyPosY: number;
  bodyPosZ: number;
  bodyRotX: number;
  bodyRotY: number;
  bodyRotZ: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  bones: BonePose;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngleSafe(a: number, b: number, t: number): number {
  // Snap cleanly across large pirouette wrap jumps instead of unwinding backwards!
  if (Math.abs(b - a) > Math.PI * 1.4) return b;
  return a + (b - a) * t;
}

/** Smoothly cross-fade two full combat poses so Skill 1 -> Skill 2 & recovery never hard-snap! */
export function blendCombatPose(
  from: CombatPoseOutput,
  to: CombatPoseOutput,
  alpha: number,
): CombatPoseOutput {
  const t = Math.max(0, Math.min(1, alpha));
  return {
    bodyPosY: lerp(from.bodyPosY, to.bodyPosY, t),
    bodyPosZ: lerp(from.bodyPosZ, to.bodyPosZ, t),
    bodyRotX: lerpAngleSafe(from.bodyRotX, to.bodyRotX, t),
    bodyRotY: lerpAngleSafe(from.bodyRotY, to.bodyRotY, t),
    bodyRotZ: lerpAngleSafe(from.bodyRotZ, to.bodyRotZ, t),
    weaponRotX: lerpAngleSafe(from.weaponRotX, to.weaponRotX, t),
    weaponRotY: lerpAngleSafe(from.weaponRotY, to.weaponRotY, t),
    weaponRotZ: lerpAngleSafe(from.weaponRotZ, to.weaponRotZ, t),
    bones: {
      lArmX: lerp(from.bones.lArmX, to.bones.lArmX, t),
      lArmY: lerp(from.bones.lArmY ?? 0, to.bones.lArmY ?? 0, t),
      lArmZ: lerp(from.bones.lArmZ, to.bones.lArmZ, t),
      rArmX: lerp(from.bones.rArmX, to.bones.rArmX, t),
      rArmY: lerp(from.bones.rArmY ?? 0, to.bones.rArmY ?? 0, t),
      rArmZ: lerp(from.bones.rArmZ, to.bones.rArmZ, t),
      lForeX: lerp(from.bones.lForeX, to.bones.lForeX, t),
      lForeY: lerp(from.bones.lForeY ?? 0, to.bones.lForeY ?? 0, t),
      rForeX: lerp(from.bones.rForeX, to.bones.rForeX, t),
      rForeY: lerp(from.bones.rForeY ?? 0, to.bones.rForeY ?? 0, t),
      lLegX: lerp(from.bones.lLegX, to.bones.lLegX, t),
      rLegX: lerp(from.bones.rLegX, to.bones.rLegX, t),
      lLegZ: lerp(from.bones.lLegZ, to.bones.lLegZ, t),
      rLegZ: lerp(from.bones.rLegZ, to.bones.rLegZ, t),
      lKneeX: lerp(from.bones.lKneeX, to.bones.lKneeX, t),
      rKneeX: lerp(from.bones.rKneeX, to.bones.rKneeX, t),
      spineX: lerp(from.bones.spineX, to.bones.spineX, t),
      spineY: lerp(from.bones.spineY, to.bones.spineY, t),
    },
  };
}

/**
 * Full 9-form fighting choreography engine:
 * - Mortal + 4 Tier-1 Deities (Fire / Thunder / Water / Witch) + 4 Tier-2 Awakened forms!
 * - Every move follows true martial-arts phrasing: Anticipation -> Explosive Release -> Follow-through.
 * - Tier-2 Awakened forms amplify body commitment, emotional swagger, torsion, elevation, and weapon sweep!
 */
export function evaluateCombatPose(
  f: FighterState,
  family: DeityFamily,
  tier: 0 | 1 | 2,
  clock: number,
  cineProgress?: number,
  lastAttackSkill?: FighterState['activeSkill'],
): CombatPoseOutput {
  // Emotional intensity multiplier: Tier 0 = restrained, Tier 1 = assertive, Tier 2 = unleashed god-king!
  const intensity = tier === 2 ? 1.38 : tier === 1 ? 1.12 : 0.92;
  const breathe = Math.sin(clock * (family === 'water' ? 3.8 : family === 'witch' ? 2.4 : 3.0));

  // === Base Ready Stance (composed, upright spine — NO slouching forward! Grounded shoulder-width martial base!) ===
  // NOTE: In root space (+Z forward, +Y up, +X left): lLegZ > 0 spreads LEFT leg outward; rLegZ < 0 spreads RIGHT leg outward!
  const out: CombatPoseOutput = {
    bodyPosY: family === 'witch' ? (tier === 2 ? 0.34 : 0.2) + breathe * 0.06 : -0.025 + breathe * 0.01,
    bodyPosZ: 0,
    bodyRotX: 0.0,
    bodyRotY: -0.14,
    bodyRotZ: 0,
    weaponRotX: -0.22,
    weaponRotY: 0.06,
    weaponRotZ: -0.06,
    bones: {
      lArmX: -0.18 + breathe * 0.03,
      lArmZ: -1.32,
      rArmX: -0.26 - breathe * 0.03,
      rArmZ: 1.32,
      lForeX: -0.76 + breathe * 0.025,
      rForeX: -0.68,
      lLegX: -0.08,
      rLegX: 0.06,
      lLegZ: 0.105,
      rLegZ: -0.105,
      lKneeX: 0.16 - breathe * 0.015,
      rKneeX: 0.14 - breathe * 0.015,
      spineX: -0.02,
      spineY: -0.14,
    },
  };

  if (family === 'fire') {
    // Heavy low rooted stance: crisp balanced shoulder-width, greatsword poised low!
    out.bodyPosY = -0.04 + breathe * 0.012;
    out.bodyRotX = 0.03;
    out.bodyRotY = -0.18;
    out.weaponRotX = tier === 2 ? -0.82 : -0.58;
    out.weaponRotZ = -0.36;
    out.bones.spineX = 0.04;
    out.bones.spineY = -0.22;
    out.bones.rArmX = -0.52;
    out.bones.lArmX = -0.28;
    out.bones.rArmZ = 1.28;
    out.bones.lLegX = -0.12;
    out.bones.rLegX = 0.08;
    out.bones.lLegZ = 0.125;
    out.bones.rLegZ = -0.125;
    out.bones.lKneeX = 0.24;
    out.bones.rKneeX = 0.2;
  } else if (family === 'thunder' && (f.zeusDomainFrames ?? 0) > 0 && !f.zeusDomainFreeMove) {
    // Thunder God Domain STATUE POSE: heroic upright stance, sword plunged into the earth, both hands resting on hilt!
    out.bodyPosY = -0.02;
    out.bodyRotX = 0.0;
    out.bodyRotY = 0.0;
    out.bodyRotZ = 0.0;
    out.weaponRotX = Math.PI * 0.5;
    out.weaponRotY = 0.0;
    out.weaponRotZ = 0.0;
    out.bones.spineX = -0.04;
    out.bones.spineY = 0.0;
    out.bones.lArmX = -1.06;
    out.bones.rArmX = -1.06;
    out.bones.lArmY = -0.46;
    out.bones.rArmY = 0.46;
    out.bones.lArmZ = -1.16;
    out.bones.rArmZ = 1.16;
    out.bones.lForeX = -0.34;
    out.bones.rForeX = -0.34;
    out.bones.lForeY = -0.32;
    out.bones.rForeY = 0.32;
    out.bones.lLegX = -0.06;
    out.bones.rLegX = -0.06;
    out.bones.lLegZ = 0.14;
    out.bones.rLegZ = -0.14;
    out.bones.lKneeX = 0.12;
    out.bones.rKneeX = 0.12;
  } else if (family === 'thunder') {
    // Regal poised spearman: clean upright heroic stance!
    out.bodyPosY = -0.025 + breathe * 0.012;
    out.bodyRotX = 0.0;
    out.bodyRotY = -0.18;
    out.weaponRotX = -0.12;
    out.weaponRotY = 0.12;
    out.bones.spineX = -0.02;
    out.bones.spineY = -0.2;
    out.bones.rArmX = -0.78;
    out.bones.rForeX = -0.48;
    out.bones.lArmX = -0.24;
    out.bones.lArmZ = -1.34;
    out.bones.lLegX = -0.08;
    out.bones.rLegX = 0.06;
    out.bones.lLegZ = 0.105;
    out.bones.rLegZ = -0.105;
    out.bones.lKneeX = 0.16;
    out.bones.rKneeX = 0.14;
  } else if (family === 'water') {
    // Agile balanced duelist: calm poised knees, flowing trident ready!
    out.bodyPosY = -0.045 + breathe * 0.015;
    out.bodyRotX = 0.04;
    out.bodyRotY = 0.18 + breathe * 0.05;
    out.bodyRotZ = breathe * 0.03;
    out.weaponRotX = -0.42;
    out.weaponRotY = -0.28;
    out.bones.lLegX = -0.14;
    out.bones.rLegX = 0.1;
    out.bones.lLegZ = 0.12;
    out.bones.rLegZ = -0.12;
    out.bones.lKneeX = 0.26;
    out.bones.rKneeX = 0.22;
    out.bones.rArmX = -0.52;
    out.bones.lArmX = -0.46;
    out.bones.lForeX = -0.9;
  } else if (family === 'witch') {
    // Floating sovereign mage: elevated slightly, serene relaxed legs!
    out.bodyRotX = -0.04 + breathe * 0.025;
    out.bodyRotY = 0.12;
    out.weaponRotX = -1.32;
    out.weaponRotZ = 0.12;
    out.bones.lArmX = -0.68 + breathe * 0.06;
    out.bones.lArmZ = -1.24;
    out.bones.rArmX = -0.82;
    out.bones.rArmZ = 1.24;
    out.bones.lLegZ = 0.09;
    out.bones.rLegZ = -0.08;
    out.bones.lLegX = -0.12;
    out.bones.rLegX = 0.06;
    out.bones.lKneeX = 0.28;
    out.bones.rKneeX = 0.12;
  }

  // === State Choreography ===
  if (f.state === 'move') {
    const fwdX = Math.sin(f.yaw);
    const fwdZ = Math.cos(f.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const localFwd = f.vx * fwdX + f.vz * fwdZ;
    const localRight = f.vx * rightX + f.vz * rightZ;
    const speedMag = Math.hypot(localFwd, localRight);
    const speedScale = Math.min(1, speedMag / 4.2);

    // Sync stride phase DIRECTLY to engine's root-motion f.walkPhase so footsteps match ground bursts!
    const freq = family === 'water' ? 8.0 : family === 'fire' ? 6.4 : family === 'witch' ? 5.2 : 7.0;
    const phase = f.walkPhase ?? clock * freq;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const smoothBob = (0.5 - 0.5 * Math.cos(phase * 2)) * speedScale; // smooth double-frequency rise/fall!

    if (family === 'witch') {
      out.bodyPosY = (tier === 2 ? 0.42 : 0.28) + Math.sin(clock * 3.8) * 0.055;
      out.bodyRotX = Math.max(-0.14, Math.min(0.22, (localFwd / 6) * 0.16 * intensity));
      out.bodyRotZ = -(localRight / 6) * 0.12;
      out.weaponRotX = -1.35;
      out.bones.lLegX = -0.28;
      out.bones.rLegX = -0.1;
      out.bones.lLegZ = 0.11;
      out.bones.rLegZ = -0.1;
      out.bones.lArmX = -0.65;
      out.bones.rArmX = -0.85;
      return out;
    }

    // Smooth blend ratio between stride and strafe so diagonal walking NEVER snaps between gaits!
    const absF = Math.abs(localFwd);
    const absR = Math.abs(localRight);
    const strafeBlend =
      absF + absR < 0.05 ? 0 : Math.max(0, Math.min(1, (absR / Math.max(0.05, absF) - 0.8) / 0.6));

    // Forward/backward stride (bold articulated knee flex peaking mid-swing, super smooth grounded hips!)
    const dir = localFwd >= -0.2 ? 1 : -1;
    const stride = (family === 'fire' ? 0.56 : family === 'water' ? 0.68 : 0.62) * dir * speedScale;
    const hipW = family === 'fire' ? 0.125 : 0.11;
    const walkBob = smoothBob * (family === 'fire' ? 0.018 : 0.022);
    // True passing-phase knee bend: bends deeply (~58°) during mid-swing lift, straightens (~6°) on heel contact!
    const lSwingLift = Math.pow(0.5 + 0.5 * Math.sin(phase - dir * 1.15), 1.3);
    const rSwingLift = Math.pow(0.5 + 0.5 * Math.sin(phase + Math.PI - dir * 1.15), 1.3);
    const lKneeBend = 0.1 + lSwingLift * 0.92 * speedScale;
    const rKneeBend = 0.1 + rSwingLift * 0.92 * speedScale;
    const fwdPose: CombatPoseOutput = {
      bodyPosY: -0.04 + walkBob,
      bodyPosZ: 0,
      bodyRotX: (dir > 0 ? 0.035 : -0.025) * speedScale * intensity,
      bodyRotY: -0.06 + s * 0.038 * speedScale,
      bodyRotZ: s * 0.014 * speedScale,
      weaponRotX: out.weaponRotX,
      weaponRotY: out.weaponRotY,
      weaponRotZ: out.weaponRotZ,
      bones: {
        lLegZ: hipW,
        rLegZ: -hipW,
        lLegX: -0.06 + s * stride,
        rLegX: -0.06 - s * stride,
        lKneeX: lKneeBend,
        rKneeX: rKneeBend,
        spineX: (dir > 0 ? 0.03 : -0.02) * speedScale,
        spineY: -0.06 - s * 0.14 * speedScale,
        lArmX: -0.2 - s * 0.36 * dir * speedScale,
        lArmZ: -1.3,
        lForeX: -0.82 - rSwingLift * 0.2,
        rArmX: -0.3 + s * 0.24 * dir * speedScale,
        rArmZ: 1.3,
        rForeX: -0.72,
      },
    };

    if (strafeBlend <= 0.001) return fwdPose;

    // Lateral strafe (clear alternating knee bend & smooth harmonic glide!)
    const strafeSign = localRight >= 0 ? 1 : -1;
    const waveL = 0.5 + 0.5 * s;
    const waveR = 0.5 + 0.5 * -s;
    const strafePose: CombatPoseOutput = {
      bodyPosY: -0.055 + smoothBob * 0.02,
      bodyPosZ: 0,
      bodyRotX: 0.015,
      bodyRotY: -0.1 + strafeSign * 0.05 * speedScale,
      bodyRotZ: -strafeSign * 0.04 * speedScale + s * 0.012 * speedScale,
      weaponRotX: out.weaponRotX,
      weaponRotY: out.weaponRotY,
      weaponRotZ: out.weaponRotZ,
      bones: {
        lLegZ: 0.12 + waveL * 0.18 * speedScale,
        rLegZ: -(0.12 + waveR * 0.18 * speedScale),
        lLegX: -0.18 + s * 0.2 * speedScale,
        rLegX: -0.18 - s * 0.2 * speedScale,
        lKneeX: 0.18 + waveL * 0.56 * speedScale,
        rKneeX: 0.18 + waveR * 0.56 * speedScale,
        spineX: 0.02,
        spineY: -0.08 + c * 0.06 * speedScale,
        lArmX: -0.26 + c * 0.12 * speedScale,
        lArmZ: -1.3,
        lForeX: -0.84,
        rArmX: -0.32 - c * 0.1 * speedScale,
        rArmZ: 1.3,
        rForeX: -0.72,
      },
    };
    return strafeBlend >= 0.999 ? strafePose : blendCombatPose(fwdPose, strafePose, strafeBlend);
  }

  if (f.state === 'parry_stance') {
    if (f.parryFrames === 0 && f.stateDuration > 0) {
      // PARRY SUCCESS RIPOSTE: (0..0.38) fling enemy blade aside -> (0.38..1.0) fierce vertical downward cleave!
      const u = Math.max(0, Math.min(1, f.stateFrame / Math.max(1, f.stateDuration)));
      if (u < 0.38) {
        const d = easeOutCubic(u / 0.38);
        out.bodyPosY = -0.06 + d * 0.14;
        out.bodyPosZ = d * 0.14;
        out.bodyRotY = lerp(-0.14, -0.46, d);
        out.bodyRotX = lerp(0.04, -0.18, d);
        out.weaponRotX = lerp(-1.2, -2.35, d);
        out.weaponRotY = lerp(0.4, -0.25, d);
        out.weaponRotZ = lerp(0.32, -0.52, d);
        out.bones.spineX = lerp(0.04, -0.24, d);
        out.bones.spineY = lerp(-0.1, -0.42, d);
        out.bones.rArmX = lerp(-0.62, -2.42, d);
        out.bones.rArmY = lerp(0.86, -0.22, d);
        out.bones.rArmZ = lerp(1.12, 0.88, d);
        out.bones.rForeX = lerp(-0.84, -0.35, d);
        out.bones.rForeY = lerp(0.68, 0, d);
        out.bones.lArmX = lerp(-0.62, -0.25, d);
        out.bones.lArmY = lerp(-0.86, -0.2, d);
        out.bones.lArmZ = -1.24;
        out.bones.lForeX = -0.82;
        out.bones.lForeY = lerp(-0.68, 0, d);
      } else {
        const s = easeOutCubic((u - 0.38) / 0.62);
        out.bodyPosY = lerp(0.08, -0.14, s);
        out.bodyPosZ = lerp(0.14, 0.48, s);
        out.bodyRotY = lerp(-0.46, 0.12, s);
        out.bodyRotX = lerp(-0.18, 0.18, s);
        out.weaponRotX = lerp(-2.35, 1.22, s);
        out.weaponRotY = lerp(-0.25, 0, s);
        out.weaponRotZ = lerp(-0.52, 0, s);
        out.bones.spineX = lerp(-0.24, 0.44, s);
        out.bones.spineY = lerp(-0.42, 0.1, s);
        out.bones.rArmX = lerp(-2.42, 0.84, s);
        out.bones.rArmY = lerp(-0.22, 0, s);
        out.bones.rArmZ = lerp(0.88, 1.22, s);
        out.bones.rForeX = lerp(-0.35, -0.45, s);
        out.bones.lArmX = lerp(-0.25, 0.56, s);
        out.bones.lArmY = 0;
        out.bones.lArmZ = -1.28;
        out.bones.lForeX = -0.78;
        out.bones.lLegX = lerp(-0.22, -0.62, s);
        out.bones.lKneeX = lerp(0.36, 0.72, s);
        out.bones.rLegX = lerp(0.16, 0.48, s);
      }
      return out;
    }
    // Held Y TRUE X-GUARD: shoulders adducted INWARD with eulerY so both forearms CROSS tightly over chest!
    out.bodyPosY = family === 'witch' ? (tier === 2 ? 0.42 : 0.28) : -0.08;
    out.bodyPosZ = -0.06;
    out.bodyRotY = -0.14;
    out.bodyRotX = 0.04;
    out.weaponRotX = -1.2;
    out.weaponRotY = 0.4;
    out.weaponRotZ = 0.32;
    out.bones.spineX = 0.06;
    out.bones.spineY = -0.08;
    out.bones.lArmX = -0.62;
    out.bones.lArmY = -0.86;
    out.bones.lArmZ = -1.12;
    out.bones.lForeX = -0.84;
    out.bones.lForeY = -0.68;
    out.bones.rArmX = -0.62;
    out.bones.rArmY = 0.86;
    out.bones.rArmZ = 1.12;
    out.bones.rForeX = -0.84;
    out.bones.rForeY = 0.68;
    out.bones.lLegX = -0.24;
    out.bones.rLegX = 0.18;
    out.bones.lKneeX = 0.38;
    out.bones.rKneeX = 0.3;
    return out;
  }

  if (f.state === 'dodge') {
    // Crisp athletic pullback synced to 0.6x dodge distance
    out.bodyPosY = family === 'witch' ? 0.38 : -0.12;
    out.bodyPosZ = -0.36;
    out.bodyRotX = 0.3 * intensity;
    out.bodyRotZ = family === 'water' ? 0.16 : 0;
    out.weaponRotX = -0.55;
    out.bones.spineX = 0.24;
    out.bones.lArmX = -0.68;
    out.bones.rArmX = -0.62;
    out.bones.lForeX = -1.02;
    out.bones.rForeX = -0.94;
    out.bones.lLegX = -0.72;
    out.bones.rLegX = 0.54;
    out.bones.lLegZ = 0.14;
    out.bones.rLegZ = -0.14;
    out.bones.lKneeX = 0.68;
    out.bones.rKneeX = 0.56;
    return out;
  }

  if (f.state === 'hitstun') {
    const dur = Math.max(1, f.stateDuration);
    const u = Math.min(1, f.stateFrame / dur);
    // Organic 3-beat stagger: sharp snap -> elastic recoil wobble -> breathing regain!
    const snap = f.stateFrame < 4 ? easeOutCubic(f.stateFrame / 4) : 1;
    const decay = u < 0.2 ? 1 : 1 - easeInOutQuad((u - 0.2) / 0.8) * 0.78;
    const k = snap * decay;
    const frontSign = f.hitDirZ >= -0.15 ? 1 : -1;
    const sideSign = Math.abs(f.hitDirX) > 0.2 ? Math.sign(f.hitDirX) : 0;
    const wobble = Math.sin(u * Math.PI * 2.6) * (1 - u) * 0.14;
    const sway = Math.cos(u * Math.PI * 2.1 + f.stateDuration * 0.1) * (1 - u) * 0.08;
    const shiver = Math.sin(clock * 28) * 0.03 * (1 - u);

    switch (f.hitReact) {
      case 'stagger_fwd': {
        // Struck from BEHIND (e.g. Water T2 kick/cleave): victim faces AWAY stumbling FORWARD!
        const stepOsc = Math.sin(u * Math.PI * 3.5) * (1 - u * 0.5);
        out.bodyPosY = -0.1 * k;
        out.bodyPosZ = 0.42 * k;
        out.bodyRotX = 0.42 * k;
        out.bodyRotZ = stepOsc * 0.16;
        out.weaponRotX = 0.72 * k;
        out.bones.spineX = 0.4 * k;
        out.bones.lArmX = -0.78 * k + stepOsc * 0.25;
        out.bones.rArmX = -0.58 * k - stepOsc * 0.25;
        out.bones.lLegX = 0.28 * k + stepOsc * 0.56;
        out.bones.rLegX = -0.28 * k - stepOsc * 0.56;
        out.bones.lKneeX = 0.36 + Math.max(0, stepOsc) * 0.38;
        out.bones.rKneeX = 0.36 + Math.max(0, -stepOsc) * 0.38;
        break;
      }
      case 'stagger_back': {
        // Two-phase overhead center-cleave reaction:
        // Phase A (0..32%): head/chest crushed DOWN by the vertical cleave while BOTH forearms snap up shielding the crown!
        // Phase B (32..100%): rebounds into exaggerated stumbling backward footsteps!
        const crush = u < 0.32 ? 1 - u / 0.32 : 0;
        const rebound = u < 0.32 ? u / 0.32 : 1;
        const stepOsc = Math.sin(u * Math.PI * 4.0) * (1 - u * 0.45) * rebound;
        out.bodyPosY = (-0.18 * crush - 0.1 * rebound) * k;
        out.bodyPosZ = -0.46 * frontSign * rebound * k;
        out.bodyRotX = (0.28 * crush - 0.46 * rebound) * frontSign * k;
        out.bodyRotY = sideSign * 0.12 * rebound * k + stepOsc * 0.2;
        out.bodyRotZ = stepOsc * 0.24;
        out.weaponRotX = 0.85 * k;
        out.bones.spineX = (0.44 * crush - 0.42 * rebound) * frontSign * k;
        out.bones.spineY = -stepOsc * 0.3;
        // Forearms snap straight UP in front of head/face on impact, then open slightly while stumbling back
        out.bones.lArmX = lerp(-0.88 * k + stepOsc * 0.28, -1.62, crush);
        out.bones.rArmX = lerp(-0.68 * k - stepOsc * 0.28, -1.62, crush);
        out.bones.lArmY = -0.62 * crush;
        out.bones.rArmY = 0.62 * crush;
        out.bones.lArmZ = lerp(-1.2, -1.12, crush);
        out.bones.rArmZ = lerp(1.2, 1.12, crush);
        out.bones.lForeX = lerp(-1.18, -1.42, crush);
        out.bones.rForeX = lerp(-1.08, -1.42, crush);
        out.bones.lForeY = -0.48 * crush;
        out.bones.rForeY = 0.48 * crush;
        out.bones.lLegX = -0.35 * rebound * k + stepOsc * 0.68;
        out.bones.rLegX = 0.3 * rebound * k - stepOsc * 0.68;
        out.bones.lKneeX = 0.42 + Math.max(0, -stepOsc) * 0.46;
        out.bones.rKneeX = 0.38 + Math.max(0, stepOsc) * 0.46;
        break;
      }
      case 'heavy_gut': {
        // Visceral jackknife gut-punch crumple!
        out.bodyPosY = -0.16 * k;
        out.bodyPosZ = -0.22 * frontSign * k;
        out.bodyRotX = 0.44 * frontSign * k;
        out.bodyRotY = -sideSign * 0.22 * k;
        out.bodyRotZ = shiver * 0.6;
        out.weaponRotX = 0.52 * k;
        out.bones.spineX = 0.56 * frontSign * k;
        out.bones.spineY = -sideSign * 0.24 * k;
        out.bones.lArmX = -0.95 * k;
        out.bones.lArmZ = -1.38;
        out.bones.rArmX = -0.88 * k;
        out.bones.rArmZ = 1.38;
        out.bones.lForeX = -1.32;
        out.bones.rForeX = -1.25;
        out.bones.lLegX = -0.34 * k;
        out.bones.rLegX = 0.28 * k;
        out.bones.lKneeX = 0.58 * k;
        out.bones.rKneeX = 0.42 * k;
        break;
      }
      case 'ranged': {
        // Explosive projectile blast stagger: chest blown back, arms flared shielding face!
        out.bodyPosY = -0.06 * k;
        out.bodyPosZ = -0.28 * frontSign * k;
        out.bodyRotX = -0.58 * frontSign * k;
        out.bodyRotY = sideSign * 0.18 * k;
        out.bodyRotZ = shiver;
        out.weaponRotX = 0.72 * k;
        out.bones.spineX = -0.46 * frontSign * k;
        out.bones.lArmX = -1.15 * k;
        out.bones.lArmZ = -1.3;
        out.bones.rArmX = -0.78 * k;
        out.bones.rArmZ = 1.28;
        out.bones.lForeX = -1.38;
        out.bones.rForeX = -1.08;
        out.bones.lLegX = -0.46 * k;
        out.bones.rLegX = 0.36 * k;
        out.bones.lKneeX = 0.44 * k;
        out.bones.rKneeX = 0.26 * k;
        break;
      }
      case 'shock': {
        // High-frequency electric paralysis convulsion!
        const z = Math.sin(clock * 62) * 0.1;
        const z2 = Math.cos(clock * 54) * 0.09;
        out.bodyPosY = -0.1 * k + Math.abs(z) * 0.18;
        out.bodyRotX = -0.24 * frontSign * k + z * 0.6;
        out.bodyRotY = z2 * 1.4;
        out.bodyRotZ = z * 0.9;
        out.weaponRotX = 0.35 + z * 2.1;
        out.bones.spineX = -0.28 * frontSign * k + z;
        out.bones.spineY = z2 * 1.8;
        out.bones.lArmX = -0.55 + z * 1.1;
        out.bones.lArmZ = -1.28 + z2 * 0.4;
        out.bones.rArmX = -0.48 - z * 1.1;
        out.bones.rArmZ = 1.28 - z2 * 0.4;
        out.bones.lForeX = -1.38 + z * 0.8;
        out.bones.rForeX = -1.32 - z * 0.8;
        out.bones.lLegX = -0.22 + z2 * 0.4;
        out.bones.rLegX = 0.24 - z2 * 0.4;
        out.bones.lKneeX = 0.48;
        out.bones.rKneeX = 0.52;
        break;
      }
      case 'parry_break': {
        // Guard shattered wide open! Right weapon arm flung out begging for punish.
        out.bodyPosY = -0.12 * k;
        out.bodyPosZ = -0.2 * frontSign * k;
        out.bodyRotX = -0.46 * frontSign * k;
        out.bodyRotY = 0.52 * k;
        out.bodyRotZ = 0.14 * k;
        out.weaponRotX = 0.85 * k;
        out.weaponRotZ = -0.75 * k;
        out.bones.spineX = -0.34 * frontSign * k;
        out.bones.spineY = 0.48 * k;
        out.bones.rArmX = -0.35;
        out.bones.rArmZ = 1.12;
        out.bones.rForeX = -0.82;
        out.bones.lArmX = -0.68;
        out.bones.lArmZ = -1.26;
        out.bones.lLegX = -0.38 * k;
        out.bones.rLegX = 0.34 * k;
        out.bones.lKneeX = 0.42 * k;
        out.bones.rKneeX = 0.32 * k;
        break;
      }
      case 'light_r':
      case 'light_l':
      default: {
        // Directional whip-snap away from left/right slash!
        const dir = f.hitReact === 'light_r' ? -1 : 1;
        out.bodyPosY = -0.07 * k;
        out.bodyPosZ = -0.12 * frontSign * k;
        out.bodyRotX = -0.34 * frontSign * k;
        out.bodyRotY = 0.44 * dir * k;
        out.bodyRotZ = -0.16 * dir * k + shiver;
        out.weaponRotX = 0.38 * k;
        out.bones.spineX = -0.26 * frontSign * k;
        out.bones.spineY = 0.46 * dir * k;
        out.bones.lArmX = dir > 0 ? -0.38 : -0.88;
        out.bones.lArmZ = dir > 0 ? -1.24 : -1.38;
        out.bones.rArmX = dir > 0 ? -0.88 : -0.32;
        out.bones.rArmZ = dir > 0 ? 1.38 : 1.24;
        out.bones.lForeX = -1.12;
        out.bones.rForeX = -1.04;
        out.bones.lLegX = dir > 0 ? 0.16 : -0.24;
        out.bones.rLegX = dir > 0 ? -0.24 : 0.16;
        out.bones.lKneeX = 0.3;
        out.bones.rKneeX = 0.3;
        break;
      }
    }
    // Organic micro-wobble & footwork rebalance so hitstun never freezes stiffly!
    out.bodyRotX += wobble * 0.45;
    out.bodyRotZ += sway * 0.65;
    out.bones.spineY += sway * 1.1;
    out.bones.lKneeX = Math.max(0.14, out.bones.lKneeX + wobble * 0.4);
    out.bones.rKneeX = Math.max(0.14, out.bones.rKneeX - wobble * 0.35);
    return out;
  }

  if (f.state === 'launch') {
    // Dynamic airborne physics arc driven by vertical velocity (NO zombie plank!)
    // Snappy launch arc: vy ~+7.0 (rising) -> 0 (apex) -> ~-7.0 (landing ~0.33s)
    const riseT = Math.max(0, Math.min(1, (7.0 - f.vy) / 14.0));
    const airWave = Math.sin(clock * 16 + f.stateFrame * 0.25);
    const flail = Math.sin(clock * 22);
    const spin = f.hitReact === 'launch_spin';
    const blast = f.hitReact === 'launch_blast';
    const frontSign = f.hitDirZ >= -0.15 ? 1 : -1;

    if (spin) {
      // Mid-air tumble preserving U-sag (center heavy down, limbs floating UP above waist!)
      const settle = riseT > 0.72 ? easeInOutQuad((riseT - 0.72) / 0.28) : 0;
      const rotSpin = (1 - settle) * (f.stateFrame * 0.24);
      out.bodyRotX = lerp(-1.12, -Math.PI / 2, settle);
      out.bodyRotY = Math.sin(rotSpin) * 0.95 * (1 - settle);
      out.bodyRotZ = (Math.cos(rotSpin) * 0.45) * (1 - settle) + 0.08 * settle;
      out.bodyPosY = lerp(-0.12, 0.24, settle);
      out.weaponRotX = 0.85;
      out.bones.spineX = lerp(0.54, -0.14, settle);
      out.bones.lArmX = lerp(-2.0 + flail * 0.22, -0.18, settle);
      out.bones.rArmX = lerp(-1.82 - flail * 0.22, 0.08, settle);
      out.bones.lArmZ = lerp(-1.26, -1.38, settle);
      out.bones.rArmZ = lerp(1.26, 1.38, settle);
      out.bones.lForeX = lerp(-0.78, -0.48, settle);
      out.bones.rForeX = lerp(-0.84, -0.52, settle);
      out.bones.lLegX = lerp(-1.18, -0.18, settle);
      out.bones.lKneeX = lerp(0.62, 0.42, settle);
      out.bones.rLegX = lerp(-0.96, 0.08, settle);
      out.bones.rKneeX = lerp(0.48, 0.16, settle);
    } else if (blast) {
      // U-shaped shockwave knockback: stomach/waist sags heavy downward while arms & legs float UP!
      const sag = Math.sin(Math.min(1, riseT * 1.1) * Math.PI);
      const settle = riseT > 0.75 ? easeInOutQuad((riseT - 0.75) / 0.25) : 0;
      out.bodyRotX = lerp(-1.22 * frontSign, -Math.PI / 2, settle);
      out.bodyRotZ = (0.14 * airWave) * (1 - settle) + 0.08 * settle;
      out.bodyPosY = lerp(-0.18 * sag, 0.24, settle);
      out.weaponRotX = 0.95;
      out.bones.spineX = 0.58 * sag - 0.14 * settle;
      out.bones.lArmX = lerp(-2.1 + flail * 0.16, -0.18, settle);
      out.bones.rArmX = lerp(-1.92 - flail * 0.16, 0.08, settle);
      out.bones.lArmZ = lerp(-1.2, -1.38, settle);
      out.bones.rArmZ = lerp(1.2, 1.38, settle);
      out.bones.lForeX = lerp(-0.68, -0.48, settle);
      out.bones.rForeX = lerp(-0.74, -0.52, settle);
      out.bones.lLegX = lerp(-1.24 + airWave * 0.1, -0.18, settle);
      out.bones.lKneeX = lerp(0.58, 0.42, settle);
      out.bones.rLegX = lerp(-1.05 - airWave * 0.1, 0.08, settle);
      out.bones.rKneeX = lerp(0.46, 0.16, settle);
    } else {
      // Classic anime V-fold / U-sag launch: center sags heavy downward, BOTH arms & legs trail UP!
      const sag = Math.sin(Math.min(1, riseT * 1.05) * Math.PI);
      const settle = riseT > 0.78 ? easeInOutQuad((riseT - 0.78) / 0.22) : 0;
      const pitch = lerp(-1.18, -Math.PI / 2, easeInOutQuad(riseT));
      out.bodyRotX = pitch * (frontSign > 0 ? 1 : 0.92);
      out.bodyRotY = 0.16 * Math.sin(riseT * Math.PI) * (f.hitDirX >= 0 ? -1 : 1);
      out.bodyRotZ = lerp(0.1 * airWave, 0.08, settle);
      out.bodyPosY = lerp(-0.14 * sag, 0.24, settle);
      out.weaponRotX = 0.78;
      // Fold belly/spine INWARD (+X) so chest & thighs cup upward like a U/V while waist drops first!
      out.bones.spineX = lerp(0.56 * sag, -0.14, settle);
      out.bones.lArmX = lerp(-2.05 + flail * 0.18, -0.18, settle);
      out.bones.rArmX = lerp(-1.86 - flail * 0.18, 0.08, settle);
      out.bones.lArmZ = lerp(-1.24, -1.38, settle);
      out.bones.rArmZ = lerp(1.24, 1.38, settle);
      out.bones.lForeX = lerp(-0.78, -0.48, settle);
      out.bones.rForeX = lerp(-0.84, -0.52, settle);
      // Legs lifted UP skyward relative to sagging waist, knees softly bent trailing!
      out.bones.lLegX = lerp(-1.22 + airWave * 0.09, -0.18, settle);
      out.bones.lKneeX = lerp(0.62, 0.42, settle);
      out.bones.rLegX = lerp(-1.02 - airWave * 0.09, 0.08, settle);
      out.bones.rKneeX = lerp(0.48, 0.16, settle);
    }
    return out;
  }

  if (f.state === 'knockdown' || f.state === 'ko') {
    const settle = f.stateFrame < 10 ? Math.sin((f.stateFrame / 10) * Math.PI) * 0.14 : 0;
    out.bodyRotX = -Math.PI / 2;
    out.bodyRotZ = 0.08;
    out.bodyPosY = 0.24 + settle;
    out.weaponRotX = 0.65;
    out.weaponRotZ = -0.35;
    out.bones.spineX = -0.14;
    out.bones.spineY = 0.08;
    out.bones.lArmX = -0.18;
    out.bones.lArmZ = -1.38;
    out.bones.rArmX = 0.08;
    out.bones.rArmZ = 1.38;
    out.bones.lForeX = -0.48;
    out.bones.rForeX = -0.52;
    out.bones.lLegX = -0.18;
    out.bones.lKneeX = 0.42;
    out.bones.rLegX = 0.08;
    out.bones.rKneeX = 0.16;
    return out;
  }

  if (f.state === 'wakeup') {
    // Capture deity's standing ready stance for seamless Phase 3 blend!
    const standY = out.bodyPosY;
    const standRotX = out.bodyRotX;
    const standRotY = out.bodyRotY;
    const standRotZ = out.bodyRotZ;
    const standWX = out.weaponRotX;
    const standWY = out.weaponRotY;
    const standWZ = out.weaponRotZ;
    const standB: BonePose = { ...out.bones };

    const downB: BonePose = {
      lArmX: -0.18,
      lArmZ: -1.38,
      rArmX: 0.08,
      rArmZ: 1.38,
      lForeX: -0.48,
      rForeX: -0.52,
      lLegX: -0.18,
      rLegX: 0.08,
      lLegZ: 0.18,
      rLegZ: -0.16,
      lKneeX: 0.42,
      rKneeX: 0.16,
      spineX: -0.14,
      spineY: 0.08,
    };

    // 4-beat natural human get-up (no tumbler bounce!):
    // Beat 1: Roll slightly onto hip, brace left palm behind, pull right knee high.
    const braceB: BonePose = {
      lArmX: 0.56,
      lArmZ: -1.32,
      rArmX: -0.68,
      rArmZ: 1.3,
      lForeX: -0.28,
      rForeX: -0.82,
      lLegX: -0.04,
      rLegX: -1.35,
      lLegZ: 0.12,
      rLegZ: -0.16,
      lKneeX: 0.24,
      rKneeX: 1.56,
      spineX: 0.24,
      spineY: 0.26,
    };

    // Beat 2: Full upright sit-up, right foot planted tight with right arm draped over knee.
    const sitUpB: BonePose = {
      lArmX: 0.42,
      lArmZ: -1.34,
      rArmX: -1.08,
      rArmZ: 1.32,
      lForeX: -0.38,
      rForeX: -1.18,
      lLegX: -0.06,
      rLegX: -1.52,
      lLegZ: 0.1,
      rLegZ: -0.16,
      lKneeX: 0.2,
      rKneeX: 1.66,
      spineX: 0.34,
      spineY: -0.14,
    };

    // Beat 3: TRUE grounded single-knee kneel (right thigh straight down, RIGHT SHIN FLAT ON FLOOR; left foot planted!)
    const riseCrouchB: BonePose = {
      lArmX: -0.58,
      lArmZ: -1.28,
      rArmX: -0.68,
      rArmZ: 1.28,
      lForeX: -1.04,
      rForeX: -0.96,
      lLegX: -1.52,
      rLegX: -0.02,
      lLegZ: 0.12,
      rLegZ: -0.1,
      lKneeX: 1.52,
      rKneeX: 1.56,
      spineX: 0.24,
      spineY: -0.06,
    };

    const blendBones = (a: BonePose, b: BonePose, t: number): BonePose => ({
      lArmX: lerp(a.lArmX, b.lArmX, t),
      lArmZ: lerp(a.lArmZ, b.lArmZ, t),
      rArmX: lerp(a.rArmX, b.rArmX, t),
      rArmZ: lerp(a.rArmZ, b.rArmZ, t),
      lForeX: lerp(a.lForeX, b.lForeX, t),
      rForeX: lerp(a.rForeX, b.rForeX, t),
      lLegX: lerp(a.lLegX, b.lLegX, t),
      rLegX: lerp(a.rLegX, b.rLegX, t),
      lLegZ: lerp(a.lLegZ, b.lLegZ, t),
      rLegZ: lerp(a.rLegZ, b.rLegZ, t),
      lKneeX: lerp(a.lKneeX, b.lKneeX, t),
      rKneeX: lerp(a.rKneeX, b.rKneeX, t),
      spineX: lerp(a.spineX, b.spineX, t),
      spineY: lerp(a.spineY, b.spineY, t),
    });

    const u = Math.min(1, f.stateFrame / Math.max(1, f.stateDuration));
    if (u < 0.3) {
      const t = easeInOutQuad(u / 0.3);
      out.bodyRotX = lerp(-Math.PI / 2, -0.58, t);
      out.bodyRotY = lerp(0, 0.16, t);
      out.bodyRotZ = lerp(0.08, 0.22, t);
      out.bodyPosY = lerp(0.24, 0.2, t);
      out.bodyPosZ = lerp(0, 0.02, t);
      out.weaponRotX = lerp(0.65, 0.1, t);
      out.weaponRotZ = lerp(-0.35, -0.2, t);
      out.bones = blendBones(downB, braceB, t);
    } else if (u < 0.54) {
      const t = easeInOutQuad((u - 0.3) / 0.24);
      out.bodyRotX = lerp(-0.58, 0.06, t);
      out.bodyRotY = lerp(0.16, -0.1, t);
      out.bodyRotZ = lerp(0.22, 0.0, t);
      out.bodyPosY = lerp(0.2, 0.1, t);
      out.bodyPosZ = lerp(0.02, 0.06, t);
      out.weaponRotX = lerp(0.1, -0.34, t);
      out.weaponRotZ = lerp(-0.2, -0.14, t);
      out.bones = blendBones(braceB, sitUpB, t);
    } else if (u < 0.78) {
      const k = easeInOutQuad((u - 0.54) / 0.24);
      // Keep pelvis upright (NO origin forward pitch flipping legs up!) — pitch only spine!
      out.bodyRotX = lerp(0.06, 0.04, k);
      out.bodyRotY = lerp(-0.1, -0.06, k);
      out.bodyRotZ = 0;
      out.bodyPosY = lerp(0.1, -0.44, k);
      out.bodyPosZ = lerp(0.06, 0.1, k);
      out.weaponRotX = lerp(-0.34, -0.26, k);
      out.weaponRotZ = lerp(-0.14, -0.08, k);
      out.bones = blendBones(sitUpB, riseCrouchB, k);
    } else {
      const t = easeOutCubic((u - 0.78) / 0.22);
      out.bodyRotX = lerp(0.04, standRotX, t);
      out.bodyRotY = lerp(-0.06, standRotY, t);
      out.bodyRotZ = lerp(0, standRotZ, t);
      out.bodyPosY = lerp(-0.44, standY, t);
      out.bodyPosZ = lerp(0.1, 0, t);
      out.weaponRotX = lerp(-0.26, standWX, t);
      out.weaponRotY = lerp(0, standWY, t);
      out.weaponRotZ = lerp(-0.08, standWZ, t);
      out.bones = blendBones(riseCrouchB, standB, t);
    }
    return out;
  }

  if (f.state === 'qte_evo') {
    const moving = Math.hypot(f.vx, f.vz) > 0.3;
    const step = moving ? Math.sin(clock * 10) * 0.32 : 0;
    const sealPulse = Math.sin(clock * 9);
    out.bodyPosY = (moving ? 0.06 : 0.14) + Math.sin(clock * 10) * 0.05;
    out.bodyRotX = 0.08;
    out.bones.lLegX = step;
    out.bones.rLegX = -step;
    out.bones.lArmX = -1.25 + sealPulse * 0.18;
    out.bones.lArmZ = -0.58 - sealPulse * 0.12;
    out.bones.rArmX = -1.25 - sealPulse * 0.18;
    out.bones.rArmZ = 0.58 + sealPulse * 0.12;
    out.bones.lForeX = -0.95;
    out.bones.rForeX = -0.95;
    out.weaponRotX = -0.9;
    return out;
  }

  if (f.state === 'transform') {
    const p = cineProgress ?? 0.5;
    const liftY =
      p < 0.36
        ? lerp(0.15, 1.35, easeOutCubic(p / 0.36))
        : p > 0.8
          ? lerp(1.35, 0, easeInOutQuad((p - 0.8) / 0.2))
          : 1.35 + Math.sin(p * 18) * 0.06;
    out.bodyPosY = liftY;
    if (p < 0.36) {
      out.bones.lArmZ = -1.45;
      out.bones.rArmZ = 1.45;
      out.bones.rArmX = -0.45;
      out.bones.lArmX = -0.45;
    } else if (family === 'fire') {
      out.bodyRotX = -0.08;
      out.bodyRotY = 0.28;
      out.weaponRotX = -1.35;
      out.weaponRotY = 0.35;
      out.weaponRotZ = -0.45;
      out.bones.rArmX = -2.35;
      out.bones.rArmZ = 0.42;
      out.bones.lArmX = -0.45;
      out.bones.lArmZ = -0.75;
    } else if (family === 'thunder') {
      out.bodyRotX = -0.14;
      out.weaponRotX = -1.65;
      out.weaponRotZ = 0.15;
      out.bones.rArmX = -2.75;
      out.bones.rArmZ = 0.2;
      out.bones.lArmX = -0.6;
      out.bones.lArmZ = -1.15;
      out.bones.lLegX = 0.28;
      out.bones.rLegX = -0.25;
    } else if (family === 'water') {
      out.bodyRotY = -0.35;
      out.bodyRotZ = 0.08;
      out.weaponRotX = -0.6;
      out.weaponRotY = -0.85;
      out.weaponRotZ = 0.2;
      out.bones.rArmX = -1.15;
      out.bones.lArmX = -0.9;
      out.bones.lArmZ = -0.5;
      out.bones.lLegX = 0.35;
      out.bones.rLegX = -0.38;
    } else {
      out.bodyRotX = 0.06;
      out.bodyRotY = 0.42;
      out.weaponRotX = -0.95;
      out.weaponRotY = 0.45;
      out.weaponRotZ = -0.25;
      out.bones.rArmX = -1.65;
      out.bones.lArmX = -1.2;
      out.bones.lArmZ = -0.82;
    }
    return out;
  }

  // === Recovery Follow-Through (hold end-of-strike silhouette, then smoothly ease back to guard!) ===
  if (f.state === 'recovery' && (f.activeSkill || lastAttackSkill)) {
    const recSkill = f.activeSkill ?? lastAttackSkill!;
    const endSnapState: FighterState = {
      ...f,
      state: 'attack',
      activeSkill: recSkill,
      stateFrame: Math.max(1, f.activeStartup + 10),
      stateDuration: Math.max(2, f.activeStartup + 10),
    };
    const endPose = evaluateCombatPose(endSnapState, family, tier, clock, cineProgress);
    const u = Math.min(1, f.stateFrame / Math.max(1, f.stateDuration));
    // Hold full dramatic follow-through for first 28% of recovery, then ease gracefully back to stance!
    const returnT = u < 0.28 ? 0 : easeInOutQuad((u - 0.28) / 0.72);
    return blendCombatPose(endPose, out, returnT);
  }

  // === High-Impact Full-Body Attack Choreography (8 Distinct Evolved Roles + 5 Unique Combo Routes!) ===
  if (f.state === 'attack' && f.activeSkill) {
    const sk = f.activeSkill;
    const isWindup = !f.inComboChain && f.stateFrame < f.activeStartup;
    const w = isWindup ? easeOutCubic(f.stateFrame / Math.max(1, f.activeStartup)) : 1;
    const t = isWindup
      ? 0
      : easeOutCubic(
          Math.max(0, Math.min(1, (f.stateFrame - f.activeStartup) / Math.max(1, f.stateDuration - f.activeStartup))),
        );
    const isT2 = tier === 2;
    const route = f.inComboChain ? f.routeId : null;

    // Shared combo-route accent helper applied smoothly to chained moves
    const applyRouteFlavor = (p: CombatPoseOutput): CombatPoseOutput => {
      if (!route) return p;
      const wave = Math.sin(t * Math.PI);
      if (route === 'alpha') {
        // α 火神连: aggressive forward molten shoulder crush & heavy hip drive
        p.bodyPosZ += 0.14 * wave;
        p.bodyRotX += 0.14 * wave;
        p.bodyPosY -= 0.08 * wave;
        p.bones.spineX += 0.12 * wave;
      } else if (route === 'beta') {
        // β 雷神连: razor-fast electric recoil snap & crisp upright lightning posture
        p.bodyRotY += Math.sin(t * Math.PI * 2) * 0.24;
        p.bones.spineY += Math.sin(t * Math.PI * 2) * 0.26;
        p.bodyRotX -= 0.08 * wave;
      } else if (route === 'gamma') {
        // γ 水神连: flowing buoyant crescent rotation
        p.bodyPosY += 0.16 * wave;
        p.bodyRotY += Math.sin(t * Math.PI) * 0.42;
        p.bodyRotZ += Math.sin(t * Math.PI) * 0.14;
      } else if (route === 'delta') {
        // δ 巫神连: serene levitating scythe hover + arched sovereign back
        p.bodyPosY += 0.28 + 0.14 * wave;
        p.bodyRotX -= 0.12 * wave;
        p.bones.lArmX -= 0.35 * wave;
      } else if (route === 'omega') {
        // ω 神王连: elevated god-king radiance vault & grand crossed torso arc
        p.bodyPosY += 0.34 * wave;
        p.bodyRotX -= 0.14 * (1 - t) - 0.16 * t;
        p.bodyRotZ += Math.sin(t * Math.PI) * 0.16;
        p.bones.spineY *= 1.18;
      }
      return p;
    };

    // --- 1. Skill 1 (X): GRAND Sweeping Per-Role Ranged Cast (大开大合!) ---
    if (sk === 'S1_RANGED' || sk === 'C1_RANGED') {
      if (family === 'witch') {
        // Hecate: majestic high levitating decree with arched back & full follow-through staff sweep down!
        const lift = isT2 ? 1.05 : 0.72;
        out.bodyPosY = lift + (isWindup ? w * 0.36 : Math.sin(t * Math.PI) * 0.28);
        out.bodyPosZ = isWindup ? -0.22 * w : lerp(-0.22, 0.38, t);
        out.bodyRotX = isWindup ? -0.44 * w : lerp(-0.44, 0.42, t);
        out.bodyRotY = isWindup ? -0.78 * w : lerp(-0.78, 0.88, t);
        out.weaponRotX = isWindup ? -2.45 * w : lerp(-2.45, 1.18, t);
        out.weaponRotZ = isT2 ? lerp(-0.62, 0.62, t) : 0.34;
        out.bones.rArmX = isWindup ? -2.85 * w : lerp(-2.85, 0.84, t);
        out.bones.lArmX = isWindup ? -1.95 * w : lerp(-1.95, 0.56, t);
        out.bones.lArmZ = -0.78;
        out.bones.lLegX = -0.34;
        out.bones.rLegX = 0.28;
        out.bones.lKneeX = 0.68;
        out.bones.spineX = isWindup ? -0.42 * w : lerp(-0.42, 0.48, t);
        out.bones.spineY = isWindup ? -0.48 * w : lerp(-0.48, 0.64, t);
      } else if (family === 'fire') {
        // Prometheus: colossal twin-hand volcanic broadsword wave cleave ALL THE WAY DOWN!
        out.bodyPosZ = isWindup ? -0.34 * w : lerp(-0.34, 0.68, t);
        out.bodyPosY = isWindup ? -0.2 * w : lerp(isT2 ? 0.34 : 0.16, -0.18, t);
        out.bodyRotY = isWindup ? -1.12 * w : lerp(-1.12, 1.15, t);
        out.bodyRotX = isWindup ? -0.38 * w : lerp(-0.38, 0.52, t);
        out.weaponRotX = isWindup ? -2.48 * w : lerp(-2.48, 1.35, t);
        out.weaponRotY = isWindup ? -0.85 * w : lerp(-0.85, 1.05, t);
        out.bones.rArmX = isWindup ? -2.82 * w : lerp(-2.82, 0.92, t);
        out.bones.lArmX = isWindup ? -1.45 * w : lerp(-1.45, 0.86, t);
        out.bones.spineY = isWindup ? -0.82 * w : lerp(-0.82, 0.85, t);
        out.bones.spineX = isWindup ? -0.32 * w : lerp(-0.32, 0.58, t);
        out.bones.lLegX = isWindup ? -0.36 : -0.78;
        out.bones.rLegX = isWindup ? 0.28 : 0.68;
        out.bones.lKneeX = 0.72;
      } else if (family === 'thunder') {
        // Zeus: explosive full-body rail-lance discharge with full downward follow-through & skid-back recoil!
        const recoil = isT2 ? -0.78 : -0.62;
        out.bodyRotX = isWindup ? -0.22 * w : lerp(0.42, 0.12, t);
        out.bodyPosZ = isWindup ? -0.18 * w : lerp(recoil, -0.22, t);
        out.bodyPosY = isWindup ? -0.1 * w : lerp(-0.14, -0.06, t);
        out.bodyRotY = isWindup ? -0.45 * w : lerp(-0.45, 0.36, t);
        out.weaponRotX = isWindup ? -0.62 * w : lerp(-0.62, 0.95, t);
        out.bones.rArmX = isWindup ? -1.95 * w : lerp(-1.95, 0.62, t);
        out.bones.rForeX = -0.12;
        out.bones.lArmX = isT2 ? lerp(-1.85, 0.42, t) : lerp(-1.28, 0.42, t);
        out.bones.lArmZ = -0.96;
        out.bones.spineX = isWindup ? -0.18 * w : lerp(0.36, 0.16, t);
        out.bones.lLegX = -0.68;
        out.bones.rLegX = 0.72;
        out.bones.lKneeX = 0.68;
      } else if (family === 'water') {
        // Poseidon: wide heroic duelist coil -> sweeping 210° tidal crescent whip all the way down!
        const spin = isT2 ? Math.PI * 1.35 : 1.65;
        out.bodyPosZ = isWindup ? -0.22 * w : lerp(-0.22, 0.58, t);
        out.bodyPosY = isWindup ? -0.14 * w : Math.sin(t * Math.PI) * (isT2 ? 0.32 : 0.18);
        out.bodyRotY = isWindup ? -1.15 * w : lerp(-1.15, spin, t);
        out.bodyRotX = isWindup ? -0.22 * w : lerp(-0.22, 0.36, t);
        out.weaponRotY = isWindup ? -1.52 * w : lerp(-1.52, 1.75, t);
        out.weaponRotX = isWindup ? -1.25 * w : lerp(-1.25, 1.15, t);
        out.bones.rArmX = isWindup ? -2.45 * w : lerp(-2.45, 0.86, t);
        out.bones.rForeX = -0.18;
        out.bones.lArmX = isWindup ? -1.1 * w : lerp(-1.1, 0.62, t);
        out.bones.spineY = isWindup ? -0.76 * w : lerp(-0.76, 0.88, t);
        out.bones.spineX = isWindup ? -0.22 * w : lerp(-0.22, 0.44, t);
        out.bones.lLegX = -0.62;
        out.bones.rLegX = 0.58;
        out.bones.lKneeX = 0.62;
      } else {
        // Mortal: deep coiled side windup -> full overhead-to-thigh follow-through swing!
        out.bodyPosZ = isWindup ? -0.28 * w : lerp(-0.28, 0.62, t);
        out.bodyPosY = isWindup ? -0.14 * w : lerp(0.1, -0.14, t);
        out.bodyRotY = isWindup ? -0.95 * w : lerp(-0.95, 0.92, t);
        out.bodyRotX = isWindup ? -0.28 * w : lerp(-0.28, 0.42, t);
        out.weaponRotX = isWindup ? -1.85 * w : lerp(-1.85, 1.22, t);
        out.weaponRotY = isWindup ? -0.65 * w : lerp(-0.65, 0.72, t);
        out.bones.rArmX = isWindup ? -2.45 * w : lerp(-2.45, 0.88, t);
        out.bones.lArmX = isWindup ? -1.15 * w : lerp(-1.15, 0.68, t);
        out.bones.spineY = isWindup ? -0.68 * w : lerp(-0.68, 0.72, t);
        out.bones.spineX = isWindup ? -0.24 * w : lerp(-0.24, 0.46, t);
        out.bones.lLegX = -0.58;
        out.bones.rLegX = 0.52;
        out.bones.lKneeX = 0.58;
      }
      return applyRouteFlavor(out);
    }

    // --- 2. Skill 2 (Y): TRUE X-Guard Crossed Arms Over Chest (using eulerY adduction!) ---
    if (sk === 'S2_PARRY' || sk === 'C2_PARRY') {
      const brace = isWindup ? w : 1;
      out.bodyPosY = family === 'witch' ? (isT2 ? 0.44 : 0.28) : -0.08 * brace;
      out.bodyPosZ = -0.08 * brace;
      out.bodyRotY = -0.16 * brace;
      out.bodyRotX = 0.04 * brace;
      out.weaponRotX = -1.2;
      out.weaponRotY = 0.4;
      out.weaponRotZ = 0.32;
      out.bones.spineX = 0.06 * brace;
      out.bones.spineY = -0.1 * brace;
      out.bones.lArmX = lerp(-0.22, -0.62, brace);
      out.bones.lArmY = lerp(0, -0.86, brace);
      out.bones.lArmZ = lerp(-1.32, -1.12, brace);
      out.bones.lForeX = lerp(-0.76, -0.84, brace);
      out.bones.lForeY = lerp(0, -0.68, brace);
      out.bones.rArmX = lerp(-0.26, -0.62, brace);
      out.bones.rArmY = lerp(0, 0.86, brace);
      out.bones.rArmZ = lerp(1.32, 1.12, brace);
      out.bones.rForeX = lerp(-0.68, -0.84, brace);
      out.bones.rForeY = lerp(0, 0.68, brace);
      out.bones.lLegX = -0.24 * brace;
      out.bones.rLegX = 0.18 * brace;
      out.bones.lKneeX = 0.38 * brace;
      out.bones.rKneeX = 0.3 * brace;
      return applyRouteFlavor(out);
    }

    // --- 3. Skill 3 (B): Per-deity signature (Fire trail dash / Thunder red-eye leap / Witch 5 homing orbs / Water thrust) ---
    if (sk === 'S3_DASH' || sk === 'C3_DASH') {
      if (family === 'witch') {
        // Hecate stands in place flinging BOTH arms wide open from chest -> 5 purple-white homing orbs!
        const burst = isWindup ? w : 1;
        out.bodyPosY = (isT2 ? 0.56 : 0.38) + Math.sin(clock * 5) * 0.06;
        out.bodyPosZ = 0;
        out.bodyRotX = -0.16 * burst;
        out.bones.spineX = -0.18 * burst;
        out.bones.lArmX = lerp(-0.5, -1.45, burst);
        out.bones.lArmY = lerp(0, -0.55, burst) * (isWindup ? 1 : -0.6);
        out.bones.lArmZ = -1.1;
        out.bones.rArmX = lerp(-0.5, -1.45, burst);
        out.bones.rArmY = lerp(0, 0.55, burst) * (isWindup ? 1 : -0.6);
        out.bones.rArmZ = 1.1;
        out.weaponRotX = -1.55;
        return out;
      }
      if (family === 'thunder' && isWindup) {
        // Zeus red-eye leap skyward holding spear poised for instant drop smash!
        out.bodyPosY = 1.65 * w;
        out.bodyRotX = -0.26 * w;
        out.weaponRotX = -1.95 * w;
        out.bones.rArmX = -2.6 * w;
        out.bones.lArmX = -1.8 * w;
        out.bones.lKneeX = 1.05 * w;
        out.bones.rKneeX = 0.85 * w;
        return out;
      }
      const dashHit = f.attackHitIds.length > 0;
      if (isWindup) {
        out.bodyPosY = -0.24 * w;
        out.bodyPosZ = -0.2 * w;
        out.bodyRotX = 0.28 * w;
        out.weaponRotX = lerp(-0.22, -2.18, w);
        out.bones.lLegX = -0.54 * w;
        out.bones.rLegX = 0.44 * w;
        out.bones.lKneeX = 0.78 * w;
        out.bones.rKneeX = 0.58 * w;
        out.bones.spineX = 0.24 * w;
        out.bones.rArmX = lerp(-0.26, -2.42, w);
        out.bones.lArmX = lerp(-0.18, -1.65, w);
        out.bones.lArmZ = -1.0;
        out.bones.rArmZ = 1.0;
      } else if (!dashHit) {
        // High-speed jet-boosted sprint with sword ALREADY raised overhead ready to chop!
        out.bodyPosY = 0.08;
        out.bodyPosZ = 0.58 * (1 - t * 0.14);
        out.bodyRotX = 0.42;
        out.bodyRotY = 0;
        out.weaponRotX = -2.18;
        out.weaponRotY = 0;
        out.bones.spineX = 0.34;
        out.bones.spineY = 0;
        out.bones.rArmX = -2.42;
        out.bones.rForeX = -0.45;
        out.bones.lArmX = -1.65;
        out.bones.lArmZ = -1.0;
        out.bones.rArmZ = 1.0;
        out.bones.lLegX = -0.78;
        out.bones.lKneeX = 0.9;
        out.bones.rLegX = 0.84;
        out.bones.rKneeX = 0.16;
      } else {
        // Seamless downward cleave RIGHT FROM the raised dash posture!
        out.bodyPosY = -0.14;
        out.bodyPosZ = 0.62;
        out.bodyRotX = 0.46;
        out.bodyRotY = lerp(-0.12, 0.22, t);
        out.weaponRotX = lerp(-2.18, 1.28, Math.min(1, t * 1.4));
        out.weaponRotY = 0;
        out.bones.spineX = lerp(0.34, 0.52, Math.min(1, t * 1.4));
        out.bones.spineY = lerp(0, 0.22, Math.min(1, t * 1.4));
        out.bones.rArmX = lerp(-2.42, 0.88, Math.min(1, t * 1.4));
        out.bones.rForeX = lerp(-0.45, -0.42, Math.min(1, t * 1.4));
        out.bones.lArmX = lerp(-1.65, 0.72, Math.min(1, t * 1.4));
        out.bones.lArmZ = -1.24;
        out.bones.rArmZ = 1.24;
        out.bones.lLegX = -0.72;
        out.bones.lKneeX = 0.84;
        out.bones.rLegX = 0.64;
        out.bones.rKneeX = 0.2;
      }
      return applyRouteFlavor(out);
    }

    // --- 4. Skill 4 (RT) & Auto-Finishers (Unique Silhouette Per Route & Deity!) ---
    if (sk.startsWith('S4_') || sk.startsWith('FIN_')) {
      const peak = isT2 ? 1.28 : 1.08;
      const isAlpha = sk === 'FIN_ALPHA' || sk === 'S4_PROMETHEUS';
      const isBeta = sk === 'FIN_BETA' || sk === 'S4_ZEUS';
      const isGamma = sk === 'FIN_GAMMA' || sk === 'S4_POSEIDON';
      const isDelta = sk === 'FIN_DELTA' || sk === 'S4_HECATE';
      const isOmega = sk === 'FIN_OMEGA';
      if (isWindup) {
        out.bodyPosY = (isDelta ? 1.05 : isBeta ? 0.92 : isOmega ? 1.15 : 0.78) * w * peak;
        out.bodyRotX = (isAlpha ? -0.52 : -0.4) * w * peak;
        out.bodyRotY = (isGamma ? -1.1 : -0.62) * w;
        out.weaponRotX = isBeta ? -0.4 : -2.45 * w;
        out.bones.rArmX = -2.85 * w;
        out.bones.lArmX = -2.15 * w;
        out.bones.lArmZ = -0.82;
        out.bones.lLegX = -0.62 * w;
        out.bones.lKneeX = 1.05 * w;
        out.bones.rLegX = 0.42 * w;
      } else if (isGamma) {
        // γ / Poseidon finisher: centered soaring hydro slam straight down the MIDLINE (zero whiff!)
        out.bodyPosY = lerp(0.9 * peak, -0.14, t);
        out.bodyPosZ = lerp(0.08, 0.52, t);
        out.bodyRotX = lerp(-0.34, 0.42 * peak, t);
        out.bodyRotY = 0;
        out.weaponRotX = lerp(-2.35, 0.92, t);
        out.weaponRotY = 0;
        out.weaponRotZ = 0;
        out.bones.rArmX = lerp(-2.85, 0.24, t);
        out.bones.lArmX = lerp(-2.85, 0.24, t);
        out.bones.rArmY = 0.48;
        out.bones.lArmY = -0.48;
        out.bones.rForeX = -0.28;
        out.bones.lForeX = -0.28;
        out.bones.lArmZ = -1.14;
        out.bones.rArmZ = 1.14;
        out.bones.spineX = lerp(-0.28, 0.46, t);
        out.bones.spineY = 0;
        out.bones.lLegX = -0.68;
        out.bones.rLegX = 0.64;
      } else if (isBeta) {
        // β / Zeus: skyward lightning-spear dive meteor skewer!
        out.bodyPosY = lerp(1.08 * peak, -0.16, t);
        out.bodyPosZ = lerp(0.0, 0.52, t);
        out.bodyRotX = lerp(-0.28, 0.54, t);
        out.bodyRotY = lerp(-0.4, 0.25, t);
        out.weaponRotX = lerp(-0.2, 0.95, t);
        out.bones.rArmX = lerp(-2.9, -0.35, t);
        out.bones.lArmX = lerp(-2.0, 0.72, t);
        out.bones.lLegX = -0.74;
        out.bones.rLegX = 0.72;
      } else if (isDelta) {
        // δ / Hecate: floating grand scythe-arc eclipse drop!
        out.bodyPosY = lerp(1.12 * peak, 0.28, t);
        out.bodyPosZ = lerp(0.06, 0.36, t);
        out.bodyRotX = lerp(-0.45, 0.38, t);
        out.bodyRotY = lerp(-0.95, 1.25, t);
        out.weaponRotX = lerp(-2.55, 0.95, t);
        out.weaponRotZ = lerp(-0.6, 0.6, t);
        out.bones.rArmX = lerp(-2.85, 0.72, t);
        out.bones.lArmX = -1.65;
        out.bones.lLegX = -0.45;
        out.bones.rLegX = 0.28;
      } else if (isOmega) {
        // ω 神王连: sovereign double-arc aerial descent!
        out.bodyPosY = lerp(1.22 * peak, -0.18, t);
        out.bodyPosZ = lerp(0.04, 0.48, t);
        out.bodyRotX = lerp(-0.5, 0.72, t);
        out.bodyRotY = t * Math.PI * 1.65;
        out.weaponRotX = lerp(-2.65, 1.32, t);
        out.bones.rArmX = lerp(-2.95, 0.98, t);
        out.bones.lArmX = lerp(-2.25, 0.88, t);
        out.bones.spineX = lerp(-0.4, 0.62, t);
        out.bones.lLegX = -0.82;
        out.bones.lKneeX = 0.96;
        out.bones.rLegX = 0.72;
      } else {
        // α / Prometheus: twin-handed heavy meteor greatsword crater slam!
        out.bodyPosY = lerp(0.86 * peak, -0.2, t);
        out.bodyPosZ = lerp(0.04, 0.44, t);
        out.bodyRotX = lerp(-0.44, 0.72 * peak, t);
        out.bodyRotY = lerp(-0.82, 0.88, t);
        out.weaponRotX = lerp(-2.55, 1.3, t);
        out.bones.rArmX = lerp(-2.85, 0.94, t);
        out.bones.lArmX = lerp(-2.05, 0.78, t);
        out.bones.spineX = lerp(-0.38, 0.6 * peak, t);
        out.bones.spineY = lerp(-0.62, 0.78, t);
        out.bones.lLegX = -0.8;
        out.bones.lKneeX = 0.96;
        out.bones.rLegX = 0.7;
      }
      return out;
    }

    // --- 5. Normal 3-Hit Chain (A1 -> A2 -> A3) Distinct Across All 8 Evolved Roles! ---
    const isA1 = sk === 'A1';
    const isA2 = sk === 'A2';
    if (isWindup) {
      if (family === 'thunder' && isA1) {
        // Zeus A1: coiled hip spear pullback (for linear thrust!)
        out.bodyPosZ = -0.22 * w;
        out.bodyRotY = -0.42 * w;
        out.weaponRotX = -0.05;
        out.bones.rArmX = -0.42 * w;
        out.bones.rForeX = -1.18 * w;
        out.bones.lArmX = -1.12 * w;
        out.bones.lLegX = -0.32 * w;
        out.bones.rLegX = 0.28 * w;
      } else if (isA1) {
        const coil = family === 'fire' ? -1.08 : family === 'water' ? -0.82 : -0.92;
        out.bodyPosZ = -0.22 * w;
        out.bodyPosY = (family === 'witch' ? (isT2 ? 0.45 : 0.26) : -0.14 * w);
        out.bodyRotY = coil * w * (isT2 ? 1.15 : 1.0);
        out.bodyRotX = (family === 'fire' ? -0.38 : -0.28) * w;
        out.weaponRotX = -2.1 * w;
        out.weaponRotY = -0.8 * w;
        out.bones.rArmX = -2.62 * w;
        out.bones.rArmZ = 0.68;
        out.bones.lArmX = -1.15 * w;
        out.bones.spineY = coil * 0.82 * w;
        out.bones.spineX = -0.24 * w;
        out.bones.lLegX = -0.46 * w;
        out.bones.rLegX = 0.36 * w;
        out.bones.lKneeX = 0.46 * w;
      } else if (isA2) {
        out.bodyPosY = (family === 'witch' ? (isT2 ? 0.48 : 0.28) : -0.26 * w);
        out.bodyRotY = (family === 'water' ? 1.15 : 0.98) * w * (isT2 ? 1.15 : 1.0);
        out.bodyRotX = 0.22 * w;
        out.weaponRotY = 1.05 * w;
        out.weaponRotX = 0.62 * w;
        out.bones.rArmX = 0.44 * w;
        out.bones.rArmZ = 0.56;
        out.bones.spineY = 0.82 * w;
        out.bones.lKneeX = 0.6 * w;
        out.bones.rKneeX = 0.52 * w;
      } else {
        // A3 Phase 1: GRAND HIGH LEAP overhead coil — BOTH HANDS clasped tightly gripping hilt on CENTERLINE!
        const peakY = family === 'witch' ? (isT2 ? 1.38 : 1.18) : (isT2 ? 1.32 : 1.14);
        out.bodyPosY = peakY * w;
        out.bodyPosZ = -0.14 * w;
        out.bodyRotX = -0.48 * w;
        out.bodyRotY = -0.16 * w;
        out.weaponRotX = -2.35 * w;
        out.weaponRotY = 0;
        out.weaponRotZ = 0;
        out.bones.rArmX = -2.95 * w;
        out.bones.lArmX = -2.95 * w;
        out.bones.rArmY = 0.44 * w;
        out.bones.lArmY = -0.44 * w;
        out.bones.rForeX = -0.36 * w;
        out.bones.lForeX = -0.36 * w;
        out.bones.rForeY = 0.34 * w;
        out.bones.lForeY = -0.34 * w;
        out.bones.lArmZ = -1.08;
        out.bones.rArmZ = 1.08;
        out.bones.spineX = -0.42 * w;
        out.bones.spineY = -0.08 * w;
        out.bones.lLegX = -0.78 * w;
        out.bones.lKneeX = 1.24 * w;
        out.bones.rLegX = 0.42 * w;
        out.bones.rKneeX = 0.85 * w;
      }
    } else {
      if (isA1) {
        if (family === 'thunder') {
          // Zeus A1: blazing straight spear thrust!
          out.bodyPosZ = 0.44 * (1 - t * 0.15);
          out.bodyPosY = isT2 ? 0.08 : -0.06;
          out.bodyRotY = lerp(-0.42, 0.36, t);
          out.bodyRotX = lerp(-0.08, 0.24, t);
          out.weaponRotX = 0.02;
          out.bones.rArmX = lerp(-0.42, -1.62, t);
          out.bones.rForeX = lerp(-1.18, -0.04, t);
          out.bones.lArmX = 0.42;
          out.bones.spineY = lerp(-0.32, 0.38, t);
          out.bones.lLegX = -0.66;
          out.bones.lKneeX = 0.72;
          out.bones.rLegX = 0.58;
        } else if (family === 'witch') {
          // Hecate A1: gliding backhand crescent staff sweep!
          out.bodyPosY = (isT2 ? 0.52 : 0.3) + Math.sin(t * Math.PI) * 0.16;
          out.bodyPosZ = 0.26 * (1 - t * 0.2);
          out.bodyRotY = lerp(-0.68, 0.92, t);
          out.bodyRotX = lerp(-0.18, 0.18, t);
          out.weaponRotX = lerp(-1.8, 0.25, t);
          out.weaponRotZ = lerp(-0.4, 0.55, t);
          out.bones.rArmX = lerp(-2.1, 0.22, t);
          out.bones.lArmX = -1.45;
          out.bones.spineY = lerp(-0.5, 0.68, t);
        } else {
          // Fire heavy chop / Water swift horizontal sweep / Mortal balanced slash
          const reach = family === 'fire' ? 0.72 : 0.64;
          out.bodyPosZ = reach * (1 - t * 0.2);
          out.bodyPosY = lerp(family === 'fire' ? 0.16 : 0.06, family === 'fire' ? -0.18 : -0.12, t);
          out.bodyRotY = lerp(-0.78, family === 'water' ? (isT2 ? 1.25 : 1.0) : 0.86, t) * intensity;
          out.bodyRotX = lerp(-0.22, family === 'fire' ? 0.44 : 0.28, t) * intensity;
          out.weaponRotX = lerp(-1.95, family === 'fire' ? 1.08 : 0.78, t);
          out.weaponRotY = lerp(-0.65, family === 'water' ? 1.18 : 0.92, t);
          out.bones.rArmX = lerp(-2.38, family === 'fire' ? 0.82 : 0.65, t);
          out.bones.lArmX = lerp(-0.85, 0.65, t);
          out.bones.spineY = lerp(-0.62, 0.74, t);
          out.bones.spineX = lerp(-0.18, 0.34, t);
          out.bones.lLegX = -0.62;
          out.bones.lKneeX = 0.72;
          out.bones.rLegX = 0.52;
        }
      } else if (isA2) {
        // Rising reverse diagonal cleave (extra pirouette twist for Water / levitate for Witch!)
        out.bodyPosZ = 0.62 * (1 - t * 0.2);
        out.bodyPosY =
          family === 'witch'
            ? (isT2 ? 0.62 : 0.36) + Math.sin(t * Math.PI) * 0.18
            : lerp(-0.18, family === 'fire' ? 0.24 : 0.16, t);
        out.bodyRotY =
          family === 'water'
            ? lerp(0.85, isT2 ? -1.85 : -1.25, t)
            : lerp(0.84, -0.92, t) * intensity;
        out.bodyRotX = lerp(0.24, -0.22, t) * intensity;
        out.weaponRotY = lerp(1.05, -0.95, t);
        out.weaponRotX = lerp(0.62, -2.18, t);
        out.bones.rArmX = lerp(0.44, -2.52, t);
        out.bones.lArmX = lerp(0.45, -0.82, t);
        out.bones.spineY = lerp(0.68, -0.78, t);
        out.bones.spineX = lerp(0.22, -0.24, t);
        out.bones.lLegX = 0.42;
        out.bones.rLegX = -0.58;
        out.bones.rKneeX = 0.66;
      } else {
        // A3 Phase 2 & 3: Explosive Overhead Cleave (0 -> 0.58) -> HEROIC SINGLE-KNEE KNEEL (0.58 -> 1.0)!
        const peakY = family === 'witch' ? (isT2 ? 1.38 : 1.18) : (isT2 ? 1.32 : 1.14);
        if (t < 0.58) {
          const s = easeOutCubic(Math.max(0, Math.min(1, t / 0.58)));
          out.bodyPosZ = lerp(-0.14, 0.52, s);
          out.bodyPosY = lerp(peakY, -0.38, s);
          out.bodyRotY = lerp(-0.16, 0.0, s);
          // Pitch chest forward via spineX while keeping root pelvis near upright so legs plant naturally!
          out.bodyRotX = lerp(-0.42, 0.08, s);
          out.weaponRotX = lerp(-2.35, 0.72, s);
          out.weaponRotY = 0;
          out.weaponRotZ = 0;
          // Two-handed CENTERLINE heavy vertical cleave!
          out.bones.rArmX = lerp(-2.95, 0.14, s);
          out.bones.lArmX = lerp(-2.95, 0.14, s);
          out.bones.rArmY = lerp(0.44, 0.54, s);
          out.bones.lArmY = lerp(-0.44, -0.54, s);
          out.bones.rForeX = lerp(-0.36, -0.22, s);
          out.bones.lForeX = lerp(-0.36, -0.22, s);
          out.bones.rForeY = lerp(0.34, 0.38, s);
          out.bones.lForeY = lerp(-0.34, -0.38, s);
          out.bones.lArmZ = lerp(-1.08, -1.16, s);
          out.bones.rArmZ = lerp(1.08, 1.16, s);
          out.bones.spineX = lerp(-0.38, 0.68, s);
          out.bones.spineY = lerp(-0.08, 0.0, s);
          out.bones.lLegX = lerp(-0.78, -1.48, s);
          out.bones.lKneeX = lerp(1.24, 1.48, s);
          out.bones.rLegX = lerp(0.42, -0.02, s);
          out.bones.rKneeX = lerp(0.85, 1.56, s);
        } else {
          // TRUE grounded SINGLE-KNEE KNEEL: upright pelvis, RIGHT SHIN FLAT ON FLOOR, left foot planted 90°!
          const k = easeInOutQuad(Math.max(0, Math.min(1, (t - 0.58) / 0.42)));
          out.bodyPosZ = lerp(0.52, 0.44, k);
          out.bodyPosY = -0.44;
          out.bodyRotY = 0.0;
          out.bodyRotX = lerp(0.08, 0.04, k);
          out.weaponRotX = lerp(0.72, 0.92, k);
          out.weaponRotY = 0;
          out.weaponRotZ = 0;
          // Hold two-handed grip squarely centered straight ahead after slam!
          out.bones.rArmX = lerp(0.14, -0.18, k);
          out.bones.lArmX = lerp(0.14, -0.18, k);
          out.bones.rArmY = 0.54;
          out.bones.lArmY = -0.54;
          out.bones.rForeX = lerp(-0.22, -0.34, k);
          out.bones.lForeX = lerp(-0.22, -0.34, k);
          out.bones.rForeY = 0.38;
          out.bones.lForeY = -0.38;
          out.bones.lArmZ = -1.18;
          out.bones.rArmZ = 1.18;
          out.bones.spineX = lerp(0.68, 0.34, k);
          out.bones.spineY = 0.0;
          out.bones.lLegX = -1.48;
          out.bones.lKneeX = 1.48;
          out.bones.rLegX = -0.02;
          out.bones.rKneeX = 1.56;
        }
      }
    }
    return applyRouteFlavor(out);
  }

  return out;
}

/**
 * Dedicated RB Clash Standoff choreography:
 * - 'intro': slow-mo diagonal slash windup vs recoiled brace
 * - 'duel': mutually frozen poised slash vs crossed-arm guard
 * - 'combo_exec': 4 completely distinct class-themed multi-hit animations!
 */
export function evaluateClashPose(
  role: 'attacker' | 'defender',
  phase: ClashState['phase'],
  routeId: ClashRouteId | null,
  p: number, // 0..1 progress inside current phase
  clock: number,
  family: DeityFamily,
): CombatPoseOutput {
  const out: CombatPoseOutput = {
    bodyPosY: family === 'witch' ? 0.22 : -0.02,
    bodyPosZ: 0,
    bodyRotX: 0,
    bodyRotY: 0,
    bodyRotZ: 0,
    weaponRotX: -0.22,
    weaponRotY: 0,
    weaponRotZ: 0,
    bones: {
      lArmX: -0.2,
      lArmZ: -1.3,
      rArmX: -0.3,
      rArmZ: 1.3,
      lForeX: -0.7,
      rForeX: -0.6,
      lLegX: -0.1,
      rLegX: 0.08,
      lLegZ: 0.12,
      rLegZ: -0.12,
      lKneeX: 0.2,
      rKneeX: 0.18,
      spineX: 0,
      spineY: 0,
    },
  };

  if (phase === 'intro' || phase === 'duel') {
    const tremor = phase === 'duel' ? Math.sin(clock * 28) * 0.025 : Math.sin(clock * 12) * 0.015;
    if (role === 'attacker') {
      // Menacing diagonal overhead slash poised to cleave defender!
      const coil = phase === 'intro' ? easeOutCubic(Math.min(1, p * 1.4)) : 1;
      out.bodyPosY = -0.06;
      out.bodyPosZ = lerp(0, 0.22, coil);
      out.bodyRotY = lerp(0, -0.58, coil) + tremor;
      out.bodyRotX = lerp(0, 0.16, coil);
      out.bodyRotZ = lerp(0, -0.08, coil);
      out.weaponRotX = lerp(-0.3, -1.62, coil);
      out.weaponRotY = lerp(0, -0.45, coil);
      out.weaponRotZ = lerp(0, -0.62, coil);
      out.bones.spineX = lerp(0, 0.18, coil);
      out.bones.spineY = lerp(0, -0.55, coil);
      out.bones.rArmX = lerp(-0.3, -2.18, coil) + tremor;
      out.bones.rArmZ = lerp(1.3, 0.85, coil);
      out.bones.rForeX = -0.48;
      out.bones.lArmX = lerp(-0.2, -1.35, coil);
      out.bones.lArmZ = lerp(-1.3, -0.78, coil);
      out.bones.lForeX = -0.82;
      out.bones.lLegX = -0.42;
      out.bones.lKneeX = 0.56;
      out.bones.rLegX = 0.34;
      out.bones.rKneeX = 0.28;
      return out;
    }
    // Defender: dramatic CLASSIC OVERHEAD DESPERATE BLOCK while kneeling on one knee!
    // Chest & head tilted UP glaring at the descending strike; sword raised high overhead in right hand,
    // left hand pressed underneath/against the blade tail bracing desperately!
    const strain = Math.sin(clock * 34) * 0.028;
    out.bodyPosY = -0.44 + strain * 0.12;
    out.bodyPosZ = -0.06;
    out.bodyRotX = -0.14 + strain * 0.22;
    out.bodyRotY = 0.18 + strain * 0.25;
    out.bodyRotZ = -0.04;
    out.weaponRotX = -0.24 + strain;
    out.weaponRotY = 1.42;
    out.weaponRotZ = 0.22;
    // Arch upper torso & head UPWARD staring straight at the looming blade overhead!
    out.bones.spineX = -0.36 + strain * 0.35;
    out.bones.spineY = 0.14;
    // Right arm thrust HIGH ABOVE HEAD gripping sword hilt
    out.bones.rArmX = -2.28 + strain;
    out.bones.rArmY = 0.22;
    out.bones.rArmZ = 1.02;
    out.bones.rForeX = -0.52;
    out.bones.rForeY = 0.25;
    // Left arm thrust HIGH reaching across to brace the blade tail/spine desperately!
    out.bones.lArmX = -2.36 - strain;
    out.bones.lArmY = -0.38;
    out.bones.lArmZ = -0.94;
    out.bones.lForeX = -0.48;
    out.bones.lForeY = -0.32;
    // PROVEN Gundam GLB single-knee kneel: right shin flat on ground, left foot planted!
    out.bones.lLegX = -1.48;
    out.bones.lLegZ = 0.1;
    out.bones.lKneeX = 1.48;
    out.bones.rLegX = -0.02;
    out.bones.rLegZ = -0.1;
    out.bones.rKneeX = 1.56;
    return out;
  }

  // === Phase 3: Independent Class Combo Execution Animations (0..1) ===
  const r = routeId ?? 'alpha';
  const hitPulse = (center: number, width = 0.11) =>
    Math.max(0, 1 - Math.abs(p - center) / width);

  if (role === 'defender') {
    const j1 = hitPulse(0.22, 0.12);
    const j2 = hitPulse(0.44, 0.12);
    const j3 = hitPulse(0.66, 0.12);
    const j4 = hitPulse(0.88, 0.14);
    if (r === 'alpha') {
      // Fire: chin-snapped back on uppercut -> whipped left/right in midair -> slammed flat!
      out.bodyRotX = -0.38 * j1 - 0.25 * j2 - 0.25 * j3 + 0.55 * j4;
      out.bodyRotZ = -0.42 * j2 + 0.42 * j3;
      out.bodyRotY = 0.55 * j2 - 0.55 * j3;
      out.bones.lArmZ = -1.65;
      out.bones.rArmZ = 1.65;
      out.bones.lArmX = -0.9 * (j1 + j2 + j3);
      out.bones.rArmX = -0.9 * (j1 + j2 + j3);
      out.bones.lLegX = -0.55;
      out.bones.lKneeX = 0.85;
      out.bones.rLegX = 0.35;
    } else if (r === 'beta') {
      // Thunder: violent sideways flinch from each blink hit + electrocution jitter!
      const jitter = Math.sin(clock * 85) * 0.18;
      out.bodyRotZ = 0.5 * j1 - 0.5 * j2 + jitter * (0.4 + j4);
      out.bodyRotX = 0.48 * j3 - 0.35 * j4 + jitter * 0.6;
      out.bodyRotY = -0.45 * j1 + 0.45 * j2;
      out.bones.lArmZ = -1.65;
      out.bones.rArmZ = 1.65;
      out.bones.lArmX = -0.45;
      out.bones.rArmX = -0.45;
    } else if (r === 'gamma') {
      // Water: chest-arched slash recoil -> kicked violently FORWARD (facing away!) on Hit 3 & 4!
      if (p < 0.62) {
        out.bodyRotX = -0.36 * (j1 + j2);
        out.bodyRotY = 0.72 * j1 - 0.72 * j2;
        out.bones.lArmX = -0.8;
        out.bones.rArmX = -0.8;
      } else {
        out.bodyRotX = 0.58 * (j3 + j4) + 0.25;
        out.bones.spineX = 0.45;
        out.bones.lArmX = -1.35;
        out.bones.rArmX = -1.25;
        out.bones.lLegX = -0.5;
        out.bones.rLegX = 0.6;
      }
    } else {
      // Witch: suspended helplessly inside curse bind, violently rattled by converging orbs & scythe slash!
      out.bodyRotX = -0.42 - 0.32 * (j2 + j3) + 0.62 * j4;
      out.bodyRotZ = 0.35 * j2 - 0.42 * j4;
      out.bodyRotY = Math.sin(p * Math.PI * 2.5) * 0.4;
      out.bones.lArmZ = -1.7;
      out.bones.rArmZ = 1.7;
      out.bones.lLegX = 0.28;
      out.bones.rLegX = 0.14;
      out.bones.lKneeX = 0.48;
      out.bones.rKneeX = 0.62;
    }
    return out;
  }

  // Attacker 4 completely distinct class combo animations synced to REAL contact at p = 0.22 / 0.44 / 0.66 / 0.88!
  if (r === 'alpha') {
    // FIRE · 焚天断狱斩: Brutal Uppercut Launch -> Mid-Air Cross Cleaves -> Meteor Two-Handed Slam + Single-Knee Kneel!
    if (p < 0.26) {
      const t = easeOutCubic(p / 0.26);
      out.bodyRotY = lerp(-0.62, 0.78, t);
      out.bones.spineX = lerp(0.32, -0.26, t);
      out.bones.spineY = lerp(-0.55, 0.65, t);
      out.bones.rArmX = lerp(0.35, -2.75, t);
      out.bones.lArmX = lerp(0.25, -2.4, t);
      out.weaponRotX = lerp(0.95, -1.95, t);
      out.bones.lLegX = -0.35;
      out.bones.rLegX = 0.3;
    } else if (p < 0.48) {
      const t = easeOutCubic((p - 0.26) / 0.22);
      out.bodyRotY = lerp(0.78, -0.95, t);
      out.bones.spineY = lerp(0.65, -0.78, t);
      out.bones.rArmX = lerp(-2.2, -0.85, t);
      out.bones.rArmZ = lerp(0.7, 1.95, t);
      out.weaponRotZ = lerp(-1.1, 1.25, t);
      out.weaponRotY = lerp(-0.9, 1.1, t);
      out.bones.lLegX = -0.65;
      out.bones.lKneeX = 0.95;
      out.bones.rLegX = 0.45;
    } else if (p < 0.7) {
      const t = easeOutCubic((p - 0.48) / 0.22);
      out.bodyRotY = lerp(-0.95, 0.92, t);
      out.bones.spineY = lerp(-0.78, 0.78, t);
      out.bones.rArmX = lerp(-0.85, -1.85, t);
      out.bones.rArmZ = lerp(1.95, 0.65, t);
      out.weaponRotZ = lerp(1.25, -1.15, t);
      out.weaponRotY = lerp(1.1, -0.95, t);
    } else if (p < 0.89) {
      const t = easeOutCubic((p - 0.7) / 0.19);
      out.bodyRotY = 0;
      out.bones.rArmX = lerp(-2.95, 0.16, t);
      out.bones.lArmX = lerp(-2.95, 0.16, t);
      out.bones.rArmY = 0.5;
      out.bones.lArmY = -0.5;
      out.weaponRotX = lerp(-2.45, 0.86, t);
      out.weaponRotY = 0;
      out.weaponRotZ = 0;
      out.bones.spineX = lerp(-0.32, 0.62, t);
      out.bones.lLegX = lerp(-0.75, -1.46, t);
      out.bones.lKneeX = lerp(1.2, 1.46, t);
      out.bones.rLegX = lerp(0.35, -0.02, t);
      out.bones.rKneeX = lerp(0.8, 1.56, t);
    } else {
      // Heroic single-knee crater kneel hold!
      out.bodyPosY = -0.44;
      out.bodyRotY = 0;
      out.bones.rArmX = -0.14;
      out.bones.lArmX = -0.14;
      out.bones.rArmY = 0.52;
      out.bones.lArmY = -0.52;
      out.weaponRotX = 0.92;
      out.bones.spineX = 0.36;
      out.bones.lLegX = -1.46;
      out.bones.lKneeX = 1.46;
      out.bones.rLegX = -0.02;
      out.bones.rKneeX = 1.56;
    }
  } else if (r === 'beta') {
    // THUNDER · 苍穹裂空闪: Crouch Iaijutsu -> Triangle Z-Blink Horizontal Thrusts -> Diving Thunderbolt Spear Plunge!
    if (p < 0.18) {
      const t = easeOutCubic(p / 0.18);
      out.bodyPosY = -0.24 * t;
      out.bodyRotY = -0.95 * t;
      out.bones.spineX = 0.42 * t;
      out.bones.rArmX = 0.25;
      out.bones.rForeX = -0.95;
      out.weaponRotX = -0.12;
      out.weaponRotY = 0.6;
      out.bones.lLegX = -0.68;
      out.bones.lKneeX = 1.05;
      out.bones.rLegX = 0.58;
    } else if (p < 0.38) {
      // LEFT flank lightning thrust — smooth continuous follow-through into crouch!
      const t = easeInOutQuad(Math.min(1, (p - 0.18) / 0.18));
      out.bodyRotX = lerp(0.18, 0.28, t);
      out.bodyRotY = lerp(-0.9, 0.55, t);
      out.bones.spineX = lerp(0.4, 0.26, t);
      out.bones.rArmX = lerp(-0.5, -1.52, t);
      out.bones.rForeX = lerp(-0.6, -0.08, t);
      out.weaponRotX = lerp(-0.15, -0.04, t);
      out.bones.lLegX = -0.68;
      out.bones.lKneeX = 0.92;
      out.bones.rLegX = 0.65;
    } else if (p < 0.6) {
      // RIGHT flank reverse cross-slash!
      const t = easeInOutQuad(Math.min(1, (p - 0.38) / 0.18));
      out.bodyRotX = 0.22;
      out.bodyRotY = lerp(0.55, -0.88, t);
      out.bones.spineY = lerp(0.52, -0.7, t);
      out.bones.rArmX = lerp(-1.42, -0.85, t);
      out.bones.rArmZ = lerp(0.75, 1.88, t);
      out.weaponRotZ = lerp(-0.85, 1.05, t);
      out.bones.lLegX = -0.6;
      out.bones.rLegX = 0.58;
    } else if (p < 0.78) {
      // BEHIND spine piercing stab!
      const t = easeInOutQuad(Math.min(1, (p - 0.6) / 0.16));
      out.bodyRotX = lerp(0.22, 0.3, t);
      out.bodyRotY = lerp(-0.4, 0.15, t);
      out.bones.rArmX = lerp(-0.85, -1.58, t);
      out.bones.rForeX = lerp(-0.32, -0.06, t);
      out.weaponRotX = -0.06;
      out.bones.lArmZ = -1.52;
      out.bones.lLegX = -0.72;
      out.bones.rLegX = 0.68;
    } else {
      // Overhead diving spear plunge straight into ground!
      const t = easeInOutQuad(Math.min(1, (p - 0.78) / 0.18));
      out.bodyRotX = lerp(0.45, 0.18, t);
      out.bones.rArmX = lerp(-2.7, 0.2, t);
      out.bones.lArmX = lerp(-2.5, 0.2, t);
      out.weaponRotX = lerp(-1.75, 1.2, t);
      out.bones.spineX = lerp(-0.2, 0.54, t);
      out.bones.lLegX = -1.24;
      out.bones.lKneeX = 1.35;
      out.bones.rLegX = 0.14;
      out.bones.rKneeX = 1.35;
    }
  } else if (r === 'gamma') {
    // WATER · 怒涛回澜旋: Flowing Arc Sweep -> 360° Orbital Dash Slash -> Flying Spinning Roundhouse Back-Kick -> Tidal Push!
    if (p < 0.24) {
      const t = easeOutCubic(p / 0.24);
      out.bodyRotY = lerp(-0.7, 0.85, t);
      out.bodyRotZ = -0.18;
      out.bones.rArmX = lerp(-0.3, -1.1, t);
      out.bones.rArmZ = lerp(1.2, 1.85, t);
      out.weaponRotY = lerp(-0.6, 0.9, t);
    } else if (p < 0.56) {
      // Silky gliding spin-slash around defender's flank!
      const t = easeInOutQuad((p - 0.24) / 0.32);
      out.bodyRotX = 0.22;
      out.bodyRotY = lerp(0.85, Math.PI * 2, t);
      out.bodyRotZ = lerp(-0.18, -0.24, Math.sin(t * Math.PI));
      out.bones.rArmZ = 1.85;
      out.bones.rArmX = -0.88;
      out.bones.lArmZ = -1.52;
      out.weaponRotY = 0.92;
      out.weaponRotZ = 0.36;
      out.bones.lLegX = -0.4;
      out.bones.rLegX = 0.34;
    } else if (p < 0.78) {
      // Smooth coiled rise into flying spinning roundhouse back-kick!
      const raw = (p - 0.56) / 0.22;
      const kt = Math.sin(raw * Math.PI);
      out.bodyRotY = lerp(0, 1.05, easeInOutQuad(raw));
      out.bodyRotZ = -0.38 * kt;
      out.bodyRotX = -0.14 * kt;
      out.bones.rLegX = -1.58 * kt;
      out.bones.rKneeX = lerp(0.45, 0.12, kt);
      out.bones.lLegX = 0.32 * kt;
      out.bones.lKneeX = 0.62;
      out.bones.lArmZ = -1.62;
      out.bones.rArmZ = 1.48;
    } else {
      // Smooth follow-through into twin-hand / trident tidal blast surge!
      const t = easeInOutQuad((p - 0.78) / 0.22);
      out.bodyRotX = lerp(-0.08, 0.26, t);
      out.bodyRotY = lerp(0.7, 0, t);
      out.bones.spineX = lerp(0.12, 0.34, t);
      out.bones.lArmX = lerp(-0.45, -1.52, t);
      out.bones.rArmX = lerp(-0.45, -1.52, t);
      out.bones.lForeX = lerp(-0.6, -0.15, t);
      out.bones.rForeX = lerp(-0.6, -0.15, t);
      out.weaponRotX = lerp(-1.0, 0.24, t);
      out.bones.lLegX = lerp(-0.35, -0.78, t);
      out.bones.lKneeX = lerp(0.55, 0.92, t);
      out.bones.rLegX = lerp(0.28, 0.6, t);
    }
  } else {
    // WITCH · 冥月噬魂阵: Levitating One-Hand Lift -> Twin-Arm Soul-Orb Barrage -> Mid-Air Scythe Reap!
    if (p < 0.24) {
      // One-hand telekinetic hoist upward!
      const t = easeOutCubic(p / 0.24);
      out.bodyRotX = -0.16;
      out.bones.lArmX = lerp(-0.4, -2.55, t);
      out.bones.lArmZ = -0.9;
      out.bones.rArmX = -0.6;
      out.bones.rArmZ = 1.45;
      out.weaponRotX = -1.55;
      out.bones.lLegX = 0.22;
      out.bones.rLegX = -0.15;
      out.bones.rKneeX = 0.55;
    } else if (p < 0.68) {
      // Regal floating conductor commanding converging soul orbs with BOTH arms!
      const wave = Math.sin(((p - 0.24) / 0.44) * Math.PI * 3);
      out.bodyRotX = -0.12;
      out.bodyRotY = wave * 0.28;
      out.bones.lArmX = -1.6 + wave * 0.55;
      out.bones.rArmX = -1.6 - wave * 0.55;
      out.bones.lArmZ = -1.1;
      out.bones.rArmZ = 1.1;
      out.bones.lForeX = -0.35;
      out.bones.rForeX = -0.35;
      out.weaponRotX = -1.25;
      out.bones.lLegX = 0.26;
      out.bones.rLegX = -0.1;
      out.bones.lKneeX = 0.48;
      out.bones.rKneeX = 0.68;
    } else {
      // Swoop beside floating victim -> giant diagonal reaping scythe slash!
      const t = easeOutCubic((p - 0.68) / 0.24);
      out.bodyRotY = lerp(1.15, -1.25, t);
      out.bodyRotX = 0.18;
      out.bones.spineY = lerp(0.75, -0.85, t);
      out.bones.rArmX = lerp(-2.45, -0.2, t);
      out.bones.rArmZ = lerp(0.45, 2.05, t);
      out.bones.lArmX = lerp(-1.8, -0.3, t);
      out.weaponRotX = lerp(-1.75, 0.55, t);
      out.weaponRotY = lerp(-1.1, 1.35, t);
      out.weaponRotZ = lerp(-0.85, 0.85, t);
    }
  }
  return out;
}
