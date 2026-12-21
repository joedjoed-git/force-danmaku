import { BulletShape, EnemyBullet } from './types';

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
