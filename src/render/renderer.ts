import {
  COLORS,
  FORCE_CONFIG,
  GAME_HEIGHT,
  GAME_WIDTH,
  getUpgradeCardRects,
  PLAYER_CONFIG,
  PLAYFIELD_LEFT,
  PLAYFIELD_WIDTH,
  SIDEBAR_WIDTH,
  toRomanNumeral,
} from '../game/constants';
import { SLOT_SYMBOL_META, SLOT_SYMBOLS } from '../game/engine';
import { Enemy, EnemyBullet, GameState } from '../game/types';
import { AssetStore } from './assets';

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetStore;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.assets = new AssetStore();
  }

  public render(state: GameState): void {
    const ctx = this.ctx;
    ctx.save();

    // Background fill
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Clip gameplay playfield cleanly to the right of the fixed 3x3 Sidebar during gameplay
    const showSidebar = state.mode !== 'title';
    if (showSidebar) {
      ctx.beginPath();
      ctx.rect(PLAYFIELD_LEFT, 0, PLAYFIELD_WIDTH, GAME_HEIGHT);
      ctx.clip();
    }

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
    this.drawBossDeathSeq(state);
    this.drawPickups(state);
    this.drawForcePod(state);
    this.drawOrbitDrones(state);
    if (state.player.alive) {
      this.drawPlayer(state);
    }
    this.drawEnemyBullets(state);
    this.drawParticles(state);
    this.drawPlayerDeathSeq(state);
    this.drawFloatingTexts(state);

    // Final boss explosion white flash overlay
    if (state.bossDeathSeq && state.bossDeathSeq.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 250, 240, ${state.bossDeathSeq.flashAlpha})`;
      ctx.fillRect(-40, -40, GAME_WIDTH + 80, GAME_HEIGHT + 80);
    }

    // Player death radiant white-gold flash overlay
    if (state.playerDeathSeq && state.playerDeathSeq.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 252, 235, ${state.playerDeathSeq.flashAlpha})`;
      ctx.fillRect(-40, -40, GAME_WIDTH + 80, GAME_HEIGHT + 80);
    }

    ctx.restore();

    // Unshaken UI & Damage Vignette layer
    this.drawPlayerHitOverlay(state);
    if (state.mode !== 'title') {
      this.drawHUD(state);
    }
    this.drawOverlays(state);
    if (state.mode === 'playing' || state.mode === 'upgrade') {
      this.drawAimReticle(state);
    }
  }

  private drawBackground(state: GameState): void {
    const ctx = this.ctx;
    const bg = this.assets.getStageBackground(state.stageNumber);
    const prevBg =
      state.bgBlendProgress < 1 ? this.assets.getStageBackground(state.bgBlendFromStage) : null;

    if (bg) {
      // Crisp nearest-neighbor pixel art scrolling background with smooth Page-to-Page crossfade!
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const scroll = Math.floor((state.scrollX * 0.45) % GAME_WIDTH);

      if (prevBg && state.bgBlendProgress < 1) {
        // Draw previous Page background underneath
        ctx.drawImage(prevBg, -scroll, 0, GAME_WIDTH, GAME_HEIGHT);
        ctx.drawImage(prevBg, GAME_WIDTH - scroll, 0, GAME_WIDTH, GAME_HEIGHT);
        // Smoothstep crossfade alpha for the incoming Page background
        const t = Math.max(0, Math.min(1, state.bgBlendProgress));
        const smooth = t * t * (3 - 2 * t);
        ctx.globalAlpha = smooth;
        ctx.drawImage(bg, -scroll, 0, GAME_WIDTH, GAME_HEIGHT);
        ctx.drawImage(bg, GAME_WIDTH - scroll, 0, GAME_WIDTH, GAME_HEIGHT);
        ctx.globalAlpha = 1;
      } else {
        ctx.drawImage(bg, -scroll, 0, GAME_WIDTH, GAME_HEIGHT);
        ctx.drawImage(bg, GAME_WIDTH - scroll, 0, GAME_WIDTH, GAME_HEIGHT);
      }

      // Subtle atmospheric dim so vivid danmaku bullets always stay 100% readable
      ctx.fillStyle = state.stageNumber % 2 === 1 ? 'rgba(18, 8, 14, 0.22)' : 'rgba(4, 8, 20, 0.22)';
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      ctx.restore();
    } else {
      // Fallback subtle cyber grid while loading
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
    }

    // Parallax drifting embers / starlight motes
    const isTwilight = state.stageNumber % 2 === 1;
    for (const star of state.stars) {
      ctx.fillStyle = isTwilight
        ? `rgba(253, 186, 116, ${star.alpha * 0.65})`
        : `rgba(226, 232, 240, ${star.alpha * 0.75})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
  }

  private drawPlayer(state: GameState): void {
    const ctx = this.ctx;
    const p = state.player;

    const isInvuln = p.invulnTimer > 0;
    const isHitRecoiling = p.hitFlash > 0;
    const blinkDim = isInvuln && Math.floor(p.invulnTimer * 18) % 2 === 0;

    ctx.save();
    const jitterX = isHitRecoiling ? (Math.random() - 0.5) * 9 : 0;
    const jitterY = isHitRecoiling ? (Math.random() - 0.5) * 9 : 0;
    ctx.translate(p.x + jitterX, p.y + jitterY);

    // Subtle glowing aura around player while a 3x3 777 Slot Bingo buff is active!
    if (state.slot.phase === 'active' && state.slot.activeBuffs.length > 0) {
      const primaryMeta = SLOT_SYMBOL_META[state.slot.activeBuffs[0]];
      const auraPulse = 1 + Math.sin(state.stageTime * 12) * 0.1;
      ctx.save();
      ctx.strokeStyle = primaryMeta.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 38 * auraPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Invulnerability / Hit recoil barrier ring so player always perceives hit & recovery clearly
    if (isInvuln || isHitRecoiling) {
      const ringPulse = 1 + Math.sin(state.stageTime * 22) * 0.08;
      ctx.save();
      if (isHitRecoiling) {
        const hf = Math.min(1, p.hitFlash / 0.45);
        const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.7 * hf})`);
        grad.addColorStop(0.5, `rgba(244, 63, 94, ${0.65 * hf})`);
        grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 46, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = isHitRecoiling
        ? 'rgba(254, 202, 202, 0.95)'
        : `rgba(186, 230, 253, ${0.35 + (blinkDim ? 0.15 : 0.4)})`;
      ctx.lineWidth = isHitRecoiling ? 3 : 2;
      ctx.setLineDash(isHitRecoiling ? [] : [8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 34 * ringPulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (blinkDim && !isHitRecoiling) {
      ctx.globalAlpha = 0.36;
    }

    const witchSprite = this.assets.getWitchSprite(p.witchId);
    if (witchSprite) {
      // Subtle floating bob & witch-themed aether broom trail
      const bobY = Math.sin(state.stageTime * 7) * 2;
      const flameLen = 10 + Math.random() * 10;
      const trailColor =
        p.witchId === 'witch_b'
          ? 'rgba(56, 189, 248, 0.8)'
          : p.witchId === 'witch_c'
            ? 'rgba(192, 132, 252, 0.85)'
            : p.witchId === 'witch_d'
              ? 'rgba(251, 113, 133, 0.88)'
              : 'rgba(251, 191, 36, 0.82)';
      ctx.fillStyle = trailColor;
      ctx.beginPath();
      ctx.moveTo(-28, 6 + bobY);
      ctx.lineTo(-28 - flameLen, 9 + bobY);
      ctx.lineTo(-28, 12 + bobY);
      ctx.closePath();
      ctx.fill();

      ctx.imageSmoothingEnabled = false;
      const drawW = 72;
      const drawH = 54;
      ctx.drawImage(witchSprite, -drawW * 0.5, -drawH * 0.54 + bobY, drawW, drawH);
    } else {
      // Fallback geometric fighter hull
      const flameLen = 12 + Math.random() * 10;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(-16, -5);
      ctx.lineTo(-16 - flameLen, 0);
      ctx.lineTo(-16, 5);
      ctx.closePath();
      ctx.fill();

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
    }

    // Sparkling enlarged PC Hitbox Core (1.5x radius = 5.3px, high visibility!)
    const t = state.stageTime;
    const pulse = 1 + Math.sin(t * 14) * 0.22;
    const hr = PLAYER_CONFIG.hitboxRadius;

    // Outer sparkling glow halo
    ctx.fillStyle = 'rgba(255, 110, 180, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, hr * (1.75 + Math.sin(t * 18) * 0.25), 0, Math.PI * 2);
    ctx.fill();

    // Rotating 4-point star sparkle glint
    ctx.save();
    ctx.rotate(t * 4.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    const arm = hr * 2.15 * pulse;
    const thin = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -arm);
    ctx.lineTo(thin, -thin);
    ctx.lineTo(arm, 0);
    ctx.lineTo(thin, thin);
    ctx.lineTo(0, arm);
    ctx.lineTo(-thin, thin);
    ctx.lineTo(-arm, 0);
    ctx.lineTo(-thin, -thin);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Vivid hitbox rim + bright white center
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, hr * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawPlayerHitOverlay(state: GameState): void {
    const hf = state.playerHitFlash;
    if (hf <= 0) return;

    const ctx = this.ctx;
    ctx.save();

    // 1) Crisp crimson radial vignette around the entire viewport edges
    const grad = ctx.createRadialGradient(
      GAME_WIDTH * 0.5,
      GAME_HEIGHT * 0.5,
      GAME_HEIGHT * 0.28,
      GAME_WIDTH * 0.5,
      GAME_HEIGHT * 0.5,
      GAME_WIDTH * 0.65,
    );
    grad.addColorStop(0, 'rgba(225, 29, 72, 0)');
    grad.addColorStop(0.65, `rgba(225, 29, 72, ${0.22 * hf})`);
    grad.addColorStop(1, `rgba(225, 29, 72, ${0.68 * hf})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // 2) Sharp initial impact flash on the very first frames of getting hit
    if (hf > 0.72) {
      const spike = (hf - 0.72) / 0.28;
      ctx.fillStyle = `rgba(255, 228, 230, ${0.34 * spike})`;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    }

    // 3) Vivid crimson border frame pulse
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.85 * hf})`;
    ctx.lineWidth = 10 * hf;
    ctx.strokeRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.restore();
  }

  private drawPlayerDeathSeq(state: GameState): void {
    const seq = state.playerDeathSeq;
    if (!seq) return;

    const ctx = this.ctx;
    const t = seq.timer;

    // 1) Subtle atmospheric dim so the luminous disintegration stands out unmistakably
    const dimAlpha = Math.min(0.56, t * 0.45);
    ctx.save();
    ctx.fillStyle = `rgba(4, 6, 16, ${dimAlpha})`;
    ctx.fillRect(-40, -40, GAME_WIDTH + 80, GAME_HEIGHT + 80);

    // 2) Radiant Light Awakening & Silhouette Dissolve (0.0s ~ 1.15s)
    if (t < 1.15) {
      ctx.save();
      const tremble = t < 0.48 ? (1 - t / 0.48) * 6 + 2 : 0;
      const tx = seq.x + (Math.random() - 0.5) * tremble;
      const ty = seq.y + (Math.random() - 0.5) * tremble;
      ctx.translate(tx, ty);

      // Rotating luminous god-rays radiating from the witch
      const rayStrength = t < 0.48 ? Math.min(1, t / 0.35) : Math.max(0, 1 - (t - 0.48) / 0.65);
      if (rayStrength > 0.01) {
        ctx.save();
        ctx.rotate(t * 0.65);
        const rayCount = 12;
        for (let i = 0; i < rayCount; i++) {
          const angle = (i * Math.PI * 2) / rayCount;
          const rayLen = (75 + (i % 2) * 55 + t * 90) * rayStrength;
          const halfW = 5 + (i % 3) * 3;
          ctx.save();
          ctx.rotate(angle);
          const rg = ctx.createLinearGradient(0, 0, rayLen, 0);
          rg.addColorStop(0, `rgba(255, 253, 240, ${0.85 * rayStrength})`);
          rg.addColorStop(0.5, `rgba(254, 240, 138, ${0.42 * rayStrength})`);
          rg.addColorStop(1, 'rgba(186, 230, 253, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(0, -halfW * 0.35);
          ctx.lineTo(rayLen, -halfW);
          ctx.lineTo(rayLen, halfW);
          ctx.lineTo(0, halfW * 0.35);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // Soft vertical pillar of starlight right at dissolution peak
        if (t >= 0.32 && t < 1.05) {
          const pillarAlpha = t < 0.52 ? (t - 0.32) / 0.2 : Math.max(0, 1 - (t - 0.52) / 0.53);
          const pillarW = 28 + pillarAlpha * 44;
          const pg = ctx.createLinearGradient(-pillarW, 0, pillarW, 0);
          pg.addColorStop(0, 'rgba(186, 230, 253, 0)');
          pg.addColorStop(0.5, `rgba(255, 255, 255, ${0.65 * pillarAlpha})`);
          pg.addColorStop(1, 'rgba(186, 230, 253, 0)');
          ctx.fillStyle = pg;
          ctx.fillRect(-pillarW, -GAME_HEIGHT, pillarW * 2, GAME_HEIGHT * 2);
        }
      }

      // Fading Witch Sprite (dissolves cleanly between 0.38s and 0.68s)
      const spriteAlpha = t < 0.38 ? 1 : Math.max(0, 1 - (t - 0.38) / 0.3);
      if (spriteAlpha > 0.01) {
        const witchSprite = this.assets.getWitchSprite(state.player.witchId);
        ctx.save();
        ctx.globalAlpha = spriteAlpha;
        if (witchSprite) {
          ctx.imageSmoothingEnabled = false;
          const drawW = 72;
          const drawH = 54;
          ctx.drawImage(witchSprite, -drawW * 0.5, -drawH * 0.54, drawW, drawH);
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, 18, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Blinding white-gold core bloom engulfing the witch before turning to dust
      const bloomIntensity = t < 0.48 ? Math.min(1, t / 0.42) : Math.max(0, 1 - (t - 0.48) / 0.55);
      if (bloomIntensity > 0.01) {
        const bloomR = 36 + (t < 0.48 ? t * 95 : 46 + (t - 0.48) * 110);
        const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, bloomR);
        bg.addColorStop(0, `rgba(255, 255, 255, ${0.98 * bloomIntensity})`);
        bg.addColorStop(0.35, `rgba(254, 249, 195, ${0.78 * bloomIntensity})`);
        bg.addColorStop(0.7, `rgba(186, 230, 253, ${0.32 * bloomIntensity})`);
        bg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, bloomR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 3) Glowing Light Dust Motes drifting & twinkling as the witch vanishes
    for (const d of seq.dust) {
      const lifeRatio = Math.max(0, d.life / d.maxLife);
      const twinkle = 0.58 + 0.42 * Math.sin(t * 16 + d.twinkleOffset);
      const alpha = lifeRatio * twinkle;
      const r = d.size * (0.45 + lifeRatio * 0.55);

      ctx.save();
      ctx.translate(d.x, d.y);

      // Soft luminous outer halo
      ctx.globalAlpha = alpha * 0.42;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Crisp bright dust core
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.9, r * 0.9), 0, Math.PI * 2);
      ctx.fill();

      // Tiny 4-point star sparkle on larger motes
      if (d.size > 3.1 && lifeRatio > 0.25) {
        const arm = r * 2.8 * twinkle;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-arm, 0);
        ctx.lineTo(arm, 0);
        ctx.moveTo(0, -arm);
        ctx.lineTo(0, arm);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 4) Subtle dramatic defeat cue before Game Over overlay appears
    if (t > 1.05) {
      const textAlpha = Math.min(1, (t - 1.05) / 0.45) * Math.max(0, 1 - Math.max(0, t - 2.25) / 0.4);
      ctx.save();
      ctx.globalAlpha = textAlpha;
      ctx.textAlign = 'center';
      ctx.font = '800 32px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('FALLEN INTO LIGHT', GAME_WIDTH * 0.5, GAME_HEIGHT * 0.44);
      ctx.font = '600 15px "Segoe UI", sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('마녀의 빛이 흩어졌습니다...', GAME_WIDTH * 0.5, GAME_HEIGHT * 0.44 + 32);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBossDeathSeq(state: GameState): void {
    const seq = state.bossDeathSeq;
    if (!seq || seq.finalBlastDone) return;

    const ctx = this.ctx;
    const jitter = 6 + (seq.timer / 1.75) * 10;
    const jx = (Math.random() - 0.5) * jitter * 2;
    const jy = (Math.random() - 0.5) * jitter * 2;
    const r = seq.radius;
    const flash = Math.floor(seq.timer * 24) % 2 === 0;
    const bossSprites = this.assets.getBossSprites(state.stageNumber);
    const dyingImg = bossSprites.p2 ?? bossSprites.p1;

    ctx.save();
    ctx.translate(seq.x + jx, seq.y + jy);
    ctx.rotate((Math.random() - 0.5) * 0.14);

    if (dyingImg) {
      ctx.imageSmoothingEnabled = false;
      const drawW = Math.round(r * 2.25);
      const drawH = Math.round(drawW * (dyingImg.height / dyingImg.width));
      ctx.globalAlpha = flash ? 0.55 : 0.95;
      ctx.drawImage(dyingImg, -Math.round(drawW / 2), -Math.round(drawH / 2), drawW, drawH);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
      ctx.strokeStyle = flash ? '#fef08a' : seq.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.96, 0);
      ctx.lineTo(-r * 0.28, -r * 0.86);
      ctx.lineTo(r * 0.78, -r * 0.6);
      ctx.lineTo(r * 0.54, 0);
      ctx.lineTo(r * 0.78, r * 0.6);
      ctx.lineTo(-r * 0.28, r * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Overloading glowing core expanding right before detonation
    const coreScale = 0.24 + (seq.timer / 1.75) * 0.52;
    ctx.fillStyle = flash ? '#ffffff' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, r * coreScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawPickups(state: GameState): void {
    const ctx = this.ctx;
    for (const item of state.pickups) {
      // Urgent blink warning during final 2.8 seconds before disappearing (11.0s lifetime)!
      if (item.age > 8.2 && Math.floor(item.age * 14) % 2 === 0) {
        continue;
      }
      const pulse = 1 + Math.sin(item.age * 10) * 0.12;
      ctx.save();
      ctx.translate(Math.round(item.x), Math.round(item.y));
      ctx.scale(pulse, pulse);

      if (item.kind === 'shield') {
        // Shield pickup badge (amber-gold hexagon!)
        ctx.fillStyle = 'rgba(251, 191, 36, 0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#d97706';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 - Math.PI / 2;
          const rx = Math.cos(a) * 14;
          const ry = Math.sin(a) * 14;
          if (i === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 8px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText('SHD', 0, 3);
      } else if (item.kind === 'gem') {
        // High-score faceted GEM pickup (golden-emerald sparkle!)
        ctx.fillStyle = 'rgba(251, 191, 36, 0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.lineTo(12, -5);
        ctx.lineTo(8, 13);
        ctx.lineTo(-8, 13);
        ctx.lineTo(-12, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Facet highlight
        ctx.fillStyle = '#a7f3d0';
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(6, -4);
        ctx.lineTo(0, 4);
        ctx.lineTo(-6, -4);
        ctx.closePath();
        ctx.fill();

        ctx.font = '800 8px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = '#fef08a';
        ctx.textAlign = 'center';
        ctx.fillText('GEM', 0, 24);
      } else {
        // +SHOT powerup badge
        ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0284c7';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(13, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-13, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 9px ui-monospace, SFMono-Regular, Consolas, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText('+S', 0, 3);
      }
      ctx.restore();
    }
  }

  private drawForcePod(state: GameState): void {
    const ctx = this.ctx;
    const f = state.force;
    const p = state.player;
    if (!f.active) return;

    const hpRatio = Math.max(0, Math.min(1, f.hp / Math.max(1, f.maxHp)));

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

    // Energy shield dome (blocks bullets, loses HP per hit!)
    ctx.fillStyle = f.hitFlash > 0 ? 'rgba(255, 255, 255, 0.45)' : COLORS.forceShield;
    ctx.strokeStyle = f.hitFlash > 0 ? '#ffffff' : hpRatio <= 0.25 ? '#f43f5e' : COLORS.forceCore;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, FORCE_CONFIG.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Remaining HP durability arc around the shield!
    ctx.strokeStyle = hpRatio <= 0.25 ? '#f43f5e' : hpRatio <= 0.5 ? '#fb923c' : '#fef08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, FORCE_CONFIG.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio);
    ctx.stroke();

    // Rotating crystalline hexagon inside Shield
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
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(Math.atan2(b.vy, b.vx));

      if (b.homing) {
        // Witch B's Homing Missile (distinct teal glowing arrow-missile!)
        const r = Math.round(b.radius);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(Math.round(r * 1.7), 0);
        ctx.lineTo(-Math.round(r * 1.1), -Math.round(r * 0.85));
        ctx.lineTo(-Math.round(r * 0.5), 0);
        ctx.lineTo(-Math.round(r * 1.1), Math.round(r * 0.85));
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(Math.round(r * 0.3), 0, Math.round(r * 0.38), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const h = Math.round(Math.max(7, b.radius * 1.1));
        const w = Math.round(Math.max(26, b.radius * 3.6));
        ctx.fillStyle = b.color;
        ctx.fillRect(-Math.round(w * 0.5), -Math.round(h * 0.5), w, h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-Math.round(w * 0.32), -Math.round(h * 0.25), Math.round(w * 0.64), Math.round(h * 0.5));
      }
      ctx.restore();
    }
  }

  private drawWaveBeams(state: GameState): void {
    const ctx = this.ctx;
    for (const beam of state.waveBeams) {
      const alpha = Math.min(1, beam.life / (beam.maxLife * 0.4));
      const flicker = 0.88 + Math.sin(state.stageTime * 42) * 0.12;
      const h = beam.halfHeight * flicker;

      ctx.save();
      ctx.globalAlpha = alpha;

      if (
        beam.ctrlX !== undefined &&
        beam.ctrlY !== undefined &&
        beam.endX !== undefined &&
        beam.endY !== undefined
      ) {
        // Witch B's sleek auxiliary curved tracking laser (cyan-violet glow)
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.lineWidth = h * 3.0;
        ctx.beginPath();
        ctx.moveTo(beam.x, beam.y);
        ctx.quadraticCurveTo(beam.ctrlX, beam.ctrlY, beam.endX, beam.endY);
        ctx.stroke();

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = h * 1.7;
        ctx.beginPath();
        ctx.moveTo(beam.x, beam.y);
        ctx.quadraticCurveTo(beam.ctrlX, beam.ctrlY, beam.endX, beam.endY);
        ctx.stroke();

        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = h * 0.75;
        ctx.beginPath();
        ctx.moveTo(beam.x, beam.y);
        ctx.quadraticCurveTo(beam.ctrlX, beam.ctrlY, beam.endX, beam.endY);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(beam.endX, beam.endY, h * 1.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.translate(beam.x, beam.y);
        ctx.rotate(beam.angle);

        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.fillRect(0, -h * 1.45, beam.length, h * 2.9);

        ctx.fillStyle = COLORS.waveBeamOuter;
        ctx.fillRect(0, -h, beam.length, h * 2);

        ctx.fillStyle = COLORS.waveBeamInner;
        ctx.fillRect(0, -h * 0.45, beam.length, h * 0.9);
      }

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

    const reticleColor = p.witchId === 'witch_a' ? '#fbbf24' : '#38bdf8';
    ctx.strokeStyle = reticleColor;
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

    ctx.fillStyle = reticleColor;
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEnemies(state: GameState): void {
    for (const e of state.enemies) {
      this.drawEnemy(e, state.stageNumber);
    }
  }

  private drawEnemy(e: Enemy, stageNumber: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(e.x, e.y);

    const flash = e.hitFlash > 0;
    const fill = flash ? '#ffffff' : e.color;
    const r = e.radius;

    if (e.shape === 'chevron') {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r * 0.75, -r * 0.75);
      ctx.lineTo(r * 0.35, 0);
      ctx.lineTo(r * 0.75, r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'diamond') {
      ctx.rotate(e.age * 1.4);
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'triangle') {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-r * 1.1, 0);
      ctx.lineTo(r * 0.9, -r * 0.85);
      ctx.lineTo(r * 0.9, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'hexagon') {
      ctx.rotate(e.age * 0.8);
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'gunship') {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#cffafe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(-r * 0.2, -r * 0.85);
      ctx.lineTo(r * 0.85, -r * 0.5);
      ctx.lineTo(r * 0.55, 0);
      ctx.lineTo(r * 0.85, r * 0.5);
      ctx.lineTo(-r * 0.2, r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'octastar') {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#ede9fe';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + e.age * 0.5;
        const rr = i % 2 === 0 ? r : r * 0.68;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'boss_hex') {
      const bossSprites = this.assets.getBossSprites(stageNumber);
      const sp1 = bossSprites.p1;
      const sp2 = bossSprites.p2;

      if (sp1 && sp2) {
        ctx.imageSmoothingEnabled = false;
        const isElectricWitch = bossSprites.theme === 'witch';
        const isBoneBat = bossSprites.theme === 'bat';

        if (e.transformTimer > 0) {
          // Dramatic Phase 1 -> Phase 2 Invulnerable Transformation FX!
          const prog = 1 - e.transformTimer / Math.max(0.1, e.transformDuration);
          const shakeMag = 5 + Math.sin(prog * Math.PI) * 9;
          const jx = (Math.random() - 0.5) * shakeMag;
          const jy = (Math.random() - 0.5) * shakeMag;

          // Theme-matched vertical energy pillar (electric cyan / eldritch violet / crimson moon)
          const pillarW = Math.round(r * (1.2 + Math.sin(prog * Math.PI) * 1.1));
          const pillarColor = isElectricWitch
            ? `rgba(56, 189, 248, ${0.2 + Math.sin(prog * Math.PI) * 0.28})`
            : isBoneBat
              ? `rgba(192, 38, 211, ${0.18 + Math.sin(prog * Math.PI) * 0.25})`
              : `rgba(244, 63, 94, ${0.18 + Math.sin(prog * Math.PI) * 0.25})`;
          ctx.fillStyle = pillarColor;
          ctx.fillRect(-pillarW / 2, -GAME_HEIGHT, pillarW, GAME_HEIGHT * 2);

          // Invulnerable barrier ring pulsing around transforming Boss
          ctx.strokeStyle = prog > 0.5 ? '#fde047' : isElectricWitch ? '#38bdf8' : '#f43f5e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, r * (1.05 + Math.sin(e.age * 20) * 0.08), 0, Math.PI * 2);
          ctx.stroke();

          // Cross-morph: Phase 1 sprite -> flash surge -> Phase 2 mutated sprite!
          const drawP1 = prog < 0.55;
          const img = drawP1 ? sp1 : sp2;
          const baseScale = drawP1 ? 2.3 : 2.3;
          const morphStretch = drawP1 ? 1 + prog * 0.25 : 0.85 + prog * 0.2;
          const drawW = Math.round(r * baseScale);
          const drawH = Math.round(drawW * (img.height / img.width) * morphStretch);

          ctx.save();
          ctx.translate(jx, jy);
          ctx.drawImage(img, -Math.round(drawW / 2), -Math.round(drawH / 2), drawW, drawH);

          const midPeak = Math.max(0, 1 - Math.abs(prog - 0.55) * 6);
          if (midPeak > 0) {
            ctx.fillStyle = `rgba(255, 250, 240, ${midPeak * 0.85})`;
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.9 + midPeak * 0.6), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        } else {
          // Normal Phase 1 or Phase 2 Boss rendering
          const isP2 = e.phase >= 1;
          const img = isP2 ? sp2 : sp1;
          const bobY = Math.round(Math.sin(e.age * (isP2 ? 5.8 : 7.2)) * (isP2 ? 6 : 4));
          const drawW = Math.round(r * (isP2 ? 2.35 : 2.3));
          const drawH = Math.round(drawW * (img.height / img.width));

          // Phase 2 theme-specific live aura!
          if (isP2) {
            ctx.fillStyle = isElectricWitch
              ? 'rgba(56, 189, 248, 0.22)'
              : isBoneBat
                ? 'rgba(192, 38, 211, 0.22)'
                : 'rgba(225, 29, 72, 0.2)';
            ctx.beginPath();
            ctx.arc(0, bobY, r * (1.14 + Math.sin(e.age * 9) * 0.06), 0, Math.PI * 2);
            ctx.fill();
          }

          if (flash) {
            ctx.globalAlpha = 0.65;
          }
          ctx.drawImage(img, -Math.round(drawW / 2), -Math.round(drawH / 2) + bobY, drawW, drawH);
          ctx.globalAlpha = 1;

          // Live crackling lightning arcs around Stage 3 Berserk Electric Witch in Phase 2!
          if (isP2 && isElectricWitch) {
            ctx.save();
            ctx.strokeStyle = Math.random() < 0.5 ? '#7dd3fc' : '#fef08a';
            ctx.lineWidth = 2;
            for (let k = 0; k < 3; k++) {
              const a = Math.random() * Math.PI * 2;
              const x1 = Math.cos(a) * (r * 0.45);
              const y1 = Math.sin(a) * (r * 0.45) + bobY;
              const x2 = Math.cos(a + (Math.random() - 0.5) * 0.5) * (r * 0.9);
              const y2 = Math.sin(a + (Math.random() - 0.5) * 0.5) * (r * 0.9) + bobY;
              const x3 = Math.cos(a + (Math.random() - 0.5) * 0.7) * (r * 1.25);
              const y3 = Math.sin(a + (Math.random() - 0.5) * 0.7) * (r * 1.25) + bobY;
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
              ctx.lineTo(x3, y3);
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      } else {
        // Fallback geometric Boss while loading
        const outerColor = e.phase === 0 ? e.color : '#a855f7';
        ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
        ctx.strokeStyle = flash ? '#ffffff' : outerColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r * 0.96, 0);
        ctx.lineTo(-r * 0.28, -r * 0.86);
        ctx.lineTo(r * 0.78, -r * 0.6);
        ctx.lineTo(r * 0.54, 0);
        ctx.lineTo(r * 0.78, r * 0.6);
        ctx.lineTo(-r * 0.28, r * 0.86);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();

    // Small HP bar for elite enemies
    if (e.role === 'elite') {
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
    const r = Math.round(b.radius);
    ctx.save();
    ctx.translate(Math.round(b.x), Math.round(b.y));

    if (b.shape === 'needle') {
      const angle = Math.atan2(b.vy, b.vx);
      ctx.rotate(angle);
      const tip = Math.round(r * 1.9);
      const back = Math.round(r * 1.2);
      const wing = Math.round(r * 0.85);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(tip, 0);
      ctx.lineTo(-back, -wing);
      ctx.lineTo(-back, wing);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(Math.round(r * 1.1), 0);
      ctx.lineTo(-Math.round(r * 0.6), -Math.round(r * 0.4));
      ctx.lineTo(-Math.round(r * 0.6), Math.round(r * 0.4));
      ctx.closePath();
      ctx.fill();
    } else if (b.shape === 'diamond') {
      ctx.rotate(b.age * 5);
      const dy = Math.round(r * 1.35);
      const dx = Math.round(r * 1.1);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(0, -dy);
      ctx.lineTo(dx, 0);
      ctx.lineTo(0, dy);
      ctx.lineTo(-dx, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(r * 0.45), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // High-visibility CAVE orb: vivid rim + crisp white core (integer pixel radii)
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(r * 1.2), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.round(r * 0.6), 0, Math.PI * 2);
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

    // Top-left of Playfield (right of Fixed Left Sidebar): Page, Score, Chain, Graze, Upgrades
    const hudLeft = PLAYFIELD_LEFT + 18;
    const playCenterX = PLAYFIELD_LEFT + PLAYFIELD_WIDTH * 0.5;

    ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`PHASE ${toRomanNumeral(state.stageNumber)}`, hudLeft, 24);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('SCORE', hudLeft + 92, 24);
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(state.score.toString().padStart(8, '0'), hudLeft, 48);

    ctx.font = '600 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`GRAZE ${state.graze}`, hudLeft, 70);
    if (state.chain > 1) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`CHAIN x${state.chain}`, hudLeft + 102, 70);
    }

    const u = p.upgrades;
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`SHOT ${u.multishot}/${PLAYER_CONFIG.maxMultishot}  |  DRONE ${u.drones}`, hudLeft, 92);

    // Top-right: High Score, Lives, Shield status (manual Bomb bar completely removed!)
    ctx.textAlign = 'right';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`HI ${state.highScore.toString().padStart(8, '0')}`, GAME_WIDTH - 22, 26);

    const lifeHitFlash = state.playerHitFlash > 0;
    if (lifeHitFlash) {
      ctx.fillStyle = `rgba(244, 63, 94, ${0.35 * state.playerHitFlash})`;
      ctx.fillRect(GAME_WIDTH - 190, 32, 174, 24);
    }
    // Draw crisp pixel Hearts for current HP in top-right HUD!
    const liveHearts = Math.max(0, p.lives);
    const heartGap = 20;
    const heartStartX = GAME_WIDTH - 22 - Math.max(1, liveHearts) * heartGap;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('HP', heartStartX - 8, 48);
    for (let i = 0; i < liveHearts; i++) {
      const hx = heartStartX + i * heartGap + 9;
      const hy = 43;
      const flashWhite = lifeHitFlash && Math.floor(state.playerHitFlash * 16) % 2 === 0;
      ctx.fillStyle = flashWhite ? '#ffffff' : '#e11d48';
      ctx.beginPath();
      ctx.moveTo(hx, hy + 6);
      ctx.bezierCurveTo(hx - 8, hy + 1, hx - 8, hy - 6, hx - 3.5, hy - 6);
      ctx.bezierCurveTo(hx - 1, hy - 6, hx, hy - 3.5, hx, hy - 3);
      ctx.bezierCurveTo(hx, hy - 3.5, hx + 1, hy - 6, hx + 3.5, hy - 6);
      ctx.bezierCurveTo(hx + 8, hy - 6, hx + 8, hy + 1, hx, hy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (state.force.active) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`SHIELD: AEGIS ACTIVE (∞ · ${state.slot.buffTimer.toFixed(1)}s)`, GAME_WIDTH - 22, 70);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillText('SHIELD: NONE (AEGIS 빙고 시 유지)', GAME_WIDTH - 22, 70);
    }

    // Live Run Coins earned indicator
    ctx.fillStyle = '#fde047';
    ctx.fillText(`🪙 +${Math.floor(state.runCoins).toLocaleString()} COINS`, GAME_WIDTH - 22, 92);

    // Fixed Left Sidebar: 3x3 CHRONO SLOT Core Meta Console (Witch info moved to Left Fold Panel!)
    this.drawSlotMachineHUD(state);

    // Boss HP Bar at top center of Playfield
    const boss = state.enemies.find((e) => e.role === 'boss');
    if (boss) {
      const barW = 460;
      const barX = playCenterX - barW / 2;
      const barY = 24;
      const ratio = Math.max(0, boss.hp / boss.maxHp);

      const bossInfo = this.assets.getBossSprites(state.stageNumber);
      const bossTitle = boss.phase === 0 ? bossInfo.labelP1 : bossInfo.labelP2;
      ctx.textAlign = 'center';
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = boss.transformTimer > 0 ? '#fde047' : '#fda4af';
      const phaseLabel =
        boss.transformTimer > 0
          ? `${bossTitle}  //  TRANSFORMING (INVULNERABLE)`
          : `${bossTitle}  //  PHASE ${boss.phase + 1}/${boss.maxPhases}`;
      ctx.fillText(phaseLabel, playCenterX, barY - 6);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(barX, barY, barW, 12);
      ctx.fillStyle = boss.transformTimer > 0 ? '#fbbf24' : boss.phase === 0 ? '#f43f5e' : '#c084fc';
      ctx.fillRect(barX + 1, barY + 1, (barW - 2) * ratio, 10);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.5)';
      ctx.strokeRect(barX, barY, barW, 12);
    }

    // Boss Warning Banner (centered on playfield)
    if (state.warningTimer > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(state.warningTimer * 16);
      ctx.fillStyle = `rgba(225, 29, 72, ${0.18 + pulse * 0.22})`;
      ctx.fillRect(PLAYFIELD_LEFT, GAME_HEIGHT / 2 - 54, PLAYFIELD_WIDTH, 108);

      ctx.textAlign = 'center';
      ctx.font = '800 38px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = `rgba(255, 228, 230, ${0.7 + pulse * 0.3})`;
      ctx.fillText('WARNING // BOSS APPROACHING', playCenterX, GAME_HEIGHT / 2 + 12);
    }

    // Seamless Non-Blocking Page Transition Banner (Vintage Parchment Journal Ribbon!)
    if (state.pageBannerTimer > 0) {
      const t = state.pageBannerTimer;
      const alpha = t < 0.55 ? t / 0.55 : t > 2.95 ? Math.max(0, (3.5 - t) / 0.55) : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(232, 221, 196, 0.94)';
      ctx.fillRect(PLAYFIELD_LEFT + 40, GAME_HEIGHT * 0.35 - 38, PLAYFIELD_WIDTH - 80, 88);
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 3;
      ctx.strokeRect(PLAYFIELD_LEFT + 40, GAME_HEIGHT * 0.35 - 38, PLAYFIELD_WIDTH - 80, 88);
      ctx.strokeStyle = '#a87d3e';
      ctx.lineWidth = 1;
      ctx.strokeRect(PLAYFIELD_LEFT + 45, GAME_HEIGHT * 0.35 - 33, PLAYFIELD_WIDTH - 90, 78);

      ctx.textAlign = 'center';
      ctx.font = '900 32px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#2b1c12';
      ctx.fillText(`— ${state.pageBannerTitle} —`, playCenterX, GAME_HEIGHT * 0.35 + 2);

      ctx.font = '700 14.5px "Segoe UI", sans-serif';
      ctx.fillStyle = '#7c2f24';
      ctx.fillText(state.pageBannerSub, playCenterX, GAME_HEIGHT * 0.35 + 31);
      ctx.restore();
    }

    // Persistent In-Game Chrono Slot Active Banner (stays visible for the ENTIRE active buff duration!)
    if (state.slot.phase === 'active' && state.slot.activeBuffs.length > 0) {
      const slot = state.slot;
      const elapsed = Math.max(0, slot.buffDuration - slot.buffTimer);
      const enterAlpha = Math.min(1, elapsed / 0.25);
      const exitAlpha = Math.min(1, slot.buffTimer / 0.4);
      const alpha = Math.min(enterAlpha, exitAlpha);
      const slideY = (1 - enterAlpha) * -16;
      const toastW = 472;
      const toastH = 78;
      const toastX = playCenterX - toastW * 0.5;
      const toastY = 56 + slideY;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(20, 12, 8, 0.45)';
      ctx.fillRect(toastX + 4, toastY + 4, toastW, toastH);
      ctx.fillStyle = '#ede3cc';
      ctx.fillRect(toastX, toastY, toastW, toastH);
      ctx.strokeStyle = '#3b2416';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(toastX, toastY, toastW, toastH);
      ctx.fillStyle = '#9c3226';
      ctx.fillRect(toastX, toastY, 6, toastH);
      ctx.fillRect(toastX + toastW - 6, toastY, 6, toastH);

      ctx.textAlign = 'center';
      ctx.font = '800 11px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#9c3226';
      const strikeSuffix =
        slot.pendingBombStrikes > 0
          ? `  |  💣 다음 폭격 ${Math.max(0, slot.nextBombStrikeTimer).toFixed(1)}s`
          : '';
      ctx.fillText(
        `${state.slotNotifyBadge}  ${slot.buffTimer.toFixed(1)}s${strikeSuffix}`,
        playCenterX,
        toastY + 18,
      );

      ctx.font = '900 17.5px "Segoe UI", sans-serif';
      ctx.fillStyle = '#241810';
      ctx.fillText(state.slotNotifyTitle, playCenterX, toastY + 41);

      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.fillStyle = '#5c4632';
      ctx.fillText(state.slotNotifyDesc, playCenterX, toastY + 59);

      // Live duration progress bar along bottom edge of active banner
      const ratio = Math.max(0, slot.buffTimer / Math.max(0.01, slot.buffDuration));
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(toastX + 10, toastY + toastH - 9, toastW - 20, 5);
      ctx.fillStyle = '#d99a26';
      ctx.fillRect(toastX + 11, toastY + toastH - 8, (toastW - 22) * ratio, 3);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawSlotMachineHUD(state: GameState): void {
    const ctx = this.ctx;
    const slot = state.slot;
    const p = state.player;
    const isSpinning = slot.phase === 'spinning';
    const isActive = slot.phase === 'active';

    ctx.save();

    // 1) Classic 2D Pixel Vintage Field Journal / Aged Parchment Left Sidebar!
    const pageGrad = ctx.createLinearGradient(0, 0, SIDEBAR_WIDTH, GAME_HEIGHT);
    pageGrad.addColorStop(0, '#e8dec6');
    pageGrad.addColorStop(0.55, '#dfd3b7');
    pageGrad.addColorStop(1, '#d3c4a2');
    ctx.fillStyle = pageGrad;
    ctx.fillRect(0, 0, SIDEBAR_WIDTH, GAME_HEIGHT);

    // Subtle vintage horizontal notebook ruled lines
    ctx.fillStyle = 'rgba(110, 86, 58, 0.13)';
    for (let y = 20; y < GAME_HEIGHT; y += 18) {
      ctx.fillRect(10, y, SIDEBAR_WIDTH - 16, 1);
    }

    // Dark walnut leather binding spine on the far left + stitched brass edge
    ctx.fillStyle = '#362115';
    ctx.fillRect(0, 0, 8, GAME_HEIGHT);
    ctx.fillStyle = '#573723';
    ctx.fillRect(8, 0, 2, GAME_HEIGHT);

    // Subtle warm golden parchment glow on Bingo!
    if (slot.bingoFlash > 0) {
      ctx.fillStyle = `rgba(217, 152, 42, ${0.26 * slot.bingoFlash})`;
      ctx.fillRect(0, 0, SIDEBAR_WIDTH, GAME_HEIGHT);
    }

    // Right page edge separating Grimoire Sidebar from Playfield
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(SIDEBAR_WIDTH - 4, 0, 4, GAME_HEIGHT);
    ctx.fillStyle = isActive ? '#c98a26' : isSpinning ? '#a8362a' : '#8f6b43';
    ctx.fillRect(SIDEBAR_WIDTH - 6, 0, 2, GAME_HEIGHT);

    const cxMid = SIDEBAR_WIDTH * 0.5 + 2;

    // 2) TOP: Vintage Pinned Polaroid Witch Portrait Frame (HP Reaction, Torn Clothes & Final Defeat Shred!)
    const isDefeated = !p.alive || Boolean(state.playerDeathSeq) || state.mode === 'gameover';
    const isHitReact = !isDefeated && (state.playerHitFlash > 0.1 || p.hitFlash > 0);
    const isCritical = !isDefeated && p.lives <= 1;
    const portraitImg = this.assets.getWitchPortrait(
      p.witchId,
      isDefeated ? 'damaged' : isHitReact ? 'hit' : isCritical ? 'damaged' : 'healthy',
    );

    const cardW = 208;
    const cardH = 236;
    const cardX = Math.round(cxMid - cardW * 0.5);
    const cardY = 12;
    const photoSize = 192;
    const photoX = cardX + Math.round((cardW - photoSize) * 0.5);
    const photoY = cardY + 8;
    const shakeX = isHitReact ? (Math.random() - 0.5) * 7 : isDefeated && state.playerDeathSeq ? (Math.random() - 0.5) * 3 : 0;
    const shakeY = isHitReact ? (Math.random() - 0.5) * 7 : isDefeated && state.playerDeathSeq ? (Math.random() - 0.5) * 3 : 0;

    ctx.save();
    // Polaroid drop shadow onto parchment
    ctx.fillStyle = 'rgba(42, 28, 18, 0.34)';
    ctx.fillRect(cardX + 4, cardY + 4, cardW, cardH);

    // Cream Polaroid card stock
    ctx.fillStyle = isDefeated ? '#dfd1c7' : isHitReact ? '#f6d5ce' : '#f7f1e3';
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = isDefeated || isHitReact ? '#9c2d23' : '#4a3524';
    ctx.lineWidth = 2;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    // Vintage olive masking-tape strip at top center of Polaroid!
    ctx.fillStyle = isDefeated ? 'rgba(140, 56, 46, 0.78)' : 'rgba(84, 128, 92, 0.78)';
    ctx.fillRect(cxMid - 28, cardY - 4, 56, 10);
    ctx.strokeStyle = 'rgba(48, 76, 54, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cxMid - 28, cardY - 4, 56, 10);

    // Pixel-art Portrait inside photo well
    ctx.fillStyle = '#d8ccb2';
    ctx.fillRect(photoX, photoY, photoSize, photoSize);
    if (portraitImg) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(photoX + 1, photoY + 1, photoSize - 2, photoSize - 2);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (isDefeated) {
        ctx.filter = 'contrast(1.12) saturate(0.78) brightness(0.92)';
      }
      ctx.drawImage(portraitImg, photoX + 1 + shakeX, photoY + 1 + shakeY, photoSize - 2, photoSize - 2);
      ctx.filter = 'none';

      // Dramatic final-defeat heavy battle-shred overlay across lower bodice + glowing dust embers!
      if (isDefeated) {
        // Warm skin-tone / shredded bodice slashes across lower chest & shoulders
        ctx.fillStyle = 'rgba(246, 212, 192, 0.42)';
        ctx.beginPath();
        ctx.moveTo(photoX + 54, photoY + 124);
        ctx.lineTo(photoX + 136, photoY + 126);
        ctx.lineTo(photoX + 124, photoY + 178);
        ctx.lineTo(photoX + 64, photoY + 176);
        ctx.closePath();
        ctx.fill();

        // Jagged dark-ink battle slash tear lines & tattered fabric shreds across clothing
        ctx.strokeStyle = 'rgba(32, 18, 16, 0.85)';
        ctx.lineWidth = 2.2;
        const slashes: [number, number, number, number][] = [
          [42, 128, 86, 154],
          [148, 122, 102, 158],
          [60, 148, 128, 174],
          [134, 146, 72, 184],
          [48, 162, 92, 188],
          [144, 160, 108, 188],
        ];
        for (const [x1, y1, x2, y2] of slashes) {
          ctx.beginPath();
          ctx.moveTo(photoX + x1, photoY + y1);
          ctx.lineTo(photoX + (x1 + x2) * 0.5 + 4, photoY + (y1 + y2) * 0.5 - 3);
          ctx.lineTo(photoX + x2, photoY + y2);
          ctx.stroke();
        }

        // Dramatic crimson-sepia vignette + glowing disintegration dust drifting over portrait
        const vig = ctx.createRadialGradient(
          photoX + photoSize * 0.5,
          photoY + photoSize * 0.45,
          36,
          photoX + photoSize * 0.5,
          photoY + photoSize * 0.5,
          photoSize * 0.72,
        );
        vig.addColorStop(0, 'rgba(156, 40, 32, 0)');
        vig.addColorStop(1, 'rgba(92, 20, 18, 0.55)');
        ctx.fillStyle = vig;
        ctx.fillRect(photoX, photoY, photoSize, photoSize);

        // Rising golden-white light dust motes matching the death dissolution
        const dtAnim = state.playerDeathSeq ? state.playerDeathSeq.timer : state.stageTime;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
        for (let i = 0; i < 16; i++) {
          const mx = photoX + ((i * 37 + Math.sin(dtAnim * 2 + i) * 14) % (photoSize - 12)) + 6;
          const my = photoY + (((photoSize - ((dtAnim * 38 + i * 23) % photoSize)) + photoSize) % photoSize);
          ctx.fillRect(mx, my, 2.5, 2.5);
        }
      }
      ctx.restore();
    }
    ctx.strokeStyle = isDefeated || isHitReact ? '#a83226' : '#5e4632';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(photoX, photoY, photoSize, photoSize);

    // Handwritten sepia caption on the Polaroid bottom margin
    ctx.textAlign = 'center';
    ctx.font = '800 11px "Segoe UI", sans-serif';
    if (isDefeated) {
      ctx.fillStyle = '#8f1d16';
      ctx.fillText('💔 전투 불능 · 의상 대파...', cxMid, cardY + cardH - 11);
    } else if (isHitReact) {
      ctx.fillStyle = '#a82920';
      ctx.fillText('💥 피격!! 옷이 찢어졌다!', cxMid, cardY + cardH - 11);
    } else if (isCritical) {
      ctx.fillStyle = '#9c2f24';
      ctx.fillText(`⚠ 위기 상태 (HP ${Math.max(0, p.lives)} · 의상 손상)`, cxMid, cardY + cardH - 11);
    } else if (isActive) {
      ctx.fillStyle = '#9c6314';
      ctx.fillText(`★ 크로노 버스트! (HP ${p.lives})`, cxMid, cardY + cardH - 11);
    } else {
      ctx.fillStyle = '#3b2b1e';
      ctx.fillText(`✦ 컨디션 양호 (HP ${p.lives})`, cxMid, cardY + cardH - 11);
    }
    ctx.restore();

    // 3) MIDDLE / LOWER-MIDDLE: Enlarged 3x3 CHRONO SLOT (Classic 2D Pixel Ink & Brass Stamp Grid!)
    const slotHeaderY = 276;
    ctx.textAlign = 'center';
    ctx.font = '900 18px Georgia, "Times New Roman", serif';
    ctx.fillStyle = isActive ? '#8f540e' : isSpinning ? '#9c2f24' : '#2b1d13';
    ctx.fillText('CHRONO SLOT', cxMid, slotHeaderY);

    // Vintage stamped status strip
    const pillW = SIDEBAR_WIDTH - 28;
    const pillX = Math.round(cxMid - pillW * 0.5);
    const pillY = slotHeaderY + 9;
    ctx.fillStyle = isActive
      ? '#4a3520'
      : isSpinning
        ? '#7d281f'
        : '#3d3025';
    ctx.fillRect(pillX, pillY, pillW, 26);
    ctx.strokeStyle = isActive ? '#d49a35' : '#241810';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pillX, pillY, pillW, 26);

    ctx.font = '800 12.5px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = isActive ? '#fef08a' : isSpinning ? '#fecaca' : '#efe5cf';
    if (isSpinning) {
      ctx.fillText('★ SPINNING!! ★', cxMid, pillY + 17);
    } else if (isActive) {
      ctx.fillText(`★ BINGO x${slot.bingoLines.length} · ${slot.buffTimer.toFixed(1)}s`, cxMid, pillY + 17);
    } else {
      ctx.fillText(`CHARGE  ${Math.floor(slot.gauge)}%`, cxMid, pillY + 17);
    }

    // Enlarged Crisp 3x3 Real Mechanical Vertical-Scrolling Reel Grid!
    // Left Col (0): Scrolls UP (-1), Center Col (1): Scrolls DOWN (+1), Right Col (2): Scrolls UP (-1)!
    const cellW = 66;
    const cellH = 62;
    const gap = 6;
    const stepH = cellH + gap;
    const gridW = cellW * 3 + gap * 2;
    const gridH = cellH * 3 + gap * 2;
    const gridX = Math.round(cxMid - gridW * 0.5);
    const gridY = pillY + 36;

    const winningCells = new Set<number>();
    if (isActive) {
      for (const line of slot.bingoLines) {
        for (const c of line.cells) winningCells.add(c);
      }
    }

    const cellCenters: { x: number; y: number }[] = new Array(9);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        cellCenters[row * 3 + col] = {
          x: gridX + col * (cellW + gap) + cellW * 0.5,
          y: gridY + row * stepH + cellH * 0.5,
        };
      }
    }

    // Draw each column inside its own clipped vertical reel window!
    for (let col = 0; col < 3; col++) {
      const colX = gridX + col * (cellW + gap);
      const scrollDir = col === 1 ? 1 : -1; // Col 0 = UP (-1), Col 1 = DOWN (+1), Col 2 = UP (-1)
      const colSpinning = isSpinning && !slot.lockedCols[col];

      ctx.save();
      // Subtle recessed mechanical slot reel track
      ctx.fillStyle = '#c8b896';
      ctx.fillRect(colX - 1, gridY - 1, cellW + 2, gridH + 2);
      ctx.beginPath();
      ctx.rect(colX - 1, gridY - 1, cellW + 2, gridH + 2);
      ctx.clip();

      if (colSpinning) {
        // True continuous vertical reel strip scroll!
        const reelSpeed = 940 + col * 75;
        const distPx = slot.spinTimer * reelSpeed;
        const baseStep = Math.floor(distPx / stepH);
        const fracPx = distPx % stepH;
        const symCount = SLOT_SYMBOLS.length;

        for (let slotIdx = -1; slotIdx <= 3; slotIdx++) {
          const y = gridY + slotIdx * stepH + scrollDir * fracPx;
          const symIdx = (((slotIdx - scrollDir * baseStep + col * 2) % symCount) + symCount) % symCount;
          const sym = SLOT_SYMBOLS[symIdx];
          const meta = SLOT_SYMBOL_META[sym];

          ctx.fillStyle = '#ede1c7';
          ctx.fillRect(colX, y, cellW, cellH);
          ctx.strokeStyle = '#9c3226';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(colX, y, cellW, cellH);

          ctx.textAlign = 'center';
          ctx.fillStyle = sym === 'seven' ? '#a82820' : '#2b1d13';
          ctx.font =
            sym === 'seven'
              ? '900 28px Georgia, "Times New Roman", serif'
              : '700 24px "Segoe UI Emoji", "Segoe UI", sans-serif';
          ctx.fillText(meta.icon, colX + cellW * 0.5, y + 35);

          ctx.font = '800 10px ui-monospace, SFMono-Regular, Consolas, monospace';
          ctx.fillStyle = '#574230';
          ctx.fillText(meta.short, colX + cellW * 0.5, y + 53);
        }
      } else {
        // Locked column with crisp damped mechanical spring bounce ("띡! 띡! 짠!!")
        const lockEl = slot.colLockElapsed[col] ?? 1;
        const bounceY =
          lockEl < 0.34 ? Math.sin(lockEl * 38) * Math.exp(-lockEl * 13) * 11 * scrollDir : 0;

        for (let row = 0; row < 3; row++) {
          const idx = row * 3 + col;
          const y = gridY + row * stepH + bounceY;
          const sym = slot.grid[idx];
          const meta = SLOT_SYMBOL_META[sym];
          const isWinCell = winningCells.has(idx);

          ctx.fillStyle = 'rgba(42, 28, 18, 0.2)';
          ctx.fillRect(colX + 2, y + 2, cellW, cellH);

          ctx.fillStyle = isWinCell ? '#fff3c4' : '#f5eedc';
          ctx.fillRect(colX, y, cellW, cellH);

          ctx.strokeStyle = isWinCell ? '#b86e14' : '#59422e';
          ctx.lineWidth = isWinCell ? 2.5 : 1.5;
          ctx.strokeRect(colX, y, cellW, cellH);

          ctx.textAlign = 'center';
          ctx.fillStyle = sym === 'seven' ? '#a82820' : '#2b1d13';
          ctx.font =
            sym === 'seven'
              ? '900 28px Georgia, "Times New Roman", serif'
              : '700 24px "Segoe UI Emoji", "Segoe UI", sans-serif';
          ctx.fillText(meta.icon, colX + cellW * 0.5, y + 35);

          ctx.font = '800 10px ui-monospace, SFMono-Regular, Consolas, monospace';
          ctx.fillStyle = isWinCell ? '#8f3a10' : '#574230';
          ctx.fillText(meta.short, colX + cellW * 0.5, y + 53);
        }
      }

      // Subtle top & bottom cylindrical shadow inside reel window for real slot machine depth!
      const topShadow = ctx.createLinearGradient(0, gridY, 0, gridY + 14);
      topShadow.addColorStop(0, 'rgba(36, 22, 13, 0.35)');
      topShadow.addColorStop(1, 'rgba(36, 22, 13, 0)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(colX, gridY, cellW, 14);

      const botShadow = ctx.createLinearGradient(0, gridY + gridH - 14, 0, gridY + gridH);
      botShadow.addColorStop(0, 'rgba(36, 22, 13, 0)');
      botShadow.addColorStop(1, 'rgba(36, 22, 13, 0.35)');
      ctx.fillStyle = botShadow;
      ctx.fillRect(colX, gridY + gridH - 14, cellW, 14);

      ctx.restore();
    }

    // Vintage Red-Gold Ink Bingo Lines across winning 3-in-a-row stamps!
    if (isActive && slot.bingoLines.length > 0) {
      const pulse = 0.72 + 0.28 * Math.sin(state.stageTime * 12);
      for (const line of slot.bingoLines) {
        const p0 = cellCenters[line.cells[0]];
        const p2 = cellCenters[line.cells[2]];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#b84222';
        ctx.globalAlpha = 0.52 * pulse;
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.strokeStyle = '#fde047';
        ctx.globalAlpha = 0.94 * pulse;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 4) Vintage Brass-Framed Charge / Active Buff Gauge Bar
    const barX = pillX;
    const barY = gridY + gridH + 14;
    const barW = pillW;
    const barH = 16;
    ctx.fillStyle = '#332419';
    ctx.fillRect(barX, barY, barW, barH);

    if (isActive) {
      const ratio = Math.max(0, slot.buffTimer / Math.max(0.01, slot.buffDuration));
      ctx.fillStyle = '#d99a26';
      ctx.fillRect(barX + 2, barY + 2, (barW - 4) * ratio, barH - 4);
    } else if (isSpinning) {
      const ratio = Math.min(1, slot.spinTimer / Math.max(0.01, slot.spinDuration));
      ctx.fillStyle = '#b83b2c';
      ctx.fillRect(barX + 2, barY + 2, (barW - 4) * ratio, barH - 4);
    } else {
      const ratio = Math.max(0, Math.min(1, slot.gauge / 100));
      ctx.fillStyle = '#4a7c59';
      ctx.fillRect(barX + 2, barY + 2, (barW - 4) * ratio, barH - 4);
    }
    ctx.strokeStyle = '#241810';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX, barY, barW, barH);

    // Compact 1-line sepia status note above the Foldable Guide toggle
    const summaryY = barY + 34;
    ctx.textAlign = 'center';
    if (isActive && slot.pendingBombStrikes > 0) {
      ctx.font = '800 11.5px ui-monospace, SFMono-Regular, Consolas, monospace';
      ctx.fillStyle = '#9c281e';
      ctx.fillText(
        `💣 다음 폭격 ${Math.max(0, slot.nextBombStrikeTimer).toFixed(1)}s (${slot.pendingBombStrikes}회 남음)`,
        cxMid,
        summaryY,
      );
    } else if (isActive && slot.activeBuffs.length > 0) {
      const names = slot.activeBuffs.map((b) => `${SLOT_SYMBOL_META[b].icon}${SLOT_SYMBOL_META[b].title}`).join(' + ');
      ctx.font = '800 12px "Segoe UI", sans-serif';
      ctx.fillStyle = '#854d0e';
      ctx.fillText(names, cxMid, summaryY);
    } else if (isSpinning) {
      ctx.font = '800 12px "Segoe UI", sans-serif';
      ctx.fillStyle = '#9c2f24';
      ctx.fillText('띠리리리링~ 빙고 추첨 중!', cxMid, summaryY);
    } else {
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.fillStyle = '#574230';
      ctx.fillText('생존 · 공격 · 처치 · 보석으로 충전', cxMid, summaryY);
    }

    ctx.restore();
  }

  private drawOverlays(state: GameState): void {
    const ctx = this.ctx;

    // Title, Pause, and GameOver are rendered by crisp interactive HTML Front-end overlays.
    if (state.mode !== 'upgrade') return;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 7, 14, 0.72)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.textAlign = 'center';

    ctx.font = '800 40px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`STAGE ${state.stageNumber} CLEAR!`, GAME_WIDTH / 2, 145);

    ctx.font = '600 17px "Segoe UI", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    const keyHint = state.upgradeOptions.map((o) => o.keyLabel).join(' / ');
    ctx.fillText(
      `다음 스테이지로 진출하기 전에 강화할 능력을 선택하세요 (WASD·D-pad 이동 / Space·A·클릭 선택 / ${keyHint} 키)`,
      GAME_WIDTH / 2,
      188,
    );

    const rects = getUpgradeCardRects(state.upgradeOptions.length);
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
      ctx.fillText(isHover ? '▶ SPACE / A / CLICK ◀' : 'WASD·D-PAD / CLICK', r.x + r.w / 2, r.y + r.h - 22);
      ctx.restore();
    }

    ctx.restore();
  }
}
