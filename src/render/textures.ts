import * as THREE from 'three';

export interface ProceduralTextures {
  arenaDeckMap: THREE.CanvasTexture;
  arenaDeckRoughness: THREE.CanvasTexture;
  arenaDeckBump: THREE.CanvasTexture;
  mechaArmorMap: THREE.CanvasTexture;
  mechaArmorBump: THREE.CanvasTexture;
  runeCircleTex: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  wingFeatherTex: THREE.CanvasTexture;
  slashArcTex: THREE.CanvasTexture;
  slashFireTex: THREE.CanvasTexture;
  slashThunderTex: THREE.CanvasTexture;
  slashWaterTex: THREE.CanvasTexture;
  slashWitchTex: THREE.CanvasTexture;
  shockwaveRingTex: THREE.CanvasTexture;
  pillarTex: THREE.CanvasTexture;
  flamePlumeTex: THREE.CanvasTexture;
  magmaCrackTex: THREE.CanvasTexture;
  waterSplashTex: THREE.CanvasTexture;
  waterRippleTex: THREE.CanvasTexture;
  soulWispTex: THREE.CanvasTexture;
  dispose: () => void;
}

const TAU = Math.PI * 2;

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D rendering context for procedural texture.');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  wrapping: THREE.Wrapping,
  anisotropy = 8,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = wrapping;
  tex.wrapT = wrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function periodicMod(value: number, period: number): number {
  const m = value % period;
  return m < 0 ? m + period : m;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Seamless tileable 2D value noise over period [0, px) x [0, py). */
function periodicNoise2D(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smoothstep(x - x0);
  const fy = smoothstep(y - y0);

  const ix0 = periodicMod(x0, px);
  const ix1 = periodicMod(x0 + 1, px);
  const iy0 = periodicMod(y0, py);
  const iy1 = periodicMod(y0 + 1, py);

  const n00 = hash2D(ix0, iy0, seed);
  const n10 = hash2D(ix1, iy0, seed);
  const n01 = hash2D(ix0, iy1, seed);
  const n11 = hash2D(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicNoise2D(u, v, period, period, seed + i * 137);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function traceHexPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy - ry * 0.5);
  ctx.lineTo(cx + rx, cy + ry * 0.5);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy + ry * 0.5);
  ctx.lineTo(cx - rx, cy - ry * 0.5);
  ctx.closePath();
}

