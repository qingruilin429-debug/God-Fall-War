type AudioContextCtor = typeof AudioContext;

/**
 * Pure WebAudio procedural sound-effects synthesizer for fighting-game combat.
 * Zero external assets; auto-unlocks cleanly on first pointer/keydown/gamepad interaction.
 */
export class SfxEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private shaperCurve: Float32Array<ArrayBuffer> | null = null;
  private muted = false;
  private unlocked = false;
  private listenersAttached = false;
  private comboStep = 0;
  private lastComboTime = 0;

  private readonly onUserGesture = (): void => {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.ctx?.state === 'running') {
          this.markUnlocked();
        }
      }).catch(() => {
        // Ignore resume rejections; we'll retry on the next user interaction.
      });
    } else if (this.ctx?.state === 'running') {
      this.markUnlocked();
    }
  };

  constructor() {
    this.attachUnlockListeners();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, now, 0.015);
    }
  }

  public playEvent(kind: string, scale = 1): void {
    if (this.muted) {
      return;
    }
    const ctx = this.readyContext();
    if (!ctx) {
      return;
    }

    const s = Number.isFinite(scale) ? clamp(scale, 0.4, 2.5) : 1;
    const now = ctx.currentTime;

    switch (kind) {
      case 'hit':
        this.synthHit(ctx, now, s);
        break;
      case 'launch':
        this.synthLaunch(ctx, now, s);
        break;
      case 'perfect_dodge':
        this.synthPerfectDodge(ctx, now, s);
        break;
      case 'parry_success':
        this.synthParrySuccess(ctx, now, s);
        break;
      case 'combo_chain':
        this.synthComboChain(ctx, now, s);
        break;
      case 'qte_step':
        this.synthQteStep(ctx, now, s);
        break;
      case 'qte_fail':
      case 'clash_miss':
        this.synthQteFail(ctx, now, s);
        break;
      case 'clash_start':
        this.synthParrySuccess(ctx, now, 1.35);
        break;
      case 'clash_shatter':
        this.synthHit(ctx, now, 1.25);
        this.synthQteStep(ctx, now, 1.2);
        break;
      case 'clash_win':
        this.synthEvoComplete(ctx, now, 1.0);
        break;
      case 'clash_escape':
        this.synthPerfectDodge(ctx, now, 1.2);
        break;
      case 'cd_blocked':
        this.synthCdBlocked(ctx, now);
        break;
      case 'evo_segment':
        this.synthEvoSegment(ctx, now, s);
        break;
      case 'evo_complete':
        this.synthEvoComplete(ctx, now, s);
        break;
      case 'skill4_cast':
        this.synthSkill4Cast(ctx, now, s);
        break;
      case 'bond_trigger':
        this.synthBondTrigger(ctx, now, s);
        break;
      case 'projectile_hit':
        this.synthProjectileHit(ctx, now, s);
        break;
      case 'escape_success':
        this.synthEscapeSuccess(ctx, now, s);
        break;
      default:
        break;
    }
  }

  public playSwing(heavy = false): void {
    if (this.muted) {
      return;
    }
    const ctx = this.readyContext();
    if (!ctx || !this.sfxBus || !this.noiseBuffer) {
      return;
    }

    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;
    const duration = heavy ? 0.25 : 0.115;

    // Bandpass noise whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(heavy ? 1.8 : 2.6, now);
    filter.frequency.setValueAtTime((heavy ? 880 : 1750) * jitter, now);
    filter.frequency.exponentialRampToValueAtTime((heavy ? 165 : 430) * jitter, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.4 : 0.24, now + (heavy ? 0.045 : 0.02));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now, Math.random() * 0.6, duration + 0.02);

    // Subtle blade-whip tonal air edge
    const whip = ctx.createOscillator();
    whip.type = heavy ? 'triangle' : 'sine';
    whip.frequency.setValueAtTime((heavy ? 240 : 520) * jitter, now);
    whip.frequency.exponentialRampToValueAtTime((heavy ? 68 : 170) * jitter, now + duration);

    const whipGain = ctx.createGain();
    whipGain.gain.setValueAtTime(0.0001, now);
    whipGain.gain.linearRampToValueAtTime(heavy ? 0.18 : 0.06, now + 0.015);
    whipGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    whip.connect(whipGain);
    whipGain.connect(this.sfxBus);
    whip.start(now);
    whip.stop(now + duration + 0.02);
  }

  private attachUnlockListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') {
      return;
    }
    this.listenersAttached = true;
    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointerdown', this.onUserGesture, opts);
    window.addEventListener('keydown', this.onUserGesture, opts);
    window.addEventListener('touchstart', this.onUserGesture, opts);
    window.addEventListener('gamepadconnected', this.onUserGesture, opts);
  }

  private detachUnlockListeners(): void {
    if (!this.listenersAttached || typeof window === 'undefined') {
      return;
    }
    this.listenersAttached = false;
    window.removeEventListener('pointerdown', this.onUserGesture);
    window.removeEventListener('keydown', this.onUserGesture);
    window.removeEventListener('touchstart', this.onUserGesture);
    window.removeEventListener('gamepadconnected', this.onUserGesture);
  }

  private markUnlocked(): void {
    this.unlocked = true;
    this.detachUnlockListeners();
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    const win = window as Window & { webkitAudioContext?: AudioContextCtor };
    const Ctor: AudioContextCtor | undefined = window.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) {
      return null;
    }

    const ctx = new Ctor();
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1;

    // Gentle limiter/compressor keeps stacked hits, parries, and ultimates punchy without clipping
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : 0.78;

    sfxBus.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.sfxBus = sfxBus;
    this.masterGain = masterGain;
    this.noiseBuffer = createNoiseBuffer(ctx, 1.8);
    this.shaperCurve = createSoftClipCurve(256, 2.8);

    if (ctx.state === 'running') {
      this.markUnlocked();
    }
    return ctx;
  }

  private readyContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx) {
      return null;
    }
    if (ctx.state === 'suspended') {
      if (!this.unlocked) {
        void ctx.resume().then(() => {
          if (ctx.state === 'running') {
            this.markUnlocked();
          }
        }).catch(() => {
          // Await next user gesture
        });
      }
      return null;
    }
    return ctx;
  }

  /** Meaty punch + crisp metallic snap. */
  private synthHit(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const jitter = 0.93 + Math.random() * 0.14;
    const vol = clamp(0.65 + (scale - 1) * 0.28, 0.45, 1.0);

    // Low-end meaty body thump through soft saturation
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(195 * jitter, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(42, now + 0.115);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.shaperCurve;

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.62 * vol, now + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    bodyOsc.connect(shaper);
    shaper.connect(bodyGain);
    bodyGain.connect(bus);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.14);

    // Crisp transient noise slap
    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1350 * jitter, now);

      const slapGain = ctx.createGain();
      slapGain.gain.setValueAtTime(0.45 * vol, now);
      slapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

      slap.connect(hp);
      hp.connect(slapGain);
      slapGain.connect(bus);
      slap.start(now, Math.random() * 0.8, 0.075);
    }

    // Metallic armor snap overtone
    const snap = ctx.createOscillator();
    snap.type = 'square';
    snap.frequency.setValueAtTime(1480 * jitter, now);
    snap.frequency.exponentialRampToValueAtTime(520 * jitter, now + 0.045);

    const snapBp = ctx.createBiquadFilter();
    snapBp.type = 'bandpass';
    snapBp.frequency.setValueAtTime(2200 * jitter, now);
    snapBp.Q.setValueAtTime(4.2, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.24 * vol, now);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    snap.connect(snapBp);
    snapBp.connect(snapGain);
    snapGain.connect(bus);
    snap.start(now);
    snap.stop(now + 0.06);
  }

  /** Deep rising sub boom + heavy crunch. */
  private synthLaunch(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.8 + (scale - 1) * 0.2, 0.55, 1.0);

    // Rising-then-slamming sub punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(58, now);
    sub.frequency.exponentialRampToValueAtTime(175, now + 0.055);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.34);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.shaperCurve;

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.75 * vol, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    sub.connect(shaper);
    shaper.connect(subGain);
    subGain.connect(bus);
    sub.start(now);
    sub.stop(now + 0.4);

    // Rising crunchy launch noise burst
    if (this.noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.5, now);
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.2);

      const crunchGain = ctx.createGain();
      crunchGain.gain.setValueAtTime(0.0001, now);
      crunchGain.gain.linearRampToValueAtTime(0.5 * vol, now + 0.02);
      crunchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      crunch.connect(bp);
      bp.connect(crunchGain);
      crunchGain.connect(bus);
      crunch.start(now, 0.1, 0.32);
    }

    // Upper lift harmonic sweep
    const lift = ctx.createOscillator();
    lift.type = 'sawtooth';
    lift.frequency.setValueAtTime(150, now);
    lift.frequency.exponentialRampToValueAtTime(640, now + 0.16);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, now);
    lp.frequency.exponentialRampToValueAtTime(3400, now + 0.16);

    const liftGain = ctx.createGain();
    liftGain.gain.setValueAtTime(0.0001, now);
    liftGain.gain.linearRampToValueAtTime(0.18 * vol, now + 0.015);
    liftGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    lift.connect(lp);
    lp.connect(liftGain);
    liftGain.connect(bus);
    lift.start(now);
    lift.stop(now + 0.24);
  }

  /** Shimmering time-slow harmonic chime. */
  private synthPerfectDodge(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.7 + (scale - 1) * 0.18, 0.5, 1.0);

    // Time-dilation sub warp drop
    const warp = ctx.createOscillator();
    warp.type = 'sine';
    warp.frequency.setValueAtTime(320, now);
    warp.frequency.exponentialRampToValueAtTime(52, now + 0.36);

    const warpGain = ctx.createGain();
    warpGain.gain.setValueAtTime(0.0001, now);
    warpGain.gain.linearRampToValueAtTime(0.32 * vol, now + 0.018);
    warpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    warp.connect(warpGain);
    warpGain.connect(bus);
    warp.start(now);
    warp.stop(now + 0.44);

    // Shimmering staggered harmonic chime chord (E5, B5, D#6, F#6)
    const freqs = [659.25, 987.77, 1244.51, 1479.98];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.028;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, start + 0.55);

      const detuneOsc = ctx.createOscillator();
      detuneOsc.type = 'triangle';
      detuneOsc.frequency.setValueAtTime(f * 1.004, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.14 * vol, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.62);

      osc.connect(g);
      detuneOsc.connect(g);
      g.connect(bus);
      osc.start(start);
      detuneOsc.start(start);
      osc.stop(start + 0.65);
      detuneOsc.stop(start + 0.65);
    });
  }

  /** Iconic high-resonance metallic sword clang. */
  private synthParrySuccess(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.82 + (scale - 1) * 0.16, 0.55, 1.0);

    // Heroic low chest impact
    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(220, now);
    thump.frequency.exponentialRampToValueAtTime(55, now + 0.11);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.4 * vol, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    thump.connect(thumpGain);
    thumpGain.connect(bus);
    thump.start(now);
    thump.stop(now + 0.14);

    // Inharmonic metallic blade partial stack
    const partials: ReadonlyArray<{ freq: number; amp: number; decay: number; type: OscillatorType }> = [
      { freq: 1046.5, amp: 0.22, decay: 0.55, type: 'triangle' },
      { freq: 1582, amp: 0.2, decay: 0.62, type: 'sine' },
      { freq: 2348, amp: 0.18, decay: 0.48, type: 'square' },
      { freq: 3186, amp: 0.15, decay: 0.42, type: 'sine' },
      { freq: 4215, amp: 0.12, decay: 0.32, type: 'sine' },
    ];

    const ringFilter = ctx.createBiquadFilter();
    ringFilter.type = 'highpass';
    ringFilter.frequency.setValueAtTime(850, now);
    ringFilter.connect(bus);

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.996, now + p.decay);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp * vol, now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(g);
      g.connect(ringFilter);
      osc.start(now);
      osc.stop(now + p.decay + 0.03);
    }

    // Crisp spark strike transient
    if (this.noiseBuffer) {
      const spark = ctx.createBufferSource();
      spark.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(4800, now);
      bp.Q.setValueAtTime(2.8, now);

      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.45 * vol, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

      spark.connect(bp);
      bp.connect(sg);
      sg.connect(bus);
      spark.start(now, Math.random() * 0.5, 0.05);
    }
  }

  /** Rising synth chirp escalating combo energy. */
  private synthComboChain(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    if (now - this.lastComboTime < 2.2) {
      this.comboStep = Math.min(8, this.comboStep + 1);
    } else {
      this.comboStep = 0;
    }
    this.lastComboTime = now;

    // Bright major pentatonic climb
    const ratios = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5, 3];
    const ratio = ratios[this.comboStep] ?? 1;
    const base = 360 * ratio * clamp(0.85 + (scale - 1) * 0.25, 0.8, 1.35);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.12);

    const spark = ctx.createOscillator();
    spark.type = 'triangle';
    spark.frequency.setValueAtTime(base * 1.44, now);
    spark.frequency.exponentialRampToValueAtTime(base * 2.96, now + 0.12);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(3.2, now);
    bp.frequency.setValueAtTime(base * 1.1, now);
    bp.frequency.exponentialRampToValueAtTime(Math.min(9000, base * 3.8), now + 0.12);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    osc.connect(bp);
    spark.connect(bp);
    bp.connect(g);
    g.connect(bus);

    osc.start(now);
    spark.start(now);
    osc.stop(now + 0.2);
    spark.stop(now + 0.2);
  }

  /** Crisp crystalline chime for QTE steps. */
  private synthQteStep(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const base = 880 * clamp(0.9 + (scale - 1) * 0.35, 0.8, 1.7);

    const overtones = [1, 2.0, 3.01];
    overtones.forEach((mult, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * mult, now);

      const g = ctx.createGain();
      const peak = idx === 0 ? 0.24 : idx === 1 ? 0.11 : 0.06;
      const decay = idx === 0 ? 0.28 : 0.18;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    });
  }

  /** Low descending buzz for failed QTE. */
  private synthQteFail(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.75 * scale, 0.45, 0.95);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(192, now);
    oscA.frequency.exponentialRampToValueAtTime(76, now + 0.28);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(181, now);
    oscB.frequency.exponentialRampToValueAtTime(71, now + 0.28);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(680, now);
    lp.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    lp.Q.setValueAtTime(2.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28 * vol, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);

    oscA.connect(lp);
    oscB.connect(lp);
    lp.connect(g);
    g.connect(bus);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 0.33);
    oscB.stop(now + 0.33);
  }

  /** Short muffled double-tick error buzz when a skill is on cooldown. */
  private synthCdBlocked(ctx: AudioContext, now: number): void {
    const bus = this.sfxBus!;
    const ticks = [
      { offset: 0, freq: 158 },
      { offset: 0.058, freq: 122 },
    ];

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.connect(bus);

    for (const tick of ticks) {
      const start = now + tick.offset;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(tick.freq, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.18, start + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.044);

      osc.connect(g);
      g.connect(lp);
      osc.start(start);
      osc.stop(start + 0.05);
    }
  }

  /** Epic power-up chord sweep for segmented evolution progress. */
  private synthEvoSegment(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.8 + (scale - 1) * 0.15, 0.55, 1.0);
    const notes = [220, 329.63, 440, 554.37, 659.25];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.6, now);
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 0.42);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.85);
    filter.connect(bus);

    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.96, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.12);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.1 * vol, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);

      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 0.88);
    });

    // Subtle rising shimmer tail
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(880, now);
    shimmer.frequency.exponentialRampToValueAtTime(1760, now + 0.5);

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.09 * vol, now + 0.16);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);

    shimmer.connect(sg);
    sg.connect(bus);
    shimmer.start(now);
    shimmer.stop(now + 0.74);
  }

  /** Massive booming divine brass/choir chord + crackling shimmer. */
  private synthEvoComplete(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.9 + (scale - 1) * 0.12, 0.7, 1.0);

    // 1. Massive sub shockwave boom
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.95);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.7 * vol, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    sub.connect(subGain);
    subGain.connect(bus);
    sub.start(now);
    sub.stop(now + 1.2);

    // 2. Wide divine brass/choir chord (A2, E3, A3, C#4, E4, A4)
    const chord = [110, 164.81, 220, 277.18, 329.63, 440];
    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.Q.setValueAtTime(1.8, now);
    brassFilter.frequency.setValueAtTime(320, now);
    brassFilter.frequency.exponentialRampToValueAtTime(3600, now + 0.28);
    brassFilter.frequency.exponentialRampToValueAtTime(1250, now + 1.55);
    brassFilter.connect(bus);

    for (const freq of chord) {
      const detunes = [-7, 7];
      for (const detune of detunes) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(detune, now);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.055 * vol, now + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);

        osc.connect(g);
        g.connect(brassFilter);
        osc.start(now);
        osc.stop(now + 1.7);
      }
    }

    // 3. Airy radiant shimmer hiss
    if (this.noiseBuffer) {
      const aura = ctx.createBufferSource();
      aura.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3800, now);

      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.0001, now);
      ag.gain.linearRampToValueAtTime(0.24 * vol, now + 0.06);
      ag.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

      aura.connect(hp);
      hp.connect(ag);
      ag.connect(bus);
      aura.start(now, 0, 1.25);
    }

    // 4. Crackling crystalline harmonic sparkles
    const sparkles = [1318.5, 1760, 2217.46, 2637.02, 3520];
    sparkles.forEach((f, idx) => {
      const t = now + 0.05 + idx * 0.095;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08 * vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);

      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  /** Thunderous orbital cannon / meteor roar for Skill 4. */
  private synthSkill4Cast(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.92 + (scale - 1) * 0.1, 0.72, 1.0);

    // Plunging orbital laser / meteor sub sweep
    const beam = ctx.createOscillator();
    beam.type = 'sawtooth';
    beam.frequency.setValueAtTime(640, now);
    beam.frequency.exponentialRampToValueAtTime(34, now + 0.85);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.shaperCurve;

    const beamLp = ctx.createBiquadFilter();
    beamLp.type = 'lowpass';
    beamLp.frequency.setValueAtTime(2800, now);
    beamLp.frequency.exponentialRampToValueAtTime(240, now + 0.9);

    const beamGain = ctx.createGain();
    beamGain.gain.setValueAtTime(0.0001, now);
    beamGain.gain.linearRampToValueAtTime(0.42 * vol, now + 0.025);
    beamGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    beam.connect(shaper);
    shaper.connect(beamLp);
    beamLp.connect(beamGain);
    beamGain.connect(bus);
    beam.start(now);
    beam.stop(now + 1.0);

    // Thunderous rolling noise roar
    if (this.noiseBuffer) {
      const roar = ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1900, now);
      lp.frequency.exponentialRampToValueAtTime(180, now + 1.15);

      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, now);
      rg.gain.linearRampToValueAtTime(0.58 * vol, now + 0.03);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

      roar.connect(lp);
      lp.connect(rg);
      rg.connect(bus);
      roar.start(now, 0.2, 1.25);
    }

    // High-energy cannon discharge crack
    const crack = ctx.createOscillator();
    crack.type = 'square';
    crack.frequency.setValueAtTime(1800, now);
    crack.frequency.exponentialRampToValueAtTime(140, now + 0.22);

    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.2 * vol, now);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    crack.connect(cg);
    cg.connect(bus);
    crack.start(now);
    crack.stop(now + 0.26);
  }

  /** Harmonic dual-god resonance explosion for 2v2 Bond trigger. */
  private synthBondTrigger(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.88 + (scale - 1) * 0.12, 0.65, 1.0);

    // Dual-god converging power chords (warm low fifth + radiant high fifth)
    const pairA = [196, 293.66, 392];
    const pairB = [587.33, 880, 1174.66];

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.72);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.52 * vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);

    sub.connect(subGain);
    subGain.connect(bus);
    sub.start(now);
    sub.stop(now + 0.8);

    pairA.forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.16);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, now);
      lp.frequency.exponentialRampToValueAtTime(3200, now + 0.24);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

      osc.connect(lp);
      lp.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 1.1);
    });

    pairB.forEach((f, idx) => {
      const t = now + idx * 0.03;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 1.04, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.18);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.1 * vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);

      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 1.15);
    });
  }

  /** Energetic zap/pop for projectile impacts. */
  private synthProjectileHit(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const jitter = 0.92 + Math.random() * 0.16;
    const vol = clamp(0.65 + (scale - 1) * 0.22, 0.45, 0.95);

    const zap = ctx.createOscillator();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1040 * jitter, now);
    zap.frequency.exponentialRampToValueAtTime(165 * jitter, now + 0.095);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650 * jitter, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.1);
    bp.Q.setValueAtTime(2.4, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.32 * vol, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    zap.connect(bp);
    bp.connect(g);
    g.connect(bus);
    zap.start(now);
    zap.stop(now + 0.12);

    // Pop core
    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(280 * jitter, now);
    pop.frequency.exponentialRampToValueAtTime(68, now + 0.07);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.3 * vol, now);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    pop.connect(popGain);
    popGain.connect(bus);
    pop.start(now);
    pop.stop(now + 0.09);
  }

  /** Fast wind-whoosh burst on successful escape/breakout. */
  private synthEscapeSuccess(ctx: AudioContext, now: number, scale: number): void {
    const bus = this.sfxBus!;
    const vol = clamp(0.75 * scale, 0.5, 1.0);

    if (this.noiseBuffer) {
      const wind = ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.2, now);
      bp.frequency.setValueAtTime(380, now);
      bp.frequency.exponentialRampToValueAtTime(2800, now + 0.08);
      bp.frequency.exponentialRampToValueAtTime(620, now + 0.28);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.46 * vol, now + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

      wind.connect(bp);
      bp.connect(g);
      g.connect(bus);
      wind.start(now, Math.random() * 0.6, 0.32);
    }

    // Quick upward zip accent
    const zip = ctx.createOscillator();
    zip.type = 'triangle';
    zip.frequency.setValueAtTime(320, now);
    zip.frequency.exponentialRampToValueAtTime(1120, now + 0.14);

    const zg = ctx.createGain();
    zg.gain.setValueAtTime(0.0001, now);
    zg.gain.linearRampToValueAtTime(0.14 * vol, now + 0.018);
    zg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    zip.connect(zg);
    zg.connect(bus);
    zip.start(now);
    zip.stop(now + 0.2);
  }
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createSoftClipCurve(samples: number, drive: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
