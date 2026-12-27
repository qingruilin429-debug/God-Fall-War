import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { DeityFamily } from '../sim/types.ts';
import type { BonePose } from './combatChoreography';

/** Target normalized height in world units for every mecha model. */
const NORMALIZED_HEIGHT = 2.35;

/** View-space normal extrusion thickness (world units) for skinned meshes (outlines disabled). */
const SKINNED_OUTLINE_WIDTH = 0.008;

/**
 * Restrained luminance ceiling & soft tone-mapped outlines so evolved mechs
 * look refined and cohesive rather than harsh or high-contrast neon.
 */
const MAX_OUTLINE_LUMINANCE = 0.48;
const MAX_OUTLINE_CHANNEL = 0.56;

const HIT_FLASH_COLOR = new THREE.Color(0xffffff);
const HIT_FLASH_INTENSITY = 0.88;

interface MechaPalette {
  primary: number;
  secondary: number;
  trim: number;
  outline: number;
}

interface ModelSpec {
  url: string;
  /** Optional Y rotation offset (radians) if a source GLB needs facing correction. */
  yawOffset?: number;
}

const MODEL_SPECS: Record<DeityFamily, ModelSpec> = {
  mortal: { url: './models/mortal.glb' },
  fire: { url: './models/prometheus.glb' },
  thunder: { url: './models/zeus.glb' },
  water: { url: './models/poseidon.glb' },
  witch: { url: './models/hecate.glb' },
};

const PALETTES: Record<DeityFamily, MechaPalette> = {
  mortal: {
    primary: 0xf4f6f9,
    secondary: 0xaab6c6,
    trim: 0xdce4ee,
    outline: 0x60a5c8,
  },
  fire: {
    // 红白相间 (独角兽 / 异端红白 hero scheme!)
    primary: 0xf4f3f2,
    secondary: 0xbc463c,
    trim: 0xd6a558,
    outline: 0xd07c45,
  },
  thunder: {
    // 靛白金相间 (飞翼 / 强袭自由 hero scheme!)
    primary: 0xf2f5fa,
    secondary: 0x3b5b96,
    trim: 0xd2b36e,
    outline: 0x4a9ab8,
  },
  water: {
    // 蓝白相间 (清透海魂蓝白 hero scheme!)
    primary: 0xf2f7fb,
    secondary: 0x3d88ba,
    trim: 0xc2d4e2,
    outline: 0x5ab0a8,
  },
  witch: {
    // 紫白相间（无粉色：洁白主甲 + 深皇家紫副甲 + 暗银紫点缀）
    primary: 0xf1eff6,
    secondary: 0x613d8c,
    trim: 0x9882ad,
    outline: 0x7c5ca0,
  },
};

const SKINNED_OUTLINE_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform float uOutlineWidth;

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>

  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vec3 mvNormal = normalMatrix * objectNormal;
  float normalLen = length(mvNormal);
  if (normalLen > 1e-5) {
    mvPosition.xyz += (mvNormal / normalLen) * uOutlineWidth;
  }
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKINNED_OUTLINE_FRAG = /* glsl */ `
uniform vec3 uOutlineColor;

void main() {
  gl_FragColor = vec4(uOutlineColor, 1.0);
}
`;

interface FlashMaterialState {
  material: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
}

export interface LoadedMechaInstance {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: THREE.AnimationAction[];
  outlineMaterials: THREE.Material[];
  attachWeaponHint: {
    rightHandPos: THREE.Vector3;
    backPos: THREE.Vector3;
    headPos: THREE.Vector3;
  };
  hasHumanoidRig: boolean;
  getRightHandPosIn(parent: THREE.Object3D, out: THREE.Vector3): boolean;
  /** Returns lowest posed foot/knee contact delta Y relative to y=0 ground (for exact floor snapping!). */
  getLowestContactYIn(worldFloorY: number): number | null;
  applyBonePose(pose: BonePose): void;
  setFlash(active: boolean): void;
  setGhostTint(active: boolean): void;
  setInvulnGold(active: boolean): void;
  update(dt: number): void;
  dispose: () => void;
}

