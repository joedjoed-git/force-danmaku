export interface PixelAssets {
  playerWitch: HTMLImageElement | null;
  bossWolfP1: HTMLImageElement | null;
  bossWolfP2: HTMLImageElement | null;
  bgStage1: HTMLImageElement | null;
  bgStage2: HTMLImageElement | null;
}

function loadImage(src: string, onLoad: (img: HTMLImageElement) => void): void {
  const img = new Image();
  img.onload = () => onLoad(img);
  img.onerror = () => {
    // Graceful fallback to geometric rendering if asset is missing
  };
  img.src = src;
}

export class AssetStore {
  public assets: PixelAssets = {
    playerWitch: null,
    bossWolfP1: null,
    bossWolfP2: null,
    bgStage1: null,
    bgStage2: null,
  };

  constructor() {
    loadImage('./assets/sprites/player_witch.png', (img) => {
      this.assets.playerWitch = img;
    });
    loadImage('./assets/sprites/boss_wolf_p1.png', (img) => {
      this.assets.bossWolfP1 = img;
    });
    loadImage('./assets/sprites/boss_wolf_p2.png', (img) => {
      this.assets.bossWolfP2 = img;
    });
    loadImage('./assets/bg/stage1_twilight.png', (img) => {
      this.assets.bgStage1 = img;
    });
    loadImage('./assets/bg/stage2_night.png', (img) => {
      this.assets.bgStage2 = img;
    });
  }

  public getStageBackground(stageNumber: number): HTMLImageElement | null {
    // Stage 1 (and odd stages): Copper Twilight; Stage 2 (and even stages): Deep Night
    if (stageNumber % 2 === 1) {
      return this.assets.bgStage1;
    }
    return this.assets.bgStage2 ?? this.assets.bgStage1;
  }
}
