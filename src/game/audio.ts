export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public volume = 0.8; // 0.0 ~ 1.0

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    const finalVol = Math.max(0.001, volume * this.volume);
    gain.gain.setValueAtTime(finalVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public shot(): void {
    this.tone(860, 420, 0.045, 'triangle', 0.035);
  }

  public waveCannon(power: number): void {
    const base = 220 + power * 260;
    this.tone(base, 65, 0.35 + power * 0.2, 'sawtooth', 0.12);
    this.tone(base * 2, 180, 0.25, 'square', 0.06);
  }

  public forceToggle(launching: boolean): void {
    if (launching) {
      this.tone(320, 920, 0.14, 'square', 0.07);
    } else {
      this.tone(740, 340, 0.14, 'triangle', 0.07);
    }
  }

  public forceBlock(): void {
    this.tone(1100, 620, 0.04, 'square', 0.03);
  }

  public graze(): void {
    this.tone(1550, 1950, 0.03, 'sine', 0.035);
  }

  public enemyHit(): void {
    this.tone(320, 210, 0.03, 'triangle', 0.025);
  }

  public enemyDestroy(large = false): void {
    if (large) {
      this.tone(160, 36, 0.38, 'sawtooth', 0.14);
      this.tone(280, 70, 0.28, 'square', 0.08);
    } else {
      this.tone(240, 75, 0.13, 'sawtooth', 0.075);
    }
  }

  public bossPhaseBreak(): void {
    this.tone(180, 40, 0.55, 'sawtooth', 0.16);
    this.tone(520, 110, 0.45, 'square', 0.09);
  }

  public playerHit(): void {
    // Punchy unmistakable impact: sharp crack + heavy sub-thump + warning drop
    this.tone(540, 120, 0.14, 'square', 0.14);
    this.tone(165, 34, 0.42, 'sawtooth', 0.22);
    setTimeout(() => this.tone(310, 150, 0.22, 'triangle', 0.12), 75);
  }

  public playerDeath(): void {
    // Fatal impact followed by luminous crystalline dissolution into light dust
    this.tone(150, 28, 0.72, 'sawtooth', 0.24);
    this.tone(380, 72, 0.42, 'square', 0.14);
    // Shimmering ethereal chimes as character turns to glowing dust
    const shimmer = [784, 1046.5, 1318.5, 1568, 2093];
    shimmer.forEach((freq, idx) => {
      setTimeout(() => {
        this.tone(freq, freq * 1.03, 0.65, 'sine', 0.085);
      }, 280 + idx * 145);
    });
  }

  public bomb(): void {
    this.tone(240, 45, 0.65, 'sawtooth', 0.16);
    this.tone(640, 120, 0.5, 'triangle', 0.1);
  }

  public warning(): void {
    this.tone(440, 880, 0.22, 'sawtooth', 0.08);
  }

  public upgradeSelect(): void {
    this.tone(523.25, 659.25, 0.12, 'triangle', 0.1);
    setTimeout(() => this.tone(659.25, 1046.5, 0.18, 'triangle', 0.1), 85);
  }

  public modeToggle(focused: boolean): void {
    if (focused) {
      this.tone(520, 880, 0.06, 'triangle', 0.065);
    } else {
      this.tone(820, 480, 0.06, 'triangle', 0.065);
    }
  }

  public pickup(): void {
    this.tone(660, 990, 0.09, 'sine', 0.09);
    setTimeout(() => this.tone(990, 1320, 0.12, 'sine', 0.08), 70);
  }

  public victoryFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.tone(n, n * 1.01, 0.28, 'triangle', 0.11), idx * 130);
    });
  }

  public bossDeathPop(): void {
    const pitch = 190 + Math.random() * 110;
    this.tone(pitch, 52, 0.14, 'sawtooth', 0.11);
    this.tone(pitch * 1.6, 80, 0.09, 'square', 0.06);
  }

  public bossFinalExplosion(): void {
    this.tone(140, 26, 0.85, 'sawtooth', 0.22);
    this.tone(240, 42, 0.72, 'square', 0.14);
    this.tone(95, 22, 0.95, 'triangle', 0.18);
  }

  public bossTransformHowl(): void {
    // Rising werewolf transformation howl!
    this.tone(150, 420, 0.55, 'sawtooth', 0.14);
    setTimeout(() => this.tone(420, 210, 0.65, 'sawtooth', 0.13), 480);
    setTimeout(() => this.tone(180, 90, 0.45, 'triangle', 0.12), 750);
  }

  public slotTick(step: number): void {
    // Crisp 777 reel spin "띠리리리링~" rising arpeggio ticks
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const freq = scale[step % scale.length];
    this.tone(freq, freq * 1.04, 0.045, 'triangle', 0.065);
  }

  public slotStop(colIndex: number): void {
    // Classic "띡, 띡, 짠!!" reel lock cadence!
    if (colIndex === 0) {
      // 1st reel: crisp mechanical "띡!"
      this.tone(520, 420, 0.065, 'square', 0.09);
      this.tone(1040, 880, 0.045, 'triangle', 0.06);
    } else if (colIndex === 1) {
      // 2nd reel: higher tense "띡!"
      this.tone(660, 560, 0.07, 'square', 0.1);
      this.tone(1320, 1100, 0.05, 'triangle', 0.07);
    } else {
      // 3rd reel: bright brassy "짠!!" lock-in chord
      this.tone(783.99, 783.99, 0.24, 'triangle', 0.13);
      this.tone(1046.5, 1052, 0.28, 'triangle', 0.12);
      this.tone(1567.98, 1580, 0.22, 'sine', 0.08);
    }
  }

  public slotBingo(lineCount: number, isSeven = false): void {
    // Celebratory 777 Bingo fanfare!
    const notes = isSeven
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568]
      : lineCount >= 2
        ? [587.33, 739.99, 880, 1174.66, 1479.98]
        : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.02, 0.22, 'triangle', 0.11);
        this.tone(n * 1.5, n * 1.52, 0.16, 'sine', 0.05);
      }, idx * 75);
    });
  }

  public slotExpire(): void {
    this.tone(620, 340, 0.2, 'sine', 0.06);
  }
}