function getLinearLuminance(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function capOutlineColor(hex: number): THREE.Color {
  const color = new THREE.Color(hex);
  const lum = getLinearLuminance(color);
  if (lum > MAX_OUTLINE_LUMINANCE) {
    color.multiplyScalar(MAX_OUTLINE_LUMINANCE / lum);
  }
  const maxChannel = Math.max(color.r, color.g, color.b);
  if (maxChannel > MAX_OUTLINE_CHANNEL) {
    color.multiplyScalar(MAX_OUTLINE_CHANNEL / maxChannel);
  }
  return color;
}

function getDefaultSourceMaterial(raw: THREE.Material | THREE.Material[]): THREE.Material {
  return Array.isArray(raw) ? (raw[0] ?? new THREE.MeshStandardMaterial()) : raw;
}

function createHarmonizedMaterial(
  source: THREE.Material,
  palette: MechaPalette,
  matIndex: number,
  totalMats: number,
  hasVertexColors: boolean,
): THREE.MeshStandardMaterial | null {
  const std = source instanceof THREE.MeshStandardMaterial ? source : null;
  const legacyColor =
    'color' in source && source.color instanceof THREE.Color
      ? source.color
      : new THREE.Color(0xcccccc);
  const map =
    std?.map ??
    ('map' in source && source.map instanceof THREE.Texture ? source.map : null);
  const baseOpacity = std ? std.opacity : source.opacity;

  // Skip completely invisible helper meshes (e.g. blank alpha-0 parts).
  if (!map && baseOpacity < 0.02) {
    return null;
  }

  const primary = new THREE.Color(palette.primary);
  const secondary = new THREE.Color(palette.secondary);
  const trim = new THREE.Color(palette.trim);
  const white = new THREE.Color(0xffffff);
  const darkFrame = new THREE.Color(0x1e293b);

  const srcColor = std ? std.color : legacyColor;
  const srcLum = getLinearLuminance(srcColor);
  const srcEmissive = std ? std.emissive : new THREE.Color(0x000000);
  const srcEmissiveIntensity = std ? std.emissiveIntensity : 0;
  const emLum = getLinearLuminance(srcEmissive) * srcEmissiveIntensity;

  const targetColor = new THREE.Color();
  const targetEmissive = new THREE.Color(0x000000);
  let targetEmissiveIntensity = 0;
  let metalness = 0.6;
  let roughness = 0.32;

  if (map) {
    // Two-tone hero balance: preserve white/light main plates from the texture while gently accenting with the deity secondary color (NEVER pure monochrome dip!).
    if (totalMats <= 1) {
      targetColor.copy(primary).lerp(secondary, 0.22);
      metalness = 0.28;
      roughness = std?.roughnessMap ? 0.94 : 0.48;
    } else {
      const slot = matIndex % 4;
      if (slot === 0) {
        targetColor.copy(primary).lerp(white, 0.45);
        metalness = 0.26;
        roughness = std?.roughnessMap ? 0.94 : 0.48;
      } else if (slot === 1) {
        targetColor.copy(secondary).lerp(white, 0.34);
        metalness = 0.34;
        roughness = std?.roughnessMap ? 0.94 : 0.46;
      } else if (slot === 2) {
        targetColor.copy(primary).lerp(secondary, 0.28);
        metalness = 0.3;
        roughness = std?.roughnessMap ? 0.94 : 0.5;
      } else {
        targetColor.copy(trim).lerp(white, 0.36);
        metalness = 0.44;
        roughness = std?.roughnessMap ? 0.92 : 0.4;
      }
    }

    if (std?.emissiveMap) {
      targetEmissive.copy(secondary);
      targetEmissiveIntensity = 0.28;
    }
  } else {
    // Multi-part untextured models: classify by luminance, emission, and index for crisp contrast.
    const isEmissiveAccent = emLum > 0.22;
    const isDarkFrame = !isEmissiveAccent && srcLum < 0.08;
    const isBrightTrim =
      !isEmissiveAccent &&
      !isDarkFrame &&
      (srcLum > 0.42 || (matIndex % 5 === 4 && srcLum > 0.2));
    const isSecondaryPanel =
      !isEmissiveAccent &&
      !isDarkFrame &&
      !isBrightTrim &&
      (matIndex % 3 === 1 || (srcLum > 0.16 && srcLum <= 0.42 && matIndex % 2 === 1));

    const microShade = 0.92 + ((matIndex * 37) % 17) * 0.01;

    if (isEmissiveAccent) {
      targetColor.copy(trim);
      targetEmissive.copy(trim);
      targetEmissiveIntensity = 0.8;
      metalness = 0.35;
      roughness = 0.22;
    } else if (isDarkFrame) {
      targetColor.copy(darkFrame).lerp(primary, 0.22).lerp(secondary, 0.12);
      metalness = 0.78;
      roughness = 0.36;
    } else if (isBrightTrim) {
      targetColor.copy(trim).multiplyScalar(microShade);
      metalness = 0.82;
      roughness = 0.24;
    } else if (isSecondaryPanel) {
      targetColor.copy(secondary).multiplyScalar(microShade);
      metalness = 0.64;
      roughness = 0.3;
    } else {
      targetColor.copy(primary).multiplyScalar(microShade);
      metalness = 0.58;
      roughness = 0.32;
    }
  }

  const harmonized = new THREE.MeshStandardMaterial({
    name: `${source.name || 'mat'}_harmonized`,
    color: targetColor,
    emissive: targetEmissive,
    emissiveIntensity: targetEmissiveIntensity,
    metalness: std?.metalnessMap ? 0.85 : metalness,
    roughness,
    envMapIntensity: 0.82,
    map,
    normalMap: std?.normalMap ?? null,
    roughnessMap: std?.roughnessMap ?? null,
    metalnessMap: std?.metalnessMap ?? null,
    aoMap: std?.aoMap ?? null,
    aoMapIntensity: std?.aoMapIntensity ?? 1.0,
    emissiveMap: std?.emissiveMap ?? null,
    alphaMap: std?.alphaMap ?? null,
    alphaTest: std?.alphaTest ?? 0,
    side: source.side,
    vertexColors: hasVertexColors && source.vertexColors,
    // Force opaque on untextured armor to eliminate Sketchfab transmission export artifacts.
    transparent: Boolean(map && std?.transparent && baseOpacity < 0.99),
    opacity: map && std?.transparent ? baseOpacity : 1.0,
    depthWrite: !(map && std?.transparent && baseOpacity < 0.5),
  });

  if (std?.normalScale) {
    harmonized.normalScale.copy(std.normalScale);
  }

  return harmonized;
}

function createStaticOutlineMaterial(outlineColor: THREE.Color): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    name: 'mecha_outline_static',
    color: outlineColor.clone(),
    side: THREE.BackSide,
    toneMapped: true,
    depthWrite: true,
    fog: false,
  });
}

