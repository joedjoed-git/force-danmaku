export interface PixelAssets {
  playerWitch: HTMLImageElement | null;
  witchPortraitHealthy: HTMLImageElement | null;
  witchPortraitDamaged: HTMLImageElement | null;
  witchPortraitHit: HTMLImageElement | null;
  bossWolfP1: HTMLImageElement | null;
  bossWolfP2: HTMLImageElement | null;
  bossBatP1: HTMLImageElement | null;
  bossBatP2: HTMLImageElement | null;
  bossWitchP1: HTMLImageElement | null;
  bossWitchP2: HTMLImageElement | null;
  bgStage1: HTMLImageElement | null;
  bgStage2: HTMLImageElement | null;
  bgStage3: HTMLImageElement | null;
  bgStage4: HTMLImageElement | null;
}

export type BossTheme = 'wolf' | 'bat' | 'witch';

export interface BossSpritePair {
  p1: HTMLImageElement | null;
  p2: HTMLImageElement | null;
  theme: BossTheme;
  labelP1: string;
  labelP2: string;
}

function loadImage(src: string, onLoad: (img: HTMLImageElement) => void): void {
  const img = new Image();
  img.onload = () => onLoad(img);
  img.onerror = () => {
    // Graceful fallback if asset is missing
  };
  img.src = src;
}

export class AssetStore {
  public assets: PixelAssets = {
    playerWitch: null,
    witchPortraitHealthy: null,
    witchPortraitDamaged: null,
    witchPortraitHit: null,
    bossWolfP1: null,
    bossWolfP2: null,
    bossBatP1: null,
    bossBatP2: null,
    bossWitchP1: null,
    bossWitchP2: null,
    bgStage1: null,
    bgStage2: null,
    bgStage3: null,
    bgStage4: null,
  };

  constructor() {
    loadImage('./assets/sprites/player_witch.png', (img) => (this.assets.playerWitch = img));
    loadImage('./assets/portraits/witch_portrait_healthy.jpg', (img) => (this.assets.witchPortraitHealthy = img));
    loadImage('./assets/portraits/witch_portrait_damaged.jpg', (img) => (this.assets.witchPortraitDamaged = img));
    loadImage('./assets/portraits/witch_portrait_hit.jpg', (img) => (this.assets.witchPortraitHit = img));
    loadImage('./assets/sprites/boss_wolf_p1.png', (img) => (this.assets.bossWolfP1 = img));
    loadImage('./assets/sprites/boss_wolf_p2.png', (img) => (this.assets.bossWolfP2 = img));
    loadImage('./assets/sprites/boss_bat_p1.png', (img) => (this.assets.bossBatP1 = img));
    loadImage('./assets/sprites/boss_bat_p2.png', (img) => (this.assets.bossBatP2 = img));
    loadImage('./assets/sprites/boss_witch_p1.png', (img) => (this.assets.bossWitchP1 = img));
    loadImage('./assets/sprites/boss_witch_p2.png', (img) => (this.assets.bossWitchP2 = img));

    loadImage('./assets/bg/stage1_upper_village.png', (img) => (this.assets.bgStage1 = img));
    loadImage('./assets/bg/stage2_lower_village.png', (img) => (this.assets.bgStage2 = img));
    loadImage('./assets/bg/stage3_dark_night.png', (img) => (this.assets.bgStage3 = img));
    loadImage('./assets/bg/stage4_collision.png', (img) => (this.assets.bgStage4 = img));
  }

  public getStageBackground(stageNumber: number): HTMLImageElement | null {
    // Stage 1: Upper Village, Stage 2: Lower Village, Stage 3: Dark Night, Stage 4+: Collision (or cycle)
    if (stageNumber === 10) {
      return this.assets.bgStage4 ?? this.assets.bgStage1;
    }
    const idx = ((Math.max(1, stageNumber) - 1) % 4) + 1;
    if (idx === 1) return this.assets.bgStage1;
    if (idx === 2) return this.assets.bgStage2 ?? this.assets.bgStage1;
    if (idx === 3) return this.assets.bgStage3 ?? this.assets.bgStage2;
    return this.assets.bgStage4 ?? this.assets.bgStage1;
  }

  public getBossSprites(stageNumber: number): BossSpritePair {
    const idx = ((Math.max(1, stageNumber) - 1) % 3) + 1;
    if (idx === 1) {
      return {
        p1: this.assets.bossWolfP1,
        p2: this.assets.bossWolfP2,
        theme: 'wolf',
        labelP1: 'LYCANTHROPE BEAST (4족 늑대)',
        labelP2: 'AWAKENED WEREWOLF (2족 늑대인간)',
      };
    }
    if (idx === 2) {
      return {
        p1: this.assets.bossBatP1,
        p2: this.assets.bossBatP2,
        theme: 'bat',
        labelP1: 'GIANT VAMPIRE BAT (거대 박쥐)',
        labelP2: 'BONE & TENTACLE FIEND (뼈·촉수 변이)',
      };
    }
    return {
      p1: this.assets.bossWitchP1,
      p2: this.assets.bossWitchP2,
      theme: 'witch',
      labelP1: 'CORRUPTED WITCH (인간형 마녀)',
      labelP2: 'BERSERK STORM WITCH (전격 폭주 마녀)',
    };
  }
}
