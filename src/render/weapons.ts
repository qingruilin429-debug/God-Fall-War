import * as THREE from 'three';
import type { DeityFamily } from '../sim/types';

export interface WeaponBuildResult {
  group: THREE.Group;
  aura: THREE.Mesh;
  animatedParts: THREE.Object3D[];
}

export interface ArmorModulePart {
  group: THREE.Group;
  restPos: THREE.Vector3;
  explodedOffset: THREE.Vector3;
}

export interface ArmorModuleSet {
  helmetCrest: ArmorModulePart;
  shoulderL: ArmorModulePart;
  shoulderR: ArmorModulePart;
  wingL: ArmorModulePart;
  wingR: ArmorModulePart;
  funnelRing: ArmorModulePart;
}

interface FamilyPalette {
  /** Primary painted armor plates (rich metallic mid-dark tones). */
  armor: number;
  /** Secondary contrasting armor plates. */
  armorAlt: number;
  /** Dark gunmetal mechanical skeleton / frame. */
  frame: number;
  /** Brushed metallic trim (gold, silver, magenta-chrome, etc.). */
  trim: number;
  /** Primary saturated non-blooming energy edge color. */
  energy: number;
  /** Deeper secondary energy hue for layered depth. */
  energyDeep: number;
  /** Cooler/crisper highlight energy core (still well below whiteout). */
  energyCore: number;
}

const OUTLINE_COLORS: Record<DeityFamily, number> = {
  fire: 0xf97316,
  thunder: 0x06b6d4,
  water: 0x2dd4bf,
  witch: 0xd946ef,
  mortal: 0x38bdf8,
};

const PALETTES: Record<DeityFamily, FamilyPalette> = {
  mortal: {
    armor: 0xe6ebf2,
    armorAlt: 0x526275,
    frame: 0x2c3645,
    trim: 0xc99c45,
    energy: 0x56b4e9,
    energyDeep: 0x2a76a8,
    energyCore: 0x9ed7f5,
  },
  fire: {
    // 红白相间高达武装 (白主甲 + 绯红副甲 + 暖金点缀)
    armor: 0xebeef2,
    armorAlt: 0xb84339,
    frame: 0x303038,
    trim: 0xd4a45a,
    energy: 0xe67c3a,
    energyDeep: 0xb85224,
    energyCore: 0xf5b178,
  },
  thunder: {
    // 靛白金相间高达武装 (白主甲 + 靛蓝副甲 + 淡金电青点缀)
    armor: 0xeaf0f7,
    armorAlt: 0x3b5b96,
    frame: 0x283244,
    trim: 0xd2b36e,
    energy: 0x4ca6c8,
    energyDeep: 0x2c6e8e,
    energyCore: 0x8ed2e6,
  },
  water: {
    // 蓝白相间高达武装 (洁白主甲 + 清透海蓝副甲 + 银灰点缀)
    armor: 0xecf3f8,
    armorAlt: 0x3d88ba,
    frame: 0x2b3947,
    trim: 0xc2d4e2,
    energy: 0x4aa8c8,
    energyDeep: 0x28718e,
    energyCore: 0x8fd4e8,
  },
  witch: {
    // 紫白相间（白色主甲/羽翼 + 深紫副甲 + 紫罗兰能流，无粉色）
    armor: 0xedf0f5,
    armorAlt: 0x613d8c,
    frame: 0x262133,
    trim: 0x9882ad,
    energy: 0x8b5cf6,
    energyDeep: 0x5b21b6,
    energyCore: 0xb794f4,
  },
};

export function buildNonBloomOutlineColor(family: DeityFamily): number {
  return OUTLINE_COLORS[family];
}

interface MaterialKit {
  armor: THREE.MeshStandardMaterial;
  armorAlt: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  energy: THREE.MeshStandardMaterial;
  energyCore: THREE.MeshStandardMaterial;
  energyPane: THREE.MeshBasicMaterial;
  aura: THREE.MeshBasicMaterial;
}

