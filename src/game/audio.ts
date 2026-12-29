/**
 * Procedural Web Audio synthesizer for Biscayne Drive.
 * Generates engine harmonics, turbo nitro whine, tire screech, rain ambience,
 * thunder rumbles, collision thuds, near-miss chimes, and store UI feedback.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private nitroOsc: OscillatorNode | null = null;
  private nitroGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Shared white/pinkish noise buffer (2 seconds)
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }

      // Engine harmonic synth
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;
      this.engineFilter.Q.value = 2.6;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 60;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 120;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Nitro turbo whine
      this.nitroOsc = this.ctx.createOscillator();
      this.nitroOsc.type = 'sine';
      this.nitroOsc.frequency.value = 540;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      this.nitroOsc.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      this.nitroOsc.start();

      // Tire screech loop
      const tireNoise = this.ctx.createBufferSource();
      tireNoise.buffer = this.noiseBuffer;
      tireNoise.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1400;
      this.tireFilter.Q.value = 6.5;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireNoise.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      tireNoise.start();

      // Rain ambient loop
      const rainNoise = this.ctx.createBufferSource();
      rainNoise.buffer = this.noiseBuffer;
      rainNoise.loop = true;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 2200;
      this.rainFilter.Q.value = 0.7;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainNoise.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainNoise.start();

      this.initialized = true;
    } catch {
      // Ignore audio errors on restricted devices.
    }
  }

  public updateContinuous(
    active: boolean,
    rpmNorm: number,
    throttle: number,
    nitroActive: boolean,
    slipAmount: number,
    rainAmount: number,
    speedNorm: number
  ): void {
    if (!this.initialized || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const baseFreq = 52 + rpmNorm * 145;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(
      260 + rpmNorm * 950 + throttle * 480 + (nitroActive ? 550 : 0),
      now,
      0.05
    );
    const engLevel = active ? 0.065 + throttle * 0.075 + rpmNorm * 0.045 : 0.012;
    this.engineGain.gain.setTargetAtTime(engLevel, now, 0.08);

    if (this.nitroOsc && this.nitroGain) {
      this.nitroOsc.frequency.setTargetAtTime(480 + speedNorm * 420, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(active && nitroActive ? 0.08 : 0, now, 0.06);
    }
    if (this.tireGain && this.tireFilter) {
      const screech = active ? Math.min(1, Math.max(0, slipAmount)) * 0.14 : 0;
      this.tireFilter.frequency.setTargetAtTime(1150 + slipAmount * 500, now, 0.06);
      this.tireGain.gain.setTargetAtTime(screech, now, 0.05);
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainAmount * 0.16, now, 0.25);
    }
  }

  public playImpact(strength: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1, Math.max(0.2, strength));

    // Low thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(0.45 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // Metallic crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(900 + vol * 600, now);
    flt.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(flt);
    flt.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playNearMiss(combo: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 480 + Math.min(8, combo) * 58;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.42, now + 0.14);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playCoin(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(820, now);
    osc.frequency.setValueAtTime(1180, now + 0.055);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPurchase(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      g.gain.setValueAtTime(0.12, now + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.24);
    });
  }

  public playThunder(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(240, now);
    flt.frequency.exponentialRampToValueAtTime(70, now + 1.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.3);
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.nitroOsc?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors.
    }
    this.ctx = null;
    this.initialized = false;
  }
}
