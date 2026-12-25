import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import { Enemy, EnemyKind } from './types';

export interface StageEvent {
  time: number;
  kind: EnemyKind | 'warning';
  y?: number;
  count?: number;
  spacingY?: number;
}

export const STAGE_EVENTS: StageEvent[] = [
  // Wave 1: Warmup sine-wave drones
  { time: 0.8, kind: 'drone', y: 190, count: 4, spacingY: 42 },
  { time: 3.0, kind: 'drone', y: 500, count: 4, spacingY: -42 },

  // Wave 2: Aimed turrets + flank drones
  { time: 5.5, kind: 'turret', y: 160 },
  { time: 5.5, kind: 'turret', y: 560 },
  { time: 6.8, kind: 'drone', y: 360, count: 4, spacingY: 0 },

  // Wave 3: Spread gunships
  { time: 9.5, kind: 'gunship', y: 230 },
  { time: 10.3, kind: 'gunship', y: 490 },
  { time: 12.6, kind: 'drone', y: 150, count: 4, spacingY: 50 },
  { time: 13.2, kind: 'drone', y: 570, count: 4, spacingY: -50 },

  // Wave 4: Mid-stage Cruiser (spiral danmaku)
  { time: 16.0, kind: 'cruiser', y: 360 },
  { time: 18.2, kind: 'turret', y: 120 },
  { time: 18.2, kind: 'turret', y: 600 },

  // Wave 5: Pre-boss gauntlet
  { time: 21.5, kind: 'gunship', y: 200 },
  { time: 21.5, kind: 'gunship', y: 520 },
  { time: 23.0, kind: 'drone', y: 260, count: 4, spacingY: 48 },

  // Boss Warning & Arrival
  { time: 26.2, kind: 'warning' },
  { time: 28.6, kind: 'boss', y: GAME_HEIGHT / 2 },
];

export function createEnemy(
  id: number,
  kind: EnemyKind,
  x: number,
  y: number,
  stageNumber = 1,
): Enemy {
  const hpScale = 1 + (stageNumber - 1) * 0.45;
  const scoreScale = 1 + (stageNumber - 1) * 0.5;
  const scaleHp = (base: number) => Math.round(base * hpScale);
  const scaleScore = (base: number) => Math.round(base * scoreScale);

  switch (kind) {
    case 'drone': {
      const hp = scaleHp(20);
      return {
        id,
        kind,
        x,
        y,
        vx: -235 - (stageNumber - 1) * 12,
        vy: 0,
        baseY: y,
        radius: 16,
        hp,
        maxHp: hp,
        score: scaleScore(300),
        age: 0,
        fireTimer: 0.75 + Math.random() * 0.45,
        patternStep: 0,
        patternFrame: 0,
        activePatternIdx: 0,
        hitFlash: 0,
        phase: 0,
        maxPhases: 1,
        phaseHp: [hp],
        targetX: x,
        targetY: y,
      };
    }
    case 'turret': {
      const hp = scaleHp(72);
      return {
        id,
        kind,
        x,
        y,
        vx: -115,
        vy: 0,
        baseY: y,
        radius: 22,
        hp,
        maxHp: hp,
        score: scaleScore(800),
        age: 0,
        fireTimer: 0.9,
        patternStep: 0,
        patternFrame: 0,
        activePatternIdx: 0,
        hitFlash: 0,
        phase: 0,
        maxPhases: 1,
        phaseHp: [hp],
        targetX: x,
        targetY: y,
      };
    }
    case 'gunship': {
      const hp = scaleHp(145);
      return {
        id,
        kind,
        x,
        y,
        vx: -130,
        vy: 0,
        baseY: y,
        radius: 28,
        hp,
        maxHp: hp,
        score: scaleScore(1600),
        age: 0,
        fireTimer: 0.85,
        patternStep: 0,
        patternFrame: 0,
        activePatternIdx: 0,
        hitFlash: 0,
        phase: 0,
        maxPhases: 1,
        phaseHp: [hp],
        targetX: GAME_WIDTH - 240,
        targetY: y,
      };
    }
    case 'cruiser': {
      const hp = scaleHp(340);
      return {
        id,
        kind,
        x,
        y,
        vx: -120,
        vy: 0,
        baseY: y,
        radius: 38,
        hp,
        maxHp: hp,
        score: scaleScore(4000),
        age: 0,
        fireTimer: 1.0,
        patternStep: 0,
        patternFrame: 0,
        activePatternIdx: 0,
        hitFlash: 0,
        phase: 0,
        maxPhases: 1,
        phaseHp: [hp],
        targetX: GAME_WIDTH - 250,
        targetY: y,
      };
    }
    case 'boss': {
      const phaseHp = [scaleHp(1150), scaleHp(1450)];
      return {
        id,
        kind,
        x: GAME_WIDTH + 110,
        y: GAME_HEIGHT / 2,
        vx: 0,
        vy: 0,
        baseY: GAME_HEIGHT / 2,
        radius: 56,
        hp: phaseHp[0],
        maxHp: phaseHp[0],
        score: scaleScore(25000),
        age: 0,
        fireTimer: 1.3,
        patternStep: 0,
        patternFrame: 0,
        activePatternIdx: 0,
        hitFlash: 0,
        phase: 0,
        maxPhases: phaseHp.length,
        phaseHp,
        targetX: GAME_WIDTH - 230,
        targetY: GAME_HEIGHT / 2,
      };
    }
  }
}