function createMaterialKit(family: DeityFamily, tier: 0 | 1 | 2): MaterialKit {
  const p = PALETTES[family];
  const emissiveStrength = tier === 2 ? 0.72 : tier === 1 ? 0.62 : 0.52;
  const coreEmissiveStrength = tier === 2 ? 0.84 : tier === 1 ? 0.72 : 0.62;

  return {
    armor: new THREE.MeshStandardMaterial({
      color: p.armor,
      metalness: family === 'water' || family === 'mortal' ? 0.72 : 0.58,
      roughness: family === 'water' ? 0.24 : 0.34,
    }),
    armorAlt: new THREE.MeshStandardMaterial({
      color: p.armorAlt,
      metalness: 0.72,
      roughness: 0.36,
    }),
    frame: new THREE.MeshStandardMaterial({
      color: p.frame,
      metalness: 0.86,
      roughness: 0.38,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: p.trim,
      metalness: 0.9,
      roughness: 0.22,
    }),
    energy: new THREE.MeshStandardMaterial({
      color: p.energyDeep,
      emissive: p.energy,
      emissiveIntensity: emissiveStrength,
      metalness: 0.25,
      roughness: 0.2,
    }),
    energyCore: new THREE.MeshStandardMaterial({
      color: p.energy,
      emissive: p.energyCore,
      emissiveIntensity: coreEmissiveStrength,
      metalness: 0.15,
      roughness: 0.16,
    }),
    energyPane: new THREE.MeshBasicMaterial({
      color: p.energy,
      transparent: true,
      opacity: tier === 2 ? 0.34 : 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    aura: new THREE.MeshBasicMaterial({
      color: p.energy,
      transparent: true,
      opacity: tier === 2 ? 0.2 : 0.16,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };
}

function makeExtruded(
  points: ReadonlyArray<readonly [number, number]>,
  depth: number,
  bevelSize = 0.012,
  bevelThickness = 0.012,
  centerZ = true,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0 && bevelThickness > 0,
    bevelSize,
    bevelThickness,
    bevelSegments: 2,
    curveSegments: 8,
  });

  if (centerZ) {
    geo.translate(0, 0, -depth * 0.5);
  }
  geo.computeVertexNormals();
  return geo;
}

function tagSolid(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const mesh = tagSolid(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addCylZ(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  len: number,
  seg: number,
  mat: THREE.Material,
  z: number,
  x = 0,
  y = 0,
): THREE.Mesh {
  const mesh = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg), mat));
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// ============================================================================
// WEAPONS
// ============================================================================

export function buildDeityWeapon(family: DeityFamily): WeaponBuildResult {
  switch (family) {
    case 'fire':
      return buildFireGreatsword();
    case 'thunder':
      return buildThunderRailBident();
    case 'water':
      return buildWaterTidalTrident();
    case 'witch':
      return buildWitchAstralStaff();
    case 'mortal':
      return buildMortalBeamSaber();
  }
}

/** Mortal: Gundam Beam Saber — segmented gunmetal hilt, gold collars, chamfered guard, crisp silver-cyan blade. */
function buildMortalBeamSaber(): WeaponBuildResult {
  const m = createMaterialKit('mortal', 0);
  const group = new THREE.Group();
  group.name = 'weapon_mortal_beam_saber';
  const animatedParts: THREE.Object3D[] = [];

  // Weighted pommel cap & energy vent stud
  addCylZ(group, 0.058, 0.044, 0.1, 8, m.trim, -0.32);
  const pommelNut = tagSolid(new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), m.frame));
  pommelNut.position.z = -0.39;
  group.add(pommelNut);

  // Segmented gunmetal hilt with machined grip rings
  addCylZ(group, 0.052, 0.056, 0.56, 10, m.frame, -0.02);
  for (let i = 0; i < 6; i++) {
    const zPos = -0.22 + i * 0.082;
    const ring = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.011, 6, 12), i === 0 || i === 5 ? m.trim : m.armorAlt));
    ring.position.z = zPos;
    group.add(ring);
  }
  // Side activation bar / trigger latch
  addBox(group, 0.028, 0.055, 0.22, m.armor, 0.054, 0.02, 0.04);
  addBox(group, 0.016, 0.026, 0.12, m.energy, 0.068, 0.02, 0.04);

  // Chamfered crossguard block & side emitter fins
  const guardGeo = makeExtruded(
    [
      [-0.24, -0.045],
      [-0.14, 0.09],
      [0.14, 0.09],
      [0.24, -0.045],
      [0.16, -0.095],
      [-0.16, -0.095],
    ],
    0.11,
    0.012,
    0.012,
  );
  const guard = tagSolid(new THREE.Mesh(guardGeo, m.armorAlt));
  guard.position.z = 0.29;
  group.add(guard);

  for (const s of [-1, 1] as const) {
    addBox(group, 0.14, 0.045, 0.08, m.trim, s * 0.21, 0, 0.3, 0, s * -0.28, s * 0.12);
    addBox(group, 0.045, 0.032, 0.12, m.energy, s * 0.13, 0, 0.36);
  }

  // Dual gold collar emitters & dark thermal choke
  addCylZ(group, 0.072, 0.078, 0.05, 12, m.trim, 0.35);
  addCylZ(group, 0.058, 0.068, 0.06, 12, m.frame, 0.405);
  const emitterCollar = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 8, 16), m.trim));
  emitterCollar.position.z = 0.44;
  group.add(emitterCollar);

  // Solid brushed steel ricasso collar right above crossguard (real metallic blade root!)
  const ricasso = tagSolid(new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.068, 0.16), m.frame));
  ricasso.position.z = 0.45;
  group.add(ricasso);

  // Realistic FORGED-STEEL metallic blade (dark fuller spine + brushed steel body + mirror chrome edges!)
  const steelFlatMat = new THREE.MeshStandardMaterial({
    color: 0xb8c4d0,
    metalness: 0.93,
    roughness: 0.24,
  });
  const chromeEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.98,
    roughness: 0.1,
  });
  const fullerMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.88,
    roughness: 0.36,
  });

  // Main brushed steel blade body (broad double-edged tapered greatsword silhouette!)
  const coreGeo = makeExtruded(
    [
      [0, 0.0],
      [0.088, 0.08],
      [0.072, 1.56],
      [0, 2.02],
      [-0.072, 1.56],
      [-0.088, 0.08],
    ],
    0.036,
    0.01,
    0.01,
  );
  coreGeo.rotateX(Math.PI / 2);
  const coreBlade = tagSolid(new THREE.Mesh(coreGeo, steelFlatMat));
  coreBlade.position.z = 0.44;
  group.add(coreBlade);

  // Gleaming mirror-chrome beveled razor cutting edges
  const edgeGeo = makeExtruded(
    [
      [0, 0.0],
      [0.122, 0.1],
      [0.098, 1.58],
      [0, 2.12],
      [-0.098, 1.58],
      [-0.122, 0.1],
    ],
    0.012,
    0.005,
    0.005,
  );
  edgeGeo.rotateX(Math.PI / 2);
  const edgeBlade = tagSolid(new THREE.Mesh(edgeGeo, chromeEdgeMat));
  edgeBlade.position.z = 0.44;
  group.add(edgeBlade);

  // Recessed dark machined steel fuller & center ridge running 70% down blade
  const fullerGeo = makeExtruded(
    [
      [0, 0.04],
      [0.028, 0.1],
      [0.018, 1.32],
      [0, 1.48],
      [-0.018, 1.32],
      [-0.028, 0.1],
    ],
    0.048,
    0.005,
    0.005,
  );
  fullerGeo.rotateX(Math.PI / 2);
  const fuller = tagSolid(new THREE.Mesh(fullerGeo, fullerMat));
  fuller.position.z = 0.44;
  group.add(fuller);

  // Subtle steel-sheen aura (only shown during active swing!)
  const auraGeo = new THREE.CylinderGeometry(0.06, 0.12, 2.08, 10, 1, true);
  auraGeo.rotateX(Math.PI / 2);
  const aura = new THREE.Mesh(auraGeo, m.aura);
  aura.position.z = 1.48;
  aura.visible = false;
  group.add(aura);

  return { group, aura, animatedParts };
}

