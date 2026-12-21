import { COLORS, FORCE_CONFIG, GAME_HEIGHT, GAME_WIDTH, getUpgradeCardRects, PLAYER_CONFIG } from '../game/constants';
import { Enemy, EnemyBullet, GameState } from '../game/types';

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
  }

  public render(state: GameState): void {
    const ctx = this.ctx;
    ctx.save();

    // Background fill
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Screen shake offset
    if (state.shakeTimer > 0) {
      const mag = state.shakeIntensity * (state.shakeTimer / 0.45);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    this.drawBackground(state);
    this.drawBombWaves(state);
    this.drawWaveBeams(state);
    this.drawPlayerBullets(state);
    this.drawEnemies(state);
    this.drawForcePod(state);
    this.drawOrbitDrones(state);
    if (state.player.alive) {
      this.drawPlayer(state);
    }
    this.drawEnemyBullets(state);
    this.drawParticles(state);
    this.drawFloatingTexts(state);

    ctx.restore();

    // Unshaken UI layer
    this.drawHUD(state);
    this.drawOverlays(state);
    this.drawAimReticle(state);
  }

  private drawBackground(state: GameState): void {
    const ctx = this.ctx;

    // Subtle parallax cyber grid
    const gridSize = 64;
    const offsetX = -(state.scrollX % gridSize);
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < GAME_WIDTH; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GAME_HEIGHT);
    }
    for (let y = 0; y < GAME_HEIGHT; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(GAME_WIDTH, y);
    }
    ctx.stroke();

    // Parallax starfield
    for (const star of state.stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${star.alpha})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
  }

  private drawPlayer(state: GameState): void {
    const ctx = this.ctx;
    const p = state.player;

    // Blink during invulnerability
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 18) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);

    // Thruster flame
    const flameLen = 12 + Math.random() * 10;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(-16, -5);
    ctx.lineTo(-16 - flameLen, 0);
    ctx.lineTo(-16, 5);
    ctx.closePath();
    ctx.fill();

    // Geometric fighter hull (sleek delta silhouette)
    ctx.fillStyle = COLORS.playerHull;
    ctx.strokeStyle = COLORS.playerTrim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-10, -15);
    ctx.lineTo(-16, -8);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-16, 8);
    ctx.lineTo(-10, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit canopy
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.fill();

    // Charge aura + directional aim laser preview when holding Wave Cannon!
    if (p.isCharging && p.chargeTime > 0.04) {
      const ratio = Math.min(1, p.chargeTime / PLAYER_CONFIG.maxChargeTime);
      const r = 10 + ratio * 18;
      const mx = Math.cos(p.waveAimAngle) * 20;
      const my = Math.sin(p.waveAimAngle) * 20;

      // Directional preview laser sight
      ctx.save();
      ctx.rotate(p.waveAimAngle);
      ctx.strokeStyle = ratio >= 0.72 ? 'rgba(224, 242, 254, 0.75)' : 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2 + ratio * 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(700, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.strokeStyle = ratio >= 0.72 ? '#e0f2fe' : '#38bdf8';
      ctx.lineWidth = 2 + ratio * 2;
      ctx.beginPath();
      ctx.arc(mx, my, r * (0.85 + Math.random() * 0.25), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Always draw crisp small hitbox core for danmaku readability
    ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_CONFIG.hitboxRadius + 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_CONFIG.hitboxRadius * 0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawForcePod(state: GameState): void {
    const ctx = this.ctx;
    const f = state.force;
    const p = state.player;

    // Tether line when attached or recalling
    if (f.state === 'attached_front' || f.state === 'attached_rear' || f.state === 'recalling') {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(f.x, f.y);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(f.x, f.y);

    // Energy shield dome (blocks bullets!)
    ctx.fillStyle = f.hitFlash > 0 ? 'rgba(255, 255, 255, 0.45)' : COLORS.forceShield;
    ctx.strokeStyle = f.hitFlash > 0 ? '#ffffff' : COLORS.forceCore;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, FORCE_CONFIG.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating crystalline hexagon inside Force Pod
    ctx.rotate(f.angle);
    ctx.fillStyle = COLORS.forceRing;
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const rx = Math.cos(a) * 12;
      const ry = Math.sin(a) * 12;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner bright core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawOrbitDrones(state: GameState): void {
    const ctx = this.ctx;
    if (state.drones.length === 0) return;

    // Faint orbit ring around player
    ctx.save();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, 54, 0, Math.PI * 2);
    ctx.stroke();

    for (const d of state.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle * 2);

      ctx.fillStyle = COLORS.droneCore;
      ctx.strokeStyle = COLORS.droneTrim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(0, -7);
      ctx.lineTo(-9, 0);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPlayerBullets(state: GameState): void {
    const ctx = this.ctx;
    for (const b of state.playerBullets) {
      const h = Math.max(4.5, b.radius * 1.05);
      const w = Math.max(18, b.radius * 3.8);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = b.color;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w * 0.32, -h * 0.22, w * 0.64, h * 0.44);
      ctx.restore();
    }
  }

  private drawWaveBeams(state: GameState): void {
    const ctx = this.ctx;
    for (const beam of state.waveBeams) {
      const alpha = Math.min(1, beam.life / (beam.maxLife * 0.4));
      const h = beam.halfHeight * (0.7 + 0.3 * alpha);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(beam.x, beam.y);
      ctx.rotate(beam.angle);

      // Outer plasma glow
      ctx.fillStyle = beam.cancelsBullets ? 'rgba(56, 189, 248, 0.45)' : 'rgba(14, 165, 233, 0.35)';
      ctx.fillRect(0, -h * 1.35, beam.length, h * 2.7);

      // Main beam body
      ctx.fillStyle = COLORS.waveBeamOuter;
      ctx.fillRect(0, -h, beam.length, h * 2);

      // White hot core
      ctx.fillStyle = COLORS.waveBeamInner;
      ctx.fillRect(0, -h * 0.45, beam.length, h * 0.9);

      // Muzzle flare
      ctx.beginPath();
      ctx.arc(0, 0, h * 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawAimReticle(state: GameState): void {
    const ctx = this.ctx;
    const p = state.player;
    const isTouch = document.body.classList.contains('touch-mode');

    // On mobile/touch, only draw a clean auto-lock marker when an enemy is targeted
    if (isTouch) {
      if (state.mode !== 'playing' || !p.alive || !p.autoTargetActive) return;
      ctx.save();
      ctx.translate(p.autoTargetX, p.autoTargetY);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.lineWidth = 2;
      const s = 22 + Math.sin(state.stageTime * 10) * 2;
      ctx.beginPath();
      ctx.moveTo(-s, -s + 8);
      ctx.lineTo(-s, -s);
      ctx.lineTo(-s + 8, -s);
      ctx.moveTo(s - 8, -s);
      ctx.lineTo(s, -s);
      ctx.lineTo(s, -s + 8);
      ctx.moveTo(s, s - 8);
      ctx.lineTo(s, s);
      ctx.lineTo(s - 8, s);
      ctx.moveTo(-s + 8, s);
      ctx.lineTo(-s, s);
      ctx.lineTo(-s, s - 8);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const x = p.aimX;
    const y = p.aimY;

    ctx.save();

    // Subtle aim line when actively playing
    if (state.mode === 'playing' && p.alive) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.translate(x, y);

    // Charge progress ring right on the cursor!
    if (p.isCharging && p.chargeTime > 0.04) {
      const ratio = Math.min(1, p.chargeTime / PLAYER_CONFIG.maxChargeTime);
      ctx.strokeStyle = ratio >= 0.72 ? '#e0f2fe' : '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
    }

    // Crisp geometric crosshair
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.moveTo(-15, 0);
    ctx.lineTo(-6, 0);
    ctx.moveTo(6, 0);
    ctx.lineTo(15, 0);
    ctx.moveTo(0, -15);
    ctx.lineTo(0, -6);
    ctx.moveTo(0, 6);
    ctx.lineTo(0, 15);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEnemies(state: GameState): void {
    for (const e of state.enemies) {
      this.drawEnemy(e);
    }
  }

  private drawEnemy(e: Enemy): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(e.x, e.y);

    const flash = e.hitFlash > 0;

    if (e.kind === 'drone') {
      ctx.fillStyle = flash ? '#ffffff' : '#ec4899';
      ctx.strokeStyle = '#fbcfe8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(12, -12);
      ctx.lineTo(6, 0);
      ctx.lineTo(12, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'turret') {
      ctx.rotate(e.age * 1.4);
      ctx.fillStyle = flash ? '#ffffff' : '#f59e0b';
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const r = 20;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'gunship') {
      ctx.fillStyle = flash ? '#ffffff' : '#06b6d4';
      ctx.strokeStyle = '#cffafe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(-6, -24);
      ctx.lineTo(24, -14);
      ctx.lineTo(16, 0);
      ctx.lineTo(24, 14);
      ctx.lineTo(-6, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'cruiser') {
      ctx.fillStyle = flash ? '#ffffff' : '#8b5cf6';
      ctx.strokeStyle = '#ede9fe';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + e.age * 0.5;
        const r = i % 2 === 0 ? 38 : 26;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.kind === 'boss') {
      // Multi-layered geometric Boss: AEGIS-01
      const outerColor = e.phase === 0 ? '#e11d48' : '#a855f7';
      ctx.save();
      ctx.rotate(e.age * (e.phase === 0 ? 0.6 : -1.1));
      ctx.strokeStyle = flash ? '#ffffff' : outerColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const r = 64;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Main armored chassis
      ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
      ctx.strokeStyle = flash ? '#ffffff' : outerColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-54, 0);
      ctx.lineTo(-16, -48);
      ctx.lineTo(44, -34);
      ctx.lineTo(30, 0);
      ctx.lineTo(44, 34);
      ctx.lineTo(-16, 48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing reactor core
      ctx.fillStyle = flash ? '#ffffff' : outerColor;
      ctx.beginPath();
      ctx.arc(-8, 0, 16 + Math.sin(e.age * 8) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-8, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Small HP bar for mid-size enemies
    if (e.kind === 'gunship' || e.kind === 'cruiser') {
      const w = e.radius * 1.8;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 12, w, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 12, w * ratio, 4);
    }
  }

  private drawEnemyBullets(state: GameState): void {
    for (const b of state.enemyBullets) {
      this.drawEnemyBullet(b);
    }
  }

  private drawEnemyBullet(b: EnemyBullet): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);

    if (b.shape === 'needle') {
      const angle = Math.atan2(b.vy, b.vx);
      ctx.rotate(angle);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(b.radius * 1.9, 0);
      ctx.lineTo(-b.radius * 1.2, -b.radius * 0.85);
      ctx.lineTo(-b.radius * 1.2, b.radius * 0.85);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(b.radius * 1.1, 0);
      ctx.lineTo(-b.radius * 0.6, -b.radius * 0.4);
      ctx.lineTo(-b.radius * 0.6, b.radius * 0.4);
      ctx.closePath();
      ctx.fill();
    } else if (b.shape === 'diamond') {
      ctx.rotate(b.age * 5);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(0, -b.radius * 1.35);
      ctx.lineTo(b.radius * 1.1, 0);
      ctx.lineTo(0, b.radius * 1.35);
      ctx.lineTo(-b.radius * 1.1, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // High-visibility CAVE orb: vivid rim + crisp white core
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 1.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBombWaves(state: GameState): void {
    const ctx = this.ctx;
    for (const w of state.bombWaves) {
      const alpha = w.life / w.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.lineWidth = 10 * alpha + 2;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(state: GameState): void {
    const ctx = this.ctx;
    for (const pt of state.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.shape === 'ring') {
        const r = pt.size + (1 - alpha) * 46;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2.5 * alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * alpha + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(state: GameState): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '700 14px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private drawHUD(state: GameState): void {
    const ctx = this.ctx;
    const p = state.player;

    ctx.save();

    // Top-left: Stage, Score, Chain, Graze, Upgrades
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`STAGE ${state.stageNumber}`, 22, 24);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('SCORE', 102, 24);
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(state.score.toString().padStart(8, '0'), 22, 48);

    ctx.font = '600 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`GRAZE ${state.graze}`, 22, 70);
    if (state.chain > 1) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`CHAIN x${state.chain}`, 124, 70);
    }

    const u = p.upgrades;
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`SHOT Lv.${u.multishot}  |  PWR Lv.${u.power}  |  DRONE ${u.drones}`, 22, 92);

    // Top-right: Lives, Bombs, Force status
    ctx.textAlign = 'right';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`HI ${state.highScore.toString().padStart(8, '0')}`, GAME_WIDTH - 22, 26);

    ctx.fillStyle = '#f43f5e';
    ctx.fillText(`LIFE  ${'◆ '.repeat(Math.max(0, p.lives)).trim() || '—'}`, GAME_WIDTH - 22, 48);

    // Bomb Charge Gauge Bar (top-right)
    const bombReady = p.bombGauge >= 100;
    const bombBarW = 150;
    const bombBarH = 9;
    const bombBarX = GAME_WIDTH - 22 - bombBarW;
    const bombBarY = 60;
    ctx.fillStyle = bombReady ? '#fda4af' : '#94a3b8';
    ctx.fillText(
      bombReady ? 'BOMB READY! (100%)' : `BOMB ${Math.floor(p.bombGauge)}%`,
      GAME_WIDTH - 22 - bombBarW - 10,
      68,
    );
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(bombBarX, bombBarY, bombBarW, bombBarH);
    ctx.fillStyle = bombReady ? '#f43f5e' : '#fb7185';
    ctx.fillRect(bombBarX + 1, bombBarY + 1, (bombBarW - 2) * (p.bombGauge / 100), bombBarH - 2);
    ctx.strokeStyle = bombReady ? '#fda4af' : 'rgba(244, 63, 94, 0.45)';
    ctx.strokeRect(bombBarX, bombBarY, bombBarW, bombBarH);

    const forceLabel =
      state.force.state === 'attached_front'
        ? 'FRONT LOCK'
        : state.force.state === 'attached_rear'
          ? 'REAR LOCK'
          : state.force.state === 'floating'
            ? 'DEPLOYED'
            : state.force.state.toUpperCase();
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`FORCE: ${forceLabel} (BLOCK ${state.force.blockedCount})`, GAME_WIDTH - 22, 90);

    // Bottom-left: Wave Cannon Charge / Cooldown Gauge
    ctx.textAlign = 'left';
    const gaugeX = 22;
    const gaugeY = GAME_HEIGHT - 30;
    const gaugeW = 240;
    const gaugeH = 12;

    ctx.font = '700 11px ui-monospace, SFMono-Regular, Consolas, monospace';
    if (p.chargeCooldown > 0) {
      const cdRatio = 1 - p.chargeCooldown / PLAYER_CONFIG.waveCooldown;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`WAVE CANNON — COOLDOWN ${p.chargeCooldown.toFixed(1)}s`, gaugeX, gaugeY - 6);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(gaugeX, gaugeY, gaugeW, gaugeH);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.fillRect(gaugeX + 1, gaugeY + 1, (gaugeW - 2) * Math.max(0, cdRatio), gaugeH - 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.strokeRect(gaugeX, gaugeY, gaugeW, gaugeH);
    } else {
      const chargeRatio = Math.min(1, p.chargeTime / PLAYER_CONFIG.maxChargeTime);
      ctx.fillStyle = chargeRatio >= 0.72 ? '#e0f2fe' : '#38bdf8';
      ctx.fillText(
        chargeRatio >= 0.72
          ? 'WAVE CANNON — MAX (BULLET CANCEL)'
          : p.isCharging
            ? 'WAVE CANNON — CHARGING...'
            : 'WAVE CANNON — READY',
        gaugeX,
        gaugeY - 6,
      );
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(gaugeX, gaugeY, gaugeW, gaugeH);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.strokeRect(gaugeX, gaugeY, gaugeW, gaugeH);
      ctx.fillStyle = chargeRatio >= 0.72 ? '#e0f2fe' : '#38bdf8';
      ctx.fillRect(gaugeX + 1, gaugeY + 1, (gaugeW - 2) * chargeRatio, gaugeH - 2);
    }

    // Boss HP Bar at top center
    const boss = state.enemies.find((e) => e.kind === 'boss');
    if (boss) {
      const barW = 540;
      const barX = (GAME_WIDTH - barW) / 2;
      const barY = 24;
      const ratio = Math.max(0, boss.hp / boss.maxHp);

      ctx.textAlign = 'center';
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#fda4af';
      ctx.fillText(`AEGIS-01  //  PHASE ${boss.phase + 1}/${boss.maxPhases}`, GAME_WIDTH / 2, barY - 6);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(barX, barY, barW, 12);
      ctx.fillStyle = boss.phase === 0 ? '#f43f5e' : '#c084fc';
      ctx.fillRect(barX + 1, barY + 1, (barW - 2) * ratio, 10);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.5)';
      ctx.strokeRect(barX, barY, barW, 12);
    }

    // Boss Warning Banner
    if (state.warningTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(state.warningTimer * 16);
      ctx.fillStyle = `rgba(225, 29, 72, ${0.18 + pulse * 0.22})`;
      ctx.fillRect(0, GAME_HEIGHT / 2 - 54, GAME_WIDTH, 108);

      ctx.textAlign = 'center';
      ctx.font = '800 44px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = `rgba(255, 228, 230, ${0.7 + pulse * 0.3})`;
      ctx.fillText('WARNING // AEGIS-01 APPROACHING', GAME_WIDTH / 2, GAME_HEIGHT / 2 + 14);
    }

    ctx.restore();
  }

  private drawOverlays(state: GameState): void {
    const ctx = this.ctx;

    if (state.mode === 'playing') return;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 14, 0.72)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.textAlign = 'center';

    if (state.mode === 'title') {
      ctx.font = '800 56px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('FORCE // DANMAKU', GAME_WIDTH / 2, 240);

      ctx.font = '600 18px "Segoe UI", sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('R-Type 포스 & 차지 파동포 × 케이브 횡스크롤 탄막 프로토타입', GAME_WIDTH / 2, 286);

      ctx.font = '600 15px "Segoe UI", sans-serif';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText('• 기본 샷 상시 자동 발사 (PC: 마우스 조준 / 모바일: 근처 적 자동 타겟팅)', GAME_WIDTH / 2, 345);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('• 파동포: 좌클릭·Space·WAVE 홀드(드래그로 방향 조준) → 쿨타임 5초', GAME_WIDTH / 2, 378);
      ctx.fillStyle = '#fda4af';
      ctx.fillText('• 봄(우클릭 / BOMB): 적 처치(+5~20%) 및 자연 충전으로 100% 시 발동', GAME_WIDTH / 2, 411);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('• 포스(E / Q / X / FORCE): 적 탄막 물리 차단 & 앞/뒤 도킹', GAME_WIDTH / 2, 444);

      ctx.font = '700 22px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('[ CLICK OR PRESS ENTER TO SORTIE ]', GAME_WIDTH / 2, 520);
    } else if (state.mode === 'upgrade') {
      ctx.font = '800 40px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`STAGE ${state.stageNumber} CLEAR!`, GAME_WIDTH / 2, 145);

      ctx.font = '600 17px "Segoe UI", sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('다음 스테이지로 진출하기 전에 강화할 능력을 선택하세요 (클릭 또는 1 / 2 / 3 키)', GAME_WIDTH / 2, 188);

      const rects = getUpgradeCardRects();
      for (let i = 0; i < state.upgradeOptions.length; i++) {
        const opt = state.upgradeOptions[i];
        const r = rects[i];
        const isHover = state.hoveredUpgradeIndex === i;

        ctx.save();
        ctx.fillStyle = isHover ? 'rgba(30, 41, 59, 0.96)' : 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = isHover ? opt.accent : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = isHover ? 3 : 1.5;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeRect(r.x, r.y, r.w, r.h);

        // Top accent bar
        ctx.fillStyle = opt.accent;
        ctx.fillRect(r.x, r.y, r.w, 6);

        // Key badge
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = opt.accent;
        ctx.fillText(`[ KEY ${opt.keyLabel} ]`, r.x + r.w / 2, r.y + 38);

        // Title
        ctx.font = '800 24px "Segoe UI", sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(opt.title, r.x + r.w / 2, r.y + 84);

        // Level transition badge
        ctx.font = '700 14px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = opt.accent;
        ctx.fillText(opt.subtitle, r.x + r.w / 2, r.y + 118);

        // Multi-line description
        ctx.font = '500 14px "Segoe UI", sans-serif';
        ctx.fillStyle = '#cbd5e1';
        const lines = opt.desc.split('\n');
        lines.forEach((line, idx) => {
          ctx.fillText(line, r.x + r.w / 2, r.y + 166 + idx * 24);
        });

        // Select button hint
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = isHover ? '#ffffff' : '#94a3b8';
        ctx.fillText(isHover ? '▶ CLICK TO SELECT ◀' : 'CLICK OR PRESS KEY', r.x + r.w / 2, r.y + r.h - 22);
        ctx.restore();
      }
    } else if (state.mode === 'paused') {
      ctx.font = '800 44px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText('PAUSED', GAME_WIDTH / 2, 330);
      ctx.font = '600 16px "Segoe UI", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('P / ESC: 계속하기   |   R: 재시작', GAME_WIDTH / 2, 380);
    } else if (state.mode === 'gameover') {
      ctx.font = '800 52px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#f43f5e';
      ctx.fillText('GAME OVER', GAME_WIDTH / 2, 300);
      ctx.font = '700 22px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`FINAL SCORE: ${state.score}   |   GRAZE: ${state.graze}`, GAME_WIDTH / 2, 355);
      ctx.font = '600 18px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('[ PRESS ENTER OR R TO RETRY ]', GAME_WIDTH / 2, 425);
    } else if (state.mode === 'clear') {
      ctx.font = '800 52px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('STAGE 1 CLEAR!', GAME_WIDTH / 2, 290);
      ctx.font = '700 22px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(
        `SCORE: ${state.score}   |   GRAZE: ${state.graze}   |   FORCE BLOCKS: ${state.force.blockedCount}`,
        GAME_WIDTH / 2,
        350,
      );
      ctx.font = '600 18px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('[ PRESS ENTER OR R TO PLAY AGAIN ]', GAME_WIDTH / 2, 425);
    }

    ctx.restore();
  }
}
