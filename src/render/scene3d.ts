import * as THREE from 'three';
import { ARENA_RADIUS, FORMS, SKILLS } from '../sim/data';
import type {
  ClashAnchorSlot,
  ClashState,
  DeityFamily,
  FighterState,
  FormId,
  LightningHazard,
  ModelHitbox,
  Projectile,
  SimEvent,
  SummonMinion,
} from '../sim/types';
import { blendCombatPose, evaluateClashPose, evaluateCombatPose, type CombatPoseOutput } from './combatChoreography';
import { MechaModelBank, type LoadedMechaInstance } from './glbLoader';
import { PostFX } from './postfx';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import {
  buildDeityWeapon,
  buildEvolutionArmorModules,
  type ArmorModulePart,
  type ArmorModuleSet,
  type WeaponBuildResult,
} from './weapons';

interface FighterRig {
  root: THREE.Group;
  body: THREE.Group;
  glbRoot: THREE.Group;
  glbInstance: LoadedMechaInstance | null;
  glbFamily: DeityFamily | null;
  proceduralParts: THREE.Object3D[];
  customWeaponMount: THREE.Group;
  customWeapon: WeaponBuildResult | null;
  customWeaponFamily: DeityFamily | null;
  hiltParryGlow: THREE.Sprite;
  hiltParryLight: THREE.PointLight;
  weaponTipLocalZ: number;
  prevTipWorld: THREE.Vector3 | null;
  armorMount: THREE.Group;
  armorModules: ArmorModuleSet | null;
  armorKey: string;
  armorSnapFlags: boolean[];
  armorWingVelL: number;
  armorWingVelR: number;
  armorWingAngleL: number;
  armorWingAngleR: number;
  armorWingDroopL: number;
  armorWingDroopR: number;
  armorWingDroopVelL: number;
  armorWingDroopVelR: number;
  armorMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  emissiveMat: THREE.MeshBasicMaterial;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMortal: THREE.Group;
  weaponFire: THREE.Group;
  weaponThunder: THREE.Group;
  weaponWater: THREE.Group;
  weaponWitch: THREE.Group;
  weaponAuras: Record<DeityFamily, THREE.Mesh>;
  weaponMat: THREE.MeshBasicMaterial;
  weaponAuraMat: THREE.MeshBasicMaterial;
  weaponSecondaryMat: THREE.MeshBasicMaterial;
  weaponCoil: THREE.Group;
  witchLantern: THREE.Group;
  waterCore: THREE.Mesh;
  vFinMortal: THREE.Group;
  vFinFire: THREE.Group;
  vFinThunder: THREE.Group;
  vFinWater: THREE.Group;
  vFinWitch: THREE.Group;
  halo: THREE.Mesh;
  solarCrown: THREE.Group;
  thunderWheel: THREE.Group;
  waveCrown: THREE.Group;
  moonWheel: THREE.Group;
  wingsGroup: THREE.Group;
  wingFeathersL: { pivot: THREE.Group; baseSpread: number; baseSweep: number; spread: number; sweep: number; velSpread: number; velSweep: number }[];
  wingFeathersR: { pivot: THREE.Group; baseSpread: number; baseSweep: number; spread: number; sweep: number; velSpread: number; velSweep: number }[];
  wingInnerMat: THREE.MeshBasicMaterial;
  wingOuterMat: THREE.MeshBasicMaterial;
  orbitOrbs: THREE.Group;
  groundRune: THREE.Mesh;
  groundRuneMat: THREE.MeshBasicMaterial;
  coreGlow: THREE.Sprite;
  coreGlowMat: THREE.SpriteMaterial;
  thrusterMat: THREE.SpriteMaterial;
  thrusterL: THREE.Sprite;
  thrusterR: THREE.Sprite;
  shieldDome: THREE.Mesh;
  qtePillar: THREE.Mesh;
  qtePillarMat: THREE.MeshBasicMaterial;
  evoSealGroup: THREE.Group;
  evoSealMat: THREE.MeshBasicMaterial;
  fighterLight: THREE.PointLight;
  currentForm: FormId;
  prevState: string;
  lastSlashFiredSkill: string;
  lastSlashFrame: number;
  lastPose: CombatPoseOutput | null;
  lastAttackSkill: FighterState['activeSkill'];
  ambientTimer: number;
  boltTimer: number;
}

interface HazardVisual {
  group: THREE.Group;
  runePlane: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  dome: THREE.Mesh;
  domeMat: THREE.MeshBasicMaterial;
  boltTimer: number;
}

interface MinionVisual {
  group: THREE.Group;
  body: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  scytheArm: THREE.Group;
  scytheMat: THREE.MeshBasicMaterial;
  soulRing: THREE.Mesh;
  soulRingMat: THREE.MeshBasicMaterial;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface PillarFx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseRadius: number;
}

interface SlashArcFx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spinSpeed: number;
  fighterId?: string;
  yaw: number;
  forwardBias: number;
  heightBias: number;
}

interface LightningBoltFx {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface FloatingShard {
  mesh: THREE.Mesh;
  baseY: number;
  speed: number;
  phase: number;
}

export class Scene3D {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  private rigs = new Map<string, FighterRig>();
  private projMeshes = new Map<number, THREE.Group>();
  private hazardMeshes = new Map<number, HazardVisual>();
  private minionMeshes = new Map<number, MinionVisual>();
  private tex: ProceduralTextures;
  private postfx: PostFX;
  private modelBank = new MechaModelBank();
  private arenaSeal!: THREE.Mesh;
  private deitySpirit!: THREE.Group;
  private deitySpiritMat!: THREE.MeshBasicMaterial;
  private spiritMergedBurstDone = false;
  private lastCineKey = '';
  private targetRing: THREE.Mesh;
  private modelHitboxes = new Map<string, ModelHitbox>();

  public getModelHitboxes(): Map<string, ModelHitbox> {
    return this.modelHitboxes;
  }
  private flashLight: THREE.PointLight;
  private flashLightIntensity = 0;
  private fovPunch = 0;

  private orbitalRingA!: THREE.Mesh;
  private orbitalRingB!: THREE.Mesh;
  private pylonHalos: THREE.Mesh[] = [];
  private shards: FloatingShard[] = [];

  private particles: BurstParticle[] = [];
  private rings: ShockRing[] = [];
  private pillars: PillarFx[] = [];
  private slashes: SlashArcFx[] = [];
  private bolts: LightningBoltFx[] = [];

  private particleGeo = new THREE.OctahedronGeometry(0.11, 0);
  private shockShellGeo = new THREE.SphereGeometry(0.36, 16, 12);
  private shockShells: { mesh: THREE.Mesh; life: number; maxLife: number; maxScale: number }[] = [];
  private fxSprites: {
    sprite: THREE.Sprite;
    vx: number;
    vy: number;
    vz: number;
    gravity: number;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
    startOpacity: number;
    rotSpeed: number;
    targetX?: number;
    targetY?: number;
    targetZ?: number;
  }[] = [];
  private fxDecals: {
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
    spinSpeed: number;
  }[] = [];
  private fxRibbons: {
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    spinSpeed: number;
  }[] = [];
  private decalGeo = new THREE.PlaneGeometry(2.0, 2.0);
  private ringGeo = new THREE.PlaneGeometry(2.05, 2.05);
  private pillarGeo = new THREE.CylinderGeometry(0.85, 1.28, 24, 24, 1, true);
  private slashGeo = new THREE.PlaneGeometry(3.85, 3.85);
  private camPos = new THREE.Vector3(0, 6.2, -14.8);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private camAnchorPx = 0;
  private camAnchorPz = 0;
  private camAnchorTx = 0;
  private camAnchorTz = 0;
  private camAnchorInit = false;
  private clock = 0;