/** Fire (Prometheus): Crimson Molten Greatsword — hollow core rail, twin-thruster guard vents, beveled side blades, diamond tip. */
function buildFireGreatsword(): WeaponBuildResult {
  const m = createMaterialKit('fire', 1);
  const group = new THREE.Group();
  group.name = 'weapon_fire_molten_greatsword';
  const animatedParts: THREE.Object3D[] = [];

  // Heavy segmented counterweight pommel cradling a molten ember gem
  addCylZ(group, 0.088, 0.066, 0.14, 6, m.armor, -0.44);
  const pommelGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), m.energyCore);
  pommelGem.position.z = -0.55;
  group.add(pommelGem);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    addBox(
      group,
      0.025,
      0.04,
      0.14,
      m.trim,
      Math.cos(a) * 0.075,
      Math.sin(a) * 0.075,
      -0.5,
      0,
      0,
      a,
    );
  }

  // Two-handed wrapped gunmetal grip with gold compression collars
  addCylZ(group, 0.062, 0.068, 0.68, 8, m.frame, -0.06);
  for (const zPos of [-0.3, -0.14, 0.02, 0.18]) {
    const collar = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 12), m.trim));
    collar.position.z = zPos;
    group.add(collar);
  }

  // Wide central armored crossguard housing
  const guardCoreGeo = makeExtruded(
    [
      [-0.36, -0.09],
      [-0.24, 0.13],
      [0.24, 0.13],
      [0.36, -0.09],
      [0.2, -0.15],
      [-0.2, -0.15],
    ],
    0.22,
    0.016,
    0.016,
  );
  const guardCore = tagSolid(new THREE.Mesh(guardCoreGeo, m.armor));
  guardCore.position.z = 0.34;
  group.add(guardCore);

  // Gold center emblem plate on guard
  addBox(group, 0.18, 0.24, 0.27, m.trim, 0, 0, 0.34);
  const reactorCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), m.energyCore);
  reactorCore.position.set(0, 0.125, 0.34);
  group.add(reactorCore);
  const reactorCoreBack = reactorCore.clone();
  reactorCoreBack.position.y = -0.125;
  group.add(reactorCoreBack);

  // Wide twin-thruster crossguard vents on left & right
  for (const s of [-1, 1] as const) {
    const pod = new THREE.Group();
    pod.position.set(s * 0.44, 0, 0.38);
    pod.rotation.y = s * -0.34;
    pod.rotation.z = s * 0.1;

    addBox(pod, 0.34, 0.18, 0.28, m.armorAlt, 0, 0, 0);
    addBox(pod, 0.3, 0.04, 0.3, m.trim, 0, 0.095, 0);
    addBox(pod, 0.3, 0.04, 0.3, m.trim, 0, -0.095, 0);
    // Exhaust louver vanes
    addBox(pod, 0.22, 0.025, 0.06, m.frame, 0, 0.04, -0.14);
    addBox(pod, 0.22, 0.025, 0.06, m.frame, 0, -0.04, -0.14);
    // Twin molten thruster nozzles facing aft
    for (const tx of [-0.075, 0.075]) {
      const nozzle = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.058, 0.1, 8), m.frame));
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(tx, 0, -0.17);
      pod.add(nozzle);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 8), m.energy);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(tx, 0, -0.21);
      pod.add(glow);
    }
    // Swept forward blade-clamp horn
    addBox(pod, 0.1, 0.12, 0.36, m.armor, s * -0.06, 0, 0.22, 0, s * 0.22, 0);
    group.add(pod);
  }

  // Hollow central channel — dual armored crimson blade cheeks flanking an exposed molten core rail!
  const cheekPts: ReadonlyArray<readonly [number, number]> = [
    [0.09, 0.0],
    [0.24, 0.06],
    [0.29, 0.42],
    [0.26, 2.18],
    [0.22, 2.38],
    [0.11, 2.4],
    [0.082, 2.1],
    [0.082, 0.15],
  ];
  for (const s of [-1, 1] as const) {
    const pts = s === 1 ? cheekPts : cheekPts.map(([x, y]) => [-x, y] as const).reverse();
    const cheekGeo = makeExtruded(pts, 0.12, 0.015, 0.015);
    cheekGeo.rotateX(Math.PI / 2);
    const cheek = tagSolid(new THREE.Mesh(cheekGeo, m.armor));
    cheek.position.z = 0.45;
    group.add(cheek);

    // Beveled angled crimson-steel side blade along each cheek
    const sidePts: ReadonlyArray<readonly [number, number]> = [
      [0.27, 0.34],
      [0.37, 0.56],
      [0.35, 1.98],
      [0.26, 2.34],
      [0.22, 2.34],
      [0.25, 0.34],
    ];
    const sPts = s === 1 ? sidePts : sidePts.map(([x, y]) => [-x, y] as const).reverse();
    const sideGeo = makeExtruded(sPts, 0.036, 0.016, 0.016);
    sideGeo.rotateX(Math.PI / 2);
    const sideBlade = tagSolid(new THREE.Mesh(sideGeo, m.armorAlt));
    sideBlade.position.z = 0.45;
    group.add(sideBlade);

    // Glowing molten-orange outer edge strip along the beveled side blade
    addBox(group, 0.022, 0.026, 1.48, m.energy, s * 0.365, 0, 1.66, 0, s * -0.014, 0);

    // Recessed gold armor ribs across the blade face
    for (const zPos of [0.95, 1.52, 2.08]) {
      addBox(group, 0.15, 0.16, 0.055, m.trim, s * 0.175, 0, zPos);
    }
  }

  // Mechanical tie-bars bridging the hollow central channel
  for (const zPos of [0.72, 1.24, 1.78, 2.32]) {
    addBox(group, 0.2, 0.145, 0.06, m.frame, 0, 0, zPos);
    addBox(group, 0.18, 0.158, 0.026, m.trim, 0, 0, zPos);
  }

  // Exposed molten-orange energy core rail suspended inside the hollow central channel!
  const coreRailGroup = new THREE.Group();
  addBox(coreRailGroup, 0.088, 0.085, 2.32, m.energyCore, 0, 0, 1.64);
  for (let i = 0; i < 6; i++) {
    const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), m.energy);
    node.position.z = 0.8 + i * 0.33;
    node.scale.set(1.0, 1.0, 1.6);
    coreRailGroup.add(node);
  }
  group.add(coreRailGroup);
  // Keep molten core rail fixed cleanly inside the blade channel (do NOT spin like a propeller!).

  // Broad multi-faceted diamond tip closing over the hollow channel
  const tipArmorGeo = makeExtruded(
    [
      [-0.3, 0],
      [0.3, 0],
      [0.24, 0.28],
      [0, 0.92],
      [-0.24, 0.28],
    ],
    0.095,
    0.022,
    0.022,
  );
  tipArmorGeo.rotateX(Math.PI / 2);
  const tipArmor = tagSolid(new THREE.Mesh(tipArmorGeo, m.armor));
  tipArmor.position.z = 2.74;
  group.add(tipArmor);

  const tipEdgeGeo = makeExtruded(
    [
      [-0.35, 0.02],
      [0.35, 0.02],
      [0.27, 0.32],
      [0, 1.04],
      [-0.27, 0.32],
    ],
    0.032,
    0.014,
    0.014,
  );
  tipEdgeGeo.rotateX(Math.PI / 2);
  const tipEdge = new THREE.Mesh(tipEdgeGeo, m.energy);
  tipEdge.position.z = 2.72;
  group.add(tipEdge);

  const tipCore = new THREE.Mesh(
    makeExtruded(
      [
        [-0.085, 0],
        [0.085, 0],
        [0, 0.62],
      ],
      0.135,
      0.01,
      0.01,
    ).rotateX(Math.PI / 2),
    m.energyCore,
  );
  tipCore.position.z = 2.74;
  group.add(tipCore);

  // Subtle non-bloom aura
  const auraGeo = new THREE.BoxGeometry(0.84, 0.28, 3.25);
  const aura = new THREE.Mesh(auraGeo, m.aura);
  aura.position.z = 2.02;
  aura.visible = false;
  group.add(aura);

  return { group, aura, animatedParts };
}