function generateArenaDeckTextures(): {
  arenaDeckMap: THREE.CanvasTexture;
  arenaDeckRoughness: THREE.CanvasTexture;
  arenaDeckBump: THREE.CanvasTexture;
} {
  const size = 1024;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);

  // 1. Seamless domain-warped obsidian marble base.
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const rData = rImg.data;
  const bData = bImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Fine horizontal brushed grain that wraps cleanly.
    const rowBrush = (periodicNoise2D(0.13, v, 8, 256, 711) - 0.5) * 6;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const f1 = periodicFbm(u, v, 4, 4, 101);
      const f2 = periodicFbm(u + f1 * 0.14, v - f1 * 0.11, 6, 4, 211);
      const micro = periodicNoise2D(u, v, 128, 128, 307);

      // Periodic diagonal marble veins (integer harmonics guarantee seamless tiling).
      const phaseA = TAU * (u * 2 + v * 1) + f1 * 6.8 + f2 * 3.1;
      const phaseB = TAU * (u * 1 - v * 3) + f2 * 5.9;
      const veinA = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(phaseA))), 11);
      const veinB = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(phaseB))), 15);
      const goldVein = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(phaseA + 0.22))), 28) * veinA;

      const stoneLift = (f1 * 0.65 + f2 * 0.35 - 0.5) * 18;
      const grain = (micro - 0.5) * 7 + rowBrush * 0.45;

      // Obsidian slate base (#0e121b to #1d2534) with pale mineral & rare warm gold veins.
      const r = clampByte(16 + stoneLift + grain + veinA * 46 + veinB * 28 + goldVein * 145);
      const g = clampByte(20 + stoneLift * 1.08 + grain + veinA * 54 + veinB * 34 + goldVein * 116);
      const b = clampByte(30 + stoneLift * 1.24 + grain + veinA * 72 + veinB * 48 + goldVein * 44);

      aData[idx] = r;
      aData[idx + 1] = g;
      aData[idx + 2] = b;
      aData[idx + 3] = 255;

      // Roughness: polished obsidian stone ~0.28-0.46, glossy marble veins ~0.16.
      const roughVal = clampByte(
        96 + (0.5 - f2) * 34 + (micro - 0.5) * 14 - veinA * 38 - veinB * 22 - goldVein * 40,
      );
      rData[idx] = roughVal;
      rData[idx + 1] = roughVal;
      rData[idx + 2] = roughVal;
      rData[idx + 3] = 255;

      // Bump: subtle stone ripple around mid-level 148.
      const bumpVal = clampByte(
        148 + (f1 - 0.5) * 20 + (micro - 0.5) * 10 - veinA * 10 - veinB * 6 + goldVein * 14,
      );
      bData[idx] = bumpVal;
      bData[idx + 1] = bumpVal;
      bData[idx + 2] = bumpVal;
      bData[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // 2. Tileable interlocking pointy-top hex grid.
  // nx=5, ny=6 => rx = 0.1*S, ry = S/9 => rx/ry = 0.90 (nearly exact regular hexes, seamless on square).
  const nx = 5;
  const ny = 6;
  const dx = size / nx;
  const rx = dx * 0.5;
  const ry = (2 * size) / (3 * ny);
  const dy = 1.5 * ry;

  const drawHexInstance = (
    cx: number,
    cy: number,
    cellCol: number,
    cellRow: number,
  ): void => {
    const colW = periodicMod(cellCol, nx);
    const rowW = periodicMod(cellRow, ny);
    const tone = hash2D(colW, rowW, 919);
    const variant = hash2D(colW, rowW, 431);

    // Subtle per-tile obsidian plate modulation.
    aCtx.save();
    traceHexPath(aCtx, cx, cy, rx * 0.955, ry * 0.955);
    const plateShade = (tone - 0.5) * 18;
    aCtx.fillStyle =
      plateShade >= 0
        ? `rgba(120, 145, 190, ${(plateShade / 255) * 0.95})`
        : `rgba(4, 6, 12, ${(-plateShade / 255) * 1.4})`;
    aCtx.fill();
    aCtx.restore();

    // Brushed metallic directional bevel sheen across each plate.
    aCtx.save();
    traceHexPath(aCtx, cx, cy, rx * 0.94, ry * 0.94);
    const sheen = aCtx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    sheen.addColorStop(0, 'rgba(155, 180, 220, 0.08)');
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.0)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    aCtx.fillStyle = sheen;
    aCtx.fill();
    aCtx.restore();

    // Slight roughness differentiation per plate.
    rCtx.save();
    traceHexPath(rCtx, cx, cy, rx * 0.955, ry * 0.955);
    const rShade = clampByte(90 + (tone - 0.5) * 32);
    rCtx.fillStyle = `rgba(${rShade}, ${rShade}, ${rShade}, 0.24)`;
    rCtx.fill();
    rCtx.restore();

    // Slight height variation per plate.
    bCtx.save();
    traceHexPath(bCtx, cx, cy, rx * 0.955, ry * 0.955);
    const bPlate = clampByte(150 + (tone - 0.5) * 20);
    bCtx.fillStyle = `rgba(${bPlate}, ${bPlate}, ${bPlate}, 0.55)`;
    bCtx.fill();
    bCtx.restore();

    // Raised brushed metallic chamfer bevel along outer hex edge.
    aCtx.save();
    traceHexPath(aCtx, cx, cy, rx * 0.945, ry * 0.945);
    aCtx.strokeStyle = 'rgba(128, 148, 178, 0.34)';
    aCtx.lineWidth = 3.2;
    aCtx.stroke();
    aCtx.restore();

    rCtx.save();
    traceHexPath(rCtx, cx, cy, rx * 0.945, ry * 0.945);
    rCtx.strokeStyle = 'rgba(72, 72, 72, 0.85)';
    rCtx.lineWidth = 4;
    rCtx.stroke();
    rCtx.restore();

    bCtx.save();
    traceHexPath(bCtx, cx, cy, rx * 0.945, ry * 0.945);
    bCtx.strokeStyle = 'rgba(218, 218, 218, 0.9)';
    bCtx.lineWidth = 4.2;
    bCtx.stroke();
    bCtx.restore();

    // Inner Gundam-style chamfered sub-panel frame.
    const innerScale = variant > 0.45 ? 0.72 : 0.64;
    aCtx.save();
    traceHexPath(aCtx, cx, cy, rx * innerScale, ry * innerScale);
    aCtx.strokeStyle = 'rgba(8, 11, 18, 0.82)';
    aCtx.lineWidth = 2.6;
    aCtx.stroke();
    aCtx.strokeStyle = 'rgba(140, 160, 195, 0.22)';
    aCtx.lineWidth = 1.0;
    traceHexPath(aCtx, cx, cy, rx * (innerScale + 0.025), ry * (innerScale + 0.025));
    aCtx.stroke();
    aCtx.restore();

    rCtx.save();
    traceHexPath(rCtx, cx, cy, rx * innerScale, ry * innerScale);
    rCtx.strokeStyle = 'rgba(220, 220, 220, 0.88)';
    rCtx.lineWidth = 3;
    rCtx.stroke();
    rCtx.restore();

    bCtx.save();
    traceHexPath(bCtx, cx, cy, rx * innerScale, ry * innerScale);
    bCtx.strokeStyle = 'rgba(34, 34, 34, 0.95)';
    bCtx.lineWidth = 3.2;
    bCtx.stroke();
    bCtx.restore();

    // Radial mecha expansion spokes connecting inner & outer hex frames.
    const spokeAngles = variant > 0.66 ? [0, 1, 2, 3, 4, 5] : variant > 0.33 ? [0, 2, 4] : [1, 3, 5];
    for (const s of spokeAngles) {
      const ang = -Math.PI / 2 + (s * Math.PI) / 3;
      const sx0 = cx + Math.cos(ang) * rx * innerScale;
      const sy0 = cy + Math.sin(ang) * ry * innerScale;
      const sx1 = cx + Math.cos(ang) * rx * 0.95;
      const sy1 = cy + Math.sin(ang) * ry * 0.95;

      aCtx.beginPath();
      aCtx.moveTo(sx0, sy0);
      aCtx.lineTo(sx1, sy1);
      aCtx.strokeStyle = 'rgba(9, 12, 18, 0.86)';
      aCtx.lineWidth = 2.4;
      aCtx.stroke();

      rCtx.beginPath();
      rCtx.moveTo(sx0, sy0);
      rCtx.lineTo(sx1, sy1);
      rCtx.strokeStyle = 'rgba(218, 218, 218, 0.85)';
      rCtx.lineWidth = 2.6;
      rCtx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(sx0, sy0);
      bCtx.lineTo(sx1, sy1);
      bCtx.strokeStyle = 'rgba(32, 32, 32, 0.95)';
      bCtx.lineWidth = 2.8;
      bCtx.stroke();
    }

    // Subtle Olympus gold circuit trim inlaid inside select hex plates.
    if (variant > 0.22) {
      const goldAlpha = variant > 0.7 ? 0.82 : 0.48;
      const goldScale = innerScale - 0.08;
      aCtx.save();
      aCtx.strokeStyle = `rgba(214, 174, 88, ${goldAlpha})`;
      aCtx.lineWidth = 1.6;
      aCtx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang0 = -Math.PI / 2 + (k * Math.PI) / 3;
        const ang1 = ang0 + Math.PI / 3;
        if ((k + Math.floor(tone * 6)) % 2 === 0 || variant > 0.75) {
          const x0 = cx + Math.cos(ang0) * rx * goldScale;
          const y0 = cy + Math.sin(ang0) * ry * goldScale;
          const x1 = cx + Math.cos(ang1) * rx * goldScale;
          const y1 = cy + Math.sin(ang1) * ry * goldScale;
          aCtx.moveTo(x0, y0);
          aCtx.lineTo(x1, y1);
        }
      }
      aCtx.stroke();

      // PCB-style bent gold trace heading toward a hex vertex.
      const branch = Math.floor(tone * 6);
      const bAng = -Math.PI / 2 + (branch * Math.PI) / 3;
      const bx0 = cx + Math.cos(bAng) * rx * (goldScale * 0.55);
      const by0 = cy + Math.sin(bAng) * ry * (goldScale * 0.55);
      const bx1 = cx + Math.cos(bAng) * rx * goldScale;
      const by1 = cy + Math.sin(bAng) * ry * goldScale;
      aCtx.beginPath();
      aCtx.moveTo(bx0, by0);
      aCtx.lineTo(bx1, by1);
      aCtx.strokeStyle = `rgba(235, 198, 108, ${goldAlpha})`;
      aCtx.lineWidth = 1.4;
      aCtx.stroke();

      // Tiny gold node pad.
      aCtx.fillStyle = `rgba(244, 212, 128, ${Math.min(1, goldAlpha + 0.14)})`;
      aCtx.beginPath();
      aCtx.arc(bx0, by0, 3.0, 0, TAU);
      aCtx.fill();
      aCtx.restore();

      // Gold circuit is shiny & crisply inlaid on roughness + bump maps.
      rCtx.save();
      rCtx.strokeStyle = 'rgba(42, 42, 42, 0.9)';
      rCtx.lineWidth = 2.4;
      traceHexPath(rCtx, cx, cy, rx * goldScale, ry * goldScale);
      rCtx.stroke();
      rCtx.fillStyle = 'rgba(35, 35, 35, 0.95)';
      rCtx.beginPath();
      rCtx.arc(bx0, by0, 3.5, 0, TAU);
      rCtx.fill();
      rCtx.restore();

      bCtx.save();
      bCtx.strokeStyle = 'rgba(202, 202, 202, 0.85)';
      bCtx.lineWidth = 2.0;
      traceHexPath(bCtx, cx, cy, rx * goldScale, ry * goldScale);
      bCtx.stroke();
      bCtx.fillStyle = 'rgba(226, 226, 226, 0.95)';
      bCtx.beginPath();
      bCtx.arc(bx0, by0, 3.5, 0, TAU);
      bCtx.fill();
      bCtx.restore();
    }

    // Center metallic emblem hub on select plates.
    if (variant > 0.62) {
      aCtx.save();
      aCtx.strokeStyle = 'rgba(196, 162, 86, 0.55)';
      aCtx.lineWidth = 1.5;
      aCtx.beginPath();
      aCtx.arc(cx, cy, rx * 0.24, 0, TAU);
      aCtx.stroke();
      aCtx.fillStyle = 'rgba(22, 28, 42, 0.72)';
      aCtx.beginPath();
      aCtx.arc(cx, cy, rx * 0.12, 0, TAU);
      aCtx.fill();
      aCtx.strokeStyle = 'rgba(145, 168, 205, 0.45)';
      aCtx.lineWidth = 1.2;
      aCtx.stroke();
      aCtx.restore();

      bCtx.save();
      bCtx.strokeStyle = 'rgba(208, 208, 208, 0.85)';
      bCtx.lineWidth = 2.2;
      bCtx.beginPath();
      bCtx.arc(cx, cy, rx * 0.24, 0, TAU);
      bCtx.stroke();
      bCtx.restore();
    }

    // Recessed micro corner bolts along the outer bevel.
    for (let k = 0; k < 6; k++) {
      const ang = -Math.PI / 2 + (k * Math.PI) / 3;
      const mx = cx + Math.cos(ang) * rx * 0.83;
      const my = cy + Math.sin(ang) * ry * 0.83;

      aCtx.fillStyle = 'rgba(8, 11, 18, 0.82)';
      aCtx.beginPath();
      aCtx.arc(mx, my, 2.3, 0, TAU);
      aCtx.fill();
      aCtx.fillStyle = 'rgba(162, 178, 205, 0.55)';
      aCtx.beginPath();
      aCtx.arc(mx - 0.5, my - 0.5, 1.0, 0, TAU);
      aCtx.fill();

      bCtx.fillStyle = 'rgba(72, 72, 72, 0.9)';
      bCtx.beginPath();
      bCtx.arc(mx, my, 2.5, 0, TAU);
      bCtx.fill();
    }

    // Deep dark outer recessed seam groove dividing the hex tiles.
    aCtx.save();
    traceHexPath(aCtx, cx, cy, rx, ry);
    aCtx.strokeStyle = '#05070b';
    aCtx.lineWidth = 4.2;
    aCtx.stroke();
    aCtx.restore();

    rCtx.save();
    traceHexPath(rCtx, cx, cy, rx, ry);
    rCtx.strokeStyle = 'rgb(236, 236, 236)';
    rCtx.lineWidth = 5.4;
    rCtx.stroke();
    rCtx.restore();

    bCtx.save();
    traceHexPath(bCtx, cx, cy, rx, ry);
    bCtx.strokeStyle = 'rgb(16, 16, 16)';
    bCtx.lineWidth = 5.2;
    bCtx.stroke();
    bCtx.restore();
  };

  for (let row = 0; row < ny; row++) {
    const stagger = row % 2 === 1 ? rx : 0;
    const baseCy = row * dy;
    for (let col = 0; col < nx; col++) {
      const baseCx = col * dx + stagger;
      // Wrap across all 9 toroidal copies so borders remain 100% seamless.
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = baseCx + ox * size;
          const cy = baseCy + oy * size;
          if (cx < -rx * 1.6 || cx > size + rx * 1.6 || cy < -ry * 1.6 || cy > size + ry * 1.6) {
            continue;
          }
          drawHexInstance(cx, cy, col, row);
        }
      }
    }
  }

  // 3. Large-scale seamless radial celestial trim ring inlaid centered on the tile (periodic).
  const drawRadialTrim = (cx: number, cy: number): void => {
    const radOuter = size * 0.44;
    const radInner = size * 0.39;

    aCtx.save();
    aCtx.strokeStyle = 'rgba(218, 178, 92, 0.34)';
    aCtx.lineWidth = 2.0;
    aCtx.setLineDash([28, 16, 8, 16]);
    aCtx.beginPath();
    aCtx.arc(cx, cy, radOuter, 0, TAU);
    aCtx.stroke();
    aCtx.setLineDash([]);

    aCtx.strokeStyle = 'rgba(130, 152, 188, 0.22)';
    aCtx.lineWidth = 1.4;
    aCtx.beginPath();
    aCtx.arc(cx, cy, radInner, 0, TAU);
    aCtx.stroke();

    // Fine compass ticks along the ring.
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * TAU;
      const major = i % 6 === 0;
      const r0 = major ? radInner - 10 : radInner - 4;
      const r1 = major ? radOuter + 6 : radOuter - 2;
      aCtx.beginPath();
      aCtx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      aCtx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      aCtx.strokeStyle = major ? 'rgba(232, 194, 106, 0.48)' : 'rgba(165, 182, 212, 0.2)';
      aCtx.lineWidth = major ? 2.2 : 1.1;
      aCtx.stroke();
    }
    aCtx.restore();

    rCtx.save();
    rCtx.strokeStyle = 'rgba(48, 48, 48, 0.72)';
    rCtx.lineWidth = 2.6;
    rCtx.setLineDash([28, 16, 8, 16]);
    rCtx.beginPath();
    rCtx.arc(cx, cy, radOuter, 0, TAU);
    rCtx.stroke();
    rCtx.restore();

    bCtx.save();
    bCtx.strokeStyle = 'rgba(205, 205, 205, 0.65)';
    bCtx.lineWidth = 2.4;
    bCtx.setLineDash([28, 16, 8, 16]);
    bCtx.beginPath();
    bCtx.arc(cx, cy, radOuter, 0, TAU);
    bCtx.stroke();
    bCtx.restore();
  };

  drawRadialTrim(size * 0.5, size * 0.5);

  return {
    arenaDeckMap: finalizeTexture(albedoCanvas, THREE.SRGBColorSpace, THREE.RepeatWrapping, 8),
    arenaDeckRoughness: finalizeTexture(roughCanvas, THREE.NoColorSpace, THREE.RepeatWrapping, 8),
    arenaDeckBump: finalizeTexture(bumpCanvas, THREE.NoColorSpace, THREE.RepeatWrapping, 8),
  };
}

