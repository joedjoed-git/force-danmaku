export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const SIDEBAR_WIDTH = 244;
export const PLAYFIELD_LEFT = SIDEBAR_WIDTH;
export const PLAYFIELD_WIDTH = GAME_WIDTH - SIDEBAR_WIDTH;
export const FIXED_DT = 1 / 60;
export const MAX_STAGES = 10;

export function toRomanNumeral(num: number): string {
  const n = Math.max(1, Math.floor(num));
  const table: [number, string][] = [
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let rem = n;
  let out = '';
  for (const [val, sym] of table) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

export const PLAYER_CONFIG = {
  startX: PLAYFIELD_LEFT + 140,
  startY: GAME_HEIGHT / 2,
  normalSpeed: 430,
  hitboxRadius: 5.3, // 1.5x enlarged hitbox (was 3.5px)
  grazeRadius: 28,
  visualRadius: 18,
  fireInterval: 0.068, // Rapid arcade fire
  maxMultishot: 20, // Maximum player projectile count (raised to 20)
  invulnDuration: 2.4,
  startingLives: 2,
  marginX: 28,
  marginY: 28,
} as const;

export const FORCE_CONFIG = {
  radius: 20, // Shield radius that blocks enemy bullets
  attachOffsetX: 40, // Front/rear attach distance from player
  launchSpeed: 760,
  recallSpeed: 680,
  floatTargetX: PLAYFIELD_LEFT + 340, // Where launched Force slows to a hover
  fireInterval: 0.14,
  contactDamagePerSec: 120,
} as const;

export const COLORS = {
  bg: '#05070e',
  grid: 'rgba(56, 189, 248, 0.06)',
  playerHull: '#38bdf8',
  playerTrim: '#e0f2fe',
  playerCore: '#ffffff',
  playerHitbox: '#f43f5e',
  forceCore: '#fbbf24',
  forceRing: '#f97316',
  forceShield: 'rgba(251, 191, 36, 0.25)',
  droneCore: '#34d399',
  droneTrim: '#d1fae5',
  bulletPlayer: '#38bdf8',
  bulletForce: '#fbbf24',
  bulletDrone: '#34d399',
  waveBeamOuter: '#0ea5e9',
  waveBeamInner: '#e0f2fe',
  enemyBulletMagenta: '#f43f5e',
  enemyBulletCyan: '#22d3ee',
  enemyBulletAmber: '#f59e0b',
  enemyBulletLime: '#a3e635',
  enemyBulletViolet: '#c084fc',
} as const;

export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getUpgradeCardRects(cardCount = 3): CardRect[] {
  const count = Math.max(1, cardCount);
  const cardW = 300;
  const cardH = 260;
  const gap = 36;
  const totalW = cardW * count + gap * (count - 1);
  const startX = (GAME_WIDTH - totalW) / 2;
  const y = 250;
  return Array.from({ length: count }, (_, i) => ({
    x: startX + i * (cardW + gap),
    y,
    w: cardW,
    h: cardH,
  }));
}