/** Thunder (Zeus): Cobalt Rail-Bident — parallel heavy accelerator rails, cyan twin prongs, stabilizer fins, 3 rotating coil rings. */
function buildThunderRailBident(): WeaponBuildResult {
  const m = createMaterialKit('thunder', 1);
  const group = new THREE.Group();
  group.name = 'weapon_thunder_rail_bident';
  const animatedParts: THREE.Object3D[] = [];

  // Grounding spike pommel & rear capacitor fins
  const buttCone = tagSolid(new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.28, 6), m.trim));
  buttCone.rotation.x = -Math.PI / 2;
  buttCone.position.z = -0.64;
  group.add(buttCone);
  for (const s of [-1, 1] as const) {
    addBox(group, 0.032, 0.14, 0.24, m.armorAlt, s * 0.075, 0, -0.44, 0, s * -0.18, s * 0.28);
  }

  // Sleek cobalt-blue mechanical shaft with anodized collar joints
  addCylZ(group, 0.054, 0.062, 1.38, 10, m.armor, 0.12);
  for (const zPos of [-0.36, -0.02, 0.34, 0.68]) {
    const collar = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.07, 8), m.trim));
    collar.rotation.x = Math.PI / 2;
    collar.position.z = zPos;
    group.add(collar);
  }

  // Armored electromagnetic breech housing
  addBox(group, 0.48, 0.22, 0.56, m.armor, 0, 0, 0.96);
  addBox(group, 0.34, 0.26, 0.36, m.frame, 0, 0, 0.92);
  addBox(group, 0.22, 0.04, 0.48, m.trim, 0, 0.13, 0.96);
  addBox(group, 0.22, 0.04, 0.48, m.trim, 0, -0.13, 0.96);
  // Charge indicator pips along housing top
  for (let i = 0; i < 3; i++) {
    addBox(group, 0.11, 0.025, 0.065, m.energyCore, 0, 0.155, 0.8 + i * 0.16);
  }

  // Swept delta stabilizer fins flanking the breech
  const stabPts: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0.34, -0.18],
    [0.42, -0.34],
    [0.12, -0.44],
    [0, -0.22],
  ];
  for (const s of [-1, 1] as const) {
    const pts = s === 1 ? stabPts : stabPts.map(([x, y]) => [-x, y] as const).reverse();
    const stabGeo = makeExtruded(pts, 0.042, 0.012, 0.012);
    stabGeo.rotateX(Math.PI / 2);
    const fin = tagSolid(new THREE.Mesh(stabGeo, m.armorAlt));
    fin.position.set(s * 0.22, 0, 1.12);
    group.add(fin);
    addBox(group, 0.025, 0.025, 0.24, m.energy, s * 0.44, 0, 0.86, 0, s * -0.58, 0);
  }

  // Dual parallel heavy accelerator rails & sharp electric-cyan twin energy prongs
  for (const s of [-1, 1] as const) {
    const rx = s * 0.185;
    // Heavy cobalt structural rail spar
    addBox(group, 0.088, 0.125, 2.08, m.armor, rx, 0, 2.22);
    addBox(group, 0.096, 0.042, 1.98, m.frame, rx, 0.06, 2.22);
    addBox(group, 0.096, 0.042, 1.98, m.frame, rx, -0.06, 2.22);

    // Internal copper/silver busbar & cyan energy edge facing the gap
    addBox(group, 0.024, 0.072, 1.96, m.trim, rx - s * 0.046, 0, 2.22);
    addBox(group, 0.018, 0.038, 1.92, m.energyCore, rx - s * 0.058, 0, 2.22);

    // Stepped insulator clamps along outer rail
    for (const zPos of [1.55, 2.05, 2.55, 3.05]) {
      addBox(group, 0.038, 0.14, 0.09, m.trim, rx + s * 0.048, 0, zPos);
    }

    // Forward pitch canard winglet
    addBox(group, 0.16, 0.032, 0.34, m.armorAlt, rx + s * 0.11, 0, 1.48, 0, s * -0.28, 0);

    // Sharp electric-cyan twin energy prong tip
    const prongPts: ReadonlyArray<readonly [number, number]> = [
      [-0.045, 0],
      [0.052, 0.06],
      [0.024, 0.58],
      [-0.01, 0.96],
      [-0.058, 0.42],
    ];
    const pPts = s === 1 ? prongPts : prongPts.map(([x, y]) => [-x, y] as const).reverse();
    const prongGeo = makeExtruded(pPts, 0.038, 0.012, 0.012);
    prongGeo.rotateX(Math.PI / 2);
    const prong = new THREE.Mesh(prongGeo, m.energyCore);
    prong.position.set(rx, 0, 3.2);
    group.add(prong);
  }

  // Central ionized emitter needle bridging the breech root
  const emitter = tagSolid(new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.58, 6), m.energy));
  emitter.rotation.x = Math.PI / 2;
  emitter.position.z = 1.48;
  group.add(emitter);

  // 3 rotating electromagnetic coil rings (all pushed into animatedParts!)
  const coilSpecs: ReadonlyArray<readonly [number, number]> = [
    [1.68, 0.36],
    [2.32, 0.33],
    [2.96, 0.30],
  ];
  for (const [zPos, radius] of coilSpecs) {
    const coil = new THREE.Group();
    coil.position.z = zPos;

    const outerRing = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.024, 8, 24), m.armorAlt));
    coil.add(outerRing);
    const energyTrack = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.022, 0.012, 6, 24), m.energyCore);
    coil.add(energyTrack);

    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const lug = tagSolid(new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.09), m.trim));
      lug.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      lug.rotation.z = a;
      coil.add(lug);
    }

    group.add(coil);
    animatedParts.push(coil);
  }

  // Subtle non-bloom aura
  const auraGeo = new THREE.CylinderGeometry(0.28, 0.34, 3.0, 12, 1, true);
  auraGeo.rotateX(Math.PI / 2);
  const aura = new THREE.Mesh(auraGeo, m.aura);
  aura.position.z = 2.65;
  aura.visible = false;
  group.add(aura);

  return { group, aura, animatedParts };
}

