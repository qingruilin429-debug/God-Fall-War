import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const BASE_THRESHOLD = 0.97;
const BASE_STRENGTH = 0.11;
const BASE_RADIUS = 0.2;
const MAX_SURGE = 0.26;
const SURGE_DECAY_RATE = 4.2;
const MIN_SURGE_EPSILON = 0.002;

/**
 * Post-processing pipeline tuned for crisp armor edges with luminous
 * cinematic bloom on V-Fins, reactor cores, beam blades, flame wings,
 * lightning bolts, and divine transformation beams.
 */
export class PostFX {
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly baseThreshold = BASE_THRESHOLD;
  private readonly baseStrength = BASE_STRENGTH;
  private readonly baseRadius = BASE_RADIUS;
  private bloomSurge = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(safeWidth, safeHeight);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeWidth, safeHeight),
      this.baseStrength,
      this.baseRadius,
      this.baseThreshold,
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  public setSize(width: number, height: number): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    this.composer.setSize(safeWidth, safeHeight);
    this.bloomPass.resolution.set(safeWidth, safeHeight);
  }

  /**
   * Triggers a dramatic bloom surge (e.g. evolution, parry, or Skill 4)
   * that smoothly decays back to the tuned resting bloom levels.
   */
  public pulseBloom(extraStrength: number): void {
    if (!Number.isFinite(extraStrength) || extraStrength <= 0) {
      return;
    }
    const stacked = Math.max(this.bloomSurge + extraStrength * 0.35, extraStrength);
    this.bloomSurge = Math.min(MAX_SURGE, stacked);
    this.applyBloomParams();
  }

  public render(dt: number): void {
    if (this.bloomSurge > 0) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
      this.bloomSurge *= Math.exp(-safeDt * SURGE_DECAY_RATE);
      if (this.bloomSurge < MIN_SURGE_EPSILON) {
        this.bloomSurge = 0;
      }
      this.applyBloomParams();
    }

    this.composer.render();
  }

  private applyBloomParams(): void {
    this.bloomPass.strength = this.baseStrength + this.bloomSurge;
    this.bloomPass.threshold = Math.max(0.5, this.baseThreshold - this.bloomSurge * 0.08);
    this.bloomPass.radius = this.baseRadius + Math.min(0.22, this.bloomSurge * 0.18);
  }
}