  /** Camera mode toggle (D-Pad Up / key C): 'locked' (classic fight cam) vs 'free' (360° orbit inspection cam). */
  public cameraMode: 'locked' | 'free' = 'locked';
  private freeYaw = Math.PI;
  private freePitch = 0.24;
  private freeDist = 6.2;
  private freeLookOffset = new THREE.Vector3(0, 0, 0);
  private freeOrbitEngaged = false;
  private isDraggingCam = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private readonly baseFov = 52;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc2cedc);
    this.scene.fog = new THREE.FogExp2(0xc2cedc, 0.0095);

    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.1, 190);
    this.camera.position.copy(this.camPos);

    this.tex = createProceduralTextures();
    this.postfx = new PostFX(this.renderer, this.scene, this.camera, window.innerWidth, window.innerHeight);

    this.buildLights();
    this.buildArena();
    this.buildDeitySpirit();
    void this.modelBank.preloadAll();

    this.flashLight = new THREE.PointLight(0xfde047, 0, 60);
    this.flashLight.position.set(0, 6, 0);
    this.scene.add(this.flashLight);

    const tGeo = new THREE.RingGeometry(0.76, 0.92, 6);
    const tMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.58,
    });
    this.targetRing = new THREE.Mesh(tGeo, tMat);
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.08;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    window.addEventListener('resize', this.onResize);

    // Mouse drag / wheel controls when in Free Camera mode
    canvas.addEventListener('pointerdown', (e) => {
      if (this.cameraMode !== 'free') return;
      this.isDraggingCam = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.isDraggingCam || this.cameraMode !== 'free') return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
        this.freeOrbitEngaged = true;
      }
      this.freeYaw -= dx * 0.008;
      this.freePitch = Math.max(-0.32, Math.min(1.22, this.freePitch + dy * 0.006));
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      this.isDraggingCam = false;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.cameraMode !== 'free') return;
        this.freeDist = Math.max(3.2, Math.min(16.0, this.freeDist + e.deltaY * 0.005));
      },
      { passive: true },
    );
  }

  public toggleCameraMode(playerPos?: { x: number; y: number; z: number }): 'locked' | 'free' {
    this.cameraMode = this.cameraMode === 'locked' ? 'free' : 'locked';
    if (this.cameraMode === 'free') {
      // Preserve the EXACT current camera position, angle, pitch, and distance (ZERO jump / ZERO zoom!)
      // Center smoothly onto the character as soon as the user orbits via right stick or mouse drag.
      const pivotX = playerPos ? playerPos.x : this.camLook.x;
      const pivotY = playerPos ? playerPos.y + 1.35 : this.camLook.y;
      const pivotZ = playerPos ? playerPos.z : this.camLook.z;
      const dx = this.camPos.x - pivotX;
      const dy = this.camPos.y - pivotY;
      const dz = this.camPos.z - pivotZ;
      const d = Math.hypot(dx, dy, dz) || 1;
      const horiz = Math.hypot(dx, dz) || 0.001;
      this.freeDist = d;
      this.freeYaw = Math.atan2(dx, dz);
      this.freePitch = Math.atan2(dy, horiz);
      this.freeLookOffset.set(this.camLook.x - pivotX, this.camLook.y - pivotY, this.camLook.z - pivotZ);
      this.freeOrbitEngaged = false;
    }
    return this.cameraMode;
  }

  public rotateFreeCamera(rx: number, ry: number, dt: number): void {
    if (this.cameraMode !== 'free') return;
    if (Math.abs(rx) > 0.05 || Math.abs(ry) > 0.05) {
      this.freeOrbitEngaged = true;
    }
    if (Math.abs(rx) > 0.05) this.freeYaw -= rx * 2.4 * dt;
    if (Math.abs(ry) > 0.05) this.freePitch = Math.max(-0.32, Math.min(1.22, this.freePitch + ry * 1.8 * dt));
  }

  /** Horizontal world-space yaw (+Z = 0, +X = +pi/2) matching the user's current camera look direction. */
  public getCameraForwardYaw(): number {
    const dx = this.camLook.x - this.camPos.x;
    const dz = this.camLook.z - this.camPos.z;
    if (Math.hypot(dx, dz) < 1e-4) return 0;
    return Math.atan2(dx, dz);
  }

  /** Keep every camera strictly inside the perimeter blast walls & columns; raise slightly when pushed inward! */
  private clampCameraInsideHangar(pos: THREE.Vector3): void {
    const maxCamR = ARENA_RADIUS + 5.8; // 19.3m (comfortably inside columns @ 22.7m & blast walls @ 23.5m)
    const r = Math.hypot(pos.x, pos.z);
    if (r > maxCamR) {
      const pullIn = r - maxCamR;
      const scale = maxCamR / r;
      pos.x *= scale;
      pos.z *= scale;
      pos.y = Math.min(11.8, pos.y + pullIn * 0.42);
    }
    pos.y = Math.max(0.65, Math.min(12.2, pos.y));
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postfx.setSize(w, h);
  };

  private buildLights(): void {
    // Bright, crisp sunlit/floodlit mecha test-base lighting (zero dark crushed shadows, zero neon glare!)
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x7b8794, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffaf2, 1.9);
    sun.position.set(18, 30, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xdbe6f2, 0.95);
    fill.position.set(-16, 14, 18);
    this.scene.add(fill);

    const backFill = new THREE.DirectionalLight(0xe2e8f0, 0.72);
    backFill.position.set(-10, 9, -22);
    this.scene.add(backFill);
  }

  private buildArena(): void {
    // === GREY-WHITE MILITARY MECHA BASE / HANGAR COMBAT ARENA ===
    const deckRepeat = 4;
    this.tex.mechaArmorMap.repeat.set(deckRepeat, deckRepeat);
    this.tex.mechaArmorBump.repeat.set(deckRepeat, deckRepeat);

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xd0d7df,
      map: this.tex.mechaArmorMap,
      bumpMap: this.tex.mechaArmorBump,
      bumpScale: 0.05,
      roughness: 0.72,
      metalness: 0.22,
    });
    const whiteConcreteMat = new THREE.MeshStandardMaterial({
      color: 0xdfe4ea,
      map: this.tex.mechaArmorMap,
      bumpMap: this.tex.mechaArmorBump,
      bumpScale: 0.03,
      roughness: 0.78,
      metalness: 0.12,
    });
    const midSteelMat = new THREE.MeshStandardMaterial({
      color: 0x8b97a6,
      roughness: 0.56,
      metalness: 0.48,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.52,
      metalness: 0.58,
    });
    const hazardAmberMat = new THREE.MeshStandardMaterial({
      color: 0xc2923a,
      roughness: 0.62,
      metalness: 0.18,
    });
    const lineSlateMat = new THREE.MeshBasicMaterial({
      color: 0x526071,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const bayLightMat = new THREE.MeshBasicMaterial({ color: 0xe2eef8 });

    // 1. Massive surrounding base hangar apron floor so arena sits firmly inside a real facility
    const outerApron = new THREE.Mesh(
      new THREE.CylinderGeometry(72, 72, 0.4, 32),
      new THREE.MeshStandardMaterial({ color: 0x9aa5b4, roughness: 0.85, metalness: 0.15 }),
    );
    outerApron.position.y = -1.25;
    outerApron.receiveShadow = true;
    this.scene.add(outerApron);

    // 2. Main raised octagonal titanium-concrete combat pad
    const coreDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.6, ARENA_RADIUS + 1.15, 1.05, 8),
      deckMat,
    );
    coreDeck.position.y = -0.525;
    coreDeck.receiveShadow = true;
    this.scene.add(coreDeck);

    // Stepped armored foundation apron around the pad
    const lowerBase = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 1.5, ARENA_RADIUS + 2.2, 0.75, 8),
      darkSteelMat,
    );
    lowerBase.position.y = -0.88;
    lowerBase.receiveShadow = true;
    this.scene.add(lowerBase);

    // Crisp painted tactical floor markings (zero magic glowing runes!)
    const padRings: [number, number, THREE.Material][] = [
      [2.85, 3.02, lineSlateMat],
      [7.4, 7.52, lineSlateMat],
      [ARENA_RADIUS - 0.35, ARENA_RADIUS - 0.08, hazardAmberMat],
      [ARENA_RADIUS - 0.06, ARENA_RADIUS + 0.06, lineSlateMat],
    ];
    for (const [rIn, rOut, mat] of padRings) {
      const m = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 48), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.015;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Center painted docking plate (subtle matte steel disc assigned to arenaSeal placeholder so anim loop stays safe)
    this.arenaSeal = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.24, 32),
      new THREE.MeshBasicMaterial({
        color: 0x64748b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.arenaSeal.rotation.x = -Math.PI / 2;
    this.arenaSeal.position.y = 0.018;
    this.scene.add(this.arenaSeal);

    // Clean painted crosshair axes & tactical quadrant ticks
    const spokeGeo = new THREE.PlaneGeometry(0.16, ARENA_RADIUS * 1.9);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(spokeGeo, lineSlateMat);
      spoke.rotation.x = -Math.PI / 2;
      spoke.rotation.z = (i / 4) * Math.PI;
      spoke.position.y = 0.012;
      this.scene.add(spoke);
    }

    // Alternating hazard caution blocks lining the octagonal deck edge
    for (let side = 0; side < 8; side++) {
      const a = (side / 8) * Math.PI * 2 + Math.PI / 8;
      const edgeR = ARENA_RADIUS + 0.2;
      const seg = new THREE.Group();
      seg.position.set(Math.cos(a) * edgeR, 0, Math.sin(a) * edgeR);
      seg.rotation.y = -a + Math.PI / 2;
      // Low beveled steel curb wall
      const curb = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.36, 0.65), midSteelMat);
      curb.position.y = 0.08;
      curb.castShadow = true;
      curb.receiveShadow = true;
      seg.add(curb);
      // Hazard bumper stripes along outer edge
      for (let k = -3; k <= 3; k += 2) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.68), hazardAmberMat);
        stripe.position.set(k * 1.25, 0.2, 0.02);
        seg.add(stripe);
      }
      this.scene.add(seg);
    }

    // 3. Eight Perimeter Blast Walls & Reinforced Hangar Bay Shutters (pushed out so cameras have ample clearance!)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dist = ARENA_RADIUS + 10.0;
      const bay = new THREE.Group();
      bay.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      bay.rotation.y = -a - Math.PI / 2;

      // Main white-grey armored blast wall (widened so adjacent bays seal tightly with zero gaps!)
      const wall = new THREE.Mesh(new THREE.BoxGeometry(19.0, 10.2, 1.4), whiteConcreteMat);
      wall.position.y = 4.1;
      wall.receiveShadow = true;
      wall.castShadow = true;
      bay.add(wall);

      // Recessed dark steel hangar bay shutter door on every other face
      if (i % 2 === 0) {
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(8.6, 6.8, 0.45), midSteelMat);
        doorFrame.position.set(0, 2.6, 0.62);
        bay.add(doorFrame);
        const door = new THREE.Mesh(new THREE.BoxGeometry(7.6, 6.1, 0.3), darkSteelMat);
        door.position.set(0, 2.35, 0.72);
        bay.add(door);
        // Horizontal shutter seams
        for (let r = 0; r < 5; r++) {
          const seam = new THREE.Mesh(new THREE.BoxGeometry(7.65, 0.08, 0.36), midSteelMat);
          seam.position.set(0, 0.1 + r * 1.25, 0.72);
          bay.add(seam);
        }
      } else {
        // Sloped observation balcony / maintenance deck window wall
        const deckLedge = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.42, 1.6), midSteelMat);
        deckLedge.position.set(0, 4.4, 1.15);
        bay.add(deckLedge);
        const windowBand = new THREE.Mesh(
          new THREE.BoxGeometry(9.6, 1.45, 0.2),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.22, metalness: 0.8 }),
        );
        windowBand.position.set(0, 5.5, 0.7);
        bay.add(windowBand);
        // Vertical mullions
        for (let m = -2; m <= 2; m++) {
          const mull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.55, 0.28), midSteelMat);
          mull.position.set(m * 2.1, 5.5, 0.72);
          bay.add(mull);
        }
      }

      // Base yellow safety bumper rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.38, 0.45), hazardAmberMat);
      rail.position.set(0, -0.35, 0.82);
      bay.add(rail);

      // Subtle cool-white upper hangar bay light strip
      const strip = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.26, 0.28), bayLightMat);
      strip.position.set(0, 7.6, 0.78);
      bay.add(strip);

      this.scene.add(bay);
    }

    // 4. Eight Heavy Grey-White Gantry Structural Columns framing the arena corners
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const dist = ARENA_RADIUS + 9.2;
      const col = new THREE.Group();
      col.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      col.rotation.y = -a;

      // Reinforced concrete footing plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.8), midSteelMat);
      plinth.position.y = 0.2;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      col.add(plinth);

      // Main white-grey armored pier
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.9, 13.5, 2.1), whiteConcreteMat);
      shaft.position.y = 7.4;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      col.add(shaft);

      // Angled mechanical buttress bracing pointing inward
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), darkSteelMat);
      brace.position.set(-1.35, 3.4, 0);
      brace.rotation.z = -0.34;
      col.add(brace);

      // Horizontal steel maintenance collar bands
      for (const yPos of [5.2, 9.6, 13.2]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.45, 2.45), midSteelMat);
        band.position.y = yPos;
        col.add(band);
      }

      // Vertical cool LED strip facing inward
      const ledColor = i % 2 === 0 ? 0xe0f2fe : 0xdbeafe;
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 6.2, 0.26),
        new THREE.MeshBasicMaterial({ color: ledColor }),
      );
      led.position.set(-1.02, 7.6, 0);
      col.add(led);

      // Small industrial caution beacon cap on top
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.24, 0.32),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xd97706 : 0x38bdf8 }),
      );
      beacon.position.set(0, 14.35, 0);
      col.add(beacon);
      this.pylonHalos.push(beacon);

      this.scene.add(col);
    }

    // 5. Overhead Steel Hangar Truss Gantries & Skylight Floodlight Banks
    for (let i = 0; i < 2; i++) {
      const span = new THREE.Mesh(new THREE.BoxGeometry(ARENA_RADIUS * 3.45, 0.85, 1.35), darkSteelMat);
      span.position.y = 14.1;
      span.rotation.y = i * Math.PI * 0.5 + Math.PI * 0.25;
      span.castShadow = true;
      this.scene.add(span);

      // Soft downward floodlight panels slung under the gantry
      for (const off of [-8.5, 0, 8.5]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.9), bayLightMat);
        const ang = i * Math.PI * 0.5 + Math.PI * 0.25;
        lamp.position.set(Math.cos(ang) * off, 13.56, Math.sin(ang) * off);
        lamp.rotation.y = -ang;
        this.scene.add(lamp);
      }
    }

    // Upper structural steel skylight ring (matched to widened perimeter walls!)
    this.orbitalRingA = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 8.6, 0.52, 6, 8),
      midSteelMat,
    );
    this.orbitalRingA.position.set(0, 13.9, 0);
    this.orbitalRingA.rotation.x = Math.PI / 2;
    this.orbitalRingA.rotation.z = Math.PI / 8;
    this.scene.add(this.orbitalRingA);

    this.orbitalRingB = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 5.0, 0.22, 6, 8),
      darkSteelMat,
    );
    this.orbitalRingB.position.set(0, 14.8, 0);
    this.orbitalRingB.rotation.x = Math.PI / 2;
    this.orbitalRingB.rotation.z = Math.PI / 8;
    this.scene.add(this.orbitalRingB);
  }

  private createRig(f: FighterState): FighterRig {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const glbRoot = new THREE.Group();
    body.add(glbRoot);

    const customWeaponMount = new THREE.Group();
    body.add(customWeaponMount);

    // Pure diffused blue glow sprite on sword hilt (NO hard sphere ball!)
    const hiltParryGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.tex.glowSpriteTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    hiltParryGlow.position.set(0, 0, 0.08);
    hiltParryGlow.scale.set(0.95, 0.95, 1);
    hiltParryGlow.visible = false;
    customWeaponMount.add(hiltParryGlow);

    const hiltParryLight = new THREE.PointLight(0x38bdf8, 0, 4.2);
    hiltParryLight.position.set(0, 0, 0.1);
    customWeaponMount.add(hiltParryLight);

    const armorMount = new THREE.Group();
    body.add(armorMount);

    const proceduralParts: THREE.Object3D[] = [];

    const form = FORMS[f.form];
    const teamTint = f.team === 0 ? 0x38bdf8 : 0xfb7185;
    const armorMat = new THREE.MeshStandardMaterial({
      color: form.primaryHex,
      map: this.tex.mechaArmorMap,
      bumpMap: this.tex.mechaArmorBump,
      bumpScale: 0.035,
      emissive: form.emissiveHex,
      emissiveIntensity: 0.38,
      roughness: 0.26,
      metalness: 0.76,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      map: this.tex.mechaArmorMap,
      bumpMap: this.tex.mechaArmorBump,
      bumpScale: 0.03,
      roughness: 0.36,
      metalness: 0.78,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: f.isPlayerControlled ? 0xfbbf24 : teamTint,
      emissive: f.isPlayerControlled ? 0xb45309 : teamTint,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.88,
    });
    const emissiveMat = new THREE.MeshBasicMaterial({ color: form.accentHex });

    // === HEROIC GUNDAM TORSO & WAIST ===
    const chestMain = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.56, 0.52), armorMat);
    chestMain.position.y = 1.56;
    chestMain.castShadow = true;
    body.add(chestMain);

    // Angled chest armor vents (classic Gundam chest!)
    for (const s of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), accentMat);
      vent.position.set(s * 0.24, 1.58, 0.26);
      vent.rotation.z = s * -0.14;
      body.add(vent);
    }

    // Glowing GN / Divine Reactor Core + additive volumetric halo sprite
    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), emissiveMat);
    chestCore.position.set(0, 1.56, 0.29);
    body.add(chestCore);

    const coreGlowMat = new THREE.SpriteMaterial({
      map: this.tex.glowSpriteTex,
      color: form.accentHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreGlow = new THREE.Sprite(coreGlowMat);
    coreGlow.position.set(0, 1.56, 0.34);
    coreGlow.scale.setScalar(0.45);
    body.add(coreGlow);

    // Collar guard
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.42), accentMat);
    collar.position.set(0, 1.88, -0.04);
    body.add(collar);

    // Tapered mechanical waist
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.34, 6), frameMat);
    waist.position.y = 1.15;
    body.add(waist);

    // Pelvis & Articulated Gundam Skirt Armor (4 plates!)
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.22, 0.42), accentMat);
    pelvis.position.y = 0.98;
    body.add(pelvis);

    const fSkirtGeo = new THREE.BoxGeometry(0.28, 0.36, 0.08);
    for (const s of [-1, 1]) {
      const fSkirt = new THREE.Mesh(fSkirtGeo, armorMat);
      fSkirt.position.set(s * 0.18, 0.86, 0.24);
      fSkirt.rotation.x = -0.22;
      body.add(fSkirt);

      const bSkirt = new THREE.Mesh(fSkirtGeo, armorMat);
      bSkirt.position.set(s * 0.18, 0.86, -0.24);
      bSkirt.rotation.x = 0.22;
      body.add(bSkirt);

      const sSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.34), accentMat);
      sSkirt.position.set(s * 0.38, 0.88, 0);
      sSkirt.rotation.z = s * 0.2;
      body.add(sSkirt);
    }

    // === HEROIC GUNDAM HEAD WITH EVOLUTION V-FIN ANTENNAS ===
    const head = new THREE.Group();
    head.position.set(0, 2.08, 0.02);
    body.add(head);

    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.38, 0.42), armorMat);
    helmet.castShadow = true;
    head.add(helmet);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.48), accentMat);
    crest.position.set(0, 0.18, -0.02);
    head.add(crest);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.1), emissiveMat);
    visor.position.set(0, 0.02, 0.2);
    head.add(visor);

    const chin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.1), accentMat);
    chin.position.set(0, -0.14, 0.2);
    head.add(chin);

    // Mortal V-Fin
    const vFinMortal = new THREE.Group();
    vFinMortal.position.set(0, 0.1, 0.22);
    for (const s of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.04), accentMat);
      blade.position.set(s * 0.22, 0.12, 0);
      blade.rotation.z = s * 0.5;
      vFinMortal.add(blade);
    }
    head.add(vFinMortal);

    // Prometheus Solar Crown V-Fin (3-blade blazing crown!)
    const vFinFire = new THREE.Group();
    vFinFire.position.set(0, 0.14, 0.22);
    for (const s of [-1, 1]) {
      const b1 = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.72, 4), emissiveMat);
      b1.position.set(s * 0.28, 0.2, 0);
      b1.rotation.z = s * -1.05;
      const b2 = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.48, 4), accentMat);
      b2.position.set(s * 0.18, 0.28, -0.02);
      b2.rotation.z = s * -0.52;
      vFinFire.add(b1, b2);
    }
    const sunGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), emissiveMat);
    sunGem.position.set(0, 0.12, 0.02);
    vFinFire.add(sunGem);
    vFinFire.visible = false;
    head.add(vFinFire);

    // Zeus Lightning Wing V-Fin (sharp sweeping thunder horns!)
    const vFinThunder = new THREE.Group();
    vFinThunder.position.set(0, 0.14, 0.22);
    for (const s of [-1, 1]) {
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.05), emissiveMat);
      h1.position.set(s * 0.34, 0.18, -0.02);
      h1.rotation.z = s * 0.55;
      const h2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.05), accentMat);
      h2.position.set(s * 0.2, 0.28, -0.05);
      h2.rotation.z = s * 1.1;
      vFinThunder.add(h1, h2);
    }
    vFinThunder.visible = false;
    head.add(vFinThunder);

    // Poseidon Wave-Crest Aqua Crown V-Fin (swept tidal crest + sea-pearl gem!)
    const vFinWater = new THREE.Group();
    vFinWater.position.set(0, 0.13, 0.21);
    const aquaFinMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const pearlGemMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc });
    for (const s of [-1, 1]) {
      // Sweeping lower wave wing
      const wLow = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.68, 4), aquaFinMat);
      wLow.position.set(s * 0.27, 0.14, -0.03);
      wLow.rotation.z = s * -1.16;
      wLow.rotation.y = s * -0.2;
      // Sweeping mid crest fin
      const wMid = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.56, 4), pearlGemMat);
      wMid.position.set(s * 0.21, 0.27, -0.05);
      wMid.rotation.z = s * -0.68;
      // Upright mini trident prong flanking brow
      const wTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.38, 4), accentMat);
      wTip.position.set(s * 0.11, 0.33, 0.0);
      wTip.rotation.z = s * -0.18;
      vFinWater.add(wLow, wMid, wTip);
    }
    const seaCrownCenter = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.44, 4), pearlGemMat);
    seaCrownCenter.position.set(0, 0.3, 0.02);
    const seaPearl = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), pearlGemMat);
    seaPearl.position.set(0, 0.1, 0.03);
    vFinWater.add(seaCrownCenter, seaPearl);
    vFinWater.visible = false;
    head.add(vFinWater);

    // Hecate Crescent-Moon Violet Horns V-Fin (sweeping astral moon crown + star gem!)
    const vFinWitch = new THREE.Group();
    vFinWitch.position.set(0, 0.15, 0.2);
    const witchHornMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
    const witchGlowMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
    // Main sweeping crescent moon halo crowning the forehead
    const moonCrest = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.038, 8, 22, Math.PI * 1.2),
      witchGlowMat,
    );
    moonCrest.position.set(0, 0.32, -0.02);
    moonCrest.rotation.z = Math.PI * 0.9;
    vFinWitch.add(moonCrest);
    for (const s of [-1, 1]) {
      // Swept curved violet outer horn segments
      const hornBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.058, 0.05), witchHornMat);
      hornBase.position.set(s * 0.24, 0.15, -0.02);
      hornBase.rotation.z = s * 0.62;
      const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.42, 4), witchGlowMat);
      hornTip.position.set(s * 0.39, 0.39, -0.03);
      hornTip.rotation.z = s * 0.22;
      vFinWitch.add(hornBase, hornTip);
    }
    const astralStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), witchGlowMat);
    astralStar.position.set(0, 0.31, 0.03);
    vFinWitch.add(astralStar);
    vFinWitch.visible = false;
    head.add(vFinWitch);

    // === ARMS WITH ANGULAR GUNDAM PAULDRONS & BOOSTER FOREARMS ===
    const buildArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.58, 1.72, 0);

      // Large angular mecha shoulder pauldron
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.56), armorMat);
      pauldron.position.set(side * 0.1, 0.08, 0);
      pauldron.rotation.z = side * -0.22;
      pauldron.castShadow = true;
      arm.add(pauldron);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.58), accentMat);
      trim.position.set(side * 0.12, 0.22, 0);
      trim.rotation.z = side * -0.22;
      arm.add(trim);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.22), frameMat);
      upper.position.y = -0.24;
      arm.add(upper);

      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), accentMat);
      elbow.position.y = -0.44;
      arm.add(elbow);

      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.28), armorMat);
      forearm.position.y = -0.64;
      forearm.castShadow = true;
      arm.add(forearm);

      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.3), emissiveMat);
      cuff.position.y = -0.82;
      arm.add(cuff);

      return arm;
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    body.add(leftArm, rightArm);

    // === 5 DISTINCT SCULPTED GUNDAM × MYTHOLOGY WEAPONS ===
    const weaponMat = new THREE.MeshBasicMaterial({ color: form.accentHex, transparent: true, opacity: 0.96 });
    const weaponSecondaryMat = new THREE.MeshBasicMaterial({ color: form.primaryHex, transparent: true, opacity: 0.9 });
    const weaponAuraMat = new THREE.MeshBasicMaterial({
      color: form.primaryHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.82, 0.22);
    rightArm.add(weaponMount);

    // 1. Mortal: Classic Gundam Beam Saber
    const weaponMortal = new THREE.Group();
    const mortalHilt = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.46, 8), frameMat);
    mortalHilt.rotation.x = Math.PI / 2;
    const mortalGuard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.1), accentMat);
    mortalGuard.position.z = 0.22;
    const mortalBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.85), weaponMat);
    mortalBlade.position.z = 1.16;
    const mortalTip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 4), weaponMat);
    mortalTip.rotation.x = Math.PI / 2;
    mortalTip.rotation.y = Math.PI / 4;
    mortalTip.position.z = 2.24;
    const mortalAura = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 2.15), weaponAuraMat);
    mortalAura.position.z = 1.24;
    mortalAura.visible = false;
    weaponMortal.add(mortalHilt, mortalGuard, mortalBlade, mortalTip, mortalAura);
    weaponMount.add(weaponMortal);

    // 2. Fire / Prometheus: 窃火熔岩重剑 (Heavy Magma Greatsword)
    const weaponFire = new THREE.Group();
    const firePommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
    firePommel.position.z = -0.28;
    const fireGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.56, 8), frameMat);
    fireGrip.rotation.x = Math.PI / 2;
    // Angled twin-thruster crossguard
    const fireGuardCore = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 0.24), armorMat);
    fireGuardCore.position.z = 0.26;
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.34), frameMat);
      wing.position.set(s * 0.42, 0, 0.34);
      wing.rotation.y = s * -0.45;
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.14), weaponMat);
      vent.position.set(s * 0.46, 0.02, 0.19);
      wing.rotation.z = s * 0.18;
      weaponFire.add(wing, vent);
    }
    // Wide heavy greatsword dark armor blade
    const fireBladeBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 2.45), frameMat);
    fireBladeBody.position.z = 1.56;
    const fireBevelL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 2.38), weaponSecondaryMat);
    fireBevelL.position.set(-0.2, 0, 1.54);
    const fireBevelR = fireBevelL.clone();
    fireBevelR.position.x = 0.2;
    // Glowing central magma lava vein!
    const fireLavaVein = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.18, 2.52), weaponMat);
    fireLavaVein.position.z = 1.58;
    // Broad diamond greatsword point
    const fireTip = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.85, 4), weaponSecondaryMat);
    fireTip.rotation.x = Math.PI / 2;
    fireTip.rotation.y = Math.PI / 4;
    fireTip.scale.set(1.25, 1.0, 0.48);
    fireTip.position.z = 3.16;
    const fireTipVein = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.72, 4), weaponMat);
    fireTipVein.rotation.x = Math.PI / 2;
    fireTipVein.rotation.y = Math.PI / 4;
    fireTipVein.scale.set(1.1, 1.0, 0.6);
    fireTipVein.position.z = 3.1;
    // Blazing additive aura sheath
    const fireAura = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 3.15), weaponAuraMat);
    fireAura.position.z = 1.85;
    weaponFire.add(firePommel, fireGrip, fireGuardCore, fireBladeBody, fireBevelL, fireBevelR, fireLavaVein, fireTip, fireTipVein, fireAura);
    weaponFire.visible = false;
    weaponMount.add(weaponFire);

    // 3. Thunder / Zeus: 阿斯特拉佩雷霆双叉戟 (Twin-Prong Rail-Lance + Coil Rings)
    const weaponThunder = new THREE.Group();
    const thShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.2, 8), frameMat);
    thShaft.rotation.x = Math.PI / 2;
    thShaft.position.z = 0.25;
    const thCoreHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.56), armorMat);
    thCoreHousing.position.z = 0.88;
    // Stabilizer fins
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.42), accentMat);
      fin.position.set(s * 0.26, 0, 0.78);
      fin.rotation.y = s * -0.4;
      // Twin sharp parallel lightning prongs!
      const prongBase = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 2.35), weaponSecondaryMat);
      prongBase.position.set(s * 0.17, 0, 2.26);
      const prongEdge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 2.1), weaponMat);
      prongEdge.position.set(s * 0.135, 0, 2.22);
      const prongTip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.72, 4), weaponMat);
      prongTip.rotation.x = Math.PI / 2;
      prongTip.rotation.y = Math.PI / 4;
      prongTip.position.set(s * 0.17, 0, 3.74);
      weaponThunder.add(fin, prongBase, prongEdge, prongTip);
    }
    // Central ionized arc channel
    const thChannel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 2.2, 6), weaponMat);
    thChannel.rotation.x = Math.PI / 2;
    thChannel.position.z = 2.15;
    // Spinning electromagnetic coil rings!
    const weaponCoil = new THREE.Group();
    weaponCoil.position.set(0, 0, 1.95);
    for (let i = 0; i < 3; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32 - i * 0.03, 0.032, 6, 18), weaponMat);
      coil.position.z = -0.6 + i * 0.62;
      weaponCoil.add(coil);
    }
    const thunderAura = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 3.1, 10), weaponAuraMat);
    thunderAura.rotation.x = Math.PI / 2;
    thunderAura.position.z = 2.25;
    weaponThunder.add(thShaft, thCoreHousing, thChannel, weaponCoil, thunderAura);
    weaponThunder.visible = false;
    weaponMount.add(weaponThunder);

    // 4. Water / Poseidon: 潮汐三叉戟 (Iconic 3-Pronged Poseidon Trident)
    const weaponWater = new THREE.Group();
    const waButt = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 6), accentMat);
    waButt.rotation.x = -Math.PI / 2;
    waButt.position.z = -0.58;
    const waShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 2.65, 10), armorMat);
    waShaft.rotation.x = Math.PI / 2;
    waShaft.position.z = 0.88;
    for (const zPos of [0.15, 1.25, 2.02]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 6, 14), accentMat);
      collar.position.z = zPos;
      weaponWater.add(collar);
    }
    // Trident curved crossbar + glowing flowing water core orb!
    const waCross = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 18, Math.PI), accentMat);
    waCross.rotation.x = Math.PI / 2;
    waCross.rotation.z = Math.PI;
    waCross.position.z = 2.38;
    const waterCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), weaponMat);
    waterCore.position.z = 2.26;
    // Tall central crystal spear prong
    const waMidBlade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.15), weaponSecondaryMat);
    waMidBlade.position.z = 2.86;
    const waMidTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 4), weaponMat);
    waMidTip.rotation.x = Math.PI / 2;
    waMidTip.rotation.y = Math.PI / 4;
    waMidTip.scale.set(0.95, 1.0, 0.55);
    waMidTip.position.z = 3.74;
    // Twin sleek cyan sea-crystal side blades
    for (const s of [-1, 1]) {
      const sideArm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.92), weaponSecondaryMat);
      sideArm.position.set(s * 0.45, 0, 2.74);
      sideArm.rotation.y = s * -0.08;
      const sideTip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.62, 4), weaponMat);
      sideTip.rotation.x = Math.PI / 2;
      sideTip.rotation.y = Math.PI / 4;
      sideTip.position.set(s * 0.47, 0, 3.45);
      const sideFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.48), weaponMat);
      sideFin.position.set(s * 0.54, 0, 2.86);
      sideFin.rotation.y = s * -0.3;
      weaponWater.add(sideArm, sideTip, sideFin);
    }
    const waterAura = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 1.95), weaponAuraMat);
    waterAura.position.z = 2.95;
    weaponWater.add(waButt, waShaft, waCross, waterCore, waMidBlade, waMidTip, waterAura);
    weaponWater.visible = false;
    weaponMount.add(weaponWater);

    // 5. Witch / Hecate: 冥月星界镰杖 (Astral Staff + Crescent Scythe + Soul Lantern)
    const weaponWitch = new THREE.Group();
    const wiPommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), weaponMat);
    wiPommel.position.z = -0.58;
    const wiShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 3.3, 8), frameMat);
    wiShaft.rotation.x = Math.PI / 2;
    wiShaft.position.z = 1.12;
    // Ornate violet collar rings
    for (const zPos of [0.25, 1.85, 2.58]) {
      const wRing = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 6, 14), accentMat);
      wRing.position.z = zPos;
      weaponWitch.add(wRing);
    }
    // Sweeping crescent purple-pink energy scythe blade arcing out to one side!
    const wiScytheMount = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.36), armorMat);
    wiScytheMount.position.z = 2.74;
    const wiCrescentBack = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.055, 8, 22, Math.PI * 0.92),
      accentMat,
    );
    wiCrescentBack.rotation.x = Math.PI / 2;
    wiCrescentBack.rotation.z = -Math.PI * 0.45;
    wiCrescentBack.position.set(0.32, 0, 2.98);
    // Razor curved energy scythe blade (layered torus arcs for unmistakable glowing crescent!)
    const wiBladeOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.11, 6, 22, Math.PI * 0.88),
      weaponSecondaryMat,
    );
    wiBladeOuter.rotation.x = Math.PI / 2;
    wiBladeOuter.rotation.z = -Math.PI * 0.42;
    wiBladeOuter.scale.set(1.15, 0.92, 0.42);
    wiBladeOuter.position.set(0.38, 0, 2.92);
    const wiBladeEdge = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.055, 6, 22, Math.PI * 0.86),
      weaponMat,
    );
    wiBladeEdge.rotation.x = Math.PI / 2;
    wiBladeEdge.rotation.z = -Math.PI * 0.42;
    wiBladeEdge.scale.set(1.15, 0.92, 0.55);
    wiBladeEdge.position.set(0.38, 0, 2.92);
    // Crown crescent tip spike
    const wiTip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.56, 4), weaponMat);
    wiTip.rotation.x = Math.PI / 2;
    wiTip.position.set(0.0, 0, 3.12);
    // Floating soul lantern orb hanging inside the crescent curve!
    const witchLantern = new THREE.Group();
    witchLantern.position.set(0.68, -0.02, 2.48);
    const lOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), weaponMat);
    const lCage = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.022, 6, 14), accentMat);
    lCage.rotation.x = Math.PI / 2;
    const lCage2 = lCage.clone();
    lCage2.rotation.x = 0;
    witchLantern.add(lOrb, lCage, lCage2);
    const witchAura = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.24, 6, 20, Math.PI * 0.9), weaponAuraMat);
    witchAura.rotation.x = Math.PI / 2;
    witchAura.rotation.z = -Math.PI * 0.42;
    witchAura.position.set(0.36, 0, 2.92);
    weaponWitch.add(wiPommel, wiShaft, wiScytheMount, wiCrescentBack, wiBladeOuter, wiBladeEdge, wiTip, witchLantern, witchAura);
    weaponWitch.visible = false;
    weaponMount.add(weaponWitch);

    const weaponAuras: Record<DeityFamily, THREE.Mesh> = {
      mortal: mortalAura,
      fire: fireAura,
      thunder: thunderAura,
      water: waterAura,
      witch: witchAura,
    };

    // === LEGS WITH KNEE ARMOR, BOOSTER GREAVES & GUNDAM FEET ===
    const buildLeg = (side: -1 | 1): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.24, 0.92, 0);

      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.3), armorMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      leg.add(thigh);

      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.16), accentMat);
      knee.position.set(0, -0.44, 0.16);
      leg.add(knee);

      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.36), armorMat);
      shin.position.set(0, -0.68, -0.02);
      shin.castShadow = true;
      leg.add(shin);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.56), frameMat);
      foot.position.set(0, -0.88, 0.1);
      leg.add(foot);

      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.24), accentMat);
      toe.position.set(0, -0.86, 0.32);
      leg.add(toe);

      return leg;
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    body.add(leftLeg, rightLeg);

    // === BACKPACK THRUSTERS + REAR GN-DRIVE DETAIL + SOFT GLOW PLUMES ===
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.58, 0.34), frameMat);
    backpack.position.set(0, 1.58, -0.36);
    body.add(backpack);
    // Heroic back panel crest & glowing rear GN-Drive so player view from behind looks awesome!
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.08), armorMat);
    rearPlate.position.set(0, 1.6, -0.53);
    body.add(rearPlate);
    const rearDrive = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.12, 8), emissiveMat);
    rearDrive.rotation.x = Math.PI / 2;
    rearDrive.position.set(0, 1.6, -0.58);
    body.add(rearDrive);

    const thrusterMat = new THREE.SpriteMaterial({
      map: this.tex.glowSpriteTex,
      color: form.accentHex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const thrusterSprites: THREE.Sprite[] = [];
    for (const s of [-1, 1]) {
      const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 8), accentMat);
      nozzle.position.set(s * 0.2, 1.38, -0.46);
      nozzle.rotation.x = Math.PI * 0.85;
      body.add(nozzle);

      const plume = new THREE.Sprite(thrusterMat);
      plume.position.set(s * 0.2, 1.24, -0.6);
      plume.scale.setScalar(0.42);
      body.add(plume);
      thrusterSprites.push(plume);
    }
    const [thrusterL, thrusterR] = thrusterSprites;

    // === DIVINE WINGS / SOLAR CROWN / THUNDER FUNNELS ===
    const wingInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wingOuterMat = new THREE.MeshBasicMaterial({
      color: form.primaryHex,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.055, 10, 36),
      new THREE.MeshBasicMaterial({ color: form.accentHex }),
    );
    halo.position.set(0, 2.52, -0.22);
    halo.rotation.x = Math.PI * 0.25;
    halo.visible = false;
    body.add(halo);

    // Prometheus Solar Wheel
    const solarCrown = new THREE.Group();
    solarCrown.position.set(0, 1.88, -0.5);
    solarCrown.add(new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.07, 8, 36), wingOuterMat));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.64, 4), wingInnerMat);
      spike.position.set(Math.cos(a) * 1.48, Math.sin(a) * 1.48, 0);
      spike.rotation.z = a - Math.PI / 2;
      solarCrown.add(spike);
    }
    solarCrown.visible = false;
    body.add(solarCrown);

    // Zeus Raijin Thunder Funnel Wheel (6 Gundam Funnel pods!)
    const thunderWheel = new THREE.Group();
    thunderWheel.position.set(0, 1.88, -0.52);
    thunderWheel.add(new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.055, 8, 36), wingInnerMat));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const funnel = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), wingOuterMat);
      funnel.position.set(Math.cos(a) * 1.36, Math.sin(a) * 1.36, 0);
      thunderWheel.add(funnel);
    }
    thunderWheel.visible = false;
    body.add(thunderWheel);

    // Poseidon Glowing Wave Crown (sweeping tidal crest ring + wave fins + sea droplets!)
    const waveCrown = new THREE.Group();
    waveCrown.position.set(0, 1.88, -0.52);
    const waveArch = new THREE.Mesh(
      new THREE.TorusGeometry(1.34, 0.085, 8, 36, Math.PI * 1.35),
      wingOuterMat,
    );
    waveArch.rotation.z = -Math.PI * 0.175;
    waveCrown.add(waveArch);
    const waveInnerArch = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.045, 8, 32, Math.PI * 1.5),
      wingInnerMat,
    );
    waveInnerArch.rotation.z = -Math.PI * 0.25;
    waveCrown.add(waveInnerArch);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.1 + (i / 6) * Math.PI * 1.2;
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 4), i % 2 === 0 ? wingInnerMat : wingOuterMat);
      crest.position.set(Math.cos(a) * 1.52, Math.sin(a) * 1.52, 0);
      crest.rotation.z = a - Math.PI / 2 - 0.35;
      waveCrown.add(crest);
    }
    waveCrown.visible = false;
    body.add(waveCrown);

    // Hecate Floating Moon-Orbit Wheel (double astrolabe rings + luminous crescent moon + soul wisps!)
    const moonWheel = new THREE.Group();
    moonWheel.position.set(0, 1.9, -0.54);
    const mOuter = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.045, 8, 40), wingOuterMat);
    const mInner = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.032, 8, 32), wingInnerMat);
    mInner.rotation.x = 0.45;
    const mCrescent = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.095, 8, 28, Math.PI * 1.25),
      wingInnerMat,
    );
    mCrescent.position.set(-0.18, 0.22, 0.06);
    mCrescent.rotation.z = Math.PI * 0.55;
    moonWheel.add(mOuter, mInner, mCrescent);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 1), i % 2 === 0 ? wingInnerMat : wingOuterMat);
      wisp.position.set(Math.cos(a) * 1.42, Math.sin(a) * 1.42, 0.04);
      moonWheel.add(wisp);
    }
    moonWheel.visible = false;
    body.add(moonWheel);

    // Articulated PHYSICS-DRIVEN Gundam Beam Wings (each feather has its own damped spring pivot!)
    const wingsGroup = new THREE.Group();
    wingsGroup.position.set(0, 1.66, -0.36);
    const outerBladeGeo = new THREE.PlaneGeometry(0.95, 2.95);
    outerBladeGeo.translate(0, 1.48, 0);
    const innerBladeGeo = new THREE.PlaneGeometry(0.64, 2.2);
    innerBladeGeo.translate(0, 1.1, 0);
    wingOuterMat.map = this.tex.wingFeatherTex;
    wingOuterMat.side = THREE.DoubleSide;
    wingInnerMat.map = this.tex.wingFeatherTex;
    wingInnerMat.side = THREE.DoubleSide;
    const wingFeathersL: FighterRig['wingFeathersL'] = [];
    const wingFeathersR: FighterRig['wingFeathersR'] = [];
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const pivot = new THREE.Group();
        pivot.position.set(s * (0.26 + k * 0.14), 0.08 - k * 0.09, -0.05 * k);
        const baseSpread = s * (-1.02 - k * 0.28);
        const baseSweep = s * (-0.18 - k * 0.08);

        const wOuter = new THREE.Mesh(outerBladeGeo, wingOuterMat);
        pivot.add(wOuter);
        const wInner = new THREE.Mesh(innerBladeGeo, wingInnerMat);
        wInner.position.set(0, 0.02, 0.05);
        pivot.add(wInner);

        pivot.rotation.z = baseSpread;
        pivot.rotation.y = baseSweep;
        wingsGroup.add(pivot);

        const entry = { pivot, baseSpread, baseSweep, spread: baseSpread, sweep: baseSweep, velSpread: 0, velSweep: 0 };
        if (s === -1) wingFeathersL.push(entry);
        else wingFeathersR.push(entry);
      }
    }
    wingsGroup.visible = false;
    body.add(wingsGroup);

    // 6 Orbiting Divine Funnel Orbs (Tier 2!)
    const orbitOrbs = new THREE.Group();
    orbitOrbs.position.y = 1.6;
    for (let i = 0; i < 6; i++) {
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), i % 2 === 0 ? wingInnerMat : wingOuterMat);
      const a = (i / 6) * Math.PI * 2;
      orb.position.set(Math.cos(a) * 1.56, Math.sin(a * 3) * 0.32, Math.sin(a) * 1.56);
      orbitOrbs.add(orb);
    }
    orbitOrbs.visible = false;
    body.add(orbitOrbs);

    const groundRuneMat = new THREE.MeshBasicMaterial({
      map: this.tex.runeCircleTex,
      color: form.accentHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const groundRune = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), groundRuneMat);
    groundRune.rotation.x = -Math.PI / 2;
    groundRune.position.y = 0.08;
    groundRune.visible = false;
    root.add(groundRune);

    const shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.32, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, wireframe: true, transparent: true, opacity: 0.3 }),
    );
    shieldDome.position.y = 1.3;
    shieldDome.visible = false;
    body.add(shieldDome);

    // Subtle feathered QTE channeling aura (anti-glare)
    const qtePillarMat = new THREE.MeshBasicMaterial({
      map: this.tex.wingFeatherTex,
      color: 0xfde047,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const qtePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 6.2, 24, 1, true), qtePillarMat);
    qtePillar.position.y = 3.1;
    qtePillar.visible = false;
    root.add(qtePillar);

    // Compact dual hand-seal mandala floating right between both hands during evolution QTE!
    const evoSealMat = new THREE.MeshBasicMaterial({
      map: this.tex.runeCircleTex,
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const evoSealGroup = new THREE.Group();
    evoSealGroup.position.set(0, 1.5, 0.72);
    const sealOuter = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), evoSealMat);
    const sealInner = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), evoSealMat);
    sealInner.position.z = 0.08;
    evoSealGroup.add(sealOuter, sealInner);
    evoSealGroup.visible = false;
    body.add(evoSealGroup);

    const fighterLight = new THREE.PointLight(form.primaryHex, 0, 12);
    fighterLight.position.set(0, 1.9, 0);
    root.add(fighterLight);

    // Collect procedural body children (everything except glbRoot / customWeaponMount / armorMount / qte/shield/seal)
    for (const child of body.children) {
      if (
        child !== glbRoot &&
        child !== customWeaponMount &&
        child !== armorMount &&
        child !== shieldDome &&
        child !== evoSealGroup
      ) {
        proceduralParts.push(child);
      }
    }

    this.scene.add(root);
    return {
      root,
      body,
      glbRoot,
      glbInstance: null,
      glbFamily: null,
      proceduralParts,
      customWeaponMount,
      customWeapon: null,
      customWeaponFamily: null,
      hiltParryGlow,
      hiltParryLight,
      weaponTipLocalZ: 1.2,
      prevTipWorld: null,
      armorMount,
      armorModules: null,
      armorKey: '',
      armorSnapFlags: [false, false, false, false],
      armorWingVelL: 0,
      armorWingVelR: 0,
      armorWingAngleL: -0.24,
      armorWingAngleR: 0.24,
      armorWingDroopL: 0.86,
      armorWingDroopR: -0.86,
      armorWingDroopVelL: 0,
      armorWingDroopVelR: 0,
      armorMat,
      frameMat,
      accentMat,
      emissiveMat,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      weaponMortal,
      weaponFire,
      weaponThunder,
      weaponWater,
      weaponWitch,
      weaponAuras,
      weaponMat,
      weaponAuraMat,
      weaponSecondaryMat,
      weaponCoil,
      witchLantern,
      waterCore,
      vFinMortal,
      vFinFire,
      vFinThunder,
      vFinWater,
      vFinWitch,
      halo,
      solarCrown,
      thunderWheel,
      waveCrown,
      moonWheel,
      wingsGroup,
      wingFeathersL,
      wingFeathersR,
      wingInnerMat,
      wingOuterMat,
      orbitOrbs,
      groundRune,
      groundRuneMat,
      coreGlow,
      coreGlowMat,
      thrusterMat,
      thrusterL,
      thrusterR,
      shieldDome,
      qtePillar,
      qtePillarMat,
      evoSealGroup,
      evoSealMat,
      fighterLight,
      currentForm: f.form,
      prevState: f.state,
      lastSlashFiredSkill: '',
      lastSlashFrame: -1,
      lastPose: null,
      lastAttackSkill: null,
      ambientTimer: 0,
      boltTimer: 0,
    };
  }

  private syncFormVisuals(rig: FighterRig, f: FighterState): void {
    const form = FORMS[f.form];
    const fam = form.family;
    const isFire = fam === 'fire';
    const isThunder = fam === 'thunder';
    const isWater = fam === 'water';
    const isWitch = fam === 'witch';

    // 1. Mount / swap real GLB mecha model with unified palette & crisp non-blooming outlines!
    if (rig.glbFamily !== fam && this.modelBank.hasModel(fam)) {
      if (rig.glbInstance) {
        rig.glbRoot.remove(rig.glbInstance.root);
        rig.glbInstance.dispose();
        rig.glbInstance = null;
      }
      const inst = this.modelBank.instantiate(fam);
      if (inst) {
        rig.glbInstance = inst;
        rig.glbFamily = fam;
        rig.glbRoot.add(inst.root);
      }
    }
    const usingGlb = Boolean(rig.glbInstance);
    for (const part of rig.proceduralParts) {
      part.visible = !usingGlb;
    }
    if (rig.glbInstance) {
      rig.glbInstance.setFlash(f.flashFrames > 0);
      rig.glbInstance.setGhostTint(Boolean(f.isClone));
      rig.glbInstance.setInvulnGold(f.invulnFrames > 0 && f.state !== 'ko' && !f.isClone);
    }

    // 2. Mount / swap brand-new redesigned Gundam Deity weapon (incl. Hecate Gundam Astral Staff!)
    if (rig.customWeaponFamily !== fam) {
      if (rig.customWeapon) {
        rig.customWeaponMount.remove(rig.customWeapon.group);
        this.disposeTransientTree(rig.customWeapon.group);
      }
      const w = buildDeityWeapon(fam);
      // Proportionally resize weapons so they read as sleek, heroic Gundam armaments (not oversized props!)
      const weaponScale =
        fam === 'thunder' ? 0.42 : fam === 'fire' ? 0.36 : fam === 'water' ? 0.46 : fam === 'witch' ? 0.4 : 0.54;
      w.group.scale.setScalar(weaponScale);
      // Measure actual rendered weapon mesh forward tip Z so collision hugs the real 3D model!
      const tipBox = new THREE.Box3().setFromObject(w.group);
      rig.weaponTipLocalZ = Math.max(0.75, Math.min(2.1, tipBox.max.z));
      rig.prevTipWorld = null;
      rig.customWeapon = w;
      rig.customWeaponFamily = fam;
      rig.customWeaponMount.add(w.group);
    }
    rig.customWeaponMount.visible = usingGlb;
    if (rig.customWeapon) {
      const wScaleBase =
        fam === 'thunder' ? 0.42 : fam === 'fire' ? 0.36 : fam === 'water' ? 0.46 : fam === 'witch' ? 0.4 : 0.54;
      const dragonEnlarge = (f.dragonFormFrames ?? 0) > 0 && form.family === 'water' && form.tier >= 2 ? 1.42 : 1.0;
      rig.customWeapon.group.scale.setScalar(wScaleBase * dragonEnlarge);
      rig.customWeapon.aura.visible = form.tier >= 1 || (f.dragonFormFrames ?? 0) > 0;
      const handPos = rig.glbInstance?.attachWeaponHint.rightHandPos;
      if (handPos) {
        rig.customWeaponMount.position.copy(handPos);
      } else {
        rig.customWeaponMount.position.set(-0.62, 1.16, 0.22);
      }
    }

    // 3. Mount / upgrade modular Evolution Armor (Tier 1 & Tier 2 overdrive helmet, shoulder binders, wings, funnels!)
    const targetArmorKey = form.tier >= 1 ? `${fam}_${form.tier}` : '';
    if (rig.armorKey !== targetArmorKey) {
      while (rig.armorMount.children.length > 0) {
        const ch = rig.armorMount.children[0];
        rig.armorMount.remove(ch);
        this.disposeTransientTree(ch);
      }
      rig.armorModules = null;
      rig.armorKey = targetArmorKey;
      rig.armorSnapFlags = [false, false, false, false];
      if (form.tier >= 1) {
        const mods = buildEvolutionArmorModules(fam, form.tier === 2 ? 2 : 1);
        rig.armorModules = mods;
        rig.armorMount.add(
          mods.helmetCrest.group,
          mods.shoulderL.group,
          mods.shoulderR.group,
          mods.wingL.group,
          mods.wingR.group,
          mods.funnelRing.group,
        );
      }
    }
    rig.armorMount.visible = form.tier >= 1;

    rig.armorMat.color.setHex(f.flashFrames > 0 ? 0xffffff : form.primaryHex);
    rig.armorMat.emissive.setHex(f.flashFrames > 0 ? 0xffffff : form.emissiveHex);
    rig.armorMat.emissiveIntensity = form.tier === 2 ? 1.15 : form.tier === 1 ? 0.72 : 0.28;
    rig.emissiveMat.color.setHex(form.accentHex);
    rig.coreGlowMat.color.setHex(form.accentHex);
    rig.coreGlow.scale.setScalar(form.tier === 2 ? 0.56 : form.tier === 1 ? 0.44 : 0.32);
    rig.thrusterMat.color.setHex(form.accentHex);
    const isDashBoost = f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH';
    const isWakeupJet = f.state === 'wakeup' && f.stateFrame < 24;
    const thrustScale = isDashBoost
      ? 1.28
      : isWakeupJet || f.state === 'dodge'
        ? 1.05
        : form.tier >= 1
          ? 0.42
          : 0.24;
    rig.thrusterL.scale.setScalar(thrustScale + Math.sin(this.clock * 28) * 0.04);
    rig.thrusterR.scale.setScalar(thrustScale + Math.cos(this.clock * 28) * 0.04);

    // 4 distinct evolved V-Fin headgear + Mortal!
    rig.vFinMortal.visible = form.tier === 0;
    rig.vFinFire.visible = isFire && form.tier >= 1;
    rig.vFinThunder.visible = isThunder && form.tier >= 1;
    rig.vFinWater.visible = isWater && form.tier >= 1;
    rig.vFinWitch.visible = isWitch && form.tier >= 1;

    // 4 distinct sculpted weapons + Mortal beam saber!
    rig.weaponMortal.visible = fam === 'mortal';
    rig.weaponFire.visible = isFire;
    rig.weaponThunder.visible = isThunder;
    rig.weaponWater.visible = isWater;
    rig.weaponWitch.visible = isWitch;

    rig.weaponMat.color.setHex(
      isWater ? 0xa5f3fc : isWitch ? 0xf0abfc : isFire ? 0xfef08a : isThunder ? 0xe0f2fe : form.accentHex,
    );
    rig.weaponSecondaryMat.color.setHex(
      isWater ? 0x06b6d4 : isWitch ? 0xa855f7 : isFire ? 0xf97316 : isThunder ? 0x38bdf8 : form.primaryHex,
    );
    rig.weaponAuraMat.color.setHex(
      isWater ? 0x06b6d4 : isWitch ? 0xa855f7 : form.primaryHex,
    );
    rig.weaponAuraMat.opacity = form.tier === 2 ? 0.52 : form.tier === 1 ? 0.38 : 0.25;

    const activeAura = rig.weaponAuras[fam];
    activeAura.visible = form.tier >= 1;
    activeAura.scale.setScalar(form.tier === 2 ? 1.18 : 1.0);

    // Wing/Aura palettes for ALL 4 deities!
    rig.wingInnerMat.color.setHex(
      isFire ? 0xfef08a : isThunder ? 0xe0f2fe : isWater ? 0xa5f3fc : isWitch ? 0xf0abfc : form.accentHex,
    );
    rig.wingOuterMat.color.setHex(
      isFire
        ? (form.tier === 2 ? 0xdc2626 : 0xf97316)
        : isThunder
          ? (form.tier === 2 ? 0x6366f1 : 0x38bdf8)
          : isWater
            ? (form.tier === 2 ? 0x0284c7 : 0x06b6d4)
            : isWitch
              ? (form.tier === 2 ? 0x7e22ce : 0xa855f7)
              : form.primaryHex,
    );
    rig.groundRuneMat.color.setHex(
      isWater ? 0x06b6d4 : isWitch ? 0xa855f7 : form.accentHex,
    );
    (rig.halo.material as THREE.MeshBasicMaterial).color.setHex(
      isWater ? 0xa5f3fc : isWitch ? 0xf0abfc : form.accentHex,
    );

    // Keep evolved forms consistent with mortal base height so transformations never balloon awkwardly!
    const scale = form.tier === 2 ? 1.03 : 1.0;
    rig.root.scale.setScalar(scale);

    rig.weaponCoil.visible = isThunder && form.tier >= 1;

    rig.halo.visible = form.tier >= 1;
    rig.solarCrown.visible = isFire && form.tier >= 1;
    rig.solarCrown.scale.setScalar(form.tier === 2 ? 1.28 : 0.92);
    rig.thunderWheel.visible = isThunder && form.tier >= 1;
    rig.thunderWheel.scale.setScalar(form.tier === 2 ? 1.3 : 0.94);
    rig.waveCrown.visible = isWater && form.tier >= 1;
    rig.waveCrown.scale.setScalar(form.tier === 2 ? 1.26 : 0.94);
    rig.moonWheel.visible = isWitch && form.tier >= 1;
    rig.moonWheel.scale.setScalar(form.tier === 2 ? 1.28 : 0.95);

    rig.wingsGroup.visible = form.tier >= 1;
    rig.orbitOrbs.visible = form.tier >= 2;
    // Hide fallback procedural wings/weapons when GLB + modular weapons/armor are active
    if (usingGlb) {
      rig.wingsGroup.visible = false;
      rig.halo.visible = false;
      rig.solarCrown.visible = false;
      rig.thunderWheel.visible = false;
      rig.waveCrown.visible = false;
      rig.moonWheel.visible = false;
      rig.orbitOrbs.visible = false;
    }

    // Only show tiny underfoot rune during evolution QTE channeling (no floor rings during normal fights!)
    rig.groundRune.visible = f.state === 'qte_evo';
    rig.groundRune.scale.setScalar(0.76);

    rig.fighterLight.color.setHex(
      isWater ? 0x06b6d4 : isWitch ? 0xa855f7 : form.primaryHex,
    );
    rig.fighterLight.intensity = form.tier === 2 ? 1.15 : form.tier === 1 ? 0.72 : f.state === 'qte_evo' ? 0.95 : 0;

    // Subtle QTE channeling aura + tight ground mandala + compact chest seal!
    rig.qtePillar.visible = f.state === 'qte_evo' || f.state === 'transform';
    rig.evoSealGroup.visible = f.state === 'qte_evo';
    if (rig.qtePillar.visible) {
      const qColor =
        f.evoTargetFamily === 'thunder'
          ? 0x38bdf8
          : f.evoTargetFamily === 'fire'
            ? 0xf97316
            : f.evoTargetFamily === 'water'
              ? 0x06b6d4
              : f.evoTargetFamily === 'witch'
                ? 0xa855f7
                : form.accentHex;
      rig.qtePillarMat.color.setHex(qColor);
      rig.qtePillarMat.opacity = f.state === 'transform' ? 0.18 : 0.12 + Math.sin(this.clock * 10) * 0.025;
      rig.qtePillar.rotation.y = this.clock * 1.4;
      rig.evoSealMat.color.setHex(qColor);
      rig.groundRune.visible = true;
      rig.groundRuneMat.color.setHex(qColor);
      rig.groundRune.scale.setScalar(0.86 + Math.sin(this.clock * 6) * 0.04);
    }

    rig.currentForm = f.form;
  }

  public spawnEvents(events: SimEvent[]): void {
    let projBlastCount = 0;
    for (const ev of events) {
      // === 4 DISTINCT Concrete Elemental Class Combo VFX (Magma / Lightning / Flowing Water / Witch Souls!) ===
    if (ev.routeId && ev.hitStep !== undefined && ev.targetId) {
      const step = ev.hitStep;
      const isFinal = step === 3;
      const r = ev.routeId;
      const fakeCaster: FighterState = {
        id: ev.fighterId ?? '',
        name: '',
        team: 0,
        isPlayerControlled: false,
        x: ev.x,
        y: Math.max(0, ev.y - 1.1),
        z: ev.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: Math.random() * Math.PI * 2,
      } as FighterState;
      if (r === 'alpha') {
        // 🔥 MAGMA / FIRE: cracked glowing lava fissures + rising curling flame tongues + bouncing molten drops!
        this.spawnSlashArc(fakeCaster, isFinal ? 0xfef08a : 0xf97316, isFinal ? 2.45 : 1.75, isFinal ? 'FIN_ALPHA' : step === 0 ? 'A2' : 'A1', 'fire', 2, 'alpha');
        this.spawnGroundDecal(ev.x, 0.05, ev.z, this.tex.magmaCrackTex, isFinal ? 1.8 : 1.1, isFinal ? 3.9 : 2.3, isFinal ? 2.4 : 1.1, 0xffffff, 0.06);
        const plumes = isFinal ? 12 : 5;
        for (let k = 0; k < plumes; k++) {
          const a = (k / plumes) * Math.PI * 2 + Math.random() * 0.5;
          const rad = isFinal ? Math.random() * 2.2 : Math.random() * 0.85;
          this.spawnFxSprite(
            ev.x + Math.cos(a) * rad,
            Math.max(0.25, ev.y - 0.55) + Math.random() * 0.35,
            ev.z + Math.sin(a) * rad,
            this.tex.flamePlumeTex,
            0xffffff,
            Math.cos(a) * (isFinal ? 1.8 : 0.7),
            isFinal ? 3.2 + Math.random() * 2.6 : 1.8 + Math.random() * 1.4,
            Math.sin(a) * (isFinal ? 1.8 : 0.7),
            isFinal ? 1.05 : 0.75,
            isFinal ? 2.65 : 1.55,
            isFinal ? 0.82 : 0.54,
            0.95,
            (Math.random() - 0.5) * 2.0,
            -1.2,
          );
        }
        // Molten droplets arching outward with gravity
        const drops = isFinal ? 22 : 10;
        for (let k = 0; k < drops; k++) {
          if (this.particles.length >= 240) break;
          const mat = new THREE.MeshBasicMaterial({ color: Math.random() > 0.35 ? 0xf97316 : 0xfde047, transparent: true, opacity: 1 });
          const m = new THREE.Mesh(this.particleGeo, mat);
          m.position.set(ev.x, ev.y, ev.z);
          m.scale.setScalar(isFinal ? 1.25 : 0.85);
          this.scene.add(m);
          const a = Math.random() * Math.PI * 2;
          const sp = 2.6 + Math.random() * (isFinal ? 6.5 : 3.8);
          this.particles.push({ mesh: m, vx: Math.cos(a) * sp, vy: 3.4 + Math.random() * 5.2, vz: Math.sin(a) * sp, gravity: 15, life: 0, maxLife: 0.65 + Math.random() * 0.35 });
        }
        if (isFinal) {
          this.spawnPillar(ev.x, ev.z, 0xf97316, 2.2, 0.85);
          this.fovPunch = 9.0;
        }
      } else if (r === 'beta') {
        // ⚡ LIGHTNING: thick jagged sky-to-body bolts + branching forks + electric floor rune scorch!
        this.spawnGroundDecal(ev.x, 0.06, ev.z, this.tex.runeCircleTex, isFinal ? 1.2 : 0.8, isFinal ? 3.8 : 2.1, isFinal ? 1.4 : 0.65, 0x38bdf8, 2.8);
        const bolts = isFinal ? 7 : 3;
        for (let b = 0; b < bolts; b++) {
          const ang = (b / bolts) * Math.PI * 2 + Math.random() * 0.45;
          const rad = isFinal ? 0.5 + Math.random() * 1.9 : 0.25 + Math.random() * 0.85;
          const sx = ev.x + Math.cos(ang) * rad * 1.5;
          const sz = ev.z + Math.sin(ang) * rad * 1.5;
          const ex = ev.x + Math.cos(ang) * 0.32;
          const ez = ev.z + Math.sin(ang) * 0.32;
          this.spawnLightningBolt(sx, 14.0, sz, ex, Math.max(0.25, ev.y - 0.3), ez, b % 2 === 0 ? 0xffffff : 0x38bdf8, isFinal ? 0.52 : 0.28);
          // Secondary fork crackling horizontally along floor!
          this.spawnLightningBolt(ex, 0.14, ez, ex + Math.cos(ang) * (isFinal ? 3.6 : 1.9), 0.14, ez + Math.sin(ang) * (isFinal ? 3.6 : 1.9), 0x818cf8, isFinal ? 0.42 : 0.22);
        }
        this.spawnCrossFlash(ev.x, ev.y, ev.z, 0xe0f2fe, isFinal ? 3.2 : 1.8);
        this.spawnArmorSparks(ev.x, ev.y, ev.z, 0x7dd3fc, isFinal ? 26 : 14, 1.45);
        if (isFinal) {
          this.spawnPillar(ev.x, ev.z, 0x38bdf8, 2.5, 0.85);
          this.fovPunch = 10.0;
        }
      } else if (r === 'gamma') {
        // 💧 FLOWING WATER: sweeping 3D curved translucent spiral water ribbons + frothy splashes + liquid ripples!
        this.spawnSlashArc(fakeCaster, isFinal ? 0xe0f2fe : 0x06b6d4, isFinal ? 2.4 : 1.85, isFinal ? 'FIN_GAMMA' : 'A1', 'water', 2, 'gamma');
        this.spawnGroundDecal(ev.x, 0.05, ev.z, this.tex.waterRippleTex, 0.85, isFinal ? 4.4 : 2.7, isFinal ? 1.55 : 0.9, 0xecfeff, isFinal ? 2.4 : 1.6);
        this.spawnWaterStream(ev.x, ev.y - 0.4, ev.z, isFinal ? 2.15 : 1.45, isFinal ? 2.1 : 1.35, isFinal ? 0.78 : 0.56);
        if (isFinal) this.spawnWaterStream(ev.x, ev.y - 0.1, ev.z, 2.8, 1.85, 0.86);
        const splashes = isFinal ? 11 : 6;
        for (let k = 0; k < splashes; k++) {
          const a = (k / splashes) * Math.PI * 2 + Math.random() * 0.4;
          this.spawnFxSprite(
            ev.x + Math.cos(a) * 0.45,
            ev.y - 0.15 + Math.random() * 0.4,
            ev.z + Math.sin(a) * 0.45,
            this.tex.waterSplashTex,
            0xffffff,
            Math.cos(a) * (isFinal ? 3.8 : 2.2),
            isFinal ? 2.6 + Math.random() * 2.2 : 1.5 + Math.random() * 1.4,
            Math.sin(a) * (isFinal ? 3.8 : 2.2),
            isFinal ? 0.95 : 0.65,
            isFinal ? 2.3 : 1.4,
            isFinal ? 0.72 : 0.48,
            0.92,
            (Math.random() - 0.5) * 3.0,
            6.5,
          );
        }
        if (isFinal) this.fovPunch = 8.5;
      } else {
        // 👻 WITCH SOULS: ornate spinning floor seal + CONCRETE hooded ghost wisps homing INWARD + scythe reap!
        if (step === 0) {
          this.spawnGroundDecal(ev.x, 0.06, ev.z, this.tex.runeCircleTex, 1.1, 3.6, 2.5, 0xc084fc, 1.8);
          this.spawnPillar(ev.x, ev.z, 0x9333ea, 1.9, 0.8);
          for (let w = 0; w < 4; w++) {
            const a = (w / 4) * Math.PI * 2;
            this.spawnFxSprite(ev.x + Math.cos(a) * 1.6, 0.45, ev.z + Math.sin(a) * 1.6, this.tex.soulWispTex, 0xffffff, Math.cos(a) * 0.4, 2.1, Math.sin(a) * 0.4, 0.72, 1.25, 1.15, 0.95, 0, -0.4);
          }
        } else if (step === 1 || step === 2) {
          // Spawn concrete hooded Witch Soul ghosts physically spiraling INWARD crashing into the floating victim!
          const wisps = step === 1 ? 4 : 6;
          for (let k = 0; k < wisps; k++) {
            const a = (k / wisps) * Math.PI * 2 + step * 0.55;
            const ox = ev.x + Math.cos(a) * 3.2;
            const oy = ev.y + Math.sin(a * 2) * 0.75 + 0.3;
            const oz = ev.z + Math.sin(a) * 3.2;
            this.spawnFxSprite(ox, oy, oz, this.tex.soulWispTex, 0xffffff, 0, 0, 0, 0.95, 1.28, 0.52, 0.96, 0, 0, ev.x, ev.y, ev.z);
          }
        } else {
          // Giant X-cross purple-white scythe reap + bursting spectral mist!
          this.spawnSlashArc(fakeCaster, 0xf5d0fe, 2.8, 'FIN_DELTA', 'witch', 2, 'delta');
          fakeCaster.yaw += Math.PI * 0.52;
          this.spawnSlashArc(fakeCaster, 0xa855f7, 2.5, 'A2', 'witch', 2, 'delta');
          for (let w = 0; w < 8; w++) {
            const a = (w / 8) * Math.PI * 2;
            this.spawnFxSprite(ev.x, ev.y, ev.z, this.tex.soulWispTex, 0xffffff, Math.cos(a) * 3.4, 1.8 + Math.random() * 1.8, Math.sin(a) * 3.4, 0.85, 1.65, 0.95, 0.92, (Math.random() - 0.5) * 1.8, -0.5);
          }
          this.spawnPillar(ev.x, ev.z, 0x9333ea, 2.5, 0.9);
          this.fovPunch = 10.0;
        }
      }
      this.flashLight.color.setHex(ev.colorHex);
      this.flashLight.position.set(ev.x, ev.y + 0.5, ev.z);
      this.flashLightIntensity = Math.max(this.flashLightIntensity, isFinal ? 22 : 13);
      this.postfx.pulseBloom(isFinal ? 1.15 : 0.65);
      continue;
    }

    if (ev.kind === 'evo_complete') {
        this.spawnPillar(ev.x, ev.z, ev.colorHex, 2.4, 1.0);
        this.spawnRing(ev.x, 0.16, ev.z, ev.colorHex, 12.0, 0);
        this.spawnRing(ev.x, 0.68, ev.z, 0xffffff, 9.6, 0.08);
        this.spawnRing(ev.x, 0.24, ev.z, ev.colorHex, 14.5, 0.16);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 48, 2.3);
        this.spawnBurst(ev.x, ev.y, ev.z, 0xffffff, 20, 1.9);
        for (let b = 0; b < 6; b++) {
          const a = (b / 6) * Math.PI * 2;
          this.spawnLightningBolt(ev.x + Math.cos(a) * 2.4, 18, ev.z + Math.sin(a) * 2.4, ev.x, 0.2, ev.z, ev.colorHex, 0.48);
        }
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, 5, ev.z);
        this.flashLightIntensity = 20;
        this.fovPunch = 10.0;
        this.postfx.pulseBloom(1.05);
        continue;
      }

      if (ev.kind === 'bond_trigger') {
        this.spawnPillar(ev.x, ev.z, ev.colorHex, 2.8, 0.95);
        this.spawnRing(ev.x, 0.2, ev.z, 0xfef08a, 15.0, 0);
        this.spawnRing(ev.x, 0.5, ev.z, 0xf97316, 12.0, 0.08);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 44, 2.2);
        for (let b = 0; b < 5; b++) {
          this.spawnLightningBolt(
            ev.x + (Math.random() - 0.5) * 8,
            18,
            ev.z + (Math.random() - 0.5) * 8,
            ev.x + (Math.random() - 0.5) * 3,
            0.2,
            ev.z + (Math.random() - 0.5) * 3,
            0x7dd3fc,
            0.42,
          );
        }
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, 6, ev.z);
        this.flashLightIntensity = 18;
        this.fovPunch = 8.5;
        this.postfx.pulseBloom(0.95);
        continue;
      }

      if (ev.kind === 'evo_segment') {
        this.spawnPillar(ev.x, ev.z, ev.colorHex, 1.0, 0.52);
        this.spawnRing(ev.x, 0.18, ev.z, ev.colorHex, 6.4, 0);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 24, 1.5);
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, 4, ev.z);
        this.flashLightIntensity = 9;
        continue;
      }

      if (ev.kind === 'clash_start') {
        this.spawnShockShell(ev.x, 1.4, ev.z, 0xfde047, 5.2, 0.28);
        this.spawnRing(ev.x, 0.16, ev.z, 0xfde047, 8.8, 0);
        this.spawnCrossFlash(ev.x, 1.6, ev.z, 0xfde047, 2.8);
        this.spawnBurst(ev.x, 1.5, ev.z, 0xfde047, 30, 1.9);
        this.flashLight.color.setHex(0xfde047);
        this.flashLight.position.set(ev.x, 3.0, ev.z);
        this.flashLightIntensity = 18;
        this.fovPunch = -6.0;
        this.postfx.pulseBloom(0.95);
        continue;
      }

      if (ev.kind === 'clash_shatter') {
        this.spawnCrossFlash(ev.x, ev.y, ev.z, ev.colorHex, 2.2);
        this.spawnShockShell(ev.x, ev.y, ev.z, ev.colorHex, 3.0, 0.2);
        this.spawnArmorSparks(ev.x, ev.y, ev.z, 0xffffff, 18, 1.55);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 18, 1.5);
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, ev.y + 0.5, ev.z);
        this.flashLightIntensity = 14;
        this.postfx.pulseBloom(0.75);
        continue;
      }

      if (ev.kind === 'clash_win') {
        this.spawnPillar(ev.x, ev.z, ev.colorHex, 2.4, 1.1);
        this.spawnShockShell(ev.x, 1.5, ev.z, ev.colorHex, 5.8, 0.28);
        this.spawnCrossFlash(ev.x, 1.6, ev.z, 0xffffff, 3.2);
        this.spawnBurst(ev.x, 1.6, ev.z, ev.colorHex, 44, 2.2);
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, 4.0, ev.z);
        this.flashLightIntensity = 22;
        this.fovPunch = 9.0;
        this.postfx.pulseBloom(1.2);
        continue;
      }

      if (ev.kind === 'clash_escape') {
        this.spawnRing(ev.x, 0.4, ev.z, 0x38bdf8, 8.2, 0);
        this.spawnShockShell(ev.x, 1.4, ev.z, 0x38bdf8, 4.6, 0.24);
        this.spawnBurst(ev.x, 1.4, ev.z, 0xe0f2fe, 30, 1.9);
        this.flashLight.color.setHex(0x38bdf8);
        this.flashLight.position.set(ev.x, 2.8, ev.z);
        this.flashLightIntensity = 14;
        continue;
      }

      if (ev.kind === 'clash_timeout') {
        this.spawnRing(ev.x, 0.25, ev.z, 0x94a3b8, 6.2, 0);
        this.spawnBurst(ev.x, 1.3, ev.z, 0xcbd5e1, 16, 1.2);
        continue;
      }

      if (ev.kind === 'parry_success') {
        this.spawnRing(ev.x, 1.1, ev.z, 0xfde047, 6.2, 0);
        this.spawnBurst(ev.x, ev.y, ev.z, 0xfde047, 26, 1.65);
        this.flashLight.color.setHex(0xfde047);
        this.flashLight.position.set(ev.x, 2.5, ev.z);
        this.flashLightIntensity = 11;
        this.postfx.pulseBloom(0.65);
        continue;
      }

      if (ev.kind === 'skill4_cast') {
        // Epic ultimate activation explosion!
        this.spawnPillar(ev.x, ev.z, ev.colorHex, 2.8, 1.25);
        this.spawnShockShell(ev.x, ev.y - 0.3, ev.z, ev.colorHex, 5.8, 0.28);
        this.spawnShockShell(ev.x, ev.y - 0.2, ev.z, 0xffffff, 4.2, 0.2);
        this.spawnCrossFlash(ev.x, ev.y, ev.z, ev.colorHex, 3.2);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 52, 2.35);
        this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 0xffffff, 22, 1.9);
        for (let b = 0; b < 8; b++) {
          const a = (b / 8) * Math.PI * 2;
          const r = 1.6 + (b % 2) * 1.9;
          this.spawnLightningBolt(ev.x + Math.cos(a) * r * 1.35, 20, ev.z + Math.sin(a) * r * 1.35, ev.x + Math.cos(a) * r * 0.65, 0.15, ev.z + Math.sin(a) * r * 0.65, b % 2 === 0 ? 0xffffff : ev.colorHex, 0.56);
        }
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, 5.5, ev.z);
        this.flashLightIntensity = 26;
        this.fovPunch = 11.5;
        this.postfx.pulseBloom(1.32);
        continue;
      }

      if (ev.kind === 'projectile_hit') {
        const s = ev.scale ?? 1.2;
        if (projBlastCount < 3) {
          projBlastCount++;
          this.spawnHitFlare(ev.x, ev.y, ev.z, ev.colorHex, 1.45 * Math.min(1.8, s));
          this.spawnCrossFlash(ev.x, ev.y, ev.z, ev.colorHex, 1.65);
          this.spawnShockShell(ev.x, ev.y, ev.z, ev.colorHex, 2.4, 0.18);
          this.spawnArmorSparks(ev.x, ev.y, ev.z, ev.colorHex, 14, 1.2);
          this.postfx.pulseBloom(0.55);
        } else {
          this.spawnArmorSparks(ev.x, ev.y, ev.z, ev.colorHex, 6, 0.9);
        }
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, ev.y, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 7.5);
        continue;
      }

      if (ev.kind === 'combo_chain' || ev.kind === 'route_finish') {
        // Keep combos clean: NO floor ripples or cluttered rings — crisp on-target hit flares carry the impact!
        if (ev.routeId === 'beta' || ev.routeId === 'omega') {
          this.spawnLightningBolt(ev.x - 0.9, 3.6, ev.z, ev.x + 0.9, 0.5, ev.z, 0x7dd3fc, 0.2);
        }
        continue;
      }

      if (ev.kind === 'escape_success') {
        this.spawnRing(ev.x, 0.25, ev.z, 0x38bdf8, 6.5, 0);
        this.spawnRing(ev.x, 0.8, ev.z, 0xe0f2fe, 4.5, 0.05);
        this.spawnBurst(ev.x, ev.y, ev.z, 0x38bdf8, 22, 1.5);
        continue;
      }

      if (ev.kind === 'fire_burst_escape') {
        // Huge erupting crimson-gold radial shockwave + fiery spark burst!
        this.spawnRing(ev.x, 0.22, ev.z, 0xdc2626, 11.5, 0);
        this.spawnRing(ev.x, 0.62, ev.z, 0xfef08a, 9.2, 0.06);
        this.spawnRing(ev.x, 1.15, ev.z, 0xf97316, 7.6, 0.12);
        this.spawnPillar(ev.x, ev.z, 0xef4444, 1.85, 0.56);
        this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 0xf97316, 36, 2.0);
        this.spawnBurst(ev.x, ev.y + 0.6, ev.z, 0xfef08a, 18, 1.7);
        this.flashLight.color.setHex(0xf97316);
        this.flashLight.position.set(ev.x, 3.8, ev.z);
        this.flashLightIntensity = 16;
        this.fovPunch = 6.2;
        this.postfx.pulseBloom(0.82);
        continue;
      }

      if (ev.kind === 'thunder_hazard') {
        // Crackling cyan flash bolt into the storm field!
        this.spawnLightningBolt(
          ev.x + (Math.random() - 0.5) * 1.4,
          16.5,
          ev.z + (Math.random() - 0.5) * 1.4,
          ev.x,
          0.12,
          ev.z,
          0xe0f2fe,
          0.34,
        );
        this.spawnLightningBolt(
          ev.x + (Math.random() - 0.5) * 2.2,
          13.0,
          ev.z + (Math.random() - 0.5) * 2.2,
          ev.x + (Math.random() - 0.5) * 0.8,
          0.12,
          ev.z + (Math.random() - 0.5) * 0.8,
          0x38bdf8,
          0.28,
        );
        this.spawnRing(ev.x, 0.14, ev.z, 0x38bdf8, 5.4, 0);
        this.spawnBurst(ev.x, 0.5, ev.z, 0x7dd3fc, 14, 1.2);
        this.flashLight.color.setHex(0x38bdf8);
        this.flashLight.position.set(ev.x, 3.5, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 10);
        continue;
      }

      if (ev.kind === 'water_blink') {
        // Sweeping aqua water-ring & translucent splash burst!
        this.spawnRing(ev.x, 0.18, ev.z, 0x06b6d4, 6.2, 0);
        this.spawnRing(ev.x, 0.85, ev.z, 0xa5f3fc, 4.4, 0.05);
        this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 0x22d3ee, 22, 1.45);
        this.spawnBurst(ev.x, ev.y + 0.6, ev.z, 0xe0f2fe, 10, 1.15);
        this.flashLight.color.setHex(0x06b6d4);
        this.flashLight.position.set(ev.x, 2.4, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 8);
        continue;
      }

      if (ev.kind === 'witch_summon') {
        // Subtle compact violet astral burst (NO tall vertical light pillar!)
        this.spawnBurst(ev.x, ev.y, ev.z, 0xa855f7, 14, 0.95);
        this.spawnBurst(ev.x, ev.y + 0.2, ev.z, 0xddd6fe, 8, 0.72);
        this.flashLight.color.setHex(0x7e22ce);
        this.flashLight.position.set(ev.x, 1.8, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 3.2);
        continue;
      }

      if (ev.kind === 'evo_rechoose') {
        // Clean shimmering white-gold reset pulse ring!
        this.spawnRing(ev.x, 0.24, ev.z, 0xffffff, 7.2, 0);
        this.spawnRing(ev.x, 0.72, ev.z, 0xfde047, 5.6, 0.08);
        this.spawnBurst(ev.x, ev.y + 0.5, ev.z, 0xfef08a, 18, 1.3);
        this.spawnBurst(ev.x, ev.y + 0.7, ev.z, 0xffffff, 12, 1.1);
        this.flashLight.color.setHex(0xfef08a);
        this.flashLight.position.set(ev.x, 3.0, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 9);
        this.postfx.pulseBloom(0.5);
        continue;
      }

      if (ev.kind === 'red_flash') {
        // Crisp red (unblockable) or electric blue (parryable counter leap) warning gleam!
        const gc = ev.colorHex || 0xef4444;
        this.spawnArmorSparks(ev.x, ev.y, ev.z, gc, 12, 1.05);
        this.flashLight.color.setHex(gc);
        this.flashLight.position.set(ev.x, ev.y, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 5.2);
        continue;
      }

      if (ev.kind === 'element_reaction') {
        // Massive dual-color elemental reaction detonation!
        this.spawnShockShell(ev.x, ev.y, ev.z, ev.colorHex, 5.2, 0.28);
        this.spawnShockShell(ev.x, ev.y, ev.z, 0xffffff, 3.6, 0.18);
        this.spawnCrossFlash(ev.x, ev.y, ev.z, ev.colorHex, 2.9);
        this.spawnCrossFlash(ev.x, ev.y, ev.z, 0xffffff, 2.2);
        this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, 38, 2.1);
        this.spawnArmorSparks(ev.x, ev.y, ev.z, 0xffffff, 26, 1.85);
        for (let b = 0; b < 4; b++) {
          const a = (b / 4) * Math.PI * 2 + Math.random() * 0.6;
          this.spawnLightningBolt(ev.x + Math.cos(a) * 2.5, 14, ev.z + Math.sin(a) * 2.5, ev.x, ev.y, ev.z, b % 2 === 0 ? ev.colorHex : 0xffffff, 0.34);
        }
        this.flashLight.color.setHex(ev.colorHex);
        this.flashLight.position.set(ev.x, ev.y + 0.5, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 20);
        this.fovPunch = Math.max(this.fovPunch, 7.6);
        this.postfx.pulseBloom(1.18);
        continue;
      }

      if (ev.kind === 'wakeup') {
        // Mecha back-thruster jet boost bursting downward & backward off the deck to power get-up!
        for (let i = 0; i < 16; i++) {
          const isBlue = i % 2 === 0;
          const mat = new THREE.MeshBasicMaterial({
            color: isBlue ? 0x7dd3fc : 0xffffff,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const jet = new THREE.Mesh(this.particleGeo, mat);
          const a = Math.random() * Math.PI * 2;
          const spd = 2.4 + Math.random() * 5.2;
          const vx = Math.cos(a) * spd;
          const vz = Math.sin(a) * spd;
          const vy = 0.6 + Math.random() * 2.2;
          jet.position.set(ev.x + (Math.random() - 0.5) * 0.4, 0.36 + Math.random() * 0.35, ev.z + (Math.random() - 0.5) * 0.4);
          jet.scale.set(0.24, 0.24, 2.2 + Math.random() * 1.4);
          jet.lookAt(jet.position.x + vx, jet.position.y + vy, jet.position.z + vz);
          this.scene.add(jet);
          this.particles.push({
            mesh: jet,
            vx,
            vy,
            vz,
            gravity: 3.5,
            life: 0,
            maxLife: 0.28 + Math.random() * 0.2,
          });
        }
        this.flashLight.color.setHex(0x7dd3fc);
        this.flashLight.position.set(ev.x, 0.85, ev.z);
        this.flashLightIntensity = Math.max(this.flashLightIntensity, 3.6);
        continue;
      }

      if (ev.kind === 'hit' || ev.kind === 'launch' || ev.kind === 'perfect_dodge' || ev.kind === 'ko') {
        // Crisp localized metallic impact sparks RIGHT at the exact blade-on-armor contact point!
        const s = ev.scale ?? 1;
        const isPerfectDodge = ev.kind === 'perfect_dodge';
        const isAwakenedHit = s >= 1.3 || ev.kind === 'launch' || ev.kind === 'ko';
        const sparkColor = isPerfectDodge ? 0xfde047 : isAwakenedHit ? ev.colorHex : 0xfef08a;
        const sparkCount = ev.kind === 'ko' ? 42 : ev.kind === 'launch' ? 30 : isPerfectDodge ? 26 : isAwakenedHit ? 22 : 14;
        this.spawnArmorSparks(ev.x, ev.y, ev.z, sparkColor, sparkCount, s);
        if (isPerfectDodge) {
          this.spawnCrossFlash(ev.x, ev.y + 0.1, ev.z, 0xfde047, 2.2);
          this.spawnShockShell(ev.x, ev.y + 0.1, ev.z, 0xfde047, 3.0, 0.2);
          this.postfx.pulseBloom(0.75);
        } else if (isAwakenedHit) {
          this.spawnCrossFlash(ev.x, ev.y, ev.z, ev.colorHex, Math.min(2.8, 1.2 + s * 0.55));
          this.spawnShockShell(ev.x, ev.y, ev.z, ev.colorHex, Math.min(4.4, 1.65 + s * 0.9), 0.19);
          this.spawnBurst(ev.x, ev.y, ev.z, ev.colorHex, ev.kind === 'ko' ? 28 : ev.kind === 'launch' ? 18 : 10, Math.min(2.0, s * 0.85));
          this.postfx.pulseBloom(ev.kind === 'ko' ? 1.15 : ev.kind === 'launch' ? 0.86 : 0.54);
          if (ev.kind === 'launch') this.fovPunch = Math.max(this.fovPunch, 3.2 + Math.min(3.5, s));
          if (ev.kind === 'ko') this.fovPunch = Math.max(this.fovPunch, 8.2);
        }
        this.flashLight.color.setHex(ev.kind === 'perfect_dodge' ? ev.colorHex : isAwakenedHit ? ev.colorHex : 0xfb923c);
        this.flashLight.position.set(ev.x, ev.y + 0.15, ev.z);
        this.flashLightIntensity = Math.max(
          this.flashLightIntensity,
          ev.kind === 'ko' ? 24 : ev.kind === 'launch' ? 14 : isAwakenedHit ? 8.5 : 3.2,
        );
      }

      if (ev.kind === 'launch' && (ev.scale ?? 1) >= 1.5) {
        this.spawnHitFlare(ev.x, ev.y + 0.15, ev.z, ev.colorHex, 1.85);
      }
    }
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number, scale: number): void {
    const budget = Math.max(0, 240 - this.particles.length);
    const n = Math.min(count, budget);
    if (n <= 0) return;
    for (let i = 0; i < n; i++) {
      const isStreak = i % 2 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: isStreak && i % 4 === 0 ? 0xe0f2fe : colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const spd = (3.4 + Math.random() * 8.4) * scale * 0.65;
      const vx = Math.cos(a) * spd;
      const vy = 1.6 + Math.random() * 6.4 * scale * 0.58;
      const vz = Math.sin(a) * spd;
      const baseS = (0.55 + Math.random() * 0.75) * Math.min(1.6, scale);
      if (isStreak) {
        // Sharp velocity-aligned anime spark streak (never floating dice!)
        mesh.scale.set(baseS * 0.34, baseS * 0.34, baseS * 2.8);
        mesh.lookAt(x + vx, y + vy, z + vz);
      } else {
        mesh.scale.setScalar(baseS * 0.72);
      }
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx,
        vy,
        vz,
        gravity: isStreak ? 10 : 6,
        life: 0,
        maxLife: isStreak ? 0.24 + Math.random() * 0.2 : 0.38 + Math.random() * 0.32,
      });
    }
  }

  /** Razor-thin white-hot metallic spark shower right at the exact sword-to-armor impact point! */
  private spawnArmorSparks(x: number, y: number, z: number, colorHex: number, count: number, scale: number): void {
    if (this.particles.length >= 240) return;
    // Tight brief white spark core (crisp feedback, zero glare!)
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.particleGeo, coreMat);
    core.position.set(x, y, z);
    core.scale.setScalar(0.9 * Math.min(1.35, scale));
    this.scene.add(core);
    this.particles.push({ mesh: core, vx: 0, vy: 0, vz: 0, gravity: 0, life: 0, maxLife: 0.085 });

    // Fast radial razor spark streaks flying outward from the hit armor point
    const n = Math.min(count, Math.max(0, 240 - this.particles.length));
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffffff : i % 2 === 0 ? colorHex : 0xfb923c,
        transparent: true,
        opacity: 0.98,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spark = new THREE.Mesh(this.particleGeo, mat);
      spark.position.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.28) * 1.4;
      const spd = (4.8 + Math.random() * 8.2) * Math.min(1.4, scale);
      const vx = Math.cos(theta) * spd;
      const vy = Math.sin(elev) * spd * 0.8 + 1.4;
      const vz = Math.sin(theta) * spd;
      spark.scale.set(0.14, 0.14, 2.2 + Math.random() * 1.4);
      spark.lookAt(x + vx, y + vy, z + vz);
      this.scene.add(spark);
      this.particles.push({
        mesh: spark,
        vx,
        vy,
        vz,
        gravity: 16,
        life: 0,
        maxLife: 0.16 + Math.random() * 0.14,
      });
    }
  }

  /** Crisp, localized armor impact flash right on the struck mech (replaces cluttered shockwave rings!). */
  private spawnHitFlare(x: number, y: number, z: number, colorHex: number, scale: number): void {
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.particleGeo, coreMat);
    core.position.set(x, y, z);
    core.scale.setScalar(2.4 * Math.min(1.6, scale));
    this.scene.add(core);
    this.particles.push({ mesh: core, vx: 0, vy: 0, vz: 0, gravity: 0, life: 0, maxLife: 0.11 });

    const fireMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fire = new THREE.Mesh(this.particleGeo, fireMat);
    fire.position.set(x, y, z);
    fire.scale.setScalar(3.6 * Math.min(1.6, scale));
    this.scene.add(fire);
    this.particles.push({ mesh: fire, vx: 0, vy: 0.5, vz: 0, gravity: 0, life: 0, maxLife: 0.18 });
  }

  /** Anime razor-sharp 4-point white-hot impact star slash (punchy HIT feedback, zero lingering fog!). */
  private spawnCrossFlash(x: number, y: number, z: number, colorHex: number, scale: number): void {
    const rot = Math.random() * Math.PI;
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xffffff : colorHex,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ray = new THREE.Mesh(this.particleGeo, mat);
      ray.position.set(x, y, z);
      ray.rotation.set(0, rot + i * (Math.PI * 0.5), (Math.random() - 0.5) * 0.55);
      ray.scale.set(0.18 * scale, 0.18 * scale, 4.4 * scale);
      this.scene.add(ray);
      this.particles.push({ mesh: ray, vx: 0, vy: 0, vz: 0, gravity: 0, life: 0, maxLife: 0.12 });
    }
  }

  /** Fast expanding spherical plasma explosion shell right at the contact point (snaps away cleanly!). */
  private spawnFxSprite(
    x: number,
    y: number,
    z: number,
    map: THREE.CanvasTexture,
    colorHex: number,
    vx: number,
    vy: number,
    vz: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    startOpacity = 0.95,
    rotSpeed = 0,
    gravity = 0,
    targetX?: number,
    targetY?: number,
    targetZ?: number,
  ): void {
    if (this.fxSprites.length >= 90) return;
    const mat = new THREE.SpriteMaterial({
      map,
      color: colorHex,
      transparent: true,
      opacity: startOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(startScale);
    this.scene.add(sprite);
    this.fxSprites.push({
      sprite,
      vx,
      vy,
      vz,
      gravity,
      life: 0,
      maxLife,
      startScale,
      endScale,
      startOpacity,
      rotSpeed,
      targetX,
      targetY,
      targetZ,
    });
  }

  private spawnGroundDecal(
    x: number,
    y: number,
    z: number,
    map: THREE.CanvasTexture,
    startScale: number,
    endScale: number,
    maxLife: number,
    colorHex = 0xffffff,
    spinSpeed = 0,
  ): void {
    if (this.fxDecals.length >= 16) return;
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.fxDecals.push({ mesh, life: 0, maxLife, startScale, endScale, spinSpeed });
  }

  private spawnWaterStream(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    height: number,
    maxLife: number,
  ): void {
    if (this.fxRibbons.length >= 10) return;
    const pts: THREE.Vector3[] = [];
    const segs = 18;
    const phase = Math.random() * Math.PI * 2;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = phase + t * Math.PI * 2.25;
      const r = radius * (0.72 + Math.sin(t * Math.PI) * 0.42);
      pts.push(new THREE.Vector3(Math.cos(a) * r, t * height, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 24, 0.14, 7, false);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38e0f8,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    this.scene.add(mesh);
    this.fxRibbons.push({ mesh, life: 0, maxLife, spinSpeed: 7.5 });
  }

  private spawnShockShell(x: number, y: number, z: number, colorHex: number, maxScale: number, maxLife: number): void {
    if (this.shockShells.length >= 14) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(this.shockShellGeo, mat);
    shell.position.set(x, y, z);
    shell.scale.setScalar(0.18);
    this.scene.add(shell);
    this.shockShells.push({ mesh: shell, life: 0, maxLife, maxScale });
  }

  /** Towering volcanic magma geyser erupting out of Fire's S4 lava fissures! */
  private spawnMagmaGeyser(x: number, z: number, scale: number): void {
    this.spawnPillar(x, z, 0xf97316, 0.65 * scale, 0.46);
    this.spawnPillar(x, z, 0xfef08a, 0.35 * scale, 0.32);
    this.spawnBurst(x, 0.6, z, 0xef4444, 10, 1.55 * scale);
    this.spawnBurst(x, 1.4, z, 0xfef08a, 6, 1.3 * scale);
    this.flashLight.color.setHex(0xf97316);
    this.flashLight.position.set(x, 2.2, z);
    this.flashLightIntensity = Math.max(this.flashLightIntensity, 10.5);
  }

  private spawnRing(_x: number, _y: number, _z: number, _colorHex: number, _maxScale: number, _delay = 0): void {
    // Expanding ground/air ripple rings intentionally disabled to keep sightlines clean.
  }

  private spawnPillar(x: number, z: number, colorHex: number, baseRadius: number, maxLife: number): void {
    // Outer streaming plasma column
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex.pillarTex,
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.position.set(x, 12, z);
    mesh.scale.set(baseRadius, 1, baseRadius);
    this.scene.add(mesh);
    this.pillars.push({ mesh, life: 0, maxLife, baseRadius });

    // Brighter sharp inner energy core column
    const coreMat = new THREE.MeshBasicMaterial({
      map: this.tex.pillarTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(this.pillarGeo, coreMat);
    coreMesh.position.set(x, 12, z);
    const coreR = baseRadius * 0.42;
    coreMesh.scale.set(coreR, 1, coreR);
    this.scene.add(coreMesh);
    this.pillars.push({ mesh: coreMesh, life: 0, maxLife: maxLife * 0.78, baseRadius: coreR });
  }

  private spawnSlashArc(
    f: FighterState,
    colorHex: number,
    scale: number,
    skillId?: string,
    family: DeityFamily = 'mortal',
    tier: 0 | 1 | 2 = 0,
    routeId?: FighterState['routeId'],
  ): void {
    // Elemental & route-differentiated blade light (uses YXZ order so yaw always aims along +Z first!)
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    const isA2 = skillId === 'A2';
    const isA3 = skillId === 'A3';
    const isParry = skillId === 'S2_PARRY' || skillId === 'C2_PARRY';
    const isDash = skillId === 'S3_DASH' || skillId === 'C3_DASH';
    const isOverhead = isA3 || Boolean(skillId?.startsWith('FIN_')) || Boolean(skillId?.startsWith('S4_'));

    const tex =
      family === 'fire'
        ? this.tex.slashFireTex
        : family === 'thunder'
          ? this.tex.slashThunderTex
          : family === 'water'
            ? this.tex.slashWaterTex
            : family === 'witch'
              ? this.tex.slashWitchTex
              : this.tex.slashArcTex;

    // Distinct core & outer palette per deity (softened witch violet, NO pink wash!)
    let outerColor = colorHex;
    let coreColor = 0xe0f2fe;
    if (routeId === 'alpha') {
      outerColor = 0xf97316;
      coreColor = 0xfef08a;
    } else if (routeId === 'beta') {
      outerColor = 0x38bdf8;
      coreColor = 0xe0f2fe;
    } else if (routeId === 'gamma') {
      outerColor = 0x06b6d4;
      coreColor = 0xecfeff;
    } else if (routeId === 'delta') {
      outerColor = 0x7e22ce;
      coreColor = 0xd8b4fe;
    } else if (routeId === 'omega') {
      outerColor = 0xeab308;
      coreColor = 0xfef9c3;
    } else if (family === 'fire') {
      outerColor = tier === 2 ? 0xef4444 : 0xf97316;
      coreColor = 0xfde68a;
    } else if (family === 'thunder') {
      outerColor = tier === 2 ? 0x6366f1 : 0x38bdf8;
      coreColor = 0xf0f9ff;
    } else if (family === 'water') {
      outerColor = tier === 2 ? 0x0284c7 : 0x06b6d4;
      coreColor = 0xe0f2fe;
    } else if (family === 'witch') {
      outerColor = tier === 2 ? 0x6b21a8 : 0x7e22ce;
      coreColor = 0xddd6fe;
    }

    // Distinct blade silhouette proportions per deity!
    const widthStretch =
      family === 'fire' ? 1.18 : family === 'water' ? 1.24 : family === 'thunder' ? 0.92 : family === 'witch' ? 1.06 : 1.0;
    const heightStretch =
      family === 'fire' ? 1.12 : family === 'thunder' ? 1.28 : family === 'witch' ? 1.16 : 1.0;

    const rotX = isOverhead ? 0.0 : isParry ? -0.42 : isDash ? -1.04 : isA2 ? -1.16 : -1.24;
    const rotY = isOverhead ? f.yaw + Math.PI * 0.5 : f.yaw + (isDash && family === 'thunder' ? Math.PI * 0.5 : 0);
    const rotZ = isOverhead ? 0.42 : isParry ? 0.18 : isA2 ? 0.66 : -0.58;
    const spinDir = isA2 ? 1 : -1;
    const lifeBase = family === 'fire' ? 0.36 : family === 'water' ? 0.38 : family === 'thunder' ? 0.28 : 0.34;
    const spinSpeed = family === 'water' ? 10.5 : family === 'thunder' ? 12.5 : 7.8;
    const a3Boost = isA3 ? 1.24 : 1.0;
    const finalScale = scale * a3Boost;
    const forwardBias = isDash ? 0.36 : isA3 ? 0.28 : 0.18;
    const heightBias = isA3 ? 0.12 : 0;

    // Anchor slash directly to the live posed sword grip/blade midpoint (moves WITH the sword!)
    const basePos = new THREE.Vector3(f.x + fx * (isDash ? 0.85 : 0.65), f.y + (isOverhead ? 1.44 : 1.22), f.z + fz * (isDash ? 0.85 : 0.65));
    const rig = this.rigs.get(f.id);
    if (rig?.customWeapon) {
      rig.root.updateMatrixWorld(true);
      const gripW = new THREE.Vector3(0, 0, 0).applyMatrix4(rig.customWeaponMount.matrixWorld);
      const tipW = new THREE.Vector3(0, 0, rig.weaponTipLocalZ * 0.45).applyMatrix4(rig.customWeaponMount.matrixWorld);
      basePos.copy(gripW).lerp(tipW, 0.72);
      basePos.x += fx * forwardBias;
      basePos.y += heightBias;
      basePos.z += fz * forwardBias;
    }

    // Dual-layer stylish sword-light crescent (element outer arc + razor-bright white inner edge!) + swing spark spray
    const singleMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: outerColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const single = new THREE.Mesh(this.slashGeo, singleMat);
    single.rotation.order = 'YXZ';
    single.position.copy(basePos);
    single.rotation.set(rotX, rotY, rotZ);
    single.scale.set(finalScale * widthStretch, finalScale * heightStretch, 1);
    this.scene.add(single);
    this.slashes.push({
      mesh: single,
      life: 0,
      maxLife: lifeBase * 0.9,
      spinSpeed: spinDir * spinSpeed,
      fighterId: f.id,
      yaw: f.yaw,
      forwardBias,
      heightBias,
    });

    const coreMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: coreColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.slashGeo, coreMat);
    core.rotation.order = 'YXZ';
    core.position.copy(basePos);
    core.rotation.set(rotX, rotY, rotZ + spinDir * 0.08);
    core.scale.set(finalScale * widthStretch * 0.82, finalScale * heightStretch * 0.72, 1);
    this.scene.add(core);
    this.slashes.push({
      mesh: core,
      life: 0,
      maxLife: lifeBase * 0.56,
      spinSpeed: spinDir * spinSpeed * 1.15,
      fighterId: f.id,
      yaw: f.yaw,
      forwardBias,
      heightBias,
    });
    this.spawnArmorSparks(basePos.x, basePos.y, basePos.z, coreColor, tier >= 2 ? 12 : tier >= 1 ? 8 : 5, 0.78 + tier * 0.2);
    void coreColor;
    void tier;
    void routeId;
  }

  private spawnLightningBolt(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    colorHex: number,
    maxLife: number,
  ): void {
    const segs = 7;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 0.72;
      pts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(x1, x2, t) + (Math.random() - 0.5) * jitter,
          THREE.MathUtils.lerp(y1, y2, t) + (Math.random() - 0.5) * jitter * 0.4,
          THREE.MathUtils.lerp(z1, z2, t) + (Math.random() - 0.5) * jitter,
        ),
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.bolts.push({ line, life: 0, maxLife });
  }

  private emitEvolvedAmbient(rig: FighterRig, f: FighterState, family: DeityFamily, tier: number, dt: number): void {
    if (tier === 0 || f.state === 'ko') return;
    rig.ambientTimer += dt;
    rig.boltTimer += dt;

    if (family === 'fire' && rig.ambientTimer >= (tier === 2 ? 0.045 : 0.09)) {
      rig.ambientTimer = 0;
      const a = Math.random() * Math.PI * 2;
      const rad = 0.45 + Math.random() * (tier === 2 ? 1.25 : 0.8);
      const color = Math.random() > 0.35 ? 0xf97316 : 0xfde047;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(f.x + Math.cos(a) * rad, f.y + 0.3 + Math.random() * 0.9, f.z + Math.sin(a) * rad);
      mesh.scale.setScalar(tier === 2 ? 0.78 : 0.54);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 1.1,
        vy: 3.2 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 1.1,
        gravity: -1.6,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
      });
    }

    if (family === 'thunder' && rig.boltTimer >= (tier === 2 ? 0.14 : 0.26)) {
      rig.boltTimer = 0;
      const a1 = Math.random() * Math.PI * 2;
      const a2 = a1 + 1.2 + Math.random();
      const rad = tier === 2 ? 1.5 : 1.1;
      this.spawnLightningBolt(
        f.x + Math.cos(a1) * rad,
        f.y + 0.5 + Math.random() * 2.1,
        f.z + Math.sin(a1) * rad,
        f.x + Math.cos(a2) * rad,
        f.y + 0.4 + Math.random() * 2.2,
        f.z + Math.sin(a2) * rad,
        Math.random() > 0.4 ? 0x7dd3fc : 0xfef9c3,
        0.15,
      );
    }

    if (family === 'water' && rig.ambientTimer >= (tier === 2 ? 0.065 : 0.12)) {
      rig.ambientTimer = 0;
      const a = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * (tier === 2 ? 1.3 : 0.85);
      const color = Math.random() > 0.45 ? 0x22d3ee : 0xa5f3fc;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(f.x + Math.cos(a) * rad, f.y + 0.2 + Math.random() * 0.9, f.z + Math.sin(a) * rad);
      mesh.scale.setScalar(tier === 2 ? 0.62 : 0.44);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: -Math.sin(a) * 1.4,
        vy: 1.6 + Math.random() * 1.8,
        vz: Math.cos(a) * 1.4,
        gravity: -0.6,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.22,
      });
    }

    if (family === 'witch' && rig.ambientTimer >= (tier === 2 ? 0.06 : 0.11)) {
      rig.ambientTimer = 0;
      const a = Math.random() * Math.PI * 2;
      const rad = 0.65 + Math.random() * (tier === 2 ? 1.35 : 0.95);
      const color = Math.random() > 0.45 ? 0xa855f7 : 0xf0abfc;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.84,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(f.x + Math.cos(a) * rad, f.y + 0.35 + Math.random() * 1.2, f.z + Math.sin(a) * rad);
      mesh.scale.setScalar(tier === 2 ? 0.68 : 0.48);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: -Math.sin(a) * 1.2,
        vy: 1.9 + Math.random() * 2.1,
        vz: Math.cos(a) * 1.2,
        gravity: -0.9,
        life: 0,
        maxLife: 0.62 + Math.random() * 0.25,
      });
    }
  }

  private disposeTransientTree(root: THREE.Object3D): void {
    const sharedTextures = new Set<THREE.Texture | null>([
      this.tex.arenaDeckMap,
      this.tex.arenaDeckRoughness,
      this.tex.arenaDeckBump,
      this.tex.mechaArmorMap,
      this.tex.mechaArmorBump,
      this.tex.runeCircleTex,
      this.tex.glowSpriteTex,
      this.tex.wingFeatherTex,
      this.tex.slashArcTex,
      this.tex.slashFireTex,
      this.tex.slashThunderTex,
      this.tex.slashWaterTex,
      this.tex.slashWitchTex,
      this.tex.shockwaveRingTex,
      this.tex.pillarTex,
    ]);
    root.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        if (child.geometry !== this.particleGeo && child.geometry !== this.ringGeo && child.geometry !== this.pillarGeo && child.geometry !== this.slashGeo) {
          child.geometry.dispose();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          const texMap = 'map' in m ? (m.map as THREE.Texture | null) : null;
          if (texMap && !sharedTextures.has(texMap)) {
            texMap.dispose();
          }
          m.dispose();
        }
      }
    });
  }

  private createHazardVisual(h: LightningHazard): HazardVisual {
    const group = new THREE.Group();
    group.position.set(h.x, 0, h.z);

    // Crackling cyan-white rotating runeCircleTex storm field covering exact diameter = h.radius * 2
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.tex.runeCircleTex,
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const runePlane = new THREE.Mesh(new THREE.PlaneGeometry(h.radius * 2, h.radius * 2), runeMat);
    runePlane.rotation.x = -Math.PI / 2;
    runePlane.position.y = 0.06;
    group.add(runePlane);

    // Crisp outer perimeter ring
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(h.radius - 0.14, h.radius + 0.06, 40), outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.09;
    group.add(outerRing);

    // Faint translucent electric hemisphere dome
    const domeMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(h.radius, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), domeMat);
    dome.position.y = 0.04;
    group.add(dome);

    this.scene.add(group);
    return {
      group,
      runePlane,
      runeMat,
      outerRing,
      outerRingMat,
      dome,
      domeMat,
      boltTimer: 0.02,
    };
  }

  private createMinionVisual(m: SummonMinion): MinionVisual {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x7e22ce,
      emissive: 0x3b0764,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.72,
    });
    const darkCoreMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      roughness: 0.5,
      metalness: 0.6,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x6b21a8,
      emissiveIntensity: 0.5,
      roughness: 0.24,
      metalness: 0.8,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
    const scytheMat = new THREE.MeshBasicMaterial({
      color: 0xf5d0fe,
      transparent: true,
      opacity: 0.94,
    });

    // Tapered hooded floating robe / puppet chassis
    const cloakLower = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 6), armorMat);
    cloakLower.position.y = 0.78;
    cloakLower.rotation.x = Math.PI;
    cloakLower.scale.set(1.0, 1.0, 0.85);
    body.add(cloakLower);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.34), armorMat);
    torso.position.y = 1.24;
    body.add(torso);

    const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), eyeMat);
    chestGem.position.set(0, 1.24, 0.19);
    body.add(chestGem);

    // Shoulder mantle plates
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.32), trimMat);
      shoulder.position.set(s * 0.3, 1.38, 0);
      shoulder.rotation.z = s * -0.35;
      body.add(shoulder);
    }

    // Hooded mecha-witch head + glowing magenta visor eyes!
    const headCore = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.28), darkCoreMat);
    headCore.position.set(0, 1.62, 0.02);
    body.add(headCore);

    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.56, 6), armorMat);
    hood.position.set(0, 1.84, -0.05);
    hood.rotation.x = -0.28;
    body.add(hood);

    const hoodBrim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 12), trimMat);
    hoodBrim.position.set(0, 1.68, 0.02);
    hoodBrim.rotation.x = Math.PI * 0.42;
    body.add(hoodBrim);

    // Twin glowing magenta visor eyes
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.045, 0.05), eyeMat);
      eye.position.set(s * 0.075, 1.62, 0.165);
      eye.rotation.z = s * -0.2;
      body.add(eye);
    }

    // Mini floating arm wielding a curved astral scythe!
    const scytheArm = new THREE.Group();
    scytheArm.position.set(0.34, 1.24, 0.08);
    const armPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.16), armorMat);
    armPod.position.y = -0.1;
    const sShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.35, 6), trimMat);
    sShaft.rotation.x = Math.PI / 2;
    sShaft.position.set(0, -0.18, 0.56);
    const sBlade = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.065, 6, 16, Math.PI * 0.9),
      scytheMat,
    );
    sBlade.rotation.x = Math.PI / 2;
    sBlade.rotation.z = -Math.PI * 0.42;
    sBlade.position.set(0.14, -0.18, 1.18);
    scytheArm.add(armPod, sShaft, sBlade);
    body.add(scytheArm);

    // Rotating soul rune ring underneath minion
    const soulRingMat = new THREE.MeshBasicMaterial({
      map: this.tex.runeCircleTex,
      color: 0xa855f7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const soulRing = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), soulRingMat);
    soulRing.rotation.x = -Math.PI / 2;
    soulRing.position.y = 0.08;
    group.add(soulRing);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf0abfc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 20), outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.1;
    group.add(outerRing);

    group.position.set(m.x, m.y, m.z);
    group.rotation.y = m.yaw;
    this.scene.add(group);

    return {
      group,
      body,
      armorMat,
      eyeMat,
      scytheArm,
      scytheMat,
      soulRing,
      soulRingMat,
      outerRing,
      outerRingMat,
    };
  }

  public getClashAnchors(fighterId: string): Record<ClashAnchorSlot, { x: number; y: number; z: number }> | null {
    const rig = this.rigs.get(fighterId);
    if (!rig) return null;
    rig.root.updateMatrixWorld(true);
    const localToW = (obj: THREE.Object3D, lx: number, ly: number, lz: number) => {
      const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(obj.matrixWorld);
      return { x: v.x, y: v.y, z: v.z };
    };
    const hb = this.modelHitboxes.get(fighterId);
    const hilt = hb ? { x: hb.gx, y: hb.gy, z: hb.gz } : localToW(rig.customWeaponMount, 0, 0, 0);
    const bladeTip = hb
      ? { x: (hb.gx + hb.tx) * 0.52, y: (hb.gy + hb.ty) * 0.52, z: (hb.gz + hb.tz) * 0.52 }
      : localToW(rig.customWeaponMount, 0, 0, rig.weaponTipLocalZ * 0.72);
    const isKneel = Boolean(rig.lastPose && rig.lastPose.bodyPosY < -0.25);
    // Anchor body points relative to rig.root (ground y=0!) so ground-snap offsets NEVER drag weak points down to the knees!
    // NOTE: in rig.root local space (+Z forward, +Y up), +X is character's LEFT and -X is RIGHT!
    return {
      hilt,
      blade_tip: bladeTip,
      eye: localToW(rig.root, 0, isKneel ? 1.5 : 1.82, 0.14),
      chest: localToW(rig.root, 0, isKneel ? 1.14 : 1.34, 0.28),
      hand_l: localToW(rig.root, 0.42, isKneel ? 1.66 : 1.36, 0.28),
      hand_r: hilt,
    };
  }

  public projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      visible: v.z < 1 && v.z > -1,
    };
  }

  private buildDeitySpirit(): void {
    // Colossal radiant Deity Avatar phantom that descends from heaven into the evolving fighter!
    this.deitySpirit = new THREE.Group();
    this.deitySpiritMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const torso = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), this.deitySpiritMat);
    torso.scale.set(1.1, 1.5, 0.7);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), this.deitySpiritMat);
    head.position.y = 1.6;
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 8, 24), this.deitySpiritMat);
    crown.position.set(0, 1.75, -0.2);
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({
        map: this.tex.runeCircleTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    halo.position.set(0, 1.2, -0.45);
    const wingGeo = new THREE.PlaneGeometry(2.4, 5.8);
    wingGeo.translate(0, 2.5, 0);
    const wingMat = new THREE.MeshBasicMaterial({
      map: this.tex.wingFeatherTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wL = new THREE.Mesh(wingGeo, wingMat);
    wL.position.set(-0.6, 0.6, -0.2);
    wL.rotation.z = 1.05;
    const wR = new THREE.Mesh(wingGeo, wingMat);
    wR.position.set(0.6, 0.6, -0.2);
    wR.rotation.z = -1.05;
    this.deitySpirit.add(torso, head, crown, halo, wL, wR);
    this.deitySpirit.visible = false;
    this.scene.add(this.deitySpirit);
  }

  public render(
    fighters: FighterState[],
    shake: number,
    dt: number,
    projectiles: Projectile[] = [],
    hazards: LightningHazard[] = [],
    minions: SummonMinion[] = [],
    cinematic?: {
      active: boolean;
      progress: number;
      fighterId: string | null;
      colorHex: number;
      family?: 'fire' | 'thunder' | 'water' | 'witch';
    },
    lockOnEnabled = true,
    clash: ClashState | null = null,
  ): void {
    const isCinematic = Boolean(cinematic?.active && cinematic.fighterId);
    const isClashIntro = clash?.phase === 'intro';
    // Ultra-slow-motion (8%) for world/opponents during close-up cinematic or RB clash intro!
    const worldDt = isCinematic || isClashIntro ? dt * 0.08 : dt;
    this.clock += worldDt;

    // Animate orbital arena architecture!
    // Hangar overhead steel ring stays completely stationary (no magical floating spinning!)
    void this.arenaSeal;
    void this.orbitalRingA;
    void this.orbitalRingB;
    for (let i = 0; i < this.pylonHalos.length; i++) {
      this.pylonHalos[i].visible = Math.sin(this.clock * 2.2 + i * 0.9) > -0.35;
    }
    for (const s of this.shards) {
      s.mesh.position.y = s.baseY + Math.sin(this.clock * s.speed + s.phase) * 0.9;
      s.mesh.rotation.y = this.clock * 0.4 + s.phase;
    }

    if (this.flashLightIntensity > 0.05) {
      this.flashLightIntensity *= Math.pow(0.05, dt);
      this.flashLight.intensity = Math.min(6.5, this.flashLightIntensity * 0.38);
    } else {
      this.flashLight.intensity = 0;
    }
    if (Math.abs(this.fovPunch) > 0.05) {
      this.fovPunch *= Math.pow(0.04, dt);
      this.camera.fov = this.baseFov + this.fovPunch;
      this.camera.updateProjectionMatrix();
    } else if (this.camera.fov !== this.baseFov) {
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
    }

    const activeIds = new Set(fighters.map((f) => f.id));
    for (const [id, rig] of this.rigs.entries()) {
      if (!activeIds.has(id)) {
        if (rig.glbInstance) {
          rig.glbInstance.dispose();
          rig.glbInstance = null;
        }
        this.scene.remove(rig.root);
        this.rigs.delete(id);
        this.modelHitboxes.delete(id);
      }
    }

    const player = fighters.find((f) => f.isPlayerControlled) ?? fighters[0];
    // Steam Annihilation Fog: heavy fog (~3 body-lengths visibility) when PLAYER is blinded, clear otherwise!
    const fog = this.scene.fog;
    if (fog instanceof THREE.FogExp2) {
      const targetDensity = (player?.blindFrames ?? 0) > 0 ? 0.145 : 0.008;
      fog.density += (targetDensity - fog.density) * Math.min(1, dt * 7);
    }
    let focusedEnemy: FighterState | undefined;

    for (const f of fighters) {
      let rig = this.rigs.get(f.id);
      if (!rig) {
        rig = this.createRig(f);
        this.rigs.set(f.id, rig);
      }

      // TRUE First-Person Duel View: hide ONLY the local viewer's own mech during 'duel' phase so NOTHING blocks the opponent!
      const hideLocalForFpv =
        Boolean(clash && clash.phase === 'duel' && player && f.id === player.id);
      rig.root.visible = !hideLocalForFpv;

      // Steam Annihilation Blind Mist (victim sees heavy 3-body-length fog; attacker sees light mist around victim!)
      if ((f.blindFrames ?? 0) > 0 && Math.random() < 0.45) {
        this.spawnBurst(
          f.x + (Math.random() - 0.5) * 1.4,
          f.y + 0.6 + Math.random() * 1.3,
          f.z + (Math.random() - 0.5) * 1.4,
          0xe2e8f0,
          1,
          0.95,
        );
      }

      // Combo-route visual aura on ANY form (including mortal!) so players instantly see which route is active!
      if (f.routeId && f.routeTimer > 0) {
        const rt = f.routeId;
        if (rt === 'beta' || rt === 'omega') {
          if (Math.random() < (rt === 'omega' ? 0.5 : 0.38)) {
            const a = Math.random() * Math.PI * 2;
            const r = 0.58 + Math.random() * 0.45;
            this.spawnLightningBolt(
              f.x + Math.cos(a) * r,
              f.y + 0.3 + Math.random() * 1.5,
              f.z + Math.sin(a) * r,
              f.x + Math.cos(a + 1.2) * r * 0.75,
              f.y + 0.5 + Math.random() * 1.4,
              f.z + Math.sin(a + 1.2) * r * 0.75,
              rt === 'omega' ? 0xfef08a : 0x7dd3fc,
              0.12,
            );
          }
        }
        if (Math.random() < 0.62) {
          const a = this.clock * (rt === 'gamma' ? 9.5 : 6.2) + Math.random() * Math.PI * 2;
          const r = 0.62 + Math.random() * 0.28;
          const col =
            rt === 'alpha'
              ? (Math.random() > 0.35 ? 0xf97316 : 0xfef08a)
              : rt === 'beta'
                ? (Math.random() > 0.35 ? 0x38bdf8 : 0xe0f2fe)
                : rt === 'gamma'
                  ? (Math.random() > 0.35 ? 0x06b6d4 : 0xecfeff)
                  : rt === 'delta'
                    ? (Math.random() > 0.35 ? 0xa855f7 : 0xf5d0fe)
                    : (Math.random() > 0.35 ? 0xfde047 : 0xffffff);
          this.spawnBurst(
            f.x + Math.cos(a) * r,
            f.y + 0.45 + Math.random() * 1.35,
            f.z + Math.sin(a) * r,
            col,
            1,
            rt === 'omega' ? 0.92 : 0.74,
          );
        }
      }

      // Golden trailing afterimage ribbons right behind the mech after Perfect Dodge (counterWindow > 0)!
      if (f.counterWindow > 0) {
        const isDodging = f.state === 'dodge';
        const count = isDodging ? 3 : 1;
        for (let k = 0; k < count; k++) {
          if (this.particles.length >= 240) break;
          const mat = new THREE.MeshBasicMaterial({
            color: k === 0 ? 0xfde047 : 0xfffbeb,
            transparent: true,
            opacity: isDodging ? 0.92 : 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const streak = new THREE.Mesh(this.particleGeo, mat);
          const ox = (Math.random() - 0.5) * 0.65;
          const oy = 0.45 + Math.random() * 1.3;
          const oz = (Math.random() - 0.5) * 0.65;
          const vx = -f.vx * 0.35 + (Math.random() - 0.5) * 0.8;
          const vz = -f.vz * 0.35 + (Math.random() - 0.5) * 0.8;
          streak.position.set(f.x + ox, f.y + oy, f.z + oz);
          streak.scale.set(isDodging ? 0.34 : 0.2, isDodging ? 0.34 : 0.2, isDodging ? 4.2 : 2.6);
          if (vx * vx + vz * vz > 0.04) {
            streak.lookAt(streak.position.x + vx, streak.position.y, streak.position.z + vz);
          }
          this.scene.add(streak);
          this.particles.push({
            mesh: streak,
            vx,
            vy: 0.4 + Math.random() * 0.6,
            vz,
            gravity: 1.5,
            life: 0,
            maxLife: isDodging ? 0.34 : 0.22,
          });
        }
        if (isDodging) {
          this.flashLight.color.setHex(0xfde047);
          this.flashLight.position.set(f.x, f.y + 1.3, f.z);
          this.flashLightIntensity = Math.max(this.flashLightIntensity, 7.5);
        }
      }

      // Red-flash eye/head warning glint during unblockable dodge-only attacks!
      if ((f.redFlashFrames ?? 0) > 0 && (f.redFlashFrames ?? 0) % 6 === 0) {
        this.spawnBurst(f.x, f.y + 1.85, f.z, 0xef4444, 4, 0.72);
      }

      // Blue-flash warning glint during Perfect-Dodge ABX counter leap (dodgeable & parryable!)
      if ((f.blueFlashFrames ?? 0) > 0 && (f.blueFlashFrames ?? 0) % 4 === 0) {
        this.spawnArmorSparks(f.x, f.y + 1.78, f.z, 0x38bdf8, 6, 1.05);
      }

      // Thunder X/B 1.5s intense converging lightning charge aura!
      if (f.thunderCharge) {
        const q = Math.max(0.05, Math.min(1, f.thunderCharge.frame / f.thunderCharge.maxFrames));
        const boltChance = 0.25 + q * 0.58;
        if (Math.random() < boltChance) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 1.6 + (1 - q) * 1.9;
          const sy = f.y + 0.4 + Math.random() * 2.6;
          this.spawnLightningBolt(
            f.x + Math.cos(ang) * dist,
            sy,
            f.z + Math.sin(ang) * dist,
            f.x + (Math.random() - 0.5) * 0.35,
            f.y + 1.25 + (Math.random() - 0.5) * 0.4,
            f.z + (Math.random() - 0.5) * 0.35,
            q > 0.65 && Math.random() > 0.4 ? 0xffffff : 0x38bdf8,
            0.12 + q * 0.14,
          );
        }
        if (f.thunderCharge.frame % Math.max(4, Math.round(14 - q * 10)) === 0) {
          this.spawnArmorSparks(f.x, f.y + 1.35, f.z, q > 0.7 ? 0xffffff : 0x7dd3fc, Math.round(6 + q * 12), 0.75 + q * 0.9);
          this.flashLight.color.setHex(f.thunderCharge.skill === 'B' && q > 0.55 ? 0xf87171 : 0x38bdf8);
          this.flashLight.position.set(f.x, f.y + 1.8, f.z);
          this.flashLightIntensity = Math.max(this.flashLightIntensity, 4.5 + q * 12.5);
          if (q > 0.85) this.postfx.pulseBloom(0.58);
        }
      }

      // Water Dragon Form (S4_POSEIDON): unmistakable blazing cyan-white dragon aura + orbiting water streaks!
      if ((f.dragonFormFrames ?? 0) > 0) {
        for (let k = 0; k < 2; k++) {
          const ang = this.clock * 7.8 + k * Math.PI;
          const r = 0.92;
          const ry = f.y + 0.95 + Math.sin(this.clock * 5.2 + k * Math.PI) * 0.45;
          const ox = f.x + Math.cos(ang) * r;
          const oz = f.z + Math.sin(ang) * r;
          this.spawnBurst(ox, ry, oz, k === 0 ? 0x22d3ee : 0xe0f2fe, 1, 1.25);
        }
        if (Math.random() < 0.72) {
          this.spawnArmorSparks(
            f.x + (Math.random() - 0.5) * 0.5,
            f.y + 0.4 + Math.random() * 1.4,
            f.z + (Math.random() - 0.5) * 0.5,
            Math.random() > 0.3 ? 0x67e8f9 : 0xffffff,
            2,
            0.95,
          );
        }
        if (Math.floor(this.clock * 60) % 8 === 0) {
          this.flashLight.color.setHex(0x06b6d4);
          this.flashLight.position.set(f.x, f.y + 1.6, f.z);
          this.flashLightIntensity = Math.max(this.flashLightIntensity, 7.5);
        }
      }

      const form = FORMS[f.form];
      this.syncFormVisuals(rig, f);
      rig.root.position.set(f.x, f.y, f.z);
      rig.root.rotation.y = f.yaw;

      // Wireframe shield dome ONLY for 2v2 bond shield (Y parry uses blue sword-hilt glow!)
      rig.shieldDome.visible = f.shieldHp > 0;
      if (f.shieldHp > 0) {
        (rig.shieldDome.material as THREE.MeshBasicMaterial).color.setHex(0x60a5fa);
        (rig.shieldDome.material as THREE.MeshBasicMaterial).opacity = 0.34;
      }

      // Pure diffused blue glow right on sword hilt while Y parry stance is active!
      const parryActive = f.parryFrames > 0;
      rig.hiltParryGlow.visible = parryActive;
      if (parryActive) {
        const pulse = 1.0 + Math.sin(this.clock * 18) * 0.16;
        rig.hiltParryGlow.scale.set(0.92 * pulse, 0.92 * pulse, 1);
        (rig.hiltParryGlow.material as THREE.SpriteMaterial).opacity = 0.8 + Math.sin(this.clock * 18) * 0.14;
        rig.hiltParryLight.intensity = 3.4 * pulse;
      } else {
        rig.hiltParryLight.intensity = 0;
      }

      // Fire a crisp vertical blue riposte slash right when deflect transitions into vertical cleave (frame 11)!
      if (f.state === 'parry_stance' && f.parryFrames === 0 && f.stateFrame === 11 && rig.lastSlashFiredSkill !== 'RIPOSTE') {
        rig.lastSlashFiredSkill = 'RIPOSTE';
        this.spawnSlashArc(f, 0x38bdf8, 0.84, 'A3', form.family, form.tier, null);
      }

      // Sync VFX trigger EXACTLY with active swing release (startup frame), supporting chained A1->A2->A3 & repeated moves!
      if (f.state !== 'attack' && !(f.state === 'parry_stance' && f.parryFrames === 0)) {
        rig.lastSlashFiredSkill = '';
        rig.lastSlashFrame = -1;
      } else if (f.activeSkill) {
        if (f.stateFrame < rig.lastSlashFrame) {
          rig.lastSlashFiredSkill = '';
        }
        rig.lastSlashFrame = f.stateFrame;
        const triggerFrame = f.inComboChain ? 1 : f.activeStartup;
        const skillKey = `${f.activeSkill}`;
        if (f.stateFrame >= triggerFrame && rig.lastSlashFiredSkill !== skillKey) {
          rig.lastSlashFiredSkill = skillKey;
          const def = SKILLS[f.activeSkill];
          const fx = Math.sin(f.yaw);
          const fz = Math.cos(f.yaw);
          if (f.activeSkill === 'S4_PROMETHEUS') {
            this.spawnPillar(f.x + fx * 2.2, f.z + fz * 2.2, 0xf97316, 0.95, 0.48);
          } else if (f.activeSkill === 'S4_ZEUS') {
            for (let k = 1; k <= 2; k++) {
              const tx = f.x + fx * k * 1.6;
              const tz = f.z + fz * k * 1.6;
              this.spawnLightningBolt(tx, 14, tz, tx, 0.1, tz, 0x7dd3fc, 0.34);
            }
          } else if (f.activeSkill === 'S4_POSEIDON') {
            this.spawnBurst(f.x + fx * 2.0, 1.1, f.z + fz * 2.0, 0x22d3ee, 16, 1.15);
          } else if (f.activeSkill === 'S4_HECATE') {
            this.spawnBurst(f.x + fx * 1.9, 1.2, f.z + fz * 1.9, 0x7e22ce, 16, 1.05);
          }

          const isDashSkill = f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH';
          const isMeleeSlash =
            f.activeSkill.startsWith('A') ||
            f.activeSkill === 'S2_PARRY' ||
            f.activeSkill === 'C2_PARRY' ||
            f.activeSkill.startsWith('FIN_') ||
            f.activeSkill.startsWith('S4_');
          const slashColor = f.inComboChain ? 0xfde047 : form.tier > 0 ? form.accentHex : def.colorHex;
          const slashScale =
            (form.tier === 2 ? 0.72 : form.tier === 1 ? 0.64 : 0.56) *
            (def.isFinisher ? 1.14 : 1.0);
          if (isMeleeSlash) {
            this.spawnSlashArc(f, slashColor, slashScale, f.activeSkill, form.family, form.tier, f.inComboChain ? f.routeId : null);
          }
          if (isDashSkill) {
            this.spawnBurst(f.x - fx * 0.4, f.y + 1.1, f.z - fz * 0.4, slashColor, 18, 1.25);
            if (f.isPlayerControlled && !f.inComboChain) this.fovPunch = Math.max(this.fovPunch, 3.8);
          }
          // Unique combo-route signature FX on chained steps!
          if (f.inComboChain && f.routeId) {
            if (f.routeId === 'alpha') {
              this.spawnBurst(f.x + fx * 0.8, f.y + 1.25, f.z + fz * 0.8, 0xf97316, 12, 1.05);
            } else if (f.routeId === 'beta') {
              this.spawnLightningBolt(
                f.x + (Math.random() - 0.5) * 1.4,
                f.y + 2.4,
                f.z + (Math.random() - 0.5) * 1.4,
                f.x + fx * 1.2,
                f.y + 0.9,
                f.z + fz * 1.2,
                0x38bdf8,
                0.22,
              );
            } else if (f.routeId === 'gamma') {
              this.spawnBurst(f.x + fx * 0.5, f.y + 1.15, f.z + fz * 0.5, 0x22d3ee, 14, 0.9);
            } else if (f.routeId === 'delta') {
              this.spawnBurst(f.x, f.y + 1.5, f.z, 0x7e22ce, 12, 0.95);
            } else if (f.routeId === 'omega') {
              this.spawnBurst(f.x + fx * 0.8, f.y + 1.4, f.z + fz * 0.8, 0xfde047, 16, 1.15);
              this.spawnLightningBolt(f.x, f.y + 3.2, f.z, f.x + fx * 1.2, f.y + 0.9, f.z + fz * 1.2, 0xfef08a, 0.24);
            }
          }
        }
        // Fire dash cleave slash ONLY if S3_DASH/C3_DASH actually intercepted an enemy!
        if (
          (f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH') &&
          f.attackHitIds.length > 0 &&
          rig.lastSlashFiredSkill !== 'DASH_CLEAVE'
        ) {
          rig.lastSlashFiredSkill = 'DASH_CLEAVE';
          const slashColor = f.inComboChain ? 0xfde047 : form.tier > 0 ? form.accentHex : SKILLS[f.activeSkill].colorHex;
          const slashScale = form.tier === 2 ? 0.76 : form.tier === 1 ? 0.68 : 0.6;
          this.spawnSlashArc(f, slashColor, slashScale, f.activeSkill, form.family, form.tier, f.inComboChain ? f.routeId : null);
        }

        // Continuous BACK-THRUSTER jet exhaust plumes powering S3_DASH / C3_DASH!
        if (
          (f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH') &&
          (f.inComboChain || f.stateFrame >= f.activeStartup) &&
          f.attackHitIds.length === 0
        ) {
          const fx = Math.sin(f.yaw);
          const fz = Math.cos(f.yaw);
          const rx = -fz;
          const rz = fx;
          // Emit twin rocket jet plumes straight backward from left & right back nozzles!
          for (const sideSign of [-1, 1]) {
            const bx = f.x - fx * 0.48 + rx * sideSign * 0.26;
            const by = f.y + 1.38 + (Math.random() - 0.5) * 0.08;
            const bz = f.z - fz * 0.48 + rz * sideSign * 0.26;
            const mat = new THREE.MeshBasicMaterial({
              color: Math.random() > 0.35 ? 0x7dd3fc : 0xffffff,
              transparent: true,
              opacity: 0.9,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });
            const jet = new THREE.Mesh(this.particleGeo, mat);
            jet.position.set(bx, by, bz);
            jet.scale.set(0.28, 0.28, 3.6 + Math.random() * 1.4);
            jet.lookAt(bx - fx * 4, by - 0.2, bz - fz * 4);
            this.scene.add(jet);
            this.particles.push({
              mesh: jet,
              vx: -fx * 14,
              vy: -0.4,
              vz: -fz * 14,
              gravity: 0,
              life: 0,
              maxLife: 0.14,
            });
          }
        }
      }
      // === Full 9-Form Combat Choreography Engine + Continuous Pose Blending! ===
      // Smoothly cross-fades Skill 1 -> Skill 2, attack -> follow-through -> guard, idle <-> walk (ZERO snapping!)
      const actorDt = isCinematic && f.id !== cinematic?.fighterId ? worldDt : dt;
      if (f.state === 'attack' && f.activeSkill) {
        rig.lastAttackSkill = f.activeSkill;
      }
      // Mutual immobilize VFX during RB Clash standoff!
      if (f.clashLocked && clash && (clash.phase === 'intro' || clash.phase === 'duel') && Math.random() < 0.48) {
        const a = this.clock * 5.2 + Math.random() * Math.PI * 2;
        const r = 0.72 + Math.sin(this.clock * 8) * 0.08;
        const col = f.clashRole === 'attacker' ? 0xfde047 : 0x38bdf8;
        this.spawnBurst(f.x + Math.cos(a) * r, f.y + 0.18 + Math.random() * 1.45, f.z + Math.sin(a) * r, col, 1, 0.65);
      }
      // Concrete organic elemental ambient VFX during combo_exec (NOT bare dots!)
      if (clash?.phase === 'combo_exec' && f.id === clash.defenderId && clash.selectedRoute) {
        const r = clash.selectedRoute;
        if (r === 'alpha' && Math.random() < 0.34) {
          this.spawnFxSprite(
            f.x + (Math.random() - 0.5) * 1.4,
            Math.max(0.15, f.y + Math.random() * 1.1),
            f.z + (Math.random() - 0.5) * 1.4,
            this.tex.flamePlumeTex,
            0xffffff,
            (Math.random() - 0.5) * 0.6,
            1.6 + Math.random() * 1.4,
            (Math.random() - 0.5) * 0.6,
            0.55,
            1.35,
            0.42,
            0.78,
            (Math.random() - 0.5) * 2.0,
            -0.8,
          );
        } else if (r === 'beta' && Math.random() < 0.28) {
          this.spawnLightningBolt(
            f.x + (Math.random() - 0.5) * 1.8,
            f.y + 0.3 + Math.random() * 1.8,
            f.z + (Math.random() - 0.5) * 1.8,
            f.x + (Math.random() - 0.5) * 0.7,
            f.y + 0.5 + Math.random() * 1.0,
            f.z + (Math.random() - 0.5) * 0.7,
            Math.random() > 0.4 ? 0xffffff : 0x38bdf8,
            0.16,
          );
        } else if (r === 'gamma' && Math.random() < 0.3) {
          this.spawnFxSprite(
            f.x + (Math.random() - 0.5) * 1.4,
            f.y + 0.3 + Math.random() * 1.0,
            f.z + (Math.random() - 0.5) * 1.4,
            this.tex.waterSplashTex,
            0xffffff,
            (Math.random() - 0.5) * 1.4,
            0.9 + Math.random() * 1.0,
            (Math.random() - 0.5) * 1.4,
            0.48,
            1.2,
            0.38,
            0.75,
            (Math.random() - 0.5) * 2.4,
            4.2,
          );
        } else if (r === 'delta' && Math.random() < 0.28) {
          const a = Math.random() * Math.PI * 2;
          this.spawnFxSprite(
            f.x + Math.cos(a) * 1.5,
            f.y + 0.4 + Math.random() * 1.2,
            f.z + Math.sin(a) * 1.5,
            this.tex.soulWispTex,
            0xffffff,
            -Math.sin(a) * 1.1,
            0.85,
            Math.cos(a) * 1.1,
            0.55,
            0.95,
            0.55,
            0.82,
            0,
            -0.3,
          );
        }
      }

      const targetPose =
        clash && f.clashRole
          ? evaluateClashPose(
              f.clashRole,
              clash.phase,
              clash.selectedRoute,
              1 - clash.timer / Math.max(1, clash.maxTimer),
              this.clock,
              form.family,
            )
          : evaluateCombatPose(
              f,
              form.family,
              form.tier,
              this.clock,
              isCinematic && f.id === cinematic?.fighterId ? cinematic.progress : undefined,
              rig.lastAttackSkill,
            );

      let blendSpeed = 8.5;
      if (clash && f.clashRole) {
        blendSpeed = clash.phase === 'combo_exec' ? (clash.selectedRoute === 'beta' ? 20 : 14.5) : 13.5;
      } else if (f.state === 'move') {
        blendSpeed = 12.5; // crisp full-range knee flex & stride without sluggish damping!
      } else if (f.state === 'transform' || f.state === 'wakeup') {
        blendSpeed = 16;
      } else if (f.state === 'hitstun') {
        blendSpeed = f.stateFrame < 5 ? 24 : 10;
      } else if (f.state === 'launch') {
        blendSpeed = 16;
      } else if (f.state === 'attack') {
        const isActive = f.inComboChain || f.stateFrame >= f.activeStartup;
        blendSpeed =
          f.activeSkill === 'A1' || f.activeSkill === 'A2'
            ? 14.5
            : f.activeSkill === 'A3'
              ? 13.5
              : isActive
                ? 11.5
                : 9.5;
      } else if (f.state === 'recovery') {
        blendSpeed = 6.8; // weighty continuous deceleration out of follow-through!
      }
      const blendAlpha = rig.lastPose ? 1 - Math.exp(-blendSpeed * Math.max(0.001, actorDt)) : 1;
      const pose = rig.lastPose ? blendCombatPose(rig.lastPose, targetPose, blendAlpha) : targetPose;
      rig.lastPose = pose;

      // Apply blended full-body martial phrasing to BOTH GLB & static models!
      rig.body.position.set(0, pose.bodyPosY, pose.bodyPosZ);
      rig.body.rotation.set(pose.bodyRotX, pose.bodyRotY, pose.bodyRotZ);

      if (rig.glbInstance) {
        rig.glbInstance.update(actorDt);
        if (rig.glbInstance.hasHumanoidRig) {
          rig.glbInstance.applyBonePose(pose.bones);
          // Automatic exact ground-contact solver: keeps feet/knees ALWAYS flush onto y=0 floor (except Witch & airborne leaps!)
          const isAirborneAttack =
            f.state === 'attack' &&
            (f.activeSkill?.startsWith('S4_') ||
              f.activeSkill?.startsWith('FIN_') ||
              (f.activeSkill === 'A3' && pose.bodyPosY > 0.25));
          const shouldGroundSnap =
            form.family !== 'witch' &&
            f.y <= 0.02 &&
            !isAirborneAttack &&
            f.state !== 'launch' &&
            f.state !== 'knockdown' &&
            f.state !== 'transform' &&
            f.state !== 'ko';
          if (shouldGroundSnap) {
            rig.root.updateMatrixWorld(true);
            const contactDeltaY = rig.glbInstance.getLowestContactYIn(f.y);
            if (contactDeltaY !== null) {
              rig.body.position.y -= Math.max(-0.85, Math.min(0.85, contactDeltaY));
              rig.root.updateMatrixWorld(true);
            }
          }
        }
        // Lock custom weapon directly onto the LIVE posed right-hand bone socket!
        rig.glbInstance.getRightHandPosIn(rig.body, rig.customWeaponMount.position);
      }
      const isZeusStatuePose = form.family === 'thunder' && (f.zeusDomainFrames ?? 0) > 0 && !f.zeusDomainFreeMove;
      const isA3CenterCleave = f.state === 'attack' && (f.activeSkill === 'A3' || f.activeSkill === 'FIN_GAMMA');
      if (rig.customWeapon) {
        for (const ap of rig.customWeapon.animatedParts) {
          ap.rotation.z += actorDt * (form.tier === 2 ? 5.2 : 3.6);
        }
        if (f.clashRole === 'defender' && clash && (clash.phase === 'intro' || clash.phase === 'duel')) {
          // Keep sword hilt 100% LOCKED inside live right-hand socket (raised high overhead!)
          // Orient blade across the top of the head guarding desperately against the descending cleave!
          const quiver = Math.sin(this.clock * 38) * 0.032;
          rig.customWeaponMount.rotation.set(-0.24 + quiver, 1.42, 0.22);
        } else if (isZeusStatuePose) {
          // Plant the Thunder sword vertically straight into the earth right in front of Zeus, hands atop the hilt!
          rig.customWeaponMount.position.set(0, 1.12, 0.56);
          rig.customWeaponMount.rotation.set(Math.PI * 0.5, 0, 0);
          if (Math.random() < 0.55) {
            const gx = f.x + Math.sin(f.yaw) * 0.56;
            const gz = f.z + Math.cos(f.yaw) * 0.56;
            this.spawnArmorSparks(gx, 0.14, gz, Math.random() > 0.35 ? 0x7dd3fc : 0xffffff, 2, 1.0);
          }
        } else if (isA3CenterCleave) {
          // Lock two-handed A3 greatsword slam strictly onto the body CENTERLINE (x = 0) so blade cleaves straight down onto enemy!
          const armPitchDelta = (pose.bones.rArmX + 0.26) * 0.55 + (pose.bones.rForeX + 0.66) * 0.35;
          rig.customWeaponMount.position.x = 0;
          rig.customWeaponMount.position.z = Math.max(0.28, rig.customWeaponMount.position.z);
          rig.customWeaponMount.rotation.set(pose.weaponRotX + armPitchDelta * 0.5, 0, 0);
        } else {
          // Couple weapon orientation directly to live right-arm / forearm / torso motion + natural wrist sway!
          const armPitchDelta = (pose.bones.rArmX + 0.26) * 0.74 + (pose.bones.rForeX + 0.66) * 0.56;
          const armSwingZ = (pose.bones.rArmZ - 1.32) * 0.45;
          const swayAmp = f.state === 'move' ? 0.11 : f.state === 'idle' ? 0.055 : 0.02;
          const swayFreq = f.state === 'move' ? 9.5 : 2.5;
          const wristPitch = Math.sin(this.clock * swayFreq) * swayAmp;
          const wristYaw = Math.cos(this.clock * (swayFreq * 0.85)) * swayAmp * 0.8;
          rig.customWeaponMount.rotation.set(
            pose.weaponRotX + armPitchDelta + wristPitch,
            pose.weaponRotY + pose.bones.spineY * 0.52 + wristYaw,
            pose.weaponRotZ + armSwingZ,
          );
        }
        rig.customWeapon.aura.visible = f.state === 'attack' || form.tier >= 2 || isZeusStatuePose || (f.dragonFormFrames ?? 0) > 0;
        // Sample exact live 3D weapon grip -> tip segment & slim torso capsule for model-level hit detection!
        rig.root.updateMatrixWorld(true);
        const gripW = new THREE.Vector3(0, 0, 0).applyMatrix4(rig.customWeaponMount.matrixWorld);
        const tipW = new THREE.Vector3(0, 0, rig.weaponTipLocalZ).applyMatrix4(rig.customWeaponMount.matrixWorld);
        const prev = rig.prevTipWorld ?? tipW;
        this.modelHitboxes.set(f.id, {
          gx: gripW.x, gy: gripW.y, gz: gripW.z,
          tx: tipW.x, ty: tipW.y, tz: tipW.z,
          ptx: prev.x, pty: prev.y, ptz: prev.z,
          bx: f.x, by: f.y + 0.28, bz: f.z,
          hx: f.x, hy: f.y + 1.82, hz: f.z,
          bodyRadius: 0.36,
        });
        if (!rig.prevTipWorld) rig.prevTipWorld = tipW.clone();
        else rig.prevTipWorld.copy(tipW);
        // Elemental effects crawling right along the LIVE 3D weapon blade (amplified intensely for Tier 2!)
        const isBladeT2 = form.tier >= 2;
        if (isBladeT2 || (f.state === 'attack' && Math.random() < 0.55) || (form.tier >= 1 && Math.random() < 0.16)) {
          const sampleT = 0.22 + Math.random() * 0.78;
          const bladePt = new THREE.Vector3(0, 0, rig.weaponTipLocalZ * sampleT);
          rig.customWeaponMount.localToWorld(bladePt);
          const sparkCol =
            form.family === 'fire'
              ? Math.random() > 0.4 ? 0xf97316 : 0xfef08a
              : form.family === 'thunder'
                ? Math.random() > 0.35 ? 0x38bdf8 : 0xffffff
                : form.family === 'water'
                  ? Math.random() > 0.4 ? 0x22d3ee : 0xe0f2fe
                  : form.family === 'witch'
                    ? Math.random() > 0.4 ? 0xa855f7 : 0xf5d0fe
                    : 0x7dd3fc;
          if (isBladeT2 && form.family === 'thunder' && Math.random() < 0.45) {
            const pA = new THREE.Vector3(0, 0, rig.weaponTipLocalZ * 0.15);
            const pB = new THREE.Vector3((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.16, rig.weaponTipLocalZ * 0.96);
            rig.customWeaponMount.localToWorld(pA);
            rig.customWeaponMount.localToWorld(pB);
            this.spawnLightningBolt(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z, Math.random() > 0.35 ? 0xe0f2fe : 0x38bdf8, 0.085);
          } else if (isBladeT2 || Math.random() < 0.75) {
            this.spawnBurst(bladePt.x, bladePt.y, bladePt.z, sparkCol, isBladeT2 ? 1 : 1, isBladeT2 ? 0.68 : 0.45);
          }
        }
      }

      // Animate Modular Evolution Armor Parts (Mecha Armor Assembly fly-in during transform + physics wings!)
      if (rig.armorModules) {
        const mods = rig.armorModules;
        const isAssembling = isCinematic && f.id === cinematic?.fighterId && f.state === 'transform';
        const p = isAssembling && cinematic ? cinematic.progress : 1;
        const placePart = (part: ArmorModulePart, startT: number, endT: number, snapIdx: number) => {
          const local = isAssembling ? Math.max(0, Math.min(1, (p - startT) / (endT - startT))) : 1;
          // Crisp magnetic snap curve (fast rush-in -> lock click!)
          const eased = 1 - Math.pow(1 - local, 3);
          part.group.position.copy(part.restPos).addScaledVector(part.explodedOffset, 1 - eased);
          part.group.visible = !isAssembling || p >= startT - 0.04;
          if (isAssembling && local >= 0.99 && !rig.armorSnapFlags[snapIdx]) {
            rig.armorSnapFlags[snapIdx] = true;
            const wp = new THREE.Vector3();
            part.group.getWorldPosition(wp);
            this.spawnBurst(wp.x, wp.y, wp.z, form.accentHex, 14, 1.1);
            this.spawnRing(wp.x, wp.y, wp.z, form.accentHex, 2.2, 0);
            this.postfx.pulseBloom(0.35);
          }
        };

        // Staggered heroic assembly sequence: Helmet Crest -> Shoulders -> Wings -> Funnel Ring!
        placePart(mods.helmetCrest, 0.02, 0.2, 0);
        placePart(mods.shoulderL, 0.12, 0.28, 1);
        placePart(mods.shoulderR, 0.12, 0.28, 1);
        placePart(mods.wingL, 0.22, 0.38, 2);
        placePart(mods.wingR, 0.22, 0.38, 2);
        placePart(mods.funnelRing, 0.32, 0.46, 3);

        // Rotate Tier-2 funnel ring smoothly behind the mecha!
        mods.funnelRing.group.rotation.z += actorDt * 1.4;

        // Natural draped wings at rest + wind-blown aerodynamic feedback during dash / dodge / movement!
        if (!isAssembling || p >= 0.38) {
          const fx = Math.sin(f.yaw);
          const fz = Math.cos(f.yaw);
          const rx = -fz;
          const rz = fx;
          const localFwd = f.vx * fx + f.vz * fz;
          const localSide = f.vx * rx + f.vz * rz;
          const breath = Math.sin(this.clock * 2.1) * 0.035;

          // Natural resting pose: wings hang/drape softly downward & slightly swept back (never stiffly flat!).
          // NOTE: wingL (side=-1, -X) droops with +Z, sweeps back with -Y; wingR (side=+1, +X) droops with -Z, sweeps back with +Y.
          let targetYawL = -0.24 - breath * 0.6;
          let targetYawR = 0.24 + breath * 0.6;
          let targetDroopL = 0.86 + breath;
          let targetDroopR = -0.86 - breath;

          if (f.state === 'attack' && (f.activeSkill === 'S3_DASH' || f.activeSkill === 'C3_DASH')) {
            // Explosive forward dash: wind pins both wings back & lifts them into sleek delta blades!
            const gust = Math.sin(this.clock * 28) * 0.08;
            targetYawL = -0.84 - gust;
            targetYawR = 0.84 + gust;
            targetDroopL = 0.2 + gust * 0.6;
            targetDroopR = -0.2 - gust * 0.6;
          } else if (f.state === 'dodge') {
            // Back-dash dodge: rushing air flares wings outward/slightly forward like airbrakes!
            const gust = Math.sin(this.clock * 24) * 0.07;
            targetYawL = 0.26 + gust;
            targetYawR = -0.26 - gust;
            targetDroopL = 0.34 - gust * 0.6;
            targetDroopR = -0.34 + gust * 0.6;
          } else if (f.state === 'transform') {
            // Full heroic flare during evolution reveal
            targetYawL = -0.14;
            targetYawR = 0.14;
            targetDroopL = 0.18;
            targetDroopR = -0.18;
          } else if (f.state === 'hitstun' || f.state === 'launch') {
            const fl = Math.sin(this.clock * 20) * 0.09;
            targetYawL = -0.58 + fl;
            targetYawR = 0.58 - fl;
            targetDroopL = 0.62 + fl;
            targetDroopR = -0.62 - fl;
          } else {
            if (localFwd > 0.35) {
              const k = Math.min(1, localFwd / 10);
              const flutter = Math.sin(this.clock * 14) * 0.03 * k;
              targetYawL -= 0.42 * k + flutter;
              targetYawR += 0.42 * k + flutter;
              targetDroopL -= 0.48 * k;
              targetDroopR += 0.48 * k;
            } else if (localFwd < -0.35) {
              const k = Math.min(1, -localFwd / 10);
              targetYawL += 0.32 * k;
              targetYawR -= 0.32 * k;
              targetDroopL -= 0.28 * k;
              targetDroopR += 0.28 * k;
            }
            if (Math.abs(localSide) > 0.35) {
              const bk = Math.max(-1, Math.min(1, localSide / 8));
              targetYawL -= bk * 0.18;
              targetYawR -= bk * 0.18;
              targetDroopL -= Math.abs(bk) * 0.2;
              targetDroopR += Math.abs(bk) * 0.2;
            }
          }

          const simD = Math.min(0.04, actorDt);
          // Slightly underdamped spring for silky wind-blown wing follow-through!
          rig.armorWingVelL += ((targetYawL - rig.armorWingAngleL) * 44 - rig.armorWingVelL * 6.8) * simD;
          rig.armorWingVelR += ((targetYawR - rig.armorWingAngleR) * 44 - rig.armorWingVelR * 6.8) * simD;
          rig.armorWingAngleL += rig.armorWingVelL * simD;
          rig.armorWingAngleR += rig.armorWingVelR * simD;

          rig.armorWingDroopVelL += ((targetDroopL - rig.armorWingDroopL) * 38 - rig.armorWingDroopVelL * 6.2) * simD;
          rig.armorWingDroopVelR += ((targetDroopR - rig.armorWingDroopR) * 38 - rig.armorWingDroopVelR * 6.2) * simD;
          rig.armorWingDroopL += rig.armorWingDroopVelL * simD;
          rig.armorWingDroopR += rig.armorWingDroopVelR * simD;

          mods.wingL.group.rotation.set(0.08, rig.armorWingAngleL, rig.armorWingDroopL);
          mods.wingR.group.rotation.set(0.08, rig.armorWingAngleR, rig.armorWingDroopR);
        }
      }

      rig.prevState = f.state;

      this.emitEvolvedAmbient(rig, f, form.family, form.tier, dt);

      // Keep procedural fallback body synced cleanly with combatChoreography (GLB body uses the same pose!)
      if (!rig.glbInstance) {
        rig.body.position.set(pose.bodyPosY ? 0 : 0, pose.bodyPosY, pose.bodyPosZ);
        rig.body.rotation.set(pose.bodyRotX, pose.bodyRotY, pose.bodyRotZ);
      } else {
        // Re-apply pose onto body in case procedural block below is skipped for GLB
        rig.body.position.set(0, pose.bodyPosY, pose.bodyPosZ);
        rig.body.rotation.set(pose.bodyRotX, pose.bodyRotY, pose.bodyRotZ);
      }
      rig.leftArm.rotation.set(0, 0, 0);
      rig.rightArm.rotation.set(-0.28, 0, 0);
      rig.leftLeg.rotation.set(0, 0, 0);
      rig.rightLeg.rotation.set(0, 0, 0);

      rig.orbitOrbs.rotation.y = this.clock * 3.4;
      rig.orbitOrbs.rotation.z = Math.sin(this.clock * 1.6) * 0.25;
      rig.halo.rotation.z = this.clock * 1.8;
      rig.solarCrown.rotation.z = this.clock * 0.9;
      rig.thunderWheel.rotation.z = -this.clock * 2.4;
      rig.waveCrown.rotation.z = Math.sin(this.clock * 2.6) * 0.14;
      rig.moonWheel.rotation.z = -this.clock * 0.72;
      rig.groundRune.rotation.z = this.clock * (form.family === 'thunder' ? 2.2 : form.family === 'witch' ? -1.1 : 0.9);
      rig.weaponCoil.rotation.z = this.clock * 5.0;
      rig.witchLantern.position.y = -0.02 + Math.sin(this.clock * 4.5) * 0.08;
      rig.witchLantern.rotation.y = this.clock * 2.8;
      rig.waterCore.rotation.y = this.clock * 3.0;
      rig.waterCore.scale.setScalar(1 + Math.sin(this.clock * 6.0) * 0.12);
      // FIXED natural wing size (no ugly uniform scaling pulse!).
      // Each feather animates via spring-damped AERODYNAMIC PHYSICS driven by fighter velocity & state!
      rig.wingsGroup.scale.setScalar(form.tier === 2 ? 1.15 : 0.94);
      if (rig.wingsGroup.visible) {
        const fx = Math.sin(f.yaw);
        const fz = Math.cos(f.yaw);
        const rx = -fz;
        const rz = fx;
        const localFwd = f.vx * fx + f.vz * fz;
        const localSide = f.vx * rx + f.vz * rz;
        const vertVel = f.vy;

        const simDt = Math.min(0.04, isCinematic && f.id !== cinematic?.fighterId ? worldDt : dt);
        const updateSide = (feathers: FighterRig['wingFeathersL'], side: -1 | 1) => {
          for (let k = 0; k < feathers.length; k++) {
            const ft = feathers[k];
            const lag = 1 - k * 0.16;
            let targetSpread = ft.baseSpread + Math.sin(this.clock * 2.2 + k * 0.45) * 0.045 * side;
            let targetSweep = ft.baseSweep;

            // Forward dash/run folds wings sleekly back (aerodynamic drag)
            if (localFwd > 0.4) {
              const fwdK = Math.min(1, localFwd / 12);
              targetSpread += side * -0.28 * fwdK * (1 + k * 0.12);
              targetSweep += side * -0.52 * fwdK;
            } else if (localFwd < -0.4) {
              // Retreat / LT back-dash flares wings wide forward to catch air & brake!
              const backK = Math.min(1, -localFwd / 12);
              targetSpread += side * 0.24 * backK;
              targetSweep += side * 0.44 * backK;
            }

            // Side-stepping banks inner wing tucked and outer wing wide
            if (Math.abs(localSide) > 0.4) {
              const bank = Math.max(-1, Math.min(1, localSide / 8));
              targetSweep += -bank * 0.28 * (1 + k * 0.1);
              targetSpread += side * bank * 0.16;
            }

            // Vertical air rush (rising spreads wide for lift, falling sweeps upward)
            if (Math.abs(vertVel) > 0.5) {
              const vK = Math.max(-1, Math.min(1, vertVel / 8));
              targetSpread += side * -0.25 * vK;
            }

            // Combat states: transform wide flare, hitstun droop, knockdown flatten
            if (f.state === 'transform') {
              targetSpread += side * 0.34;
              targetSweep += side * 0.18;
            } else if (f.state === 'hitstun' || f.state === 'launch') {
              targetSpread += side * -0.32;
              targetSweep += side * -0.35;
            } else if (f.state === 'knockdown' || f.state === 'ko') {
              targetSpread += side * -0.45;
              targetSweep += side * 0.22;
            } else if (f.state === 'qte_evo') {
              targetSpread += side * 0.14;
            }

            const stiffness = 62 * lag;
            const damping = 8.8 * lag;
            const accSpread = (targetSpread - ft.spread) * stiffness - ft.velSpread * damping;
            const accSweep = (targetSweep - ft.sweep) * stiffness - ft.velSweep * damping;
            ft.velSpread += accSpread * simDt;
            ft.velSweep += accSweep * simDt;
            ft.spread += ft.velSpread * simDt;
            ft.sweep += ft.velSweep * simDt;

            ft.pivot.rotation.z = ft.spread;
            ft.pivot.rotation.y = ft.sweep;
            ft.pivot.rotation.x = Math.max(-0.35, Math.min(0.35, -localFwd * 0.025 + vertVel * 0.03));
          }
        };
        updateSide(rig.wingFeathersL, -1);
        updateSide(rig.wingFeathersR, 1);
      }

      // Always counter-rotate chest hand-seal mandalas when channeling evolution QTE (GLB & procedural!)
      if (f.state === 'qte_evo') {
        rig.evoSealGroup.scale.setScalar(0.95 + Math.sin(this.clock * 12) * 0.12);
        rig.evoSealGroup.children[0].rotation.z = this.clock * 3.2;
        rig.evoSealGroup.children[1].rotation.z = -this.clock * 4.8;
      }

      if (!rig.glbInstance) {
      const activeAura = rig.weaponAuras[form.family];
      if (f.state === 'move') {
        const swing = Math.sin(this.clock * 14) * 0.52;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.55;
        rig.body.position.y = Math.abs(Math.sin(this.clock * 14)) * 0.08;
      } else if (f.state === 'attack' && f.activeSkill) {
        const def = SKILLS[f.activeSkill];
        if (!f.inComboChain && f.stateFrame < f.activeStartup) {
          const w = f.stateFrame / Math.max(1, f.activeStartup);
          const pulse = 1 + Math.sin(this.clock * 40) * 0.15;
          rig.body.rotation.x = -0.28 * w;
          rig.rightArm.rotation.x = -0.8 - 1.75 * w;
          rig.rightArm.rotation.y = -0.45 * w;
          rig.leftArm.rotation.x = -0.4 * w;
          activeAura.visible = true;
          rig.weaponAuraMat.color.setHex(0xffffff);
          rig.weaponAuraMat.opacity = 0.36 + 0.4 * w;
          activeAura.scale.setScalar((1.05 + w * 0.38) * pulse);
          rig.fighterLight.intensity = Math.max(rig.fighterLight.intensity, 2.4 + w * 3.0);
          rig.fighterLight.color.setHex(0xfef08a);
        } else {
          const t = Math.min(1, (f.stateFrame - f.activeStartup) / Math.max(1, f.stateDuration - f.activeStartup));
          rig.body.rotation.x = f.inComboChain ? 0.42 : 0.34;
          rig.rightArm.rotation.x = -2.2 + t * 2.9;
          rig.rightArm.rotation.y = def.launches ? 0 : -1.2 + t * 2.4;
          rig.leftArm.rotation.x = f.inComboChain ? -0.55 : 0.6;
          if (f.inComboChain) {
            activeAura.visible = true;
            rig.weaponAuraMat.color.setHex(0xfde047);
            rig.weaponAuraMat.opacity = 0.78;
            activeAura.scale.setScalar(1.38);
          }
        }
      } else if (f.state === 'recovery') {
        rig.body.rotation.x = f.offRouteRecovery ? 0.36 : 0.1;
        rig.rightArm.rotation.x = 0.4;
      } else if (f.state === 'dodge') {
        rig.body.rotation.x = 0.22;
        rig.body.position.set(0, -0.08, -0.24);
        rig.leftArm.rotation.x = -0.58;
        rig.rightArm.rotation.x = -0.52;
      } else if (f.state === 'hitstun') {
        const frontSign = f.hitDirZ >= -0.15 ? 1 : -1;
        const dir = f.hitReact === 'light_r' ? -1 : 1;
        if (f.hitReact === 'heavy_gut') {
          rig.body.rotation.x = 0.42 * frontSign;
          rig.body.position.y = -0.14;
          rig.leftArm.rotation.x = -0.9;
          rig.rightArm.rotation.x = -0.85;
        } else if (f.hitReact === 'shock') {
          const z = Math.sin(this.clock * 60) * 0.1;
          rig.body.rotation.set(-0.22 * frontSign + z, z * 1.2, z * 0.8);
          rig.leftArm.rotation.z = -1.45;
          rig.rightArm.rotation.z = 1.45;
        } else if (f.hitReact === 'parry_break') {
          rig.body.rotation.set(-0.46 * frontSign, 0.5, 0.12);
          rig.rightArm.rotation.z = 1.6;
        } else {
          rig.body.rotation.set(-0.34 * frontSign, 0.42 * dir, -0.14 * dir);
          rig.leftArm.rotation.z = -0.85;
          rig.rightArm.rotation.z = 0.85;
        }
      } else if (f.state === 'launch') {
        const riseT = Math.max(0, Math.min(1, (8.4 - f.vy) / 16.4));
        const settle = riseT > 0.78 ? (riseT - 0.78) / 0.22 : 0;
        rig.body.rotation.x = -0.5 - riseT * 1.08;
        rig.body.rotation.z = Math.sin(this.clock * 18) * 0.16 * (1 - settle);
        rig.leftArm.rotation.x = -1.4 * (1 - settle);
        rig.rightArm.rotation.x = -1.1 * (1 - settle);
        rig.leftLeg.rotation.x = -0.75 * (1 - settle);
        rig.rightLeg.rotation.x = -0.32 * (1 - settle);
      } else if (f.state === 'knockdown' || f.state === 'ko') {
        rig.body.rotation.x = -Math.PI / 2;
        rig.body.position.y = 0.28;
      } else if (f.state === 'wakeup') {
        const u = Math.min(1, f.stateFrame / Math.max(1, f.stateDuration));
        if (u < 0.36) {
          const t = u / 0.36;
          rig.body.rotation.x = -Math.PI / 2 + (Math.PI / 2 + 0.36) * t;
          rig.body.position.y = 0.24 - 0.62 * t;
          rig.leftLeg.rotation.x = -1.1 * t;
          rig.rightLeg.rotation.x = 0.35 * t;
        } else if (u < 0.62) {
          const k = (u - 0.36) / 0.26;
          rig.body.rotation.x = 0.36 - 0.12 * k;
          rig.body.position.y = -0.38 + 0.08 * k;
          rig.leftLeg.rotation.x = -1.1 + 0.15 * k;
          rig.rightLeg.rotation.x = 0.35 - 0.05 * k;
        } else {
          const t = (u - 0.62) / 0.38;
          rig.body.rotation.x = 0.24 * (1 - t);
          rig.body.position.y = -0.3 * (1 - t);
          rig.leftLeg.rotation.x = -0.95 * (1 - t);
          rig.rightLeg.rotation.x = 0.3 * (1 - t);
        }
      } else if (f.state === 'qte_evo') {
        // Distinct rhythmic TWO-HANDED SACRED SEAL gesture in front of chest so opponents see evolution clearly!
        const moving = Math.hypot(f.vx, f.vz) > 0.3;
        const step = moving ? Math.sin(this.clock * 10) * 0.32 : 0;
        const sealPulse = Math.sin(this.clock * 9);
        rig.leftLeg.rotation.x = step;
        rig.rightLeg.rotation.x = -step;
        rig.body.position.y = (moving ? 0.06 : 0.12) + Math.sin(this.clock * 10) * 0.05;
        rig.body.rotation.x = 0.08;
        // Draw both forearms inward & upward forming changing hand-seals around the glowing rune!
        rig.leftArm.rotation.x = -1.25 + sealPulse * 0.18;
        rig.leftArm.rotation.z = -0.58 - sealPulse * 0.12;
        rig.rightArm.rotation.x = -1.25 - sealPulse * 0.18;
        rig.rightArm.rotation.z = 0.58 + sealPulse * 0.12;
        // Counter-rotate inner & outer hand-seal mandalas between the hands
        rig.evoSealGroup.scale.setScalar(0.95 + Math.sin(this.clock * 12) * 0.12);
        rig.evoSealGroup.children[0].rotation.z = this.clock * 3.2;
        rig.evoSealGroup.children[1].rotation.z = -this.clock * 4.8;
      } else if (f.state === 'transform') {
        // Choreographed 4-phase transform animation:
        // 0.0 -> 0.36: rise & channel fusion
        // 0.36 -> 0.80: hold UNIQUE heroic deity close-up pose!
        // 0.80 -> 1.0: smoothly descend back to ground (y=0) ready to fight!
        const p = isCinematic && f.id === cinematic?.fighterId ? cinematic.progress : 0.5;
        const fam = FORMS[f.form].family;
        const liftY =
          p < 0.36
            ? THREE.MathUtils.lerp(0.15, 1.35, p / 0.36)
            : p > 0.8
              ? THREE.MathUtils.lerp(1.35, 0, (p - 0.8) / 0.2)
              : 1.35 + Math.sin(p * 18) * 0.06;
        rig.body.position.y = liftY;

        if (p < 0.36) {
          rig.leftArm.rotation.z = -1.45;
          rig.rightArm.rotation.z = 1.45;
        } else if (fam === 'fire') {
          // Prometheus: heavy greatsword slung proudly high across shoulder + commanding left arm!
          rig.body.rotation.x = -0.08;
          rig.body.rotation.y = 0.28;
          rig.rightArm.rotation.x = -2.35;
          rig.rightArm.rotation.z = 0.42;
          rig.leftArm.rotation.x = -0.45;
          rig.leftArm.rotation.z = -0.75;
        } else if (fam === 'thunder') {
          // Zeus: lightning bident raised skyward summoning heavens!
          rig.body.rotation.x = -0.12;
          rig.rightArm.rotation.x = -2.75;
          rig.rightArm.rotation.z = 0.2;
          rig.leftArm.rotation.x = -0.6;
          rig.leftArm.rotation.z = -1.15;
          rig.leftLeg.rotation.x = 0.28;
          rig.rightLeg.rotation.x = -0.25;
        } else if (fam === 'water') {
          // Poseidon: sweeping graceful trident cross-guard + angled heroic tilt!
          rig.body.rotation.y = -0.35;
          rig.body.rotation.z = 0.08;
          rig.rightArm.rotation.x = -1.15;
          rig.rightArm.rotation.y = -0.6;
          rig.leftArm.rotation.x = -0.9;
          rig.leftArm.rotation.z = -0.5;
          rig.leftLeg.rotation.x = 0.35;
          rig.rightLeg.rotation.x = -0.38;
        } else {
          // Hecate (Witch): mystical crescent scythe draped diagonally + hovering soul-call hand!
          rig.body.rotation.x = 0.06;
          rig.body.rotation.y = 0.42;
          rig.rightArm.rotation.x = -1.65;
          rig.rightArm.rotation.y = 0.55;
          rig.leftArm.rotation.x = -1.2;
          rig.leftArm.rotation.z = -0.82;
        }
      }
      } // end if (!rig.glbInstance)

      if (player && f.id === player.targetId) {
        focusedEnemy = f;
      }
    }

    if (lockOnEnabled && focusedEnemy && focusedEnemy.state !== 'ko') {
      this.targetRing.visible = true;
      this.targetRing.position.set(focusedEnemy.x, 0.08, focusedEnemy.z);
      this.targetRing.rotation.z = this.clock * 1.4;
      this.targetRing.scale.setScalar(1 + Math.sin(this.clock * 7) * 0.08);
    } else {
      this.targetRing.visible = false;
    }

    const cineFighter = isCinematic ? fighters.find((x) => x.id === cinematic?.fighterId) : undefined;
    const clashAtk = clash ? fighters.find((x) => x.id === clash.attackerId) : undefined;
    const clashDef = clash ? fighters.find((x) => x.id === clash.defenderId) : undefined;
    if (clash && clashAtk && clashDef) {
      const mx = (clashAtk.x + clashDef.x) * 0.5;
      const mz = (clashAtk.z + clashDef.z) * 0.5;
      const dx = clashDef.x - clashAtk.x;
      const dz = clashDef.z - clashAtk.z;
      const d = Math.hypot(dx, dz) || 1;
      const fx = dx / d;
      const fz = dz / d;
      const rx = -fz;
      const rz = fx;
      const p = 1 - clash.timer / Math.max(1, clash.maxTimer);

      if (clash.phase === 'intro') {
        // Tight dramatic slow-mo side-front close-up of attacker poised to slash diagonally!
        const desiredPos = new THREE.Vector3(
          mx + rx * 3.15 - fx * 0.45,
          1.55 + (1 - p) * 0.18,
          mz + rz * 3.15 - fz * 0.45,
        );
        const desiredLook = new THREE.Vector3(mx, 1.38, mz);
        this.camPos.lerp(desiredPos, 1 - Math.exp(-16 * dt));
        this.camLook.lerp(desiredLook, 1 - Math.exp(-18 * dt));
      } else if (clash.phase === 'duel') {
        // High-impact tight 45° Diagonal Wide-Lens Duel Cameras (mech fills frame, strong 近大远小, full steel blade!):
        const localIsDefender = player?.id === clashDef.id;
        this.fovPunch = 14.0;
        if (localIsDefender) {
          const desiredPos = new THREE.Vector3(
            clashAtk.x + fx * 1.18 - rx * 0.85,
            0.62,
            clashAtk.z + fz * 1.18 - rz * 0.85,
          );
          const desiredLook = new THREE.Vector3(clashAtk.x, 1.66, clashAtk.z);
          this.camPos.lerp(desiredPos, 1 - Math.exp(-18 * dt));
          this.camLook.lerp(desiredLook, 1 - Math.exp(-20 * dt));
        } else {
          const desiredPos = new THREE.Vector3(
            clashDef.x - fx * 1.18 + rx * 0.85,
            2.38,
            clashDef.z - fz * 1.18 + rz * 0.85,
          );
          const desiredLook = new THREE.Vector3(clashDef.x, 1.34, clashDef.z);
          this.camPos.lerp(desiredPos, 1 - Math.exp(-18 * dt));
          this.camLook.lerp(desiredLook, 1 - Math.exp(-20 * dt));
        }
      } else {
        // 4 DISTINCT Dynamic Cameras matching each class combo animation!
        const r = clash.selectedRoute ?? 'alpha';
        const baseAng = Math.atan2(dx, dz);
        let desiredPos: THREE.Vector3;
        let desiredLook: THREE.Vector3;
        if (r === 'alpha') {
          // FIRE: heroic low-angle tilt up on uppercut -> soaring dive -> crater wide!
          const angle = baseAng + 1.35 - p * 0.55;
          const rad = p < 0.7 ? 4.4 : 4.4 + ((p - 0.7) / 0.3) * 1.8;
          desiredPos = new THREE.Vector3(mx + Math.sin(angle) * rad, p < 0.65 ? 1.15 + p * 1.2 : 2.35, mz + Math.cos(angle) * rad);
          desiredLook = new THREE.Vector3(clashDef.x, clashDef.y + 1.15, clashDef.z);
        } else if (r === 'beta') {
          // THUNDER: snappy wide-side whip framing triangle blink lines & towering sky bolts!
          const snapSide = p < 0.38 ? -1.15 : p < 0.6 ? 1.15 : p < 0.78 ? 0.35 : -0.85;
          const angle = baseAng + snapSide;
          const rad = p > 0.75 ? 5.6 : 4.6;
          desiredPos = new THREE.Vector3(mx + Math.sin(angle) * rad, p > 0.75 ? 2.4 : 1.75, mz + Math.cos(angle) * rad);
          desiredLook = new THREE.Vector3(clashDef.x, clashDef.y + 1.25, clashDef.z);
        } else if (r === 'gamma') {
          // WATER: silky continuous 360° orbital follow -> reverse rear angle for back-kick!
          const angle = baseAng + 0.6 + p * Math.PI * 1.35;
          const rad = 4.1;
          desiredPos = new THREE.Vector3(mx + Math.sin(angle) * rad, 1.55 + Math.sin(p * Math.PI) * 0.6, mz + Math.cos(angle) * rad);
          desiredLook = new THREE.Vector3(clashDef.x * 0.65 + clashAtk.x * 0.35, 1.2, clashDef.z * 0.65 + clashAtk.z * 0.35);
        } else {
          // WITCH: eerie low-to-high occult framing showing floor seal, levitating victim & scythe reap!
          const angle = baseAng + 0.95 + p * 0.85;
          const rad = p > 0.68 ? 3.85 : 5.25;
          desiredPos = new THREE.Vector3(mx + Math.sin(angle) * rad, p > 0.68 ? 1.95 : 1.15, mz + Math.cos(angle) * rad);
          desiredLook = new THREE.Vector3(clashDef.x, Math.max(1.2, clashDef.y + 0.9), clashDef.z);
        }
        this.camPos.lerp(desiredPos, 1 - Math.exp(-7.5 * dt));
        this.camLook.lerp(desiredLook, 1 - Math.exp(-10 * dt));
      }
      this.camAnchorInit = false;
    } else if (cineFighter && cinematic) {
      const p = cinematic.progress; // 0..1 over ~2.0s
      const fam = cinematic.family ?? 'fire';
      // Hide old god-ghost completely! Transform cinematic is now pure MECHA ARMOR ASSEMBLY!
      this.deitySpirit.visible = false;

      const cineKey = `${cineFighter.id}_${fam}_${cineFighter.form}`;
      if (this.lastCineKey !== cineKey) {
        this.lastCineKey = cineKey;
        this.spiritMergedBurstDone = false;
      }

      // Final lock-in shockwave burst once all modular armor parts finish snapping on (p >= 0.46)!
      if (p >= 0.46 && !this.spiritMergedBurstDone) {
        this.spiritMergedBurstDone = true;
        this.spawnPillar(cineFighter.x, cineFighter.z, cinematic.colorHex, 2.9, 1.18);
        this.spawnShockShell(cineFighter.x, 1.6, cineFighter.z, cinematic.colorHex, 6.2, 0.3);
        this.spawnShockShell(cineFighter.x, 1.7, cineFighter.z, 0xffffff, 4.4, 0.22);
        this.spawnCrossFlash(cineFighter.x, 1.8, cineFighter.z, cinematic.colorHex, 3.6);
        this.spawnBurst(cineFighter.x, 1.8, cineFighter.z, cinematic.colorHex, 58, 2.4);
        this.spawnBurst(cineFighter.x, 2.0, cineFighter.z, 0xffffff, 22, 1.9);
        for (let b = 0; b < 6; b++) {
          const a = (b / 6) * Math.PI * 2;
          this.spawnLightningBolt(
            cineFighter.x + Math.cos(a) * 3.8,
            19,
            cineFighter.z + Math.sin(a) * 3.8,
            cineFighter.x + Math.cos(a) * 1.1,
            0.18,
            cineFighter.z + Math.sin(a) * 1.1,
            b % 2 === 0 ? 0xffffff : cinematic.colorHex,
            0.48,
          );
        }
        this.flashLight.color.setHex(cinematic.colorHex);
        this.flashLight.position.set(cineFighter.x, 4.8, cineFighter.z);
        this.flashLightIntensity = 26;
        this.fovPunch = 10.5;
        this.postfx.pulseBloom(1.22);
      }

      // Per-deity UNIQUE close-up camera choreography!
      let angleOffset = 0.42;
      let camHeight = 1.85;
      let dist = 4.6;
      if (fam === 'fire') {
        // Low heroic front-right push-in showcasing massive magma greatsword!
        angleOffset = 0.55 - p * 0.45;
        camHeight = 1.45 + (1 - p) * 0.5;
        dist = 4.4;
      } else if (fam === 'thunder') {
        // Dramatic sweeping high-speed orbit looking UP at Zeus summoning sky lightning!
        angleOffset = -0.8 + p * 1.45;
        camHeight = 1.3;
        dist = 4.9;
      } else if (fam === 'water') {
        // Agile dynamic side-front swing showcasing trident & tidal crown!
        angleOffset = 0.95 - p * 1.2;
        camHeight = 2.05;
        dist = 4.5;
      } else {
        // Mysterious slightly-elevated front-left pan highlighting scythe & moon wheel!
        angleOffset = -0.55 - p * 0.3;
        camHeight = 2.45;
        dist = 4.7;
      }
      // Pull gently out during final landing phase (0.8 -> 1.0)
      if (p > 0.8) {
        const landK = (p - 0.8) / 0.2;
        dist += landK * 3.0;
        camHeight += landK * 1.8;
      }

      const angle = cineFighter.yaw + angleOffset;
      const desiredPos = new THREE.Vector3(
        cineFighter.x + Math.sin(angle) * dist,
        camHeight,
        cineFighter.z + Math.cos(angle) * dist,
      );
      const liftLook = p < 0.36 ? 1.65 + (p / 0.36) * 0.9 : p > 0.8 ? 2.55 - ((p - 0.8) / 0.2) * 0.9 : 2.55;
      const desiredLook = new THREE.Vector3(cineFighter.x, liftLook, cineFighter.z);
      this.camPos.lerp(desiredPos, 1 - Math.exp(-14 * dt));
      this.camLook.lerp(desiredLook, 1 - Math.exp(-16 * dt));
      this.camAnchorInit = false;
    } else {
      this.deitySpirit.visible = false;
      this.spiritMergedBurstDone = false;
      this.lastCineKey = '';
      // Smooth deadzone tether helper: ignores small shuffles/steps, smoothly drags edge beyond radius!
      const updateDeadzone = (ax: number, az: number, x: number, z: number, radius: number): [number, number] => {
        const ddx = x - ax;
        const ddz = z - az;
        const d = Math.hypot(ddx, ddz);
        if (d > 6.0) return [x, z]; // instant re-anchor on reset/teleport!
        if (d <= radius) return [ax, az];
        const pull = d - radius;
        return [ax + (ddx / d) * pull, az + (ddz / d) * pull];
      };
      if (player && this.cameraMode === 'free') {
        if (!this.camAnchorInit) {
          this.camAnchorPx = player.x;
          this.camAnchorPz = player.z;
          this.camAnchorInit = true;
        }
        [this.camAnchorPx, this.camAnchorPz] = updateDeadzone(this.camAnchorPx, this.camAnchorPz, player.x, player.z, 0.72);
        if (this.freeOrbitEngaged) {
          this.freeLookOffset.multiplyScalar(0.84);
          if (this.freeLookOffset.lengthSq() < 0.0004) {
            this.freeLookOffset.set(0, 0, 0);
          }
        }
        const horiz = Math.cos(this.freePitch) * this.freeDist;
        const pivotX = this.camAnchorPx;
        const pivotY = (player.y > 0.35 ? player.y : 0) + 1.35;
        const pivotZ = this.camAnchorPz;
        const desiredPos = new THREE.Vector3(
          pivotX + Math.sin(this.freeYaw) * horiz,
          Math.max(0.65, pivotY + Math.sin(this.freePitch) * this.freeDist),
          pivotZ + Math.cos(this.freeYaw) * horiz,
        );
        this.clampCameraInsideHangar(desiredPos);
        const desiredLook = new THREE.Vector3(
          pivotX + this.freeLookOffset.x,
          pivotY + this.freeLookOffset.y,
          pivotZ + this.freeLookOffset.z,
        );
        const aFree = 1 - Math.exp(-10.5 * dt);
        this.camPos.lerp(desiredPos, aFree);
        this.camLook.lerp(desiredLook, aFree);
      } else if (player) {
        const target =
          (focusedEnemy && !focusedEnemy.isClone ? focusedEnemy : undefined) ??
          fighters.find((o) => o.team !== player.team && !o.isClone) ??
          focusedEnemy;
        const rawTx = target ? target.x : player.x;
        const rawTz = target ? target.z : player.z + 4;
        if (!this.camAnchorInit) {
          this.camAnchorPx = player.x;
          this.camAnchorPz = player.z;
          this.camAnchorTx = rawTx;
          this.camAnchorTz = rawTz;
          this.camAnchorInit = true;
        }
        // Hold camera completely steady within player 0.9m / target 0.65m movement deadzone!
        [this.camAnchorPx, this.camAnchorPz] = updateDeadzone(this.camAnchorPx, this.camAnchorPz, player.x, player.z, 0.9);
        [this.camAnchorTx, this.camAnchorTz] = updateDeadzone(this.camAnchorTx, this.camAnchorTz, rawTx, rawTz, 0.65);

        const px = this.camAnchorPx;
        const pz = this.camAnchorPz;
        const tx = this.camAnchorTx;
        const tz = this.camAnchorTz;
        const dx = tx - px;
        const dz = tz - pz;
        const dist = Math.hypot(dx, dz) || 1;
        const fx = dx / dist;
        const fz = dz / dist;
        const rx = -fz;
        const rz = fx;

        const backDist = Math.min(13.8, Math.max(8.2, 7.6 + dist * 0.36));
        const desiredPos = new THREE.Vector3(
          px - fx * backDist + rx * 1.6,
          5.2 + Math.min(2.6, dist * 0.09),
          pz - fz * backDist + rz * 1.6,
        );
        this.clampCameraInsideHangar(desiredPos);
        const desiredLook = new THREE.Vector3(px * 0.35 + tx * 0.65, 1.65, pz * 0.35 + tz * 0.65);
        this.camPos.lerp(desiredPos, 1 - Math.exp(-5.2 * dt));
        this.camLook.lerp(desiredLook, 1 - Math.exp(-6.8 * dt));
      }
    }

    // Hard safety clamp so even rapid pans / shake / transform close-ups never clip outside hangar blast walls!
    this.clampCameraInsideHangar(this.camPos);
    // Smooth damped harmonic shake (eliminates harsh random jitter / choppy FPS feel during fast combos!)
    const activeShake = shake > 0.05 ? Math.min(0.45, shake) : 0;
    const sx = Math.sin(this.clock * 54) * activeShake * 0.48;
    const sy = Math.cos(this.clock * 46) * activeShake * 0.28;
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += worldDt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * worldDt;
      p.mesh.position.x += p.vx * worldDt;
      p.mesh.position.y += p.vy * worldDt;
      p.mesh.position.z += p.vz * worldDt;
      if (p.mesh.scale.z > p.mesh.scale.x * 1.5 && p.vx * p.vx + p.vy * p.vy + p.vz * p.vz > 0.01) {
        p.mesh.lookAt(p.mesh.position.x + p.vx, p.mesh.position.y + p.vy, p.mesh.position.z + p.vz);
      } else if (p.mesh.scale.z <= p.mesh.scale.x * 1.5) {
        p.mesh.rotation.x += 6 * worldDt;
        p.mesh.rotation.y += 6 * worldDt;
      }
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p.life / p.maxLife;
    }

    for (let i = this.shockShells.length - 1; i >= 0; i--) {
      const sh = this.shockShells[i];
      sh.life += dt;
      if (sh.life >= sh.maxLife) {
        this.scene.remove(sh.mesh);
        (sh.mesh.material as THREE.Material).dispose();
        this.shockShells.splice(i, 1);
        continue;
      }
      const t = sh.life / sh.maxLife;
      const ease = 1 - Math.pow(1 - t, 3);
      sh.mesh.scale.setScalar(0.18 + sh.maxScale * ease);
      (sh.mesh.material as THREE.MeshBasicMaterial).opacity = 0.62 * Math.pow(1 - t, 1.8);
    }

    for (let i = this.fxSprites.length - 1; i >= 0; i--) {
      const sp = this.fxSprites[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.scene.remove(sp.sprite);
        (sp.sprite.material as THREE.Material).dispose();
        this.fxSprites.splice(i, 1);
        continue;
      }
      const t = sp.life / sp.maxLife;
      const mat = sp.sprite.material as THREE.SpriteMaterial;
      if (sp.targetX !== undefined && sp.targetY !== undefined && sp.targetZ !== undefined) {
        // Spiraling homing soul wisp curve into floating victim!
        const pull = dt * (4.5 + t * 8.0);
        sp.sprite.position.x += (sp.targetX - sp.sprite.position.x) * Math.min(1, pull);
        sp.sprite.position.y += (sp.targetY - sp.sprite.position.y) * Math.min(1, pull);
        sp.sprite.position.z += (sp.targetZ - sp.sprite.position.z) * Math.min(1, pull);
      } else {
        sp.vy -= sp.gravity * dt;
        sp.sprite.position.x += sp.vx * dt;
        sp.sprite.position.y += sp.vy * dt;
        sp.sprite.position.z += sp.vz * dt;
      }
      const s = sp.startScale + (sp.endScale - sp.startScale) * t;
      sp.sprite.scale.setScalar(s);
      mat.rotation += sp.rotSpeed * dt;
      mat.opacity = sp.startOpacity * Math.pow(1 - t, 1.35);
    }

    for (let i = this.fxDecals.length - 1; i >= 0; i--) {
      const dc = this.fxDecals[i];
      dc.life += dt;
      if (dc.life >= dc.maxLife) {
        this.scene.remove(dc.mesh);
        (dc.mesh.material as THREE.Material).dispose();
        this.fxDecals.splice(i, 1);
        continue;
      }
      const t = dc.life / dc.maxLife;
      const ease = 1 - Math.pow(1 - t, 3);
      dc.mesh.scale.setScalar(dc.startScale + (dc.endScale - dc.startScale) * ease);
      dc.mesh.rotation.z += dc.spinSpeed * dt;
      (dc.mesh.material as THREE.MeshBasicMaterial).opacity = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.4);
    }

    for (let i = this.fxRibbons.length - 1; i >= 0; i--) {
      const rb = this.fxRibbons[i];
      rb.life += dt;
      if (rb.life >= rb.maxLife) {
        this.scene.remove(rb.mesh);
        rb.mesh.geometry.dispose();
        (rb.mesh.material as THREE.Material).dispose();
        this.fxRibbons.splice(i, 1);
        continue;
      }
      const t = rb.life / rb.maxLife;
      rb.mesh.rotation.y += rb.spinSpeed * dt;
      rb.mesh.scale.setScalar(0.82 + t * 0.48);
      (rb.mesh.material as THREE.MeshBasicMaterial).opacity = 0.82 * (1 - t);
    }

    // Stream vertical energy pillar streaks upward seamlessly
    this.tex.pillarTex.offset.y -= dt * 2.4;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life < 0) continue;
      if (r.life >= r.maxLife) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const k = r.life / r.maxLife;
      const easeOut = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(0.35 + easeOut * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      p.mesh.rotation.y += dt * 4.2;
      const rad = p.baseRadius * (1 + k * 0.8) * (1 - k * 0.58);
      p.mesh.scale.set(rad, 1, rad);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.78;
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      // Keep slash glued tightly to the live moving sword blade every frame!
      if (s.fighterId) {
        const rig = this.rigs.get(s.fighterId);
        if (rig?.customWeapon) {
          const gripW = new THREE.Vector3(0, 0, 0).applyMatrix4(rig.customWeaponMount.matrixWorld);
          const tipW = new THREE.Vector3(0, 0, rig.weaponTipLocalZ * 0.45).applyMatrix4(rig.customWeaponMount.matrixWorld);
          const fx = Math.sin(s.yaw);
          const fz = Math.cos(s.yaw);
          s.mesh.position.set(
            THREE.MathUtils.lerp(gripW.x, tipW.x, 0.72) + fx * s.forwardBias,
            THREE.MathUtils.lerp(gripW.y, tipW.y, 0.72) + s.heightBias,
            THREE.MathUtils.lerp(gripW.z, tipW.z, 0.72) + fz * s.forwardBias,
          );
        }
      }
      const k = s.life / s.maxLife;
      s.mesh.rotation.z += s.spinSpeed * dt;
      s.mesh.scale.multiplyScalar(1.018);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.92;
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
        continue;
      }
      (b.line.material as THREE.LineBasicMaterial).opacity = 1 - b.life / b.maxLife;
    }

    // Determine local player's team so ALL enemy skills display a clear warning YELLOW outer ring!
    const playerTeam = fighters.find((f) => f.isPlayerControlled)?.team ?? 0;

    // Distinct sculpted 3D energy-weapon projectiles (NO generic small balls!) for all 8 evolved roles + mortal
    const activeProjIds = new Set(projectiles.map((p) => p.id));
    for (const [id, g] of this.projMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(g);
        this.disposeTransientTree(g);
        this.projMeshes.delete(id);
      }
    }
    for (const p of projectiles) {
      let g = this.projMeshes.get(p.id);
      if (!g) {
        g = new THREE.Group();
        const isT2 = (p.tier ?? 0) >= 2;
        if (p.isWaterDragon) {
          // Miniature Hanzo-inspired Eastern Water Dragon! (sculpted head + antlers + jaw + undulating 10-segment serpentine body!)
          const bodyMat = new THREE.MeshBasicMaterial({
            color: 0x0ea5e9,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const coreMat = new THREE.MeshBasicMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.96,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const hornMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

          const head = new THREE.Group();
          const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.56), coreMat);
          snout.position.z = 0.22;
          const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.44), bodyMat);
          lowerJaw.position.set(0, -0.14, 0.16);
          lowerJaw.rotation.x = 0.28;
          const brow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.28), bodyMat);
          brow.position.set(0, 0.1, -0.02);
          const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
          eyeL.position.set(-0.14, 0.11, 0.12);
          const eyeR = eyeL.clone();
          eyeR.position.x = 0.14;
          const antlerL = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.42, 5), hornMat);
          antlerL.position.set(-0.16, 0.26, -0.16);
          antlerL.rotation.set(-0.88, 0, 0.34);
          const antlerR = antlerL.clone();
          antlerR.position.x = 0.16;
          antlerR.rotation.z = -0.34;
          head.add(snout, lowerJaw, brow, eyeL, eyeR, antlerL, antlerR);
          head.position.z = 0.52;
          g.add(head);

          const dragonSegs: THREE.Group[] = [];
          const segCount = 10;
          for (let s = 0; s < segCount; s++) {
            const frac = s / (segCount - 1);
            const seg = new THREE.Group();
            const r = 0.19 * (1 - frac * 0.62);
            const torso = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.26, 8), bodyMat);
            torso.rotation.x = Math.PI / 2;
            const spineCore = new THREE.Mesh(new THREE.SphereGeometry(r * 0.68, 8, 8), coreMat);
            const dorsal = new THREE.Mesh(new THREE.ConeGeometry(r * 0.32, r * 1.45, 4), coreMat);
            dorsal.position.y = r * 1.05;
            dorsal.rotation.x = -0.45;
            seg.add(torso, spineCore, dorsal);
            seg.position.set(0, 0, 0.24 - s * 0.21);
            g.add(seg);
            dragonSegs.push(seg);
          }
          g.userData.dragonSegs = dragonSegs;
          g.userData.dragonHead = head;
        } else if (p.homing && p.breakable && p.family === 'witch') {
          // Witch B: unmistakable purple outer halo + crisp white core orb!
          const whiteCore = new THREE.Mesh(
            new THREE.SphereGeometry(p.radius * 0.52, 12, 10),
            new THREE.MeshBasicMaterial({ color: 0xffffff }),
          );
          const purpleOuter = new THREE.Mesh(
            new THREE.TorusGeometry(p.radius * 0.78, p.radius * 0.14, 8, 20),
            new THREE.MeshBasicMaterial({
              color: 0xa855f7,
              transparent: true,
              opacity: 0.92,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          g.add(whiteCore, purpleOuter);
        } else if (p.isSpear) {
          // Water X impaling trident spear (bright crimson-cyan warning tip!)
          const spear = new THREE.Mesh(
            new THREE.ConeGeometry(p.radius * 0.2, p.radius * 3.2, 5),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
          );
          spear.rotation.x = Math.PI / 2;
          const tip = new THREE.Mesh(
            new THREE.ConeGeometry(p.radius * 0.28, p.radius * 0.9, 5),
            new THREE.MeshBasicMaterial({ color: 0xef4444 }),
          );
          tip.rotation.x = Math.PI / 2;
          tip.position.z = p.radius * 1.4;
          g.add(spear, tip);
        } else if (p.style === 'meteor' || p.family === 'fire') {
          // Prometheus: blazing molten crescent sword-wave (T2 = twin-edged solar flare broadblade!)
          const blade = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 3.2 : 2.5), p.radius * (isT2 ? 1.9 : 1.45)),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashFireTex,
              color: isT2 ? 0xef4444 : 0xf97316,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.94,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          blade.rotation.x = -Math.PI * 0.44;
          const coreBlade = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 2.5 : 1.9), p.radius * 0.95),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashFireTex,
              color: 0xfef08a,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.95,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          coreBlade.rotation.x = -Math.PI * 0.44;
          coreBlade.position.z = 0.08;
          g.add(blade, coreBlade);
          if (isT2) {
            const crossBlade = blade.clone();
            crossBlade.rotation.z = Math.PI * 0.22;
            crossBlade.scale.setScalar(1.06);
            g.add(crossBlade);
          }
        } else if (p.isLaserBeam || p.style === 'volley' || p.family === 'thunder') {
          // Zeus X: FULL-LENGTH WEAPON-ANCHORED Y-SHAPED CRACKLING LIGHTNING LASER PILLAR (origin z = 0!)
          const totalLen = p.beamLength ?? (isT2 ? 13.5 : 9.8);
          const forkZ = totalLen * 0.54;
          const forkSpread = isT2 ? 3.2 : 2.1;
          const coreR = isT2 ? 0.16 : 0.085;
          const auraR = isT2 ? 0.36 : 0.2;
          const coreColor = isT2 ? 0xfef9c3 : 0xf0f9ff;
          const outerColor = isT2 ? 0x6366f1 : 0x38bdf8;
          const addBranch = (x1: number, z1: number, x2: number, z2: number, radiusScale = 1) => {
            const dx = x2 - x1;
            const dz = z2 - z1;
            const len = Math.hypot(dx, dz);
            const mx = (x1 + x2) * 0.5;
            const mz = (z1 + z2) * 0.5;
            const yaw = Math.atan2(dx, dz);
            const core = new THREE.Mesh(
              new THREE.CylinderGeometry(coreR * radiusScale * 0.85, coreR * radiusScale, len, 6),
              new THREE.MeshBasicMaterial({ color: coreColor, transparent: true, opacity: 0.98 }),
            );
            core.rotation.x = Math.PI / 2;
            const outer = new THREE.Mesh(
              new THREE.CylinderGeometry(auraR * radiusScale * 0.88, auraR * radiusScale, len * 1.02, 8),
              new THREE.MeshBasicMaterial({
                color: outerColor,
                transparent: true,
                opacity: 0.68,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              }),
            );
            outer.rotation.x = Math.PI / 2;
            const branch = new THREE.Group();
            branch.position.set(mx, 0, mz);
            branch.rotation.y = yaw;
            branch.add(core, outer);
            g!.add(branch);
          };
          // Bright origin muzzle core right at the weapon tip (z = 0)
          const muzzle = new THREE.Mesh(
            new THREE.SphereGeometry(isT2 ? 0.42 : 0.26, 12, 10),
            new THREE.MeshBasicMaterial({ color: coreColor, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
          );
          g.add(muzzle);
          // Main straight laser trunk starting at weapon tip (z = 0 -> forkZ)
          addBranch(0, 0, 0, forkZ, 1.15);
          // Split forward into bold symmetrical Y-arms!
          addBranch(0, forkZ, -forkSpread, totalLen, 0.96);
          addBranch(0, forkZ, forkSpread, totalLen, 0.96);
          if (isT2) {
            // Secondary roaring fork twigs & central spear core on T2!
            addBranch(-forkSpread * 0.55, forkZ + (totalLen - forkZ) * 0.52, -forkSpread * 1.38, totalLen * 0.96, 0.55);
            addBranch(forkSpread * 0.55, forkZ + (totalLen - forkZ) * 0.52, forkSpread * 1.38, totalLen * 0.96, 0.55);
            addBranch(0, forkZ * 0.6, 0, totalLen * 0.88, 0.6);
          }
        } else if (p.style === 'wave' || p.family === 'water') {
          // Poseidon: sweeping layered hydro crescent blade (T2 = double-crest stormbreaker wave!)
          const waveBlade = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 3.6 : 2.8), p.radius * (isT2 ? 1.85 : 1.35)),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashWaterTex,
              color: isT2 ? 0x0284c7 : 0x06b6d4,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.92,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          waveBlade.rotation.x = -Math.PI * 0.48;
          const foamEdge = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 3.1 : 2.3), p.radius * 0.85),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashWaterTex,
              color: 0xecfeff,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.96,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          foamEdge.rotation.x = -Math.PI * 0.48;
          foamEdge.position.z = 0.08;
          g.add(waveBlade, foamEdge);
          if (isT2) {
            const wake = waveBlade.clone();
            wake.position.set(0, 0.14, -0.32);
            wake.scale.setScalar(0.88);
            g.add(wake);
          }
        } else if (p.style === 'summon' || p.family === 'witch') {
          // Hecate: sharp obsidian-violet crescent scythe-blade (T2 = twin interlocked hex-scythes!)
          const scythe = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 3.0 : 2.3), p.radius * (isT2 ? 1.9 : 1.45)),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashWitchTex,
              color: isT2 ? 0x6b21a8 : 0x7e22ce,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.94,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          scythe.rotation.x = -Math.PI * 0.42;
          const rim = new THREE.Mesh(
            new THREE.PlaneGeometry(p.radius * (isT2 ? 2.4 : 1.8), p.radius * 0.95),
            new THREE.MeshBasicMaterial({
              map: this.tex.slashWitchTex,
              color: 0xddd6fe,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.9,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          rim.rotation.x = -Math.PI * 0.42;
          rim.position.y = 0.05;
          g.add(scythe, rim);
          if (isT2) {
            const scythe2 = scythe.clone();
            scythe2.rotation.z = Math.PI;
            scythe2.position.y = 0.12;
            g.add(scythe2);
          }
        } else {
          // Mortal: sleek elongated kinetic rail-dart + side fins (NO ball!)
          const dart = new THREE.Mesh(
            new THREE.ConeGeometry(p.radius * 0.24, p.radius * 2.2, 4),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
          );
          dart.rotation.x = Math.PI / 2;
          const fins = new THREE.Mesh(
            new THREE.BoxGeometry(p.radius * 0.95, p.radius * 0.06, p.radius * 0.45),
            new THREE.MeshBasicMaterial({
              color: p.colorHex,
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          fins.position.z = -p.radius * 0.55;
          g.add(dart, fins);
        }
        // Enemy-team warning YELLOW outer halo ring for instant ally/enemy skill readability!
        if (p.team !== playerTeam) {
          const warnRing = new THREE.Mesh(
            new THREE.TorusGeometry(Math.max(0.62, p.radius * 1.18), 0.065, 8, 28),
            new THREE.MeshBasicMaterial({
              color: 0xfacc15,
              transparent: true,
              opacity: 0.92,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          warnRing.rotation.x = Math.PI / 2;
          warnRing.name = 'enemyWarnRing';
          g.add(warnRing);
        }
        this.scene.add(g);
        this.projMeshes.set(p.id, g);
      }
      if (p.isLaserBeam) {
        // Snap laser origin LIVE onto the caster's weapon tip!
        const ownerRig = this.rigs.get(p.ownerId);
        if (ownerRig?.customWeaponMount) {
          const tip = new THREE.Vector3(0, 0, ownerRig.weaponTipLocalZ * 0.88);
          ownerRig.customWeaponMount.localToWorld(tip);
          g.position.copy(tip);
        } else {
          g.position.set(p.x, p.y, p.z);
        }
        g.rotation.y = p.beamYaw ?? Math.atan2(p.vx, p.vz);
        const fade = Math.max(0.15, Math.min(1, p.life / 12));
        const jitter = 0.88 + Math.sin(this.clock * 78 + p.id) * 0.22;
        g.scale.set(jitter * fade, jitter * fade, 1);
        if (Math.random() < 0.72) {
          this.spawnArmorSparks(g.position.x, g.position.y, g.position.z, (p.tier ?? 0) >= 2 ? 0xfef08a : 0x7dd3fc, 4, 1.0);
        }
      } else {
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = Math.atan2(p.vx, p.vz);
      }
      if (p.isWaterDragon && Array.isArray(g.userData.dragonSegs)) {
        const segs = g.userData.dragonSegs as THREE.Group[];
        for (let i = 0; i < segs.length; i++) {
          const wave = Math.sin(this.clock * 18 - i * 0.72 + p.id);
          const lift = Math.cos(this.clock * 12 - i * 0.55 + p.id);
          segs[i].position.x = wave * (0.09 + i * 0.018);
          segs[i].position.y = lift * 0.07;
          segs[i].rotation.y = wave * 0.35;
        }
        const hd = g.userData.dragonHead as THREE.Group | undefined;
        if (hd) {
          hd.position.x = Math.sin(this.clock * 18 + 0.5 + p.id) * 0.08;
          hd.rotation.y = Math.cos(this.clock * 18 + p.id) * 0.18;
        }
      } else if (p.family === 'witch') {
        g.rotation.z = Math.sin(this.clock * 16 + p.id) * 0.35;
      } else if (p.style === 'wave') {
        g.scale.setScalar(1 + Math.sin(this.clock * 14 + p.id) * 0.06);
      }
      // Subtle directional flight trail streak behind every projectile
      if (Math.random() < 0.55) {
        const trailMat = new THREE.MeshBasicMaterial({
          color: p.family === 'fire' ? 0xf97316 : p.family === 'witch' ? 0x7e22ce : p.colorHex,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const tMesh = new THREE.Mesh(this.particleGeo, trailMat);
        tMesh.position.set(p.x + (Math.random() - 0.5) * 0.25, p.y + (Math.random() - 0.5) * 0.15, p.z + (Math.random() - 0.5) * 0.25);
        tMesh.scale.set(0.22, 0.22, 1.8);
        tMesh.lookAt(p.x + p.vx, p.y, p.z + p.vz);
        this.scene.add(tMesh);
        this.particles.push({ mesh: tMesh, vx: -p.vx * 0.08, vy: 0, vz: -p.vz * 0.08, gravity: 0, life: 0, maxLife: 0.12 });
      }
    }

    // === 3D THUNDER LINGERING LIGHTNING HAZARD ZONES ===
    const activeHazardIds = new Set(hazards.map((h) => h.id));
    for (const [id, hv] of this.hazardMeshes.entries()) {
      if (!activeHazardIds.has(id)) {
        this.scene.remove(hv.group);
        this.disposeTransientTree(hv.group);
        this.hazardMeshes.delete(id);
      }
    }
    for (const h of hazards) {
      let hv = this.hazardMeshes.get(h.id);
      if (!hv) {
        hv = this.createHazardVisual(h);
        this.hazardMeshes.set(h.id, hv);
      }
      hv.group.position.set(h.x, 0, h.z);
      const fadeThreshold = Math.max(1, Math.min(48, h.maxLife * 0.3));
      const fade = Math.max(0, Math.min(1, h.life / fadeThreshold));
      const pulse = 0.85 + Math.sin(this.clock * 18 + h.id) * 0.15;

      hv.runePlane.rotation.z = this.clock * 2.4;
      hv.runeMat.opacity = 0.82 * fade * pulse;
      hv.runeMat.color.setHex(Math.sin(this.clock * 24 + h.id) > 0.3 ? 0xe0f2fe : 0x38bdf8);

      hv.outerRing.scale.setScalar(0.96 + Math.sin(this.clock * 12 + h.id) * 0.04);
      const isEnemyHazard = h.team !== playerTeam;
      hv.outerRingMat.opacity = isEnemyHazard ? 0.95 * fade : 0.78 * fade;
      if (isEnemyHazard) {
        hv.outerRingMat.color.setHex(0xfacc15);
      }

      // NO solid cylinder/dome shell for Thunder domain — pure electric ground rune + falling vertical lightning!
      hv.dome.visible = false;
      if (h.kind === 'fire_trail' || h.kind === 'lava_fissure') {
        hv.runeMat.color.setHex(h.kind === 'lava_fissure' ? 0xef4444 : 0xf97316);
        hv.outerRingMat.color.setHex(isEnemyHazard ? 0xfacc15 : 0xfb923c);
        if (h.kind === 'lava_fissure') {
          hv.boltTimer -= dt;
          if (hv.boltTimer <= 0 && fade > 0.15) {
            hv.boltTimer = 0.26 + Math.random() * 0.2;
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * h.radius * 0.65;
            this.spawnMagmaGeyser(h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, h.radius > 1.9 ? 1.35 : 0.95);
          }
        } else if (Math.random() < 0.35) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * h.radius * 0.75;
          this.spawnBurst(h.x + Math.cos(a) * r, 0.25, h.z + Math.sin(a) * r, Math.random() > 0.4 ? 0xf97316 : 0xfef08a, 2, 0.85);
        }
        continue;
      }

      // Periodic falling jagged 3D lightning bolts inside the hazard zone (crackling sky-to-ground storm!)
      hv.boltTimer -= dt;
      if (hv.boltTimer <= 0 && fade > 0.15) {
        const isDomain = h.kind === 'zeus_domain';
        hv.boltTimer = isDomain ? 0.08 + Math.random() * 0.1 : 0.16 + Math.random() * 0.22;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * h.radius * 0.85;
        const bx = h.x + Math.cos(a) * r;
        const bz = h.z + Math.sin(a) * r;
        this.spawnLightningBolt(
          bx + (Math.random() - 0.5) * 1.6,
          isDomain ? 16 + Math.random() * 6 : 11 + Math.random() * 5,
          bz + (Math.random() - 0.5) * 1.6,
          bx,
          0.08,
          bz,
          Math.random() > 0.3 ? 0xe0f2fe : 0x38bdf8,
          isDomain ? 0.24 : 0.16,
        );
        if (isDomain) {
          this.spawnArmorSparks(bx, 0.35, bz, 0x7dd3fc, 8, 1.1);
        }
      }
    }

    // === 3D WITCH SOUL PUPPET MINIONS ===
    const activeMinionIds = new Set(minions.map((m) => m.id));
    for (const [id, mv] of this.minionMeshes.entries()) {
      if (!activeMinionIds.has(id)) {
        this.scene.remove(mv.group);
        this.disposeTransientTree(mv.group);
        this.minionMeshes.delete(id);
      }
    }
    for (const m of minions) {
      let mv = this.minionMeshes.get(m.id);
      if (!mv) {
        mv = this.createMinionVisual(m);
        this.minionMeshes.set(m.id, mv);
      }
      const lifeFade = Math.max(0.15, Math.min(1, m.life / 45));
      mv.group.position.set(m.x, m.y, m.z);
      mv.group.rotation.y = m.yaw;
      mv.group.scale.setScalar(lifeFade);

      const bob = Math.sin(this.clock * 4.8 + m.id * 1.7) * 0.14;
      mv.body.position.y = bob;
      mv.body.rotation.x = m.swingFrames > 0 ? 0.32 : 0.1;

      mv.armorMat.color.setHex(m.flashFrames > 0 ? 0xffffff : 0x7e22ce);
      mv.armorMat.emissive.setHex(m.flashFrames > 0 ? 0xf5d0fe : 0x3b0764);
      mv.armorMat.emissiveIntensity = m.flashFrames > 0 ? 1.4 : m.swingFrames > 0 ? 0.95 : 0.6;

      mv.soulRing.rotation.z = this.clock * -2.2 + m.id;
      mv.soulRingMat.opacity = (m.swingFrames > 0 ? 0.95 : 0.68) * lifeFade;
      mv.outerRing.scale.setScalar(m.swingFrames > 0 ? 1.24 + Math.sin(this.clock * 28) * 0.1 : 1.0 + Math.sin(this.clock * 5 + m.id) * 0.06);
      mv.outerRingMat.opacity = 0.65 * lifeFade;

      if (m.swingFrames > 0) {
        const swingProg = Math.min(1, Math.max(0, 1 - m.swingFrames / 16));
        mv.scytheArm.rotation.x = -1.6 + swingProg * 2.8;
        mv.scytheArm.rotation.y = -0.7 + swingProg * 1.8;
        mv.scytheMat.color.setHex(0xffffff);
        mv.eyeMat.color.setHex(0xffffff);
      } else {
        mv.scytheArm.rotation.x = -0.25 + Math.sin(this.clock * 3.8 + m.id) * 0.12;
        mv.scytheArm.rotation.y = 0;
        mv.scytheMat.color.setHex(0xf5d0fe);
        mv.eyeMat.color.setHex(0xf0abfc);
      }
    }

    this.postfx.render(dt);
  }
}