/** Water (Poseidon): Silver Tidal Trident — brushed silver shaft, crescent guard, teal crystal core, hooked blades, rear hydro-fins. */
function buildWaterTidalTrident(): WeaponBuildResult {
  const m = createMaterialKit('water', 1);
  const group = new THREE.Group();
  group.name = 'weapon_water_tidal_trident';
  const animatedParts: THREE.Object3D[] = [];

  // Rear counterweight spear-butt & sweeping hydro-stabilizer fins
  const buttSpike = tagSolid(new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.36, 6), m.armor));
  buttSpike.rotation.x = -Math.PI / 2;
  buttSpike.position.z = -0.68;
  group.add(buttSpike);

  const hydroPts: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0.24, -0.2],
    [0.3, -0.36],
    [0.08, -0.28],
  ];
  for (const s of [-1, 1] as const) {
    const pts = s === 1 ? hydroPts : hydroPts.map(([x, y]) => [-x, y] as const).reverse();
    const hydroGeo = makeExtruded(pts, 0.026, 0.01, 0.01);
    hydroGeo.rotateX(Math.PI / 2);
    const fin = tagSolid(new THREE.Mesh(hydroGeo, m.trim));
    fin.position.set(s * 0.04, 0, -0.26);
    group.add(fin);
    addBox(group, 0.018, 0.02, 0.22, m.energy, s * 0.21, 0, -0.46, 0, s * -0.45, 0);
  }

  // Brushed silver streamlined tapered shaft with dark navy grip & teal rings
  addCylZ(group, 0.048, 0.056, 2.55, 12, m.armor, 0.78);
  addCylZ(group, 0.058, 0.06, 0.56, 12, m.frame, -0.02);
  for (const zPos of [-0.32, 0.28, 1.05, 1.65, 2.02]) {
    const collar = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.015, 8, 16), m.trim));
    collar.position.z = zPos;
    group.add(collar);
  }

  // Sculpted central hub cradling the glowing teal-aqua crystal core
  const hub = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.34, 8), m.armorAlt));
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 2.18;
  group.add(hub);

  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.145, 0), m.energyCore);
  coreCrystal.position.z = 2.42;
  coreCrystal.scale.set(0.95, 0.95, 1.25);
  group.add(coreCrystal);
  animatedParts.push(coreCrystal);

  const crystalBezel = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.014, 6, 16), m.trim);
  crystalBezel.position.z = 2.42;
  crystalBezel.rotation.x = 0.55;
  group.add(crystalBezel);
  animatedParts.push(crystalBezel);

  // Curved armored crescent guard yoke sweeping symmetrically from the central hub
  for (const s of [-1, 1] as const) {
    const yokePts: ReadonlyArray<readonly [number, number]> = [
      [0.08, 0.0],
      [0.28, -0.04],
      [0.48, 0.12],
      [0.56, 0.34],
      [0.46, 0.42],
      [0.34, 0.22],
      [0.18, 0.1],
      [0.08, 0.12],
    ];
    const pts = s === 1 ? yokePts : yokePts.map(([x, y]) => [-x, y] as const).reverse();
    const yokeGeo = makeExtruded(pts, 0.075, 0.015, 0.015);
    yokeGeo.rotateX(Math.PI / 2);
    const yoke = tagSolid(new THREE.Mesh(yokeGeo, m.armor));
    yoke.position.z = 2.26;
    group.add(yoke);

    // Recessed teal trim arc inset along the crescent guard
    addBox(group, 0.03, 0.095, 0.26, m.energy, s * 0.34, 0, 2.38, 0, s * -0.92, 0);
  }

  // Long razor-sharp center spear with recessed teal energy fuller
  const centerPts: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0.085, 0.18],
    [0.068, 1.05],
    [0, 1.62],
    [-0.068, 1.05],
    [-0.085, 0.18],
  ];
  const centerGeo = makeExtruded(centerPts, 0.048, 0.016, 0.016);
  centerGeo.rotateX(Math.PI / 2);
  const centerSpear = tagSolid(new THREE.Mesh(centerGeo, m.armor));
  centerSpear.position.z = 2.54;
  group.add(centerSpear);

  const centerFuller = new THREE.Mesh(
    makeExtruded(
      [
        [0, 0.08],
        [0.028, 0.24],
        [0.018, 1.02],
        [0, 1.46],
        [-0.018, 1.02],
        [-0.028, 0.24],
      ],
      0.068,
      0.008,
      0.008,
    ).rotateX(Math.PI / 2),
    m.energyCore,
  );
  centerFuller.position.z = 2.54;
  group.add(centerFuller);

  // Twin sleek hooked trident side blades
  const hookedPts: ReadonlyArray<readonly [number, number]> = [
    [0.42, 0.0],
    [0.54, 0.08],
    [0.64, 0.32],
    [0.62, 0.68],
    [0.44, 1.18],
    [0.43, 0.88],
    [0.51, 0.54],
    [0.48, 0.28],
    [0.36, 0.18],
    [0.38, 0.02],
  ];
  for (const s of [-1, 1] as const) {
    const pts = s === 1 ? hookedPts : hookedPts.map(([x, y]) => [-x, y] as const).reverse();
    const bladeGeo = makeExtruded(pts, 0.036, 0.012, 0.012);
    bladeGeo.rotateX(Math.PI / 2);
    const blade = tagSolid(new THREE.Mesh(bladeGeo, m.armor));
    blade.position.z = 2.54;
    group.add(blade);

    // Saturated aqua inner razor edge
    const edgePts: ReadonlyArray<readonly [number, number]> = [
      [0.42, 0.12],
      [0.49, 0.52],
      [0.43, 0.94],
      [0.44, 1.24],
      [0.38, 0.92],
      [0.43, 0.5],
      [0.37, 0.16],
    ];
    const ePts = s === 1 ? edgePts : edgePts.map(([x, y]) => [-x, y] as const).reverse();
    const edgeGeo = makeExtruded(ePts, 0.018, 0.008, 0.008);
    edgeGeo.rotateX(Math.PI / 2);
    const edge = new THREE.Mesh(edgeGeo, m.energy);
    edge.position.z = 2.54;
    group.add(edge);

    // Rearward barb hook at the outer elbow
    const barb = tagSolid(new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.22, 4), m.trim));
    barb.rotation.x = -Math.PI / 2;
    barb.rotation.z = s * -0.4;
    barb.position.set(s * 0.62, 0, 2.72);
    group.add(barb);
  }

  // Subtle non-bloom aura
  const auraGeo = new THREE.BoxGeometry(1.18, 0.22, 1.85);
  const aura = new THREE.Mesh(auraGeo, m.aura);
  aura.position.z = 3.18;
  aura.visible = false;
  group.add(aura);

  return { group, aura, animatedParts };
}

/** Witch (Hecate): Gundam Astral Staff — segmented obsidian-violet staff, claw bezel, levitating octahedral prism, 3 tilted astrolabe rings, micro-funnel wing fins, butt spike. */
function buildWitchAstralStaff(): WeaponBuildResult {
  const m = createMaterialKit('witch', 1);
  const group = new THREE.Group();
  group.name = 'weapon_witch_astral_staff';
  const animatedParts: THREE.Object3D[] = [];

  // Sharp armored counterbalance spike at the butt with 3 stabilizer fins
  const buttSpike = tagSolid(new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.44, 6), m.armor));
  buttSpike.rotation.x = -Math.PI / 2;
  buttSpike.position.z = -0.78;
  group.add(buttSpike);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const finGroup = new THREE.Group();
    finGroup.rotation.z = a;
    finGroup.position.z = -0.5;
    addBox(finGroup, 0.024, 0.14, 0.28, m.trim, 0, 0.085, 0, -0.22, 0, 0);
    group.add(finGroup);
  }

  // Tall obsidian-violet segmented mechanical mage staff shaft
  addCylZ(group, 0.044, 0.054, 2.96, 8, m.frame, 0.96);
  // Layered armored shaft sleeves & metallic magenta collars
  const sleeves: ReadonlyArray<readonly [number, number, number]> = [
    [-0.22, 0.06, 0.34],
    [0.52, 0.058, 0.42],
    [1.36, 0.056, 0.46],
    [2.02, 0.064, 0.34],
  ];
  for (const [zPos, r, len] of sleeves) {
    addCylZ(group, r, r * 1.04, len, 6, m.armor, zPos);
    const colA = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(r + 0.012, 0.012, 6, 12), m.trim));
    colA.position.z = zPos - len * 0.5;
    const colB = colA.clone();
    colB.position.z = zPos + len * 0.5;
    group.add(colA, colB);
  }

  // Subtle recessed magenta conduit strips along upper staff
  for (const s of [-1, 1] as const) {
    addBox(group, 0.016, 0.02, 1.48, m.energy, s * 0.052, 0, 1.38);
  }

  // Twin micro-funnel wing fins flanking the upper shaft (Gundam mage style!)
  const funnelWingPts: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0.42, -0.14],
    [0.56, -0.34],
    [0.36, -0.44],
    [0.14, -0.26],
    [0, -0.22],
  ];
  for (const s of [-1, 1] as const) {
    const pts = s === 1 ? funnelWingPts : funnelWingPts.map(([x, y]) => [-x, y] as const).reverse();
    const wingGeo = makeExtruded(pts, 0.036, 0.012, 0.012);
    wingGeo.rotateX(Math.PI / 2);
    const wing = tagSolid(new THREE.Mesh(wingGeo, m.armorAlt));
    wing.position.set(s * 0.075, 0, 2.28);
    group.add(wing);

    // Metallic magenta trailing trim & emitter slit
    addBox(group, 0.024, 0.044, 0.34, m.trim, s * 0.44, 0, 2.02, 0, s * -0.35, 0);
    addBox(group, 0.016, 0.024, 0.24, m.energyCore, s * 0.46, 0, 2.02, 0, s * -0.35, 0);
  }

  // Octagonal armored plinth beneath the claw bezel
  const plinth = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.11, 0.28, 8), m.armor));
  plinth.rotation.x = Math.PI / 2;
  plinth.position.z = 2.48;
  group.add(plinth);
  const plinthTrim = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.018, 6, 16), m.trim));
  plinthTrim.position.z = 2.59;
  group.add(plinthTrim);

  // 4 articulated metallic magenta-trimmed claws cradling the levitating prism core
  const clawPts: ReadonlyArray<readonly [number, number]> = [
    [0.14, 0],
    [0.24, 0.14],
    [0.32, 0.42],
    [0.26, 0.72],
    [0.18, 0.84],
    [0.2, 0.64],
    [0.22, 0.38],
    [0.14, 0.18],
    [0.1, 0],
  ];
  const clawGeo = makeExtruded(clawPts, 0.042, 0.01, 0.01);
  clawGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const clawPivot = new THREE.Group();
    clawPivot.position.z = 2.56;
    clawPivot.rotation.z = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const claw = tagSolid(new THREE.Mesh(clawGeo, m.armor));
    clawPivot.add(claw);
    const clawTrim = tagSolid(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.056, 0.56), m.trim));
    clawTrim.position.set(0.27, 0, 0.44);
    clawTrim.rotation.y = 0.08;
    clawPivot.add(clawTrim);
    group.add(clawPivot);
  }

  // Levitating octahedral prism core inside the claw bezel (animated!)
  const prismGroup = new THREE.Group();
  prismGroup.position.z = 3.04;
  const innerCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), m.energyCore);
  innerCrystal.scale.set(0.9, 0.9, 1.3);
  prismGroup.add(innerCrystal);
  const cageFrame = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.21, 0),
    new THREE.MeshBasicMaterial({
      color: PALETTES.witch.trim,
      wireframe: true,
      transparent: true,
      opacity: 0.75,
    }),
  );
  cageFrame.scale.set(0.9, 0.9, 1.3);
  prismGroup.add(cageFrame);
  group.add(prismGroup);
  animatedParts.push(prismGroup);

  // 3 tilted concentric rotating starlight astrolabe rings (all in animatedParts!)
  const ringConfigs: ReadonlyArray<{ r: number; rx: number; ry: number; nodes: number }> = [
    { r: 0.34, rx: 0.42, ry: 0.25, nodes: 4 },
    { r: 0.46, rx: -0.68, ry: 0.52, nodes: 6 },
    { r: 0.58, rx: 1.12, ry: -0.35, nodes: 8 },
  ];
  for (const cfg of ringConfigs) {
    const astro = new THREE.Group();
    astro.position.z = 3.04;
    astro.rotation.set(cfg.rx, cfg.ry, 0);

    const metalRing = tagSolid(new THREE.Mesh(new THREE.TorusGeometry(cfg.r, 0.015, 6, 32), m.trim));
    astro.add(metalRing);
    const starTrack = new THREE.Mesh(new THREE.TorusGeometry(cfg.r - 0.012, 0.008, 6, 32), m.energy);
    astro.add(starTrack);

    for (let k = 0; k < cfg.nodes; k++) {
      const a = (k / cfg.nodes) * Math.PI * 2;
      const starNode = new THREE.Mesh(new THREE.OctahedronGeometry(k % 2 === 0 ? 0.028 : 0.018, 0), m.energyCore);
      starNode.position.set(Math.cos(a) * cfg.r, Math.sin(a) * cfg.r, 0);
      astro.add(starNode);
    }

    group.add(astro);
    animatedParts.push(astro);
  }

  // Subtle non-bloom aura around the astral head
  const aura = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 1), m.aura);
  aura.position.z = 3.04;
  aura.visible = false;
  group.add(aura);

  // Shift staff so z=0 grip sits at the MIDPOINT of the shaft (not down near the butt!)
  for (const child of group.children) {
    child.position.z -= 1.28;
  }

  return { group, aura, animatedParts };
}

