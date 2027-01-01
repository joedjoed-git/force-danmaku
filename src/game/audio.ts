export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public volume = 0.8; // 0.0 ~ 1.0
  private lastEnemyHitMs = 0;
  private lastUiHoverMs = 0;
  private lastGrazeMs = 0;
  private lastShotMs = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.001) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  private noiseBurst(duration: number, volume: number, highpassHz = 900): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpassHz;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(Math.max(0.001, volume * this.volume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration);
  }

  // ==================== UI & MENU SOUNDS ====================

  public uiHover(): void {
    const now = performance.now();
    if (now - this.lastUiHoverMs < 42) return;
    this.lastUiHoverMs = now;
    this.tone(680, 820, 0.032, 'triangle', 0.045);
  }

  public uiClick(): void {
    this.tone(540, 880, 0.055, 'triangle', 0.08);
    this.tone(1080, 1280, 0.035, 'sine', 0.04);
  }

  public uiBack(): void {
    this.tone(520, 310, 0.08, 'triangle', 0.075);
  }

  public uiError(): void {
    this.tone(210, 145, 0.11, 'sawtooth', 0.07);
    setTimeout(() => this.tone(160, 115, 0.1, 'sawtooth', 0.06), 70);
  }

  public uiFold(open: boolean): void {
    this.noiseBurst(0.05, 0.04, 1800);
    if (open) {
      this.tone(420, 680, 0.07, 'triangle', 0.065);
    } else {
      this.tone(640, 380, 0.07, 'triangle', 0.065);
    }
  }

  public shopPurchase(): void {
    // Crisp coin clink + warm brass upgrade chime
    this.tone(987.77, 1318.5, 0.075, 'sine', 0.095);
    setTimeout(() => this.tone(1318.5, 1975.5, 0.14, 'triangle', 0.1), 65);
  }

  public witchUnlock(): void {
    // Magical shimmering harp chord when unlocking a new Witch!
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.015, 0.24, 'triangle', 0.095);
        this.tone(n * 2, n * 2.01, 0.15, 'sine', 0.04);
      }, idx * 65);
    });
  }

  public metaReset(): void {
    // Dramatic clockwork rewind sweep
    this.tone(880, 220, 0.26, 'sawtooth', 0.09);
    setTimeout(() => this.tone(520, 180, 0.22, 'triangle', 0.09), 120);
  }

  public pauseToggle(paused: boolean): void {
    if (paused) {
      this.tone(660, 440, 0.08, 'triangle', 0.085);
      setTimeout(() => this.tone(440, 330, 0.1, 'sine', 0.07), 65);
    } else {
      this.tone(392, 587.33, 0.08, 'triangle', 0.085);
      setTimeout(() => this.tone(587.33, 783.99, 0.1, 'sine', 0.075), 60);
    }
  }

  public gameStart(): void {
    // Energetic sortie launch fanfare
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.02, 0.16, 'triangle', 0.095);
      }, idx * 60);
    });
  }

  public phaseStart(): void {
    // Warm Belle Époque brass bell chime on new Phase transition
    this.tone(523.25, 528, 0.18, 'triangle', 0.095);
    setTimeout(() => this.tone(659.25, 666, 0.2, 'triangle', 0.095), 95);
    setTimeout(() => this.tone(1046.5, 1054, 0.34, 'sine', 0.105), 195);
  }

  public levelUpFanfare(): void {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.01, 0.22, 'triangle', 0.1);
        this.tone(n * 1.5, n * 1.51, 0.16, 'sine', 0.045);
      }, idx * 80);
    });
  }

  public gameOverJingle(): void {
    // Melancholic vintage arcade defeat cadence
    const notes = [440, 392, 349.23, 293.66];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 0.96, 0.32, 'triangle', 0.105);
        this.tone(n * 0.5, n * 0.48, 0.35, 'sine', 0.07);
      }, idx * 175);
    });
  }

  // ==================== COMBAT & GAMEPLAY SOUNDS ====================

  public shot(): void {
    const now = performance.now();
    if (now - this.lastShotMs < 55) return;
    this.lastShotMs = now;
    const jitter = 0.96 + Math.random() * 0.08;
    this.tone(860 * jitter, 420 * jitter, 0.042, 'triangle', 0.032);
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
    this.tone(1100, 620, 0.04, 'square', 0.035);
  }

  public aegisActivate(): void {
    this.tone(340, 880, 0.24, 'sine', 0.11);
    setTimeout(() => this.tone(680, 1360, 0.22, 'triangle', 0.08), 80);
  }

  public droneDeploy(): void {
    // Swift swoop-in whoosh ("휘릭!")
    this.noiseBurst(0.16, 0.07, 1200);
    this.tone(280, 980, 0.18, 'triangle', 0.09);
    setTimeout(() => this.tone(620, 1240, 0.14, 'sine', 0.07), 70);
  }

  public droneRetreat(): void {
    // Swift swoop-out retreat whoosh
    this.noiseBurst(0.14, 0.055, 1000);
    this.tone(860, 260, 0.2, 'triangle', 0.08);
  }

  public graze(): void {
    const now = performance.now();
    if (now - this.lastGrazeMs < 38) return;
    this.lastGrazeMs = now;
    this.tone(1550, 1950, 0.03, 'sine', 0.038);
  }

  public enemyHit(): void {
    const now = performance.now();
    if (now - this.lastEnemyHitMs < 46) return;
    this.lastEnemyHitMs = now;
    const pitch = 290 + Math.random() * 70;
    this.tone(pitch, pitch * 0.68, 0.028, 'triangle', 0.026);
  }

  public enemyDestroy(large = false): void {
    if (large) {
      this.noiseBurst(0.24, 0.1, 450);
      this.tone(160, 36, 0.38, 'sawtooth', 0.14);
      this.tone(280, 70, 0.28, 'square', 0.08);
    } else {
      this.noiseBurst(0.08, 0.045, 700);
      this.tone(240, 75, 0.13, 'sawtooth', 0.075);
    }
  }

  public bossPhaseBreak(): void {
    this.noiseBurst(0.35, 0.13, 350);
    this.tone(180, 40, 0.55, 'sawtooth', 0.16);
    this.tone(520, 110, 0.45, 'square', 0.09);
  }

  public bossAppear(): void {
    // Deep ominous bass arrival rumble
    this.tone(120, 48, 0.65, 'sawtooth', 0.16);
    this.tone(180, 72, 0.55, 'triangle', 0.11);
    setTimeout(() => this.tone(95, 42, 0.55, 'sawtooth', 0.14), 240);
  }

  public playerHit(): void {
    // Punchy unmistakable impact: sharp crack + heavy sub-thump + warning drop
    this.noiseBurst(0.18, 0.13, 500);
    this.tone(540, 120, 0.14, 'square', 0.14);
    this.tone(165, 34, 0.42, 'sawtooth', 0.22);
    setTimeout(() => this.tone(310, 150, 0.22, 'triangle', 0.12), 75);
  }

  public reviveFanfare(): void {
    // Dramatic phoenix resurrection burst + ascending angelic chord!
    this.noiseBurst(0.28, 0.14, 700);
    const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.02, 0.34, 'triangle', 0.12);
        this.tone(n * 1.5, n * 1.52, 0.24, 'sine', 0.055);
      }, idx * 65);
    });
  }

  public playerDeath(): void {
    // Fatal impact followed by luminous crystalline dissolution into light dust
    this.noiseBurst(0.32, 0.16, 400);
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
    this.noiseBurst(0.45, 0.16, 320);
    this.tone(240, 45, 0.65, 'sawtooth', 0.16);
    this.tone(640, 120, 0.5, 'triangle', 0.1);
  }

  public warning(): void {
    // 3-pulse classic arcade BOSS WARNING siren!
    [0, 380, 760].forEach((delay) => {
      setTimeout(() => {
        this.tone(440, 880, 0.2, 'sawtooth', 0.095);
        this.tone(220, 440, 0.2, 'square', 0.05);
      }, delay);
    });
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

  public pickupShot(): void {
    // Rising 3-note power-up arpeggio for +SHOT!
    this.tone(587.33, 739.99, 0.08, 'triangle', 0.1);
    setTimeout(() => this.tone(880, 1174.66, 0.11, 'triangle', 0.105), 60);
    setTimeout(() => this.tone(1174.66, 1567.98, 0.14, 'sine', 0.09), 120);
  }

  public pickupGem(): void {
    // Sparkling high crystal/coin chime for GEM!
    this.tone(1046.5, 1318.5, 0.065, 'sine', 0.09);
    setTimeout(() => this.tone(1567.98, 2093, 0.11, 'sine', 0.085), 55);
  }

  public victoryFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        this.tone(n, n * 1.01, 0.3, 'triangle', 0.115);
        this.tone(n * 1.5, n * 1.51, 0.22, 'sine', 0.05);
      }, idx * 125);
    });
  }

  public bossDeathPop(): void {
    const pitch = 190 + Math.random() * 110;
    this.noiseBurst(0.09, 0.08, 600);
    this.tone(pitch, 52, 0.14, 'sawtooth', 0.11);
    this.tone(pitch * 1.6, 80, 0.09, 'square', 0.06);
  }

  public bossFinalExplosion(): void {
    this.noiseBurst(0.7, 0.2, 260);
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

  public slotStart(): void {
    // Mechanical brass lever pull + rising spin ignition!
    this.noiseBurst(0.07, 0.065, 1600);
    this.tone(330, 660, 0.1, 'square', 0.085);
    setTimeout(() => this.tone(520, 1040, 0.14, 'triangle', 0.095), 75);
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
      this.tone(520, 420, 0.065, 'square', 0.09);
      this.tone(1040, 880, 0.045, 'triangle', 0.06);
    } else if (colIndex === 1) {
      this.tone(660, 560, 0.07, 'square', 0.1);
      this.tone(1320, 1100, 0.05, 'triangle', 0.07);
    } else {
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
    this.tone(620, 340, 0.2, 'sine', 0.065);
  }
}