function generateMechaArmorTextures(): {
  mechaArmorMap: THREE.CanvasTexture;
  mechaArmorBump: THREE.CanvasTexture;
} {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);

  // 1. Neutral light-gray base with subtle vertical brushed metal grain (seamless).
  // Kept strictly neutral (R === G === B) so material.color tints cleanly for Mortal, Prometheus, and Zeus.
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Vertical brushed streaks (high frequency in X, low frequency in Y).
      const streakA = periodicNoise2D(u, v, 256, 8, 503);
      const streakB = periodicNoise2D(u, v, 128, 16, 619);
      const micro = periodicNoise2D(u, v, 128, 128, 727);
      const cloud = periodicFbm(u, v, 4, 3, 829);

      const grain = (streakA - 0.5) * 14 + (streakB - 0.5) * 8 + (micro - 0.5) * 5;
      const tone = (cloud - 0.5) * 10;

      const aVal = clampByte(218 + tone + grain);
      aData[idx] = aVal;
      aData[idx + 1] = aVal;
      aData[idx + 2] = aVal;
      aData[idx + 3] = 255;

      const bVal = clampByte(152 + tone * 0.45 + grain * 1.15);
      bData[idx] = bVal;
      bData[idx + 1] = bVal;
      bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // 2. Classic Real-Grade / Master-Grade neutral tonal plate separation.
  const fillPlate = (
    points: ReadonlyArray<readonly [number, number]>,
    lum: number,
    bumpLum: number,
  ): void => {
    const drawPoly = (ctx: CanvasRenderingContext2D, ox: number, oy: number): void => {
      ctx.beginPath();
      ctx.moveTo(points[0][0] + ox, points[0][1] + oy);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0] + ox, points[i][1] + oy);
      }
      ctx.closePath();
    };

    for (let oy = -size; oy <= size; oy += size) {
      for (let ox = -size; ox <= size; ox += size) {
        aCtx.save();
        drawPoly(aCtx, ox, oy);
        const shade = clampByte(lum);
        aCtx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.52)`;
        aCtx.fill();
        aCtx.restore();

        bCtx.save();
        drawPoly(bCtx, ox, oy);
        const bShade = clampByte(bumpLum);
        bCtx.fillStyle = `rgba(${bShade}, ${bShade}, ${bShade}, 0.5)`;
        bCtx.fill();
        bCtx.restore();
      }
    }
  };

  // Secondary recessed contrast armor panels.
  fillPlate(
    [
      [0, 0],
      [212, 0],
      [246, 34],
      [246, 178],
      [214, 210],
      [0, 210],
    ],
    190,
    134,
  );
  fillPlate(
    [
      [290, 210],
      [512, 210],
      [512, 368],
      [482, 398],
      [290, 398],
    ],
    196,
    138,
  );
  fillPlate(
    [
      [112, 326],
      [246, 326],
      [246, 470],
      [144, 470],
      [112, 438],
    ],
    240,
    176,
  );
  fillPlate(
    [
      [304, 46],
      [476, 46],
      [476, 134],
      [444, 166],
      [304, 166],
    ],
    236,
    172,
  );

  // Subtle seamless vertical specular banding for crisp Gundam armor planes.
  const bandGrad = aCtx.createLinearGradient(0, 0, 0, size);
  bandGrad.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
  bandGrad.addColorStop(0.24, 'rgba(0, 0, 0, 0.04)');
  bandGrad.addColorStop(0.41, 'rgba(0, 0, 0, 0.06)');
  bandGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.08)');
  bandGrad.addColorStop(0.78, 'rgba(0, 0, 0, 0.04)');
  bandGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  aCtx.fillStyle = bandGrad;
  aCtx.fillRect(0, 0, size, size);

  // 3. Crisp recessed panel seams with upper-left bright chamfer lip (tiled seamlessly).
  const drawSeam = (pts: ReadonlyArray<readonly [number, number]>, width = 2.6): void => {
    const strokePath = (
      ctx: CanvasRenderingContext2D,
      ox: number,
      oy: number,
      shiftX: number,
      shiftY: number,
    ): void => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + ox + shiftX, pts[0][1] + oy + shiftY);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] + ox + shiftX, pts[i][1] + oy + shiftY);
      }
      ctx.stroke();
    };

    for (let oy = -size; oy <= size; oy += size) {
      for (let ox = -size; ox <= size; ox += size) {
        // Subtle raised specular highlight edge.
        aCtx.save();
        aCtx.lineCap = 'square';
        aCtx.lineJoin = 'miter';
        aCtx.strokeStyle = 'rgba(246, 246, 246, 0.72)';
        aCtx.lineWidth = width * 0.9;
        strokePath(aCtx, ox, oy, 1.3, 1.3);

        // Recessed dark seam groove.
        aCtx.strokeStyle = 'rgb(88, 88, 88)';
        aCtx.lineWidth = width;
        strokePath(aCtx, ox, oy, 0, 0);
        aCtx.restore();

        // Matching bump groove with crisp bright lip.
        bCtx.save();
        bCtx.lineCap = 'square';
        bCtx.lineJoin = 'miter';
        bCtx.strokeStyle = 'rgb(214, 214, 214)';
        bCtx.lineWidth = width * 0.95;
        strokePath(bCtx, ox, oy, 1.5, 1.5);

        bCtx.strokeStyle = 'rgb(24, 24, 24)';
        bCtx.lineWidth = width * 1.15;
        strokePath(bCtx, ox, oy, 0, 0);
        bCtx.restore();
      }
    }
  };

  // Primary horizontal / vertical interlocking armor cuts (wrapped cleanly at edges).
  drawSeam(
    [
      [0, 210],
      [214, 210],
      [246, 178],
      [246, 0],
    ],
    3.0,
  );
  drawSeam(
    [
      [246, 210],
      [512, 210],
    ],
    3.0,
  );
  drawSeam(
    [
      [246, 178],
      [246, 512],
    ],
    2.8,
  );
  drawSeam(
    [
      [0, 398],
      [112, 398],
      [144, 470],
      [246, 470],
    ],
    2.2,
  );
  drawSeam(
    [
      [246, 398],
      [482, 398],
      [512, 368],
    ],
    2.4,
  );
  drawSeam(
    [
      [246, 46],
      [476, 46],
      [476, 134],
      [444, 166],
      [304, 166],
      [304, 46],
    ],
    2.2,
  );
  drawSeam(
    [
      [112, 438],
      [112, 326],
      [246, 326],
    ],
    2.0,
  );
  drawSeam(
    [
      [212, 0],
      [246, 34],
    ],
    2.2,
  );
  drawSeam(
    [
      [444, 210],
      [444, 320],
      [512, 320],
    ],
    1.8,
  );
  drawSeam(
    [
      [0, 108],
      [126, 108],
      [158, 76],
      [158, 0],
    ],
    1.8,
  );

  // Subtle recessed mecha cooling louver slits inside top-right panel.
  for (let i = 0; i < 4; i++) {
    const lx = 334 + i * 24;
    const ly = 72;
    aCtx.fillStyle = 'rgb(96, 96, 96)';
    aCtx.fillRect(lx, ly, 12, 66);
    aCtx.fillStyle = 'rgb(240, 240, 240)';
    aCtx.fillRect(lx + 12, ly, 2, 66);

    bCtx.fillStyle = 'rgb(30, 30, 30)';
    bCtx.fillRect(lx, ly, 12, 66);
    bCtx.fillStyle = 'rgb(212, 212, 212)';
    bCtx.fillRect(lx + 12, ly, 2, 66);
  }

  // Tiny Gundam inspection stencil bars (neutral dark gray).
  aCtx.fillStyle = 'rgba(110, 110, 110, 0.45)';
  aCtx.fillRect(36, 232, 44, 5);
  aCtx.fillRect(36, 242, 26, 3);
  aCtx.fillRect(86, 232, 10, 5);
  aCtx.fillRect(268, 422, 32, 4);
  aCtx.fillRect(306, 422, 8, 4);

  // Micro-rivets & hex fasteners neatly placed near panel corners.
  const rivets: ReadonlyArray<readonly [number, number]> = [
    [18, 18],
    [142, 18],
    [18, 92],
    [18, 194],
    [206, 194],
    [232, 46],
    [232, 166],
    [262, 18],
    [262, 194],
    [492, 18],
    [492, 194],
    [320, 58],
    [460, 58],
    [320, 152],
    [438, 152],
    [18, 228],
    [230, 228],
    [18, 382],
    [126, 340],
    [232, 340],
    [232, 456],
    [152, 456],
    [262, 228],
    [430, 228],
    [262, 384],
    [474, 384],
    [494, 336],
    [262, 492],
    [492, 492],
    [18, 492],
  ];

  for (const [rx, ry] of rivets) {
    aCtx.fillStyle = 'rgb(104, 104, 104)';
    aCtx.beginPath();
    aCtx.arc(rx, ry, 3.0, 0, TAU);
    aCtx.fill();

    aCtx.fillStyle = 'rgb(242, 242, 242)';
    aCtx.beginPath();
    aCtx.arc(rx - 0.6, ry - 0.6, 1.35, 0, TAU);
    aCtx.fill();

    bCtx.fillStyle = 'rgb(52, 52, 52)';
    bCtx.beginPath();
    bCtx.arc(rx, ry, 3.4, 0, TAU);
    bCtx.fill();

    bCtx.fillStyle = 'rgb(218, 218, 218)';
    bCtx.beginPath();
    bCtx.arc(rx, ry, 1.8, 0, TAU);
    bCtx.fill();
  }

  // Subtle restrained hairline micro-scratches kept clear of tile borders.
  const rand = mulberry32(1984);
  for (let i = 0; i < 28; i++) {
    const sx = 24 + rand() * (size - 48);
    const sy = 24 + rand() * (size - 48);
    const len = 10 + rand() * 34;
    const ang = (rand() > 0.3 ? Math.PI * 0.5 : 0) + (rand() - 0.5) * 0.25;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;

    aCtx.strokeStyle =
      rand() > 0.5 ? 'rgba(255, 255, 255, 0.24)' : 'rgba(95, 95, 95, 0.16)';
    aCtx.lineWidth = 0.8 + rand() * 0.5;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(ex, ey);
    aCtx.stroke();

    bCtx.strokeStyle = 'rgba(115, 115, 115, 0.3)';
    bCtx.lineWidth = 0.8;
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.lineTo(ex, ey);
    bCtx.stroke();
  }

  return {
    mechaArmorMap: finalizeTexture(albedoCanvas, THREE.SRGBColorSpace, THREE.RepeatWrapping, 8),
    mechaArmorBump: finalizeTexture(bumpCanvas, THREE.NoColorSpace, THREE.RepeatWrapping, 8),
  };
}

function drawGreekKeySegment(
  ctx: CanvasRenderingContext2D,
  angleStart: number,
  angleEnd: number,
  rInner: number,
  rOuter: number,
  units: number,
): void {
  const span = angleEnd - angleStart;
  const step = span / units;
  const dr = rOuter - rInner;

  const pt = (a: number, r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];

  ctx.beginPath();
  for (let i = 0; i < units; i++) {
    const a0 = angleStart + i * step;
    const pts: ReadonlyArray<[number, number]> = [
      pt(a0, rInner),
      pt(a0 + step * 0.82, rInner),
      pt(a0 + step * 0.82, rOuter),
      pt(a0 + step * 0.2, rOuter),
      pt(a0 + step * 0.2, rInner + dr * 0.34),
      pt(a0 + step * 0.58, rInner + dr * 0.34),
      pt(a0 + step * 0.58, rInner + dr * 0.68),
      pt(a0 + step * 0.4, rInner + dr * 0.68),
    ];
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) {
      ctx.lineTo(pts[k][0], pts[k][1]);
    }
  }
  ctx.stroke();
}

function generateRuneCircleTexture(): THREE.CanvasTexture {
  const size = 512;
  const half = size * 0.5;
  const { canvas, ctx } = createCanvas(size, size);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(half, half);

  // Soft outer ambient aura so additive blending feels luminous without clipping.
  const outerBloom = ctx.createRadialGradient(0, 0, 8, 0, 0, 248);
  outerBloom.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
  outerBloom.addColorStop(0.11, 'rgba(235, 250, 255, 0.72)');
  outerBloom.addColorStop(0.24, 'rgba(215, 244, 255, 0.26)');
  outerBloom.addColorStop(0.55, 'rgba(205, 238, 255, 0.08)');
  outerBloom.addColorStop(0.84, 'rgba(210, 242, 255, 0.14)');
  outerBloom.addColorStop(0.95, 'rgba(220, 246, 255, 0.05)');
  outerBloom.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = outerBloom;
  ctx.beginPath();
  ctx.arc(0, 0, 248, 0, TAU);
  ctx.fill();

  // Helper that paints a bright crisp pass plus a soft cyan-white glow halo.
  const withGlow = (
    blur: number,
    glowColor: string,
    drawFn: () => void,
  ): void => {
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = blur;
    drawFn();
    ctx.restore();

    ctx.save();
    ctx.shadowBlur = 0;
    drawFn();
    ctx.restore();
  };

  // 1. Concentric precision astrolabe rings.
  const drawRings = (): void => {
    const specs: ReadonlyArray<readonly [number, number, string]> = [
      [242, 1.4, 'rgba(230, 248, 255, 0.8)'],
      [234, 2.8, 'rgba(255, 255, 255, 0.98)'],
      [226, 1.1, 'rgba(225, 246, 255, 0.65)'],
      [198, 2.2, 'rgba(255, 255, 255, 0.95)'],
      [190, 1.0, 'rgba(220, 245, 255, 0.58)'],
      [166, 2.2, 'rgba(255, 255, 255, 0.96)'],
      [158, 1.2, 'rgba(228, 248, 255, 0.72)'],
      [112, 1.8, 'rgba(255, 255, 255, 0.92)'],
      [82, 1.6, 'rgba(240, 252, 255, 0.88)'],
      [50, 2.0, 'rgba(255, 255, 255, 0.98)'],
    ];
    for (const [radius, lw, color] of specs) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.stroke();
    }
  };
  withGlow(8, 'rgba(205, 244, 255, 0.78)', drawRings);

  // 2. Angular mech-ticks around outer ring (72 fine, 24 medium, 12 bold cardinal markers).
  ctx.save();
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * TAU;
    const isMajor = i % 6 === 0;
    const isMed = i % 3 === 0;
    const r0 = isMajor ? 226 : isMed ? 230 : 235;
    const r1 = isMajor ? 246 : isMed ? 243 : 241;
    ctx.strokeStyle = isMajor ? 'rgba(255, 255, 255, 0.98)' : 'rgba(225, 246, 255, 0.72)';
    ctx.lineWidth = isMajor ? 2.4 : isMed ? 1.5 : 0.95;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Greek meander segments split into 4 crisp arcs between cardinal mecha diamonds.
  withGlow(5, 'rgba(210, 245, 255, 0.65)', () => {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    for (let q = 0; q < 4; q++) {
      const aStart = q * (Math.PI * 0.5) + 0.14;
      const aEnd = (q + 1) * (Math.PI * 0.5) - 0.14;
      drawGreekKeySegment(ctx, aStart, aEnd, 203, 221, 9);
    }

    // 4 cardinal mecha-diamond clasps separating meander quadrants.
    for (let q = 0; q < 4; q++) {
      const ang = q * (Math.PI * 0.5);
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.beginPath();
      ctx.moveTo(226, 0);
      ctx.lineTo(212, -10);
      ctx.lineTo(198, 0);
      ctx.lineTo(212, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(200, 240, 255, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(246, 0);
      ctx.lineTo(226, 0);
      ctx.stroke();
      ctx.restore();
    }
  });

  // 4. Celestial astrolabe eccentric arcs and 12 node rings + Greek-inspired angular glyphs.
  withGlow(5, 'rgba(205, 244, 255, 0.72)', () => {
    ctx.strokeStyle = 'rgba(232, 248, 255, 0.78)';
    ctx.lineWidth = 1.1;
    // Offset astrolabe orbital arcs.
    for (let k = 0; k < 3; k++) {
      const ang = (k * TAU) / 3 - Math.PI * 0.5;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * 28, Math.sin(ang) * 28, 128, 0, TAU);
      ctx.stroke();
    }

    // 12 radial chevron-ticks & astrolabe glyph markers between r=166 and r=190.
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU - Math.PI * 0.5;
      ctx.save();
      ctx.rotate(ang);

      // Node ring seated at r = 178.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(178, 0, 5.5, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.beginPath();
      ctx.arc(178, 0, 2.0, 0, TAU);
      ctx.fill();

      // Flanking angular mech chevrons pointing inward.
      ctx.beginPath();
      ctx.moveTo(166, -7);
      ctx.lineTo(154, 0);
      ctx.lineTo(166, 7);
      ctx.stroke();

      // Stylized Greek-geometric glyph halfway between nodes.
      ctx.rotate(Math.PI / 12);
      ctx.strokeStyle = 'rgba(238, 250, 255, 0.88)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const glyphMode = i % 4;
      if (glyphMode === 0) {
        // Delta-inspired sigil.
        ctx.moveTo(172, -5.5);
        ctx.lineTo(184, 0);
        ctx.lineTo(172, 5.5);
        ctx.closePath();
      } else if (glyphMode === 1) {
        // Phi/astrolabe bar.
        ctx.arc(178, 0, 4.5, 0, TAU);
        ctx.moveTo(171, 0);
        ctx.lineTo(185, 0);
      } else if (glyphMode === 2) {
        // Omega-inspired bracket.
        ctx.arc(178, 0, 4.8, -Math.PI * 0.72, Math.PI * 0.72);
        ctx.moveTo(174, -6);
        ctx.lineTo(174, -2);
        ctx.moveTo(174, 2);
        ctx.lineTo(174, 6);
      } else {
        // Trident / Psi-inspired mark.
        ctx.moveTo(171, 0);
        ctx.lineTo(185, 0);
        ctx.moveTo(181, -5.5);
        ctx.lineTo(176, -5.5);
        ctx.lineTo(176, 5.5);
        ctx.lineTo(181, 5.5);
      }
      ctx.stroke();
      ctx.restore();
    }
  });

  // 5. Crisp 12-point star geometry (4 interlocking equilateral triangles).
  const starR = 158;
  withGlow(7, 'rgba(205, 246, 255, 0.82)', () => {
    for (let t = 0; t < 4; t++) {
      const baseAngle = -Math.PI * 0.5 + (t * Math.PI) / 6;
      ctx.strokeStyle = t % 2 === 0 ? 'rgba(255, 255, 255, 0.96)' : 'rgba(222, 246, 255, 0.78)';
      ctx.lineWidth = t % 2 === 0 ? 2.1 : 1.35;
      ctx.beginPath();
      for (let v = 0; v < 3; v++) {
        const ang = baseAngle + (v * TAU) / 3;
        const px = Math.cos(ang) * starR;
        const py = Math.sin(ang) * starR;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Fine 12-point starburst spokes cutting through star intersections.
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU - Math.PI * 0.5;
      const innerR = i % 2 === 0 ? 50 : 82;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.76)' : 'rgba(220, 245, 255, 0.45)';
      ctx.lineWidth = i % 2 === 0 ? 1.4 : 0.9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * innerR, Math.sin(ang) * innerR);
      ctx.lineTo(Math.cos(ang) * starR, Math.sin(ang) * starR);
      ctx.stroke();
    }

    // Inner rotating reticle broken arcs.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 3.2;
    for (let a = 0; a < 6; a++) {
      const start = (a * TAU) / 6 + 0.14;
      ctx.beginPath();
      ctx.arc(0, 0, 96, start, start + 0.62);
      ctx.stroke();
    }
  });

  // 6. Central radiant white-cyan core starburst & hexagonal seal.
  const coreGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, 56);
  coreGlow.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  coreGlow.addColorStop(0.32, 'rgba(240, 252, 255, 0.85)');
  coreGlow.addColorStop(0.68, 'rgba(215, 245, 255, 0.25)');
  coreGlow.addColorStop(1.0, 'rgba(215, 245, 255, 0.0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, TAU);
  ctx.fill();

  withGlow(6, 'rgba(215, 248, 255, 0.9)', () => {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i * TAU) / 6 - Math.PI * 0.5;
      const px = Math.cos(ang) * 44;
      const py = Math.sin(ang) * 44;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // 4-point sharp compass flare at exact center.
    ctx.fillStyle = 'rgba(255, 255, 255, 1.0)';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * TAU) / 8 - Math.PI * 0.5;
      const rad = i % 2 === 0 ? 34 : 9;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  });

  ctx.restore();

  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 8);
}

function generateGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size * 0.5;
  const { canvas, ctx } = createCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(4242);

  for (let y = 0; y < size; y++) {
    const dy = (y + 0.5 - half) / half;
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;

      if (r >= 0.99) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      // Smooth dual-lobe Gaussian core + velvety halo + exact zero boundary taper.
      const core = Math.exp(-r * r * 18.0);
      const halo = Math.exp(-r * r * 4.8) * 0.52;
      const edgeTaper = Math.pow(Math.max(0, 1 - r), 1.65);
      const dither = (rand() - 0.5) * 0.004;
      const alpha = Math.max(0, Math.min(1, (core + halo) * edgeTaper + dither));

      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

function generateWingFeatherTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 512;
  const cx = width * 0.5;
  const { canvas, ctx } = createCanvas(width, height);

  ctx.clearRect(0, 0, width, height);

  // 1. Soft feathered vertical energy plume body (blazing root -> tapered blade tip).
  const baseBody = ctx.createLinearGradient(0, height * 0.97, 0, height * 0.03);
  baseBody.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  baseBody.addColorStop(0.08, 'rgba(240, 250, 255, 0.45)');
  baseBody.addColorStop(0.24, 'rgba(255, 255, 255, 0.58)');
  baseBody.addColorStop(0.62, 'rgba(225, 245, 255, 0.32)');
  baseBody.addColorStop(0.92, 'rgba(210, 240, 255, 0.08)');
  baseBody.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.save();
  ctx.fillStyle = baseBody;
  ctx.beginPath();
  ctx.moveTo(cx, height * 0.97);
  ctx.bezierCurveTo(width * 0.14, height * 0.84, width * 0.06, height * 0.48, cx, height * 0.03);
  ctx.bezierCurveTo(width * 0.94, height * 0.48, width * 0.86, height * 0.84, cx, height * 0.97);
  ctx.closePath();
  ctx.filter = 'blur(10px)';
  ctx.fill();
  ctx.restore();

  // 2. Swept Gundam beam energy feather striations fanning symmetrically from the spine.
  const rand = mulberry32(2077);
  const layers = 26;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1); // 0 = near base, 1 = near tip
    const rootY = height * (0.9 - t * 0.77);
    const envelope = Math.sin(Math.pow(t, 0.78) * Math.PI);
    const reachX = (18 + envelope * 94) * (0.86 + rand() * 0.24);
    const liftY = (32 + envelope * 68) * (0.9 + rand() * 0.2);

    for (const side of [-1, 1] as const) {
      const tipX = cx + side * reachX;
      const tipY = Math.max(height * 0.025, rootY - liftY);
      const ctrl1X = cx + side * reachX * 0.36;
      const ctrl1Y = rootY - liftY * 0.16;
      const ctrl2X = cx + side * reachX * 0.78;
      const ctrl2Y = rootY - liftY * 0.62;

      const barbGrad = ctx.createLinearGradient(cx, rootY, tipX, tipY);
      barbGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.94)');
      barbGrad.addColorStop(0.32, 'rgba(242, 251, 255, 0.64)');
      barbGrad.addColorStop(0.72, 'rgba(218, 244, 255, 0.24)');
      barbGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

      ctx.save();
      ctx.strokeStyle = barbGrad;
      ctx.lineWidth = (2.8 + envelope * 4.4) * (0.82 + rand() * 0.36);
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(215, 244, 255, 0.75)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.moveTo(cx, rootY);
      ctx.bezierCurveTo(ctrl1X, ctrl1Y, ctrl2X, ctrl2Y, tipX, tipY);
      ctx.stroke();

      // Secondary crisp thin highlight filament inside major barbs.
      if (i % 2 === 0) {
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.15;
        ctx.strokeStyle = barbGrad;
        ctx.beginPath();
        ctx.moveTo(cx, rootY);
        ctx.bezierCurveTo(ctrl1X, ctrl1Y - 2, ctrl2X, ctrl2Y - 1, tipX, tipY);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 3. Diagonal micro-energy wisps between primary feathers for silky beam motion.
  for (let i = 0; i < 42; i++) {
    const t = rand();
    const y0 = height * (0.88 - t * 0.76);
    const side = rand() > 0.5 ? 1 : -1;
    const envelope = Math.sin(Math.pow(t, 0.8) * Math.PI);
    const len = 18 + envelope * 68 * rand();
    const x0 = cx + side * (4 + rand() * 24 * envelope);
    const x1 = x0 + side * len;
    const y1 = Math.max(height * 0.02, y0 - len * (0.68 + rand() * 0.38));

    const wispGrad = ctx.createLinearGradient(x0, y0, x1, y1);
    wispGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.48)');
    wispGrad.addColorStop(0.55, 'rgba(225, 246, 255, 0.2)');
    wispGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

    ctx.save();
    ctx.strokeStyle = wispGrad;
    ctx.lineWidth = 0.9 + rand() * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Blazing central energy spine / blade shaft.
  const spineGlow = ctx.createLinearGradient(0, height * 0.96, 0, height * 0.03);
  spineGlow.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  spineGlow.addColorStop(0.09, 'rgba(255, 255, 255, 1.0)');
  spineGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.98)');
  spineGlow.addColorStop(0.84, 'rgba(240, 252, 255, 0.78)');
  spineGlow.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  // Wide incandescent bloom along spine.
  ctx.save();
  ctx.fillStyle = spineGlow;
  ctx.filter = 'blur(8px)';
  ctx.beginPath();
  ctx.moveTo(cx, height * 0.96);
  ctx.quadraticCurveTo(cx - 26, height * 0.72, cx, height * 0.03);
  ctx.quadraticCurveTo(cx + 26, height * 0.72, cx, height * 0.96);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sharp lance core.
  ctx.save();
  ctx.fillStyle = spineGlow;
  ctx.beginPath();
  ctx.moveTo(cx, height * 0.95);
  ctx.quadraticCurveTo(cx - 10, height * 0.72, cx, height * 0.04);
  ctx.quadraticCurveTo(cx + 10, height * 0.72, cx, height * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 5. Hard-safety feathered radial mask to guarantee zero visible quad edge clipping.
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  for (let y = 0; y < height; y++) {
    const ny = y / (height - 1);
    const topFade = Math.min(1, ny / 0.08);
    const bottomFade = Math.min(1, (1 - ny) / 0.06);
    const vFade = smoothstep(topFade) * smoothstep(bottomFade);
    for (let x = 0; x < width; x++) {
      const nx = Math.abs((x / (width - 1)) * 2 - 1);
      const hFade = smoothstep(Math.min(1, (1 - nx) / 0.14));
      const idx = (y * width + x) * 4;
      data[idx + 3] = clampByte(data[idx + 3] * vFade * hFade);
    }
  }
  ctx.putImageData(img, 0, 0);

  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 8);
}

/**
 * Razor-sharp curved anime crescent sword slash (512x512).
 * White-hot crisp outer blade edge, tapered tip/tail, streaked elemental wake inside.
 */
function generateSlashArcTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = createCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const startAng = -Math.PI * 0.72;
  const endAng = Math.PI * 0.42;
  const span = endAng - startAng;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / (size * 0.5);
      const dy = (y - cy) / (size * 0.5);
      const r = Math.hypot(dx, dy);
      if (r < 0.36 || r > 0.96) continue;

      let ang = Math.atan2(dy, dx);
      if (ang < -Math.PI * 0.95) ang += TAU;
      if (ang < startAng || ang > endAng) continue;

      const u = (ang - startAng) / span; // 0 = feathered tail, 1 = sharp leading tip
      // Asymmetric blade width: broad near tip (u~0.75), tapering sharply to 0 at both ends!
      const widthMask = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.85);
      const outerR = 0.86 + Math.sin(u * Math.PI) * 0.04;
      const thickness = 0.055 + 0.32 * widthMask;
      const innerR = outerR - thickness;
      if (r > outerR || r < innerR) continue;

      const v = (r - innerR) / Math.max(0.001, thickness); // 0 = inner wake, 1 = razor outer edge
      // Crisp bright outer leading edge + finely streaked inner energy wake
      const streak =
        0.55 +
        0.45 * Math.sin(v * 28 + u * 8) * 0.5 +
        0.25 * Math.sin(u * 42 - v * 16);
      const edgeCore = Math.pow(v, 3.2);
      const body = Math.pow(v, 1.35) * (0.45 + 0.55 * streak);
      const tailFade = smoothstep(Math.min(1, u / 0.25));
      const tipFade = smoothstep(Math.min(1, (1 - u) / 0.08));
      const alpha = Math.min(1, (edgeCore * 1.15 + body * 0.72) * tailFade * tipFade * (0.28 + 0.72 * widthMask));
      const lum = clampByte(190 + edgeCore * 65);
      const idx = (y * size + x) * 4;
      d[idx] = lum;
      d[idx + 1] = lum;
      d[idx + 2] = 255;
      d[idx + 3] = clampByte(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 8);
}

/**
 * Crisp concentric shockwave ring with razor leading edge & radiating energy streaks (512x512).
 */
function generateShockwaveRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = createCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / (size * 0.5);
      const dy = (y - cy) / (size * 0.5);
      const r = Math.hypot(dx, dy);
      if (r < 0.42 || r > 0.99) continue;

      const ang = Math.atan2(dy, dx);
      const rays = 0.65 + 0.35 * Math.pow(0.5 + 0.5 * Math.sin(ang * 24 + r * 6), 2);
      const raysFine = 0.72 + 0.28 * Math.sin(ang * 48 - r * 14);
      const outerFade = smoothstep(Math.min(1, (0.98 - r) / 0.05));
      const rim = Math.exp(-Math.pow((r - 0.89) / 0.042, 2)) * 1.15;
      const wake = r < 0.89 ? Math.pow((r - 0.42) / 0.47, 2.2) * 0.58 * rays * raysFine : 0;
      const innerRing = Math.exp(-Math.pow((r - 0.66) / 0.02, 2)) * 0.42 * raysFine;

      const alpha = Math.min(1, (rim + wake + innerRing) * outerFade);
      const idx = (y * size + x) * 4;
      d[idx] = clampByte(210 + rim * 45);
      d[idx + 1] = clampByte(225 + rim * 30);
      d[idx + 2] = 255;
      d[idx + 3] = clampByte(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 8);
}

/**
 * Vertically streaming plasma beam column texture (256x512, RepeatWrapping).
 */
function generatePillarTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = createCanvas(w, h);
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.fillRect(0, 0, w, h);

  // Soft vertical base energy sheen
  const bg = ctx.createLinearGradient(0, h, 0, 0);
  bg.addColorStop(0, 'rgba(255,255,255,0.55)');
  bg.addColorStop(0.45, 'rgba(220,238,255,0.38)');
  bg.addColorStop(1, 'rgba(180,220,255,0.12)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Vertical lightning/plasma streaks
  for (let i = 0; i < 34; i++) {
    const sx = (i / 34) * w + (hash2D(i, 7, 101) - 0.5) * 12;
    const sw = 2 + hash2D(i, 19, 203) * 9;
    const op = 0.25 + hash2D(i, 31, 307) * 0.65;
    const grad = ctx.createLinearGradient(sx, 0, sx, h);
    grad.addColorStop(0, `rgba(255,255,255,${op * 0.2})`);
    grad.addColorStop(0.35, `rgba(255,255,255,${op})`);
    grad.addColorStop(0.65, `rgba(255,255,255,${op * 0.7})`);
    grad.addColorStop(1, `rgba(255,255,255,${op * 0.15})`);
    ctx.fillStyle = grad;
    ctx.fillRect(sx, 0, sw, h);
  }

  // Rising diagonal energy bands
  for (let b = 0; b < 6; b++) {
    const by = (b / 6) * h;
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 5 + (b % 2) * 3;
    ctx.beginPath();
    ctx.moveTo(0, by);
    ctx.lineTo(w, by + 48);
    ctx.stroke();
  }

  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.RepeatWrapping, 8);
}

/**
 * Elemental variant slash textures so Fire / Thunder / Water / Witch each have unmistakable blade light!
 */
function generateElementalSlashTexture(variant: 'fire' | 'thunder' | 'water' | 'witch'): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = createCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const startAng = variant === 'witch' ? -Math.PI * 0.82 : variant === 'water' ? -Math.PI * 0.78 : -Math.PI * 0.72;
  const endAng = variant === 'thunder' ? Math.PI * 0.36 : variant === 'witch' ? Math.PI * 0.48 : Math.PI * 0.44;
  const span = endAng - startAng;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / (size * 0.5);
      const dy = (y - cy) / (size * 0.5);
      const r = Math.hypot(dx, dy);
      if (r < 0.28 || r > 0.98) continue;

      let ang = Math.atan2(dy, dx);
      if (ang < -Math.PI * 0.95) ang += TAU;
      if (ang < startAng || ang > endAng) continue;

      const u = (ang - startAng) / span;
      const widthMask = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.82);

      let outerR = 0.86 + Math.sin(u * Math.PI) * 0.04;
      let thickness = 0.05 + 0.34 * widthMask;
      let streak = 1;

      if (variant === 'fire') {
        // Broad jagged flame-tongue greatsword sweep!
        const jag = Math.sin(u * 44) * 0.032 + Math.sin(u * 93) * 0.016;
        outerR = 0.88 + jag * widthMask;
        thickness = 0.08 + 0.42 * widthMask + Math.sin(u * 30) * 0.03 * widthMask;
      } else if (variant === 'thunder') {
        // Razor-thin zigzag electric crackle arc!
        const zig = (Math.abs(((u * 18) % 2) - 1) - 0.5) * 0.09;
        outerR = 0.86 + zig * widthMask;
        thickness = 0.04 + 0.22 * widthMask;
      } else if (variant === 'water') {
        // Sleek layered silk tidal ribbon!
        outerR = 0.87 + Math.sin(u * Math.PI * 2) * 0.025;
        thickness = 0.06 + 0.38 * widthMask;
      } else {
        // Narrow crescent astral scythe blade with sharp trailing rune horns!
        outerR = 0.9 - Math.sin(u * Math.PI * 1.5) * 0.035;
        thickness = 0.035 + 0.26 * Math.pow(widthMask, 1.25);
      }

      const innerR = outerR - thickness;
      if (r > outerR || r < innerR) continue;
      const v = (r - innerR) / Math.max(0.001, thickness);

      if (variant === 'fire') {
        streak = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(u * 36 + v * 14));
      } else if (variant === 'thunder') {
        const bolt = Math.abs(Math.sin(u * 68 - v * 20));
        streak = 0.3 + 0.7 * Math.pow(bolt, 3.0);
      } else if (variant === 'water') {
        const ripple = 0.5 + 0.5 * Math.sin(v * 34 - u * 10);
        streak = 0.48 + 0.52 * ripple;
      } else {
        const sigil = 0.5 + 0.5 * Math.sin(u * 54 + v * 24);
        streak = 0.38 + 0.62 * Math.pow(sigil, 1.8);
      }

      const edgeCore = Math.pow(v, variant === 'thunder' ? 4.2 : 3.0);
      const body = Math.pow(v, variant === 'witch' ? 1.8 : 1.3) * streak;
      const tailFade = smoothstep(Math.min(1, u / 0.22));
      const tipFade = smoothstep(Math.min(1, (1 - u) / 0.07));
      const alpha = Math.min(1, (edgeCore * 1.2 + body * 0.78) * tailFade * tipFade * (0.24 + 0.76 * widthMask));
      const lum = clampByte(200 + edgeCore * 55);
      const idx = (y * size + x) * 4;
      d[idx] = lum;
      d[idx + 1] = lum;
      d[idx + 2] = 255;
      d[idx + 3] = clampByte(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 8);
}

function generateFlamePlumeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  const rand = mulberry32(4109);
  ctx.clearRect(0, 0, 256, 256);
  // Outer smoky ember haze
  const haze = ctx.createRadialGradient(128, 178, 12, 128, 140, 118);
  haze.addColorStop(0, 'rgba(255, 110, 20, 0.72)');
  haze.addColorStop(0.45, 'rgba(220, 48, 12, 0.48)');
  haze.addColorStop(0.8, 'rgba(90, 18, 6, 0.14)');
  haze.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, 256, 256);

  // Layered curling flame tongues
  const drawTongue = (cx: number, baseW: number, tipX: number, tipY: number, col0: string, col1: string) => {
    const g = ctx.createLinearGradient(cx, 232, tipX, tipY);
    g.addColorStop(0, col0);
    g.addColorStop(0.65, col1);
    g.addColorStop(1, 'rgba(255, 220, 100, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - baseW, 232);
    ctx.bezierCurveTo(cx - baseW * 1.1, 155, tipX - baseW * 0.45, tipY + 60, tipX, tipY);
    ctx.bezierCurveTo(tipX + baseW * 0.48, tipY + 55, cx + baseW * 1.05, 155, cx + baseW, 232);
    ctx.closePath();
    ctx.fill();
  };
  drawTongue(128, 68, 112, 20, 'rgba(255, 90, 10, 0.92)', 'rgba(220, 38, 12, 0.65)');
  drawTongue(102, 42, 74, 52, 'rgba(255, 130, 20, 0.86)', 'rgba(240, 52, 10, 0.5)');
  drawTongue(158, 44, 186, 48, 'rgba(255, 125, 20, 0.85)', 'rgba(235, 45, 10, 0.48)');
  drawTongue(128, 46, 136, 44, 'rgba(255, 225, 105, 0.96)', 'rgba(255, 150, 35, 0.72)');
  drawTongue(128, 24, 124, 96, 'rgba(255, 255, 235, 0.98)', 'rgba(255, 228, 135, 0.65)');
  // Glowing ember flecks swirling upward
  for (let i = 0; i < 22; i++) {
    const ex = 62 + rand() * 132;
    const ey = 18 + rand() * 185;
    const er = 1.5 + rand() * 3.8;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 230, 130, 0.95)' : 'rgba(255, 120, 30, 0.85)';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, TAU);
    ctx.fill();
  }
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

function generateMagmaCrackTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  const rand = mulberry32(9917);
  ctx.clearRect(0, 0, 512, 512);
  // Central molten glow pool
  const core = ctx.createRadialGradient(256, 256, 10, 256, 256, 210);
  core.addColorStop(0, 'rgba(255, 235, 120, 0.95)');
  core.addColorStop(0.22, 'rgba(255, 110, 15, 0.78)');
  core.addColorStop(0.55, 'rgba(130, 28, 6, 0.36)');
  core.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 512, 512);

  // Branching jagged magma rivers radiating outward
  const drawCrack = (x0: number, y0: number, ang: number, len: number, width: number, depth: number) => {
    let x = x0;
    let y = y0;
    const segs = 6 + depth * 2;
    const pts: [number, number][] = [[x, y]];
    let a = ang;
    for (let i = 0; i < segs; i++) {
      a += (rand() - 0.5) * 0.75;
      x += Math.cos(a) * (len / segs);
      y += Math.sin(a) * (len / segs);
      pts.push([x, y]);
    }
    const strokePts = (col: string, lw: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    };
    strokePts('rgba(55, 10, 4, 0.9)', width * 2.1);
    strokePts('rgba(255, 85, 8, 0.95)', width * 1.15);
    strokePts('rgba(255, 240, 145, 0.98)', width * 0.45);
    if (depth > 0) {
      const mid = pts[Math.floor(pts.length * 0.55)];
      drawCrack(mid[0], mid[1], a + (rand() > 0.5 ? 0.8 : -0.8), len * 0.56, width * 0.62, depth - 1);
    }
  };
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + (rand() - 0.5) * 0.35;
    drawCrack(256, 256, a, 165 + rand() * 75, 10 + rand() * 6, 1);
  }
  // Soft radial alpha fade near canvas edges
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(256, 256, 140, 256, 256, 252);
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 512, 512);
  ctx.globalCompositeOperation = 'source-over';
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

function generateWaterSplashTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  const rand = mulberry32(2041);
  ctx.clearRect(0, 0, 256, 256);
  // Translucent surging aqua spray body
  const body = ctx.createRadialGradient(128, 175, 14, 128, 140, 118);
  body.addColorStop(0, 'rgba(210, 252, 255, 0.9)');
  body.addColorStop(0.45, 'rgba(20, 185, 225, 0.62)');
  body.addColorStop(0.82, 'rgba(6, 108, 165, 0.22)');
  body.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, 256, 256);

  // Curved cresting water tendrils
  for (let i = 0; i < 8; i++) {
    const startX = 68 + i * 18;
    const ctrlX = startX + (i - 3.5) * 16;
    const tipX = startX + (i - 3.5) * 26 + (rand() - 0.5) * 18;
    const tipY = 26 + Math.abs(i - 3.5) * 18 + rand() * 24;
    const g = ctx.createLinearGradient(startX, 215, tipX, tipY);
    g.addColorStop(0, 'rgba(8, 165, 215, 0.85)');
    g.addColorStop(0.65, 'rgba(135, 238, 255, 0.92)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 10 + rand() * 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, 220);
    ctx.quadraticCurveTo(ctrlX, 115, tipX, tipY);
    ctx.stroke();
  }
  // White frothy seafoam crest droplets flying outward
  for (let i = 0; i < 36; i++) {
    const r = 24 + rand() * 98;
    const a = Math.PI + (rand() - 0.5) * Math.PI * 1.15;
    const x = 128 + Math.cos(a) * r;
    const y = 172 + Math.sin(a) * r;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(240, 254, 255, 0.92)' : 'rgba(120, 232, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(x, y, 2.2 + rand() * 5.8, 0, TAU);
    ctx.fill();
  }
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

function generateWaterRippleTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  const drawRing = (r: number, lw: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, TAU);
    ctx.stroke();
  };
  const swirl = ctx.createRadialGradient(256, 256, 25, 256, 256, 240);
  swirl.addColorStop(0, 'rgba(180, 248, 255, 0.38)');
  swirl.addColorStop(0.5, 'rgba(14, 175, 220, 0.22)');
  swirl.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = swirl;
  ctx.fillRect(0, 0, 512, 512);

  drawRing(90, 12, 'rgba(220, 252, 255, 0.72)');
  drawRing(142, 16, 'rgba(56, 224, 248, 0.76)');
  drawRing(196, 12, 'rgba(235, 255, 255, 0.62)');
  drawRing(232, 6, 'rgba(125, 235, 255, 0.42)');
  // Delicate spiraling foam arcs
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU;
    ctx.strokeStyle = 'rgba(245, 255, 255, 0.72)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(256, 256, 118 + (i % 2) * 48, a0, a0 + 0.85);
    ctx.stroke();
  }
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

function generateSoulWispTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  const rand = mulberry32(7753);
  ctx.clearRect(0, 0, 256, 256);
  // Outer spectral aura
  const aura = ctx.createRadialGradient(128, 108, 12, 128, 128, 118);
  aura.addColorStop(0, 'rgba(245, 210, 255, 0.92)');
  aura.addColorStop(0.35, 'rgba(168, 85, 247, 0.68)');
  aura.addColorStop(0.7, 'rgba(88, 28, 135, 0.25)');
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, 256, 256);

  // Ghostly curling trailing tail (ectoplasm!)
  const tailGrad = ctx.createLinearGradient(128, 92, 145, 242);
  tailGrad.addColorStop(0, 'rgba(250, 232, 255, 0.96)');
  tailGrad.addColorStop(0.45, 'rgba(192, 132, 252, 0.78)');
  tailGrad.addColorStop(1, 'rgba(126, 34, 206, 0)');
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(86, 104);
  ctx.bezierCurveTo(72, 152, 106, 194, 96, 238);
  ctx.quadraticCurveTo(128, 202, 150, 244);
  ctx.bezierCurveTo(164, 194, 186, 152, 170, 104);
  ctx.closePath();
  ctx.fill();

  // Hooded / horned spirit head silhouette
  const headGrad = ctx.createRadialGradient(128, 94, 8, 128, 98, 52);
  headGrad.addColorStop(0, 'rgba(255, 250, 255, 1)');
  headGrad.addColorStop(0.55, 'rgba(216, 180, 254, 0.9)');
  headGrad.addColorStop(1, 'rgba(147, 51, 234, 0.35)');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.moveTo(88, 106);
  ctx.bezierCurveTo(78, 54, 104, 34, 128, 30);
  ctx.bezierCurveTo(152, 34, 178, 54, 168, 106);
  ctx.closePath();
  ctx.fill();

  // Twin haunting dark hollow eyes with glowing white pupils
  ctx.fillStyle = 'rgba(30, 10, 56, 0.92)';
  ctx.beginPath();
  ctx.ellipse(112, 96, 8, 11, -0.22, 0, TAU);
  ctx.ellipse(144, 96, 8, 11, 0.22, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.arc(112, 97, 3.2, 0, TAU);
  ctx.arc(144, 97, 3.2, 0, TAU);
  ctx.fill();

  // Tiny drifting spirit dust specks
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = 'rgba(245, 208, 254, 0.85)';
    ctx.beginPath();
    ctx.arc(64 + rand() * 128, 52 + rand() * 165, 1.5 + rand() * 3.2, 0, TAU);
    ctx.fill();
  }
  return finalizeTexture(canvas, THREE.SRGBColorSpace, THREE.ClampToEdgeWrapping, 4);
}

export function createProceduralTextures(): ProceduralTextures {
  const { arenaDeckMap, arenaDeckRoughness, arenaDeckBump } = generateArenaDeckTextures();
  const { mechaArmorMap, mechaArmorBump } = generateMechaArmorTextures();
  const runeCircleTex = generateRuneCircleTexture();
  const glowSpriteTex = generateGlowSpriteTexture();
  const wingFeatherTex = generateWingFeatherTexture();
  const slashArcTex = generateSlashArcTexture();
  const slashFireTex = generateElementalSlashTexture('fire');
  const slashThunderTex = generateElementalSlashTexture('thunder');
  const slashWaterTex = generateElementalSlashTexture('water');
  const slashWitchTex = generateElementalSlashTexture('witch');
  const shockwaveRingTex = generateShockwaveRingTexture();
  const pillarTex = generatePillarTexture();
  const flamePlumeTex = generateFlamePlumeTexture();
  const magmaCrackTex = generateMagmaCrackTexture();
  const waterSplashTex = generateWaterSplashTexture();
  const waterRippleTex = generateWaterRippleTexture();
  const soulWispTex = generateSoulWispTexture();

  const all: THREE.Texture[] = [
    arenaDeckMap,
    arenaDeckRoughness,
    arenaDeckBump,
    mechaArmorMap,
    mechaArmorBump,
    runeCircleTex,
    glowSpriteTex,
    wingFeatherTex,
    slashArcTex,
    slashFireTex,
    slashThunderTex,
    slashWaterTex,
    slashWitchTex,
    shockwaveRingTex,
    pillarTex,
    flamePlumeTex,
    magmaCrackTex,
    waterSplashTex,
    waterRippleTex,
    soulWispTex,
  ];

  return {
    arenaDeckMap,
    arenaDeckRoughness,
    arenaDeckBump,
    mechaArmorMap,
    mechaArmorBump,
    runeCircleTex,
    glowSpriteTex,
    wingFeatherTex,
    slashArcTex,
    slashFireTex,
    slashThunderTex,
    slashWaterTex,
    slashWitchTex,
    shockwaveRingTex,
    pillarTex,
    flamePlumeTex,
    magmaCrackTex,
    waterSplashTex,
    waterRippleTex,
    soulWispTex,
    dispose: () => {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