// ============================================================================
// EVOLUTION ARMOR MODULES (EXPLODED-TO-ASSEMBLED CINEMATIC)
// ============================================================================

export function buildEvolutionArmorModules(family: DeityFamily, tier: 1 | 2): ArmorModuleSet {
  const m = createMaterialKit(family, tier);

  const helmetCrest: ArmorModulePart = {
    group: buildHelmetCrest(family, tier, m),
    restPos: new THREE.Vector3(0, 2.13, 0.13),
    explodedOffset: new THREE.Vector3(0, 1.9, 0.75),
  };
  // Keep awakened head crests sleek & proportional to the Gundam head (no oversized antlers!)
  helmetCrest.group.scale.setScalar(tier === 2 ? 0.54 : 0.46);
  helmetCrest.group.position.copy(helmetCrest.restPos);

  const shoulderL: ArmorModulePart = {
    group: buildShoulderBinder(family, tier, -1, m),
    restPos: new THREE.Vector3(-0.48, 1.78, 0),
    explodedOffset: new THREE.Vector3(-2.6, 0.9, -0.4),
  };
  shoulderL.group.scale.setScalar(0.5);
  shoulderL.group.position.copy(shoulderL.restPos);

  const shoulderR: ArmorModulePart = {
    group: buildShoulderBinder(family, tier, 1, m),
    restPos: new THREE.Vector3(0.48, 1.78, 0),
    explodedOffset: new THREE.Vector3(2.6, 0.9, -0.4),
  };
  shoulderR.group.scale.setScalar(0.5);
  shoulderR.group.position.copy(shoulderR.restPos);

  const wingL: ArmorModulePart = {
    group: buildAeroWing(family, tier, -1, m),
    restPos: new THREE.Vector3(-0.06, 1.94, -0.34),
    explodedOffset: new THREE.Vector3(-3.2, 1.4, -2.2),
  };
  // Mounted high on upper back; right wing (character right = -X) tucked inward to match left wing visually!
  wingL.group.scale.set(0.46, 0.56, 0.58);
  wingL.group.position.copy(wingL.restPos);

  const wingR: ArmorModulePart = {
    group: buildAeroWing(family, tier, 1, m),
    restPos: new THREE.Vector3(0.14, 1.94, -0.34),
    explodedOffset: new THREE.Vector3(3.2, 1.4, -2.2),
  };
  wingR.group.scale.set(0.46, 0.56, 0.58);
  wingR.group.position.copy(wingR.restPos);

  const funnelRing: ArmorModulePart = {
    group: buildFunnelRing(family, tier, m),
    restPos: new THREE.Vector3(0, 1.82, -0.78),
    explodedOffset: new THREE.Vector3(0, 2.8, -3.4),
  };
  funnelRing.group.position.copy(funnelRing.restPos);

  return {
    helmetCrest,
    shoulderL,
    shoulderR,
    wingL,
    wingR,
    funnelRing,
  };
}