function createSkinnedOutlineMaterial(outlineColor: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'mecha_outline_skinned',
    vertexShader: SKINNED_OUTLINE_VERT,
    fragmentShader: SKINNED_OUTLINE_FRAG,
    uniforms: {
      uOutlineColor: { value: outlineColor.clone() },
      uOutlineWidth: { value: SKINNED_OUTLINE_WIDTH },
    },
    side: THREE.BackSide,
    toneMapped: true,
    depthWrite: true,
    fog: false,
  });
}

function computeAttachmentHints(
  root: THREE.Group,
  normBox: THREE.Box3,
): LoadedMechaInstance['attachWeaponHint'] {
  const size = new THREE.Vector3();
  normBox.getSize(size);
  const h = size.y > 1e-4 ? size.y : NORMALIZED_HEIGHT;
  const halfW = size.x * 0.5;
  const halfD = size.z * 0.5;

  // Facing +Z with +Y up => mecha's right side is -X.
  const rightHandPos = new THREE.Vector3(
    -Math.min(0.72, Math.max(0.42, halfW * 0.52)),
    h * 0.46,
    Math.min(0.42, Math.max(0.22, halfD * 0.36)),
  );
  const backPos = new THREE.Vector3(
    0,
    h * 0.64,
    -Math.min(0.42, Math.max(0.18, halfD * 0.34)),
  );
  const headPos = new THREE.Vector3(0, h * 0.87, 0.04);

  root.updateMatrixWorld(true);
  const worldPos = new THREE.Vector3();
  const localPos = new THREE.Vector3();

  let foundRightHand = false;
  let foundBack = false;
  let foundHead = false;

  root.traverse((obj) => {
    if (obj.userData.isOutline || !obj.name) return;
    if (!(obj instanceof THREE.Bone) && obj.type !== 'Object3D' && obj.type !== 'Group') return;

    const lower = obj.name.toLowerCase();

    if (
      !foundRightHand &&
      /(righthand|hand_r|hand\.r|r_hand|wrist_r|wrist\.r|r_wrist)/.test(lower)
    ) {
      obj.getWorldPosition(worldPos);
      localPos.copy(worldPos);
      root.worldToLocal(localPos);
      if (localPos.y > h * 0.22 && localPos.y < h * 0.78 && Math.abs(localPos.x) < 1.25) {
        rightHandPos.copy(localPos);
        foundRightHand = true;
      }
    }

    if (
      !foundBack &&
      /(backpack|wing_root|upperchest|spine2|spine_2|spine02)/.test(lower)
    ) {
      obj.getWorldPosition(worldPos);
      localPos.copy(worldPos);
      root.worldToLocal(localPos);
      if (localPos.y > h * 0.42 && localPos.y < h * 0.85 && Math.abs(localPos.x) < 0.45) {
        backPos.set(localPos.x, localPos.y, Math.min(localPos.z, -0.18));
        foundBack = true;
      }
    }

    if (!foundHead && /(^|[^a-z])head([^a-z]|$)/.test(lower)) {
      obj.getWorldPosition(worldPos);
      localPos.copy(worldPos);
      root.worldToLocal(localPos);
      if (localPos.y > h * 0.68 && localPos.y <= h * 1.05 && Math.abs(localPos.x) < 0.35) {
        headPos.copy(localPos);
        foundHead = true;
      }
    }
  });

  return { rightHandPos, backPos, headPos };
}

