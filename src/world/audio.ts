export class WildernessAudio {
  private ac: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private windGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private nightGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private radioStation = 1; // 0 = OFF, 1 = VICE WAVE, 2 = WEST COAST BEATS
  private radioTimer = 0;
  private radioStep = 0;
  private birdTimer: number | null = null;

  public init(): void {
    if (this.ac) {
      if (this.ac.state === 'suspended') {
        void this.ac.resume();
      }
      return;
    }
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ac = new Ctx();
      const sr = this.ac.sampleRate;
      this.noiseBuf = this.ac.createBuffer(1, sr * 2, sr);
      const data = this.noiseBuf.getChannelData(0);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }

      const makeLoop = (freq: number, type: BiquadFilterType, initialGain: number, q = 0.8) => {
        if (!this.ac || !this.noiseBuf) return null;
        const src = this.ac.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        const filter = this.ac.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = this.ac.createGain();
        gain.gain.value = initialGain;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ac.destination);
        src.start();
        return gain;
      };

      this.windGain = makeLoop(320, 'lowpass', 0.035);
      this.riverGain = makeLoop(860, 'bandpass', 0, 0.7);
      this.nightGain = makeLoop(4200, 'bandpass', 0, 6.0);

      // Engine synth loop
      this.engineOsc = this.ac.createOscillator();
      this.engineSubOsc = this.ac.createOscillator();
      this.engineFilter = this.ac.createBiquadFilter();
      this.engineGain = this.ac.createGain();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 24;
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 200;
      this.engineFilter.Q.value = 2.0;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ac.destination);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // Police siren loop
      this.sirenOsc = this.ac.createOscillator();
      this.sirenGain = this.ac.createGain();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 720;
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.ac.destination);
      this.sirenOsc.start();

      if (this.ac.state === 'suspended') {
        void this.ac.resume();
      }
    } catch {
      this.ac = null;
    }
  }

  public startAmbienceLoop(getState: () => { started: boolean; dl: number }): void {
    if (this.birdTimer !== null) window.clearInterval(this.birdTimer);
    this.birdTimer = window.setInterval(() => {
      const { started, dl } = getState();
      if (!this.ac || !started) return;
      if (dl > 0.45 && Math.random() < 0.45) {
        // Distant coastal gulls
        const f = 1450 + Math.random() * 450;
        this.tone(f, f * 0.85, 0.16, 0.015, 'sine');
      } else if (dl <= 0.3 && Math.random() < 0.35) {
        this.tone(4300, 4350, 0.05, 0.008, 'triangle');
      }
    }, 2800);
  }

  public updateAmbience(riverVol: number, dl: number, time: number): void {
    if (!this.ac) return;
    if (this.windGain) {
      this.windGain.gain.value = 0.028 + Math.sin(time * 0.35) * 0.012;
    }
    if (this.riverGain) {
      this.riverGain.gain.value = riverVol;
    }
    if (this.nightGain) {
      this.nightGain.gain.value = dl < 0.35 ? (0.35 - dl) * 0.02 : 0;
    }
  }

  public updateEngine(driving: boolean, speedAbs: number, accelerating: boolean, isSport = false): void {
    if (!this.ac || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.engineGain) {
      return;
    }
    const t = this.ac.currentTime;
    if (!driving) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const maxRef = isSport ? 40 : 30;
    const rpmNorm = Math.min(1, speedAbs / maxRef);
    const gearSaw = (rpmNorm * 3.4) % 1;
    const baseFreq = isSport ? 54 : 42;
    const freq = baseFreq + rpmNorm * 72 + gearSaw * 22 + (accelerating ? 14 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(180 + rpmNorm * 460 + (accelerating ? 120 : 0), t, 0.07);
    this.engineGain.gain.setTargetAtTime(0.05 + rpmNorm * 0.045, t, 0.07);
  }

  public updateSiren(active: boolean, dist: number, time: number): void {
    if (!this.ac || !this.sirenOsc || !this.sirenGain) return;
    const t = this.ac.currentTime;
    if (!active || dist > 95) {
      this.sirenGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const prox = Math.max(0, 1 - dist / 95);
    const sweep = Math.sin(time * 4.4) * 0.5 + 0.5;
    const f = 660 + sweep * 520;
    this.sirenOsc.frequency.setTargetAtTime(f, t, 0.03);
    this.sirenGain.gain.setTargetAtTime(prox * prox * 0.065, t, 0.06);
  }

  public getRadioName(): string {
    return this.radioStation === 1
      ? 'VICE WAVE FM'
      : this.radioStation === 2
        ? 'LOS SANTOS BEATS'
        : 'RADIO OFF';
  }

  public cycleRadio(): string {
    this.radioStation = (this.radioStation + 1) % 3;
    this.tone(520, 680, 0.05, 0.1, 'triangle');
    return this.getRadioName();
  }

  public updateRadio(driving: boolean, dt: number): void {
    if (!this.ac || !driving || this.radioStation === 0) return;
    this.radioTimer -= dt;
    if (this.radioTimer > 0) return;

    if (this.radioStation === 1) {
      // Vice Wave Synthwave 120 BPM 8th notes
      this.radioTimer = 0.25;
      const bass = [110, 110, 130.8, 146.8, 98, 98, 123.5, 146.8];
      const arp = [440, 523.25, 659.25, 523.25, 392, 493.88, 587.33, 493.88];
      const idx = this.radioStep % bass.length;
      this.tone(bass[idx], bass[idx] * 0.98, 0.18, 0.036, 'sawtooth');
      if (this.radioStep % 2 === 0) {
        this.tone(arp[idx], arp[idx], 0.14, 0.018, 'triangle');
      }
      if (this.radioStep % 4 === 2) {
        this.burst(3800, 0.06, 0.025, 'highpass');
      }
    } else {
      // West Coast Hip-Hop 95 BPM beat
      this.radioTimer = 0.315;
      const step = this.radioStep % 8;
      if (step === 0 || step === 3 || step === 5) {
        this.tone(115, 42, 0.14, 0.06, 'sine');
      }
      if (step === 2 || step === 6) {
        this.burst(1800, 0.08, 0.04, 'bandpass');
      }
      const gFunk = [146.8, 0, 174.6, 196, 146.8, 0, 220, 196][step];
      if (gFunk > 0) {
        this.tone(gFunk * 2, gFunk * 2.02, 0.2, 0.02, 'sine');
      }
    }
    this.radioStep++;
  }

  public playGunshot(kind: 'pistol' | 'assault' | 'sniper' | 'cop'): void {
    if (!this.ac) return;
    if (kind === 'pistol' || kind === 'cop') {
      this.burst(2400, 0.06, 0.28, 'highpass');
      this.burst(620, 0.16, 0.32, 'lowpass');
      this.tone(190, 52, 0.1, 0.28, 'triangle');
    } else if (kind === 'assault') {
      this.burst(2900, 0.05, 0.26, 'highpass');
      this.burst(720, 0.14, 0.3, 'lowpass');
      this.tone(210, 58, 0.08, 0.26, 'sawtooth');
    } else {
      this.burst(3100, 0.09, 0.42, 'highpass');
      this.burst(520, 0.34, 0.48, 'lowpass');
      this.tone(165, 40, 0.2, 0.42, 'triangle');
      setTimeout(() => this.burst(360, 0.3, 0.12, 'lowpass'), 160);
    }
  }

  public playDryFire(): void {
    this.tone(950, 480, 0.045, 0.14, 'square');
  }

  public playCarDoor(): void {
    this.burst(340, 0.09, 0.25, 'lowpass');
    this.tone(120, 58, 0.09, 0.22, 'triangle');
  }

  public playCashPickup(): void {
    this.tone(880, 1320, 0.08, 0.16, 'sine');
    setTimeout(() => this.tone(1320, 1760, 0.11, 0.14, 'sine'), 65);
  }

  public playPayNSpray(): void {
    this.burst(2200, 0.45, 0.18, 'bandpass');
    setTimeout(() => this.tone(523.25, 783.99, 0.22, 0.16, 'triangle'), 220);
  }

  public burst(freq: number, dur: number, vol: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ac || !this.noiseBuf) return;
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    const filter = this.ac.createBiquadFilter();
    const gain = this.ac.createGain();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.65 + Math.random() * 0.5;
    filter.type = type;
    filter.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ac.destination);
    src.start(t, Math.random(), dur + 0.02);
  }

  public tone(
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    type: OscillatorType = 'sine',
  ): void {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    const osc = this.ac.createOscillator();
    const gain = this.ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(this.ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  public dispose(): void {
    if (this.birdTimer !== null) {
      window.clearInterval(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.ac) {
      void this.ac.close();
      this.ac = null;
    }
  }
}