/** Modular V-Fin / Overdrive Helmet Crest & Side Ears. */
function buildHelmetCrest(family: DeityFamily, tier: 1 | 2, m: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  g.name = `armor_helmet_crest_${family}_t${tier}`;

  const isT2 = tier === 2;
  const spanScale = isT2 ? 1.48 : 1.0;

  // Armored brow bezel & sensor crest plate
  addBox(g, isT2 ? 0.24 : 0.16, isT2 ? 0.16 : 0.12, 0.14, m.armorAlt, 0, 0.02, 0.05);
  addBox(g, 0.085, isT2 ? 0.34 : 0.2, 0.28, m.armor, 0, isT2 ? 0.18 : 0.11, -0.06);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(isT2 ? 0.068 : 0.048, 0), m.energyCore);
  gem.position.set(0, 0.04, 0.13);
  g.add(gem);

  // Deity-themed primary swept V-Fin blades
  const buildPrimaryFin = (side: -1 | 1): void => {
    const basePts: ReadonlyArray<readonly [number, number]> =
      family === 'fire'
        ? [
            [0.04, 0],
            [0.52, 0.18],
            [0.64, 0.32],
            [0.34, 0.18],
            [0.06, 0.09],
          ]
        : family === 'thunder'
          ? [
              [0.04, 0],
              [0.32, 0.12],
              [0.24, 0.18],
              [0.62, 0.3],
              [0.34, 0.28],
              [0.06, 0.09],
            ]
          : family === 'water'
            ? [
                [0.04, 0],
                [0.28, 0.08],
                [0.54, 0.26],
                [0.44, 0.34],
                [0.18, 0.16],
                [0.05, 0.09],
              ]
            : [
                [0.04, 0],
                [0.46, 0.16],
                [0.58, 0.28],
                [0.3, 0.16],
                [0.05, 0.08],
              ];

    const scaled = basePts.map(([x, y]) => [x * side * spanScale, y * spanScale] as const);
    const ordered = side === 1 ? scaled : scaled.slice().reverse();
    const finGeo = makeExtruded(ordered, 0.032, 0.008, 0.008);
    const fin = tagSolid(new THREE.Mesh(finGeo, m.trim));
    fin.position.set(0, 0.03, 0.08);
    fin.rotation.y = side * 0.18;
    g.add(fin);

    // Saturated energy inlay ribbon on the primary V-Fin
    const stripGeo = makeExtruded(ordered, 0.014, 0.004, 0.004);
    const strip = new THREE.Mesh(stripGeo, m.energyCore);
    strip.position.set(0, 0.03, 0.098);
    strip.rotation.y = side * 0.18;
    strip.scale.set(0.86, 0.65, 1);
    g.add(strip);
  };

  buildPrimaryFin(-1);
  buildPrimaryFin(1);

  // Witch astral crescent halo crowning the forehead
  if (family === 'witch') {
    const crescent = new THREE.Mesh(
      new THREE.TorusGeometry(isT2 ? 0.32 : 0.22, isT2 ? 0.028 : 0.02, 8, 24, Math.PI * 1.15),
      m.energyCore,
    );
    crescent.position.set(0, isT2 ? 0.34 : 0.24, 0.04);
    crescent.rotation.z = Math.PI * 0.92;
    g.add(crescent);
  }

  // Tier 2 Overdrive additions: upper double V-Fin blades, tall central crown & side ear antenna pods!
  if (isT2) {
    for (const s of [-1, 1] as const) {
      const upperPts: ReadonlyArray<readonly [number, number]> = [
        [0.06, 0.04],
        [0.34, 0.42],
        [0.44, 0.64],
        [0.2, 0.42],
        [0.04, 0.14],
      ];
      const pts = s === 1 ? upperPts : upperPts.map(([x, y]) => [-x, y] as const).reverse();
      const upperFin = tagSolid(new THREE.Mesh(makeExtruded(pts, 0.026, 0.008, 0.008), m.armor));
      upperFin.position.set(0, 0.08, 0.02);
      upperFin.rotation.y = s * 0.26;
      g.add(upperFin);

      const upperEdge = new THREE.Mesh(makeExtruded(pts, 0.012, 0.004, 0.004), m.energy);
      upperEdge.position.set(0, 0.08, 0.04);
      upperEdge.rotation.y = s * 0.26;
      upperEdge.scale.set(0.84, 0.88, 1);
      g.add(upperEdge);

      // Side ear antenna pods wrapping out from the temples
      const ear = new THREE.Group();
      ear.position.set(s * 0.26, -0.1, -0.14);
      addBox(ear, 0.1, 0.2, 0.24, m.armorAlt, 0, 0, 0, 0, 0, s * -0.12);
      addBox(ear, 0.04, 0.28, 0.34, m.armor, s * 0.06, 0.08, -0.1, -0.25, s * -0.2, s * -0.18);
      addBox(ear, 0.022, 0.24, 0.14, m.trim, s * 0.075, 0.12, -0.16, -0.25, s * -0.2, s * -0.18);
      addBox(ear, 0.02, 0.04, 0.22, m.energyCore, s * 0.055, -0.02, 0.12);
      g.add(ear);
    }

    // Tall central overdrive crest blade
    const crestPts: ReadonlyArray<readonly [number, number]> = [
      [-0.045, 0],
      [0.045, 0],
      [0.026, 0.56],
      [0, 0.72],
      [-0.026, 0.56],
    ];
    const centerCrest = tagSolid(new THREE.Mesh(makeExtruded(crestPts, 0.04, 0.008, 0.008), m.trim));
    centerCrest.position.set(0, 0.12, 0.04);
    centerCrest.rotation.x = -0.18;
    g.add(centerCrest);
  }

  return g;
}

/** Modular beveled Shoulder Binder Pods / Thruster Armor (larger & winged at Tier 2). */
function buildShoulderBinder(family: DeityFamily, tier: 1 | 2, side: -1 | 1, m: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  g.name = `armor_shoulder_${side === -1 ? 'L' : 'R'}_${family}_t${tier}`;

  const isT2 = tier === 2;

  // Inner angled armor cowling hugging the base pauldron
  const cowlPts: ReadonlyArray<readonly [number, number]> = [
    [-0.12, -0.08],
    [0.26, -0.14],
    [0.34, 0.08],
    [0.18, 0.24],
    [-0.16, 0.18],
  ];
  const ordered = side === 1 ? cowlPts : cowlPts.map(([x, y]) => [-x, y] as const).reverse();
  const cowlGeo = makeExtruded(ordered, isT2 ? 0.66 : 0.52, 0.02, 0.02);
  const cowl = tagSolid(new THREE.Mesh(cowlGeo, m.armor));
  g.add(cowl);

  // Top metallic trim cap & intake vents
  addBox(g, isT2 ? 0.42 : 0.34, 0.055, isT2 ? 0.64 : 0.5, m.trim, side * 0.08, 0.21, 0, 0, 0, side * -0.22);
  addBox(g, 0.22, 0.12, 0.08, m.frame, side * 0.12, 0.06, isT2 ? 0.34 : 0.27, 0, 0, side * -0.18);
  addBox(g, 0.18, 0.04, 0.03, m.energyCore, side * 0.12, 0.06, isT2 ? 0.38 : 0.31, 0, 0, side * -0.18);

  // Side micro-thruster pod
  const thruster = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.095, 0.2, 8), m.frame));
  thruster.rotation.x = Math.PI / 2;
  thruster.position.set(side * 0.24, -0.04, isT2 ? -0.32 : -0.24);
  g.add(thruster);
  const nozzleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8), m.energy);
  nozzleGlow.rotation.x = Math.PI / 2;
  nozzleGlow.position.set(side * 0.24, -0.04, isT2 ? -0.42 : -0.34);
  g.add(nozzleGlow);

  // Tier 2: expanded winged overdrive binder blade + dual outer thruster vents!
  if (isT2) {
    const wingletPts: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [0.42, 0.28],
      [0.64, 0.66],
      [0.32, 0.54],
      [0.06, 0.2],
    ];
    const wPts = side === 1 ? wingletPts : wingletPts.map(([x, y]) => [-x, y] as const).reverse();
    const winglet = tagSolid(new THREE.Mesh(makeExtruded(wPts, 0.052, 0.014, 0.014), m.armorAlt));
    winglet.position.set(side * 0.22, 0.1, -0.06);
    winglet.rotation.y = side * 0.28;
    g.add(winglet);

    const wingletEdge = new THREE.Mesh(makeExtruded(wPts, 0.018, 0.006, 0.006), m.energyCore);
    wingletEdge.position.set(side * 0.22, 0.1, -0.04);
    wingletEdge.rotation.y = side * 0.28;
    wingletEdge.scale.set(0.92, 0.96, 1);
    g.add(wingletEdge);

    // Secondary stacked upper shoulder thruster
    const upperNozzle = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.082, 0.22, 8), m.trim));
    upperNozzle.rotation.x = Math.PI / 2;
    upperNozzle.position.set(side * 0.18, 0.16, -0.3);
    g.add(upperNozzle);
    const upperGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 8), m.energyCore);
    upperGlow.rotation.x = Math.PI / 2;
    upperGlow.position.set(side * 0.18, 0.16, -0.41);
    g.add(upperGlow);

    // Outer drop armor shield skirt for massive silhouette
    addBox(g, 0.1, 0.34, 0.44, m.armor, side * 0.34, -0.14, 0, 0, 0, side * 0.18);
    addBox(g, 0.035, 0.28, 0.08, m.energy, side * 0.38, -0.14, 0.18, 0, 0, side * 0.18);
  }

  return g;
}