export class MechaModelBank {
  private readonly loader = new GLTFLoader();
  private readonly gltfByUrl = new Map<string, GLTF>();
  private readonly inflightByUrl = new Map<string, Promise<GLTF>>();
  private preloadPromise: Promise<void> | null = null;

  public preloadAll(): Promise<void> {
    if (this.preloadPromise) {
      return this.preloadPromise;
    }

    const uniqueUrls = Array.from(
      new Set(Object.values(MODEL_SPECS).map((spec) => spec.url)),
    );

    this.preloadPromise = Promise.allSettled(
      uniqueUrls.map((url) => this.loadUrl(url)),
    ).then((results) => {
      let loadedCount = 0;
      results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          loadedCount += 1;
        } else {
          console.warn(
            `[MechaModelBank] Failed to load ${uniqueUrls[idx]}:`,
            result.reason,
          );
        }
      });
      console.info(
        `[MechaModelBank] Preload complete (${loadedCount}/${uniqueUrls.length} unique GLBs ready).`,
      );
    });

    return this.preloadPromise;
  }

  public hasModel(family: DeityFamily): boolean {
    const spec = MODEL_SPECS[family];
    return this.gltfByUrl.has(spec.url);
  }

  public instantiate(family: DeityFamily): LoadedMechaInstance | null {
    const spec = MODEL_SPECS[family];
    const gltf = this.gltfByUrl.get(spec.url);
    if (!gltf) {
      return null;
    }

    const palette = PALETTES[family];
    const outlineColor = capOutlineColor(palette.outline);

    const root = new THREE.Group();
    root.name = `mecha_${family}`;

    // SkeletonUtils.clone preserves SkinnedMesh skeletons & bindMatrices safely.
    const model = SkeletonUtils.clone(gltf.scene);
    model.name = `mecha_${family}_model`;
    if (spec.yawOffset) {
      model.rotation.y += spec.yawOffset;
    }
    root.add(model);

    // Normalize scale to exactly 2.35 units tall, centered X/Z = 0, feet at y = 0.
    root.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(model);
    if (!rawBox.isEmpty()) {
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      if (rawSize.y > 1e-5) {
        const scale = NORMALIZED_HEIGHT / rawSize.y;
        model.scale.multiplyScalar(scale);
        model.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        model.position.x -= scaledCenter.x;
        model.position.y -= scaledBox.min.y;
        model.position.z -= scaledCenter.z;
        root.updateMatrixWorld(true);
      }
    }

    const normBox = new THREE.Box3().setFromObject(root);

    // Collect source meshes first so adding outline siblings never mutates traversal.
    const meshes: THREE.Mesh[] = [];
    const uniqueMaterialKeys: THREE.Material[] = [];
    const matKeyToIndex = new Map<THREE.Material, number>();

    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshes.push(obj);
        const srcMat = getDefaultSourceMaterial(obj.material);
        if (!matKeyToIndex.has(srcMat)) {
          matKeyToIndex.set(srcMat, uniqueMaterialKeys.length);
          uniqueMaterialKeys.push(srcMat);
        }
      }
    });

    const totalMats = uniqueMaterialKeys.length;
    const ownedBodyMaterials: THREE.MeshStandardMaterial[] = [];
    const flashStates: FlashMaterialState[] = [];
    const outlineMaterials: THREE.Material[] = [];
    const invulnGoldMeshes: THREE.Mesh[] = [];
    const matCache = new Map<string, THREE.MeshStandardMaterial | null>();

    let staticOutlineMat: THREE.MeshBasicMaterial | null = null;
    let skinnedOutlineMat: THREE.ShaderMaterial | null = null;
    let goldStaticMat: THREE.MeshBasicMaterial | null = null;
    let goldSkinnedMat: THREE.ShaderMaterial | null = null;

    const getStaticOutlineMat = (): THREE.MeshBasicMaterial => {
      if (!staticOutlineMat) {
        staticOutlineMat = createStaticOutlineMaterial(outlineColor);
        outlineMaterials.push(staticOutlineMat);
      }
      return staticOutlineMat;
    };

    const getSkinnedOutlineMat = (): THREE.ShaderMaterial => {
      if (!skinnedOutlineMat) {
        skinnedOutlineMat = createSkinnedOutlineMaterial(outlineColor);
        outlineMaterials.push(skinnedOutlineMat);
      }
      return skinnedOutlineMat;
    };

    const bboxCenter = new THREE.Vector3();

    for (const mesh of meshes) {
      const srcMat = getDefaultSourceMaterial(mesh.material);
      const matIndex = matKeyToIndex.get(srcMat) ?? 0;
      const hasVertexColors = Boolean(mesh.geometry.getAttribute('color'));
      const cacheKey = `${matIndex}_${hasVertexColors ? 1 : 0}`;

      let harmonized = matCache.get(cacheKey);
      if (harmonized === undefined) {
        harmonized = createHarmonizedMaterial(
          srcMat,
          palette,
          matIndex,
          totalMats,
          hasVertexColors,
        );
        matCache.set(cacheKey, harmonized);
        if (harmonized) {
          ownedBodyMaterials.push(harmonized);
          flashStates.push({
            material: harmonized,
            baseEmissive: harmonized.emissive.clone(),
            baseEmissiveIntensity: harmonized.emissiveIntensity,
          });
        }
      }

      if (!harmonized) {
        mesh.visible = false;
        continue;
      }

      mesh.material = harmonized;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (mesh instanceof THREE.SkinnedMesh) {
        mesh.frustumCulled = false;
      }
      // Golden contour silhouette ONLY for 1.0s post-wakeup invulnerability (hidden by default!)
      let goldMesh: THREE.Mesh;
      if (mesh instanceof THREE.SkinnedMesh) {
        if (!goldSkinnedMat) {
          goldSkinnedMat = createSkinnedOutlineMaterial(new THREE.Color(0xfde047));
          outlineMaterials.push(goldSkinnedMat);
        }
        const sm = new THREE.SkinnedMesh(mesh.geometry, goldSkinnedMat);
        sm.bind(mesh.skeleton, mesh.bindMatrix);
        sm.frustumCulled = false;
        goldMesh = sm;
      } else {
        if (!goldStaticMat) {
          goldStaticMat = createStaticOutlineMaterial(new THREE.Color(0xfde047));
          outlineMaterials.push(goldStaticMat);
        }
        goldMesh = new THREE.Mesh(mesh.geometry, goldStaticMat);
      }
      goldMesh.name = '__invuln_gold_outline__';
      goldMesh.visible = false;
      goldMesh.castShadow = false;
      goldMesh.receiveShadow = false;
      if (mesh.parent) {
        goldMesh.position.copy(mesh.position);
        goldMesh.quaternion.copy(mesh.quaternion);
        if (!(mesh instanceof THREE.SkinnedMesh)) {
          goldMesh.scale.copy(mesh.scale).multiplyScalar(1.032);
        } else {
          goldMesh.scale.copy(mesh.scale);
        }
        mesh.parent.add(goldMesh);
      }
      invulnGoldMeshes.push(goldMesh);
      void getStaticOutlineMat;
      void getSkinnedOutlineMat;
      void bboxCenter;
    }

    // Set up animations when clips exist (e.g. zeus.glb).
    let mixer: THREE.AnimationMixer | null = null;
    const actions: THREE.AnimationAction[] = [];
    if (gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      let idleAction: THREE.AnimationAction | null = null;
      for (const clip of gltf.animations) {
        const action = mixer.clipAction(clip);
        actions.push(action);
        if (!idleAction && /idle/i.test(clip.name)) {
          idleAction = action;
        }
      }
      const startAction = idleAction ?? actions[0];
      if (startAction) {
        startAction.play();
      }
    }

    const attachWeaponHint = computeAttachmentHints(root, normBox);

    // Discover humanoid bones for procedural fighting-stance posing when no AnimationClips exist (e.g. mortal.glb!)
    interface BoneBind {
      bone: THREE.Object3D;
      restQuat: THREE.Quaternion;
    }
    const findBone = (pattern: RegExp): BoneBind | null => {
      let found: THREE.Object3D | null = null;
      model.traverse((obj) => {
        if (!found && pattern.test(obj.name) && !/_end$/i.test(obj.name) && !(obj instanceof THREE.Mesh)) {
          found = obj;
        }
      });
      return found ? { bone: found, restQuat: (found as THREE.Object3D).quaternion.clone() } : null;
    };

    const boneLeftArm = !mixer ? findBone(/(?:^|_)LeftArm(?:_|$|\d)/i) : null;
    const boneRightArm = !mixer ? findBone(/(?:^|_)RightArm(?:_|$|\d)/i) : null;
    const boneLeftFore = !mixer ? findBone(/(?:^|_)LeftForeArm(?:_|$|\d)/i) : null;
    const boneRightFore = !mixer ? findBone(/(?:^|_)RightForeArm(?:_|$|\d)/i) : null;
    const boneLeftUpLeg = !mixer ? findBone(/(?:^|_)LeftUpLeg(?:_|$|\d)/i) : null;
    const boneRightUpLeg = !mixer ? findBone(/(?:^|_)RightUpLeg(?:_|$|\d)/i) : null;
    const boneLeftLeg = !mixer ? findBone(/(?:^|_)LeftLeg(?!Armor)(?:_|$|\d)/i) : null;
    const boneRightLeg = !mixer ? findBone(/(?:^|_)RightLeg(?!Armor)(?:_|$|\d)/i) : null;
    const boneLeftFoot = !mixer ? findBone(/(?:^|_)LeftFoot(?:_|$|\d)/i) : null;
    const boneRightFoot = !mixer ? findBone(/(?:^|_)RightFoot(?:_|$|\d)/i) : null;
    const boneLeftToe = !mixer ? findBone(/(?:^|_)LeftToeBase(?:_|$|\d)/i) : null;
    const boneRightToe = !mixer ? findBone(/(?:^|_)RightToeBase(?:_|$|\d)/i) : null;
    const boneLForeSkirt = !mixer ? findBone(/(?:^|_)PelvisLeftForeSkirt(?:_|$|\d)/i) : null;
    const boneRForeSkirt = !mixer ? findBone(/(?:^|_)PelvisRightForeSkirt(?:_|$|\d)/i) : null;
    const boneLBackSkirt = !mixer ? findBone(/(?:^|_)PelvisLeftBackSkirt(?:_|$|\d)/i) : null;
    const boneRBackSkirt = !mixer ? findBone(/(?:^|_)PelvisRightBackSkirt(?:_|$|\d)/i) : null;
    const boneSpine = !mixer ? findBone(/(?:^|_)Spine1?(?:_|$|\d)/i) : null;
    const boneRightHandSocket =
      findBone(/RightHandWeaponPoint/i)?.bone ??
      findBone(/(?:^|_)RightHand(?:_|$|\d)/i)?.bone ??
      null;
    const hasHumanoidRig = Boolean(boneLeftArm && boneRightArm);

    const _parentWorldQ = new THREE.Quaternion();
    const _deltaWorldQ = new THREE.Quaternion();
    const _axis = new THREE.Vector3();
    const _tmpVec = new THREE.Vector3();

    const applyWorldDelta = (entry: BoneBind | null, eulerX: number, eulerY: number, eulerZ: number): void => {
      if (!entry) return;
      const b = entry.bone;
      b.quaternion.copy(entry.restQuat);
      if (!b.parent) return;
      b.parent.updateWorldMatrix(true, false);
      b.parent.getWorldQuaternion(_parentWorldQ);
      // Build delta in root-space so +/-X/Y/Z always match character facing (+Z = forward, -X = right, +Y = up)!
      root.getWorldQuaternion(_deltaWorldQ);
      const rootInv = _deltaWorldQ.clone().invert();
      const parentLocalToRoot = _parentWorldQ.clone().premultiply(rootInv);

      const qX = new THREE.Quaternion().setFromAxisAngle(_axis.set(1, 0, 0), eulerX);
      const qY = new THREE.Quaternion().setFromAxisAngle(_axis.set(0, 1, 0), eulerY);
      const qZ = new THREE.Quaternion().setFromAxisAngle(_axis.set(0, 0, 1), eulerZ);
      const worldDelta = qY.multiply(qX).multiply(qZ);

      const localDelta = parentLocalToRoot.clone().invert().multiply(worldDelta).multiply(parentLocalToRoot);
      b.quaternion.premultiply(localDelta);
    };

    let flashing = false;
    let ghosted = false;
    let goldInvuln = false;
    let disposed = false;

    const applyBonePose = (pose: BonePose): void => {
      if (disposed || !hasHumanoidRig) return;
      applyWorldDelta(boneSpine, pose.spineX, pose.spineY, 0);
      applyWorldDelta(boneLeftArm, pose.lArmX, pose.lArmY ?? 0, pose.lArmZ);
      applyWorldDelta(boneRightArm, pose.rArmX, pose.rArmY ?? 0, pose.rArmZ);
      applyWorldDelta(boneLeftFore, pose.lForeX, pose.lForeY ?? 0, 0);
      applyWorldDelta(boneRightFore, pose.rForeX, pose.rForeY ?? 0, 0);
      applyWorldDelta(boneLeftUpLeg, pose.lLegX, 0, pose.lLegZ);
      applyWorldDelta(boneRightUpLeg, pose.rLegX, 0, pose.rLegZ);
      applyWorldDelta(boneLeftLeg, pose.lKneeX, 0, 0);
      applyWorldDelta(boneRightLeg, pose.rKneeX, 0, 0);
      // Dynamically lift front/back pelvis skirts with thigh swing so legs & knee joints move cleanly with zero clipping!
      applyWorldDelta(boneLForeSkirt, Math.min(0, pose.lLegX) * 0.72, 0, 0);
      applyWorldDelta(boneRForeSkirt, Math.min(0, pose.rLegX) * 0.72, 0, 0);
      applyWorldDelta(boneLBackSkirt, Math.max(0, pose.lLegX) * 0.68, 0, 0);
      applyWorldDelta(boneRBackSkirt, Math.max(0, pose.rLegX) * 0.68, 0, 0);
      // Keep both feet planted flat with subtle toe roll on stride push-off!
      applyWorldDelta(boneLeftFoot, -(pose.lLegX + pose.lKneeX) * 0.76, 0, -pose.lLegZ * 0.9);
      applyWorldDelta(boneRightFoot, -(pose.rLegX + pose.rKneeX) * 0.76, 0, -pose.rLegZ * 0.9);
      applyWorldDelta(boneLeftToe, Math.max(0, pose.lLegX - 0.1) * -0.45, 0, 0);
      applyWorldDelta(boneRightToe, Math.max(0, pose.rLegX - 0.1) * -0.45, 0, 0);
      root.updateMatrixWorld(true);
    };

    // Measure resting ankle/knee thickness above ground so posed floor snapping stays millimeter-accurate!
    root.updateMatrixWorld(true);
    let restFootOffset = 0.11;
    let restKneeOffset = 0.085;
    if (boneLeftFoot && boneRightFoot) {
      const lf = new THREE.Vector3();
      const rf = new THREE.Vector3();
      boneLeftFoot.bone.getWorldPosition(lf);
      boneRightFoot.bone.getWorldPosition(rf);
      const minFoot = Math.min(lf.y, rf.y);
      if (minFoot > 0.02 && minFoot < 0.35) restFootOffset = minFoot;
    }

    const getLowestContactYIn = (worldFloorY: number): number | null => {
      if (disposed || !hasHumanoidRig) return null;
      let minY = Infinity;
      const sample = (b: BoneBind | null, pad: number) => {
        if (!b) return;
        b.bone.getWorldPosition(_tmpVec);
        const y = _tmpVec.y - pad - worldFloorY;
        if (y < minY) minY = y;
      };
      sample(boneLeftFoot, restFootOffset);
      sample(boneRightFoot, restFootOffset);
      sample(boneLeftLeg, restKneeOffset);
      sample(boneRightLeg, restKneeOffset);
      return Number.isFinite(minY) ? minY : null;
    };

    const getRightHandPosIn = (parent: THREE.Object3D, out: THREE.Vector3): boolean => {
      if (disposed || !boneRightHandSocket) return false;
      boneRightHandSocket.getWorldPosition(_tmpVec);
      out.copy(_tmpVec);
      parent.worldToLocal(out);
      return true;
    };

    if (hasHumanoidRig) {
      // Immediately drop out of T-pose into clean, upright, balanced Gunpla stance on frame 0!
      applyBonePose({
        lArmX: -0.18, lArmZ: -1.32, rArmX: -0.26, rArmZ: 1.32,
        lForeX: -0.72, rForeX: -0.66, lLegX: -0.08, rLegX: 0.06,
        lLegZ: 0.105, rLegZ: -0.105, lKneeX: 0.16, rKneeX: 0.14,
        spineX: -0.02, spineY: -0.14,
      });
    }

    const applyEmissiveState = (): void => {
      for (const state of flashStates) {
        if (flashing) {
          state.material.emissive.copy(HIT_FLASH_COLOR);
          state.material.emissiveIntensity = HIT_FLASH_INTENSITY;
        } else if (ghosted) {
          state.material.emissive.setHex(0x581c87);
          state.material.emissiveIntensity = 0.58;
        } else {
          state.material.emissive.copy(state.baseEmissive);
          state.material.emissiveIntensity = state.baseEmissiveIntensity;
        }
      }
    };

    const setGhostTint = (active: boolean): void => {
      if (disposed || active === ghosted) return;
      ghosted = active;
      for (const state of flashStates) {
        const mat = state.material;
        if (active) {
          mat.transparent = true;
          mat.opacity = 0.72;
          mat.depthWrite = true;
        } else {
          mat.transparent = false;
          mat.opacity = 1.0;
        }
        mat.needsUpdate = true;
      }
      applyEmissiveState();
    };

    const setInvulnGold = (active: boolean): void => {
      if (disposed || active === goldInvuln) return;
      goldInvuln = active;
      for (const m of invulnGoldMeshes) {
        m.visible = active;
      }
    };

    const setFlash = (active: boolean): void => {
      if (disposed || active === flashing) return;
      flashing = active;
      applyEmissiveState();
    };

    const update = (dt: number): void => {
      if (disposed || !mixer) return;
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
      if (safeDt > 0) {
        mixer.update(safeDt);
      }
    };

    const dispose = (): void => {
      if (disposed) return;
      disposed = true;
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
      }
      for (const mat of ownedBodyMaterials) {
        mat.dispose();
      }
      for (const mat of outlineMaterials) {
        mat.dispose();
      }
      ownedBodyMaterials.length = 0;
      outlineMaterials.length = 0;
      flashStates.length = 0;
      actions.length = 0;
    };

    return {
      root,
      mixer,
      actions,
      outlineMaterials,
      attachWeaponHint,
      hasHumanoidRig,
      getRightHandPosIn,
      getLowestContactYIn,
      applyBonePose,
      setFlash,
      setGhostTint,
      setInvulnGold,
      update,
      dispose,
    };
  }

  private loadUrl(url: string): Promise<GLTF> {
    const cached = this.gltfByUrl.get(url);
    if (cached) {
      return Promise.resolve(cached);
    }
    const inflight = this.inflightByUrl.get(url);
    if (inflight) {
      return inflight;
    }

    const promise = new Promise<GLTF>((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          this.gltfByUrl.set(url, gltf);
          this.inflightByUrl.delete(url);
          this.logGltfSummary(url, gltf);
          resolve(gltf);
        },
        undefined,
        (err) => {
          this.inflightByUrl.delete(url);
          reject(err);
        },
      );
    });

    this.inflightByUrl.set(url, promise);
    return promise;
  }

  private logGltfSummary(url: string, gltf: GLTF): void {
    const meshNames: string[] = [];
    const matNames = new Set<string>();
    let skinnedCount = 0;

    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshNames.push(obj.name || '(unnamed)');
        if (obj instanceof THREE.SkinnedMesh) {
          skinnedCount += 1;
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          matNames.add(m.name || '(unnamed)');
        }
      }
    });

    const animNames = gltf.animations.map((a) => a.name || '(unnamed)');
    const formatSample = (items: string[], max = 6): string =>
      items.length <= max
        ? items.join(', ')
        : `${items.slice(0, max).join(', ')} (+${items.length - max} more)`;

    console.info(
      `[MechaModelBank] Loaded ${url} | meshes(${meshNames.length}, skinned:${skinnedCount}): [${formatSample(meshNames)}] | materials(${matNames.size}): [${formatSample(Array.from(matNames))}] | animations(${animNames.length}): [${animNames.join(', ') || 'none'}]`,
    );
  }
}
