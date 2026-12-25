import { PLAYER_CONFIG } from './constants';
import { BulletShape, EnemyBullet } from './types';

/**
 * Ensures adjacent Boss bullets always leave at least PC hitbox diameter clearance
 * between their edges at typical dodging distance, preventing unavoidable walls.
 */
export function ensureSafeBossSpacing(
  rawCount: number,
  spreadDeg: number,
  bulletRadius: number,
): { count: number; spreadDeg: number } {
  const count = Math.max(1, Math.round(rawCount));
  if (count <= 1) return { count, spreadDeg };

  // Minimum center-to-center arc distance = bullet diameter + PC hitbox diameter + small safety margin
  const minClearGap = PLAYER_CONFIG.hitboxRadius * 2 + 8;
  const minCenterDist = bulletRadius * 2 + minClearGap;
  const refDist = 230; // Representative player dodge distance from boss

  if (spreadDeg >= 359) {
    const circumference = Math.PI * 2 * refDist;
    const maxSafe = Math.max(4, Math.floor(circumference / minCenterDist));
    return { count: Math.min(count, maxSafe), spreadDeg: 360 };
  }

  const spreadRad = (Math.max(1, spreadDeg) * Math.PI) / 180;
  const neededRad = ((count - 1) * minCenterDist) / refDist;
  if (spreadRad >= neededRad) {
    return { count, spreadDeg };
  }

  // Widen spread smoothly up to 135 deg; if still too tight, cap count safely
  const maxSpreadRad = (135 * Math.PI) / 180;
  if (neededRad <= maxSpreadRad) {
    return { count, spreadDeg: (neededRad * 180) / Math.PI };
  }
  const safeCount = Math.max(2, Math.floor((maxSpreadRad * refDist) / minCenterDist) + 1);
  return { count: Math.min(count, safeCount), spreadDeg: 135 };
}

export function spawnBullet(
  bullets: EnemyBullet[],
  x: number,
  y: number,
  angle: number,
  speed: number,
  radius: number,
  color: string,
  shape: BulletShape = 'orb',
): void {
  bullets.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius,
    color,
    shape,
    grazed: false,
    age: 0,
  });
}

export function fireAimedFan(
  bullets: EnemyBullet[],
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  count: number,
  spreadRad: number,
  speed: number,
  radius: number,
  color: string,
  shape: BulletShape = 'needle',
): void {
  const baseAngle = Math.atan2(targetY - y, targetX - x);
  if (count <= 1) {
    spawnBullet(bullets, x, y, baseAngle, speed, radius, color, shape);
    return;
  }
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1) - 0.5;
    spawnBullet(bullets, x, y, baseAngle + t * spreadRad, speed, radius, color, shape);
  }
}

export function fireRing(
  bullets: EnemyBullet[],
  x: number,
  y: number,
  count: number,
  offsetAngle: number,
  speed: number,
  radius: number,
  color: string,
  shape: BulletShape = 'orb',
): void {
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    spawnBullet(bullets, x, y, offsetAngle + i * step, speed, radius, color, shape);
  }
}

export function fireCrossSpiral(
  bullets: EnemyBullet[],
  x: number,
  y: number,
  arms: number,
  angle: number,
  speed: number,
  radius: number,
  colorA: string,
  colorB: string,
): void {
  const step = (Math.PI * 2) / arms;
  for (let i = 0; i < arms; i++) {
    spawnBullet(bullets, x, y, angle + i * step, speed, radius, colorA, 'orb');
    spawnBullet(bullets, x, y, -angle + i * step + step * 0.5, speed * 0.86, radius, colorB, 'diamond');
  }
}