/** Modular Gundam Aero-Wings (Tier 1 crisp dual-blade -> Tier 2 expanded multi-blade Full-Burst Wings!). */
function buildAeroWing(family: DeityFamily, tier: 1 | 2, side: -1 | 1, m: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  g.name = `armor_wing_${side === -1 ? 'L' : 'R'}_${family}_t${tier}`;

  const isT2 = tier === 2;

  // Articulated backpack hardpoint pylon & hinge joint
  addBox(g, 0.24, 0.3, 0.24, m.frame, side * 0.08, 0.04, 0, 0, side * -0.2, side * -0.12);
  const hinge = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.26, 8), m.trim));
  hinge.rotation.x = Math.PI / 2;
  hinge.position.set(side * 0.14, 0.1, -0.06);
  g.add(hinge);

  const addBlade = (
    length: number,
    width: number,
    sweepZ: number,
    pitchX: number,
    yawY: number,
    offsetY: number,
    offsetZ: number,
    withEnergyPane: boolean,
  ): void => {
    const rawPts: ReadonlyArray<readonly [number, number]> = [
      [0, -width * 0.28],
      [length * 0.38, width * 0.56],
      [length, width * 0.18],
      [length * 0.78, -width * 0.38],
      [length * 0.18, -width * 0.42],
    ];
    const pts = side === 1 ? rawPts : rawPts.map(([x, y]) => [-x, y] as const).reverse();
    const bladeGeo = makeExtruded(pts, 0.046, 0.012, 0.012);
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, offsetY, offsetZ);
    pivot.rotation.set(pitchX, yawY, sweepZ);

    const armorMesh = tagSolid(new THREE.Mesh(bladeGeo, m.armor));
    pivot.add(armorMesh);

    // Metallic leading spar & trim stripe
    addBox(pivot, length * 0.62, 0.055, 0.072, m.trim, side * length * 0.34, width * 0.22, 0, 0, 0, side * 0.14);

    // Saturated edge energy strip along trailing edge
    addBox(pivot, length * 0.68, 0.032, 0.026, m.energyCore, side * length * 0.52, -width * 0.22, 0, 0, 0, side * 0.08);

    // Layered translucent energy fin pane for Tier 2 Full-Burst Wings!
    if (withEnergyPane) {
      const finPts: ReadonlyArray<readonly [number, number]> = [
        [length * 0.1, -width * 0.1],
        [length * 0.96, width * 0.02],
        [length * 1.18, -width * 0.52],
        [length * 0.22, -width * 0.85],
      ];
      const fPts = side === 1 ? finPts : finPts.map(([x, y]) => [-x, y] as const).reverse();
      const paneGeo = makeExtruded(fPts, 0.01, 0, 0);
      const pane = new THREE.Mesh(paneGeo, m.energyPane);
      pane.position.z = -0.015;
      pivot.add(pane);
    }

    g.add(pivot);
  };

  if (!isT2) {
    // Tier 1: Crisp 2-blade angular mecha aero-wings
    addBlade(1.75, 0.44, side * 0.48, -0.08, side * 0.24, 0.16, -0.06, false);
    addBlade(1.25, 0.32, side * 0.08, -0.05, side * 0.32, -0.06, -0.1, false);
  } else {
    // Tier 2: Massive 5-blade Full-Burst Gundam Wings with layered energy fins!
    addBlade(2.75, 0.56, side * 0.64, -0.06, side * 0.18, 0.26, -0.04, true);
    addBlade(2.38, 0.48, side * 0.36, -0.08, side * 0.24, 0.12, -0.08, true);
    addBlade(1.98, 0.4, side * 0.08, -0.08, side * 0.3, -0.02, -0.12, true);
    addBlade(1.56, 0.32, side * -0.22, -0.06, side * 0.36, -0.16, -0.14, true);
    addBlade(1.18, 0.24, side * -0.52, -0.04, side * 0.42, -0.26, -0.14, false);

    // Extra outer wing-thruster stabilizer pack on main binder spine
    addBox(g, 0.26, 0.14, 0.34, m.armorAlt, side * 0.48, 0.28, -0.18, 0, side * 0.24, side * 0.45);
    const booster = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.18, 8), m.frame));
    booster.rotation.x = Math.PI / 2;
    booster.position.set(side * 0.5, 0.26, -0.36);
    g.add(booster);
  }

  return g;
}

/** Tier 2 exclusive floating armed Gundam Funnel pods orbiting behind the back. */
function buildFunnelRing(family: DeityFamily, tier: 1 | 2, m: MaterialKit): THREE.Group {
  const g = new THREE.Group();
  g.name = `armor_funnel_ring_${family}_t${tier}`;

  if (tier === 1) {
    g.visible = false;
    return g;
  }

  // Delicate segmented halo carrier ring behind the mecha
  const ringRadius = 1.48;
  const carrier = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.02, 8, 48), m.trim);
  g.add(carrier);
  const track = new THREE.Mesh(new THREE.TorusGeometry(ringRadius - 0.032, 0.01, 6, 48), m.energy);
  g.add(track);

  // 6 armed floating Gundam funnel pods arranged evenly around the rear halo
  const count = 6;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.PI / 6;
    const pod = new THREE.Group();
    pod.position.set(Math.cos(angle) * ringRadius, Math.sin(angle) * ringRadius, 0.06);
    pod.rotation.z = angle - Math.PI / 2;

    // Main armored funnel body
    addBox(pod, 0.16, 0.46, 0.18, m.armor, 0, 0, 0);
    addBox(pod, 0.2, 0.14, 0.14, m.armorAlt, 0, -0.06, -0.04);

    // Swept side winglets
    for (const s of [-1, 1] as const) {
      addBox(pod, 0.09, 0.26, 0.04, m.trim, s * 0.12, -0.04, -0.02, 0, s * -0.22, s * -0.26);
    }

    // Forward beam-cannon emitter barrel & energy core slit
    addBox(pod, 0.072, 0.22, 0.072, m.frame, 0, 0.3, 0.02);
    const muzzle = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), m.energyCore);
    muzzle.position.set(0, 0.42, 0.02);
    pod.add(muzzle);
    addBox(pod, 0.042, 0.24, 0.028, m.energy, 0, 0.04, 0.095);

    // Rear thruster bell
    const thruster = tagSolid(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.06, 0.1, 8), m.frame));
    thruster.position.set(0, -0.27, 0);
    pod.add(thruster);

    g.add(pod);
  }

  return g;
}
