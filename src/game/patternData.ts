import { COLORS } from './constants';
import { BulletShape } from './types';

export interface PathKeyframe {
  frame: number; // Relative frame since this bullet spawned (0 = spawn, last = despawn)
  dx: number; // Offset X from enemy origin (px, +right / -left)
  dy: number; // Offset Y from enemy origin (px, +down / -up)
}

export interface BulletTrack {
  id: string;
  name: string;
  spawnFrame: number; // Frame within the pattern loop when this track starts firing
  repeatCount: number; // How many times to repeat within one pattern loop (>= 1)
  repeatInterval: number; // Frames between repeats
  angleStepDeg: number; // Extra rotation per repeat (great for spirals!)
  count: number; // Bullets per burst (1 = single, 5 = 5-way, 12 = ring)
  spreadDeg: number; // Total angular spread across `count` bullets (360 = full ring)
  aimAtPlayer: boolean; // If true, rotate base path toward player position
  shape: BulletShape;
  color: string;
  radius: number;
  keyframes: PathKeyframe[]; // Sorted by frame; last keyframe is the exact despawn frame & point!
}

export interface EnemyPattern {
  slot: number; // 1, 2, 3, 4
  name: string;
  loopFrames: number; // Total duration of one pattern cycle (at 60fps)
  enabled: boolean;
  tracks: BulletTrack[];
}

export type MonsterPatternBank = Record<string, EnemyPattern[]>;

const STORAGE_KEY = 'force_danmaku_pattern_bank_v4';

export function makeDefaultSlotsForMonster(
  slot1Tracks: BulletTrack[] = [],
  slot2Tracks: BulletTrack[] = [],
  slot3Tracks: BulletTrack[] = [],
  slot4Tracks: BulletTrack[] = [],
): EnemyPattern[] {
  return [
    { slot: 1, name: '패턴 1', loopFrames: 120, enabled: slot1Tracks.length > 0, tracks: slot1Tracks },
    { slot: 2, name: '패턴 2', loopFrames: 140, enabled: slot2Tracks.length > 0, tracks: slot2Tracks },
    { slot: 3, name: '패턴 3', loopFrames: 150, enabled: slot3Tracks.length > 0, tracks: slot3Tracks },
    { slot: 4, name: '패턴 4', loopFrames: 180, enabled: slot4Tracks.length > 0, tracks: slot4Tracks },
  ];
}

export function ensureMonsterPatterns(bank: MonsterPatternBank, monsterId: string): EnemyPattern[] {
  if (!bank[monsterId] || bank[monsterId].length === 0) {
    bank[monsterId] = makeDefaultSlotsForMonster([createPresetTrack('straight')]);
  }
  return bank[monsterId];
}

export function makeTrackId(): string {
  return `trk_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Evaluates a bullet's relative (dx, dy) position at `localFrame` along its keyframes,
 * rotated by `rotationRad`. Past the last keyframe, continues smoothly along the final
 * segment's velocity until the bullet leaves the screen.
 */
export function evaluatePathAtFrame(
  keyframes: PathKeyframe[],
  localFrame: number,
  rotationRad: number,
): { dx: number; dy: number; vx: number; vy: number } | null {
  if (keyframes.length === 0) return null;
  const first = keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (localFrame < first.frame) {
    return null;
  }

  let rx = first.dx;
  let ry = first.dy;
  let rvx = -4;
  let rvy = 0;

  if (keyframes.length === 1) {
    const extra = localFrame - first.frame;
    rx = first.dx + rvx * extra;
    ry = first.dy;
  } else if (localFrame > last.frame) {
    const prev = keyframes[keyframes.length - 2];
    const span = Math.max(0.0001, last.frame - prev.frame);
    rvx = (last.dx - prev.dx) / span;
    rvy = (last.dy - prev.dy) / span;
    const extra = localFrame - last.frame;
    rx = last.dx + rvx * extra;
    ry = last.dy + rvy * extra;
  } else {
    for (let i = 0; i < keyframes.length - 1; i++) {
      const a = keyframes[i];
      const b = keyframes[i + 1];
      if (localFrame >= a.frame && localFrame <= b.frame) {
        const span = Math.max(0.0001, b.frame - a.frame);
        const t = (localFrame - a.frame) / span;
        rx = a.dx + (b.dx - a.dx) * t;
        ry = a.dy + (b.dy - a.dy) * t;
        rvx = (b.dx - a.dx) / span;
        rvy = (b.dy - a.dy) / span;
        break;
      }
    }
  }

  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);
  return {
    dx: rx * cos - ry * sin,
    dy: rx * sin + ry * cos,
    vx: rvx * cos - rvy * sin,
    vy: rvx * sin + rvy * cos,
  };
}

/**
 * Generates preset bullet tracks with editable frame-by-frame keyframes.
 */
export function createPresetTrack(
  preset: 'straight' | 'fan' | 'ring' | 'spiral' | 'wave' | 'boomerang',
): BulletTrack {
  switch (preset) {
    case 'straight':
      return {
        id: makeTrackId(),
        name: '직선 조준탄',
        spawnFrame: 0,
        repeatCount: 1,
        repeatInterval: 40,
        angleStepDeg: 0,
        count: 1,
        spreadDeg: 0,
        aimAtPlayer: true,
        shape: 'orb',
        color: COLORS.enemyBulletMagenta,
        radius: Math.round(9 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 220, dx: -560, dy: 0 },
        ],
      };
    case 'fan':
      return {
        id: makeTrackId(),
        name: '4-Way 부채꼴',
        spawnFrame: 0,
        repeatCount: 2,
        repeatInterval: 45,
        angleStepDeg: 0,
        count: 4,
        spreadDeg: 42,
        aimAtPlayer: true,
        shape: 'needle',
        color: COLORS.enemyBulletAmber,
        radius: Math.round(9 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 200, dx: -520, dy: 0 },
        ],
      };
    case 'ring':
      return {
        id: makeTrackId(),
        name: '원형 탄막 링',
        spawnFrame: 0,
        repeatCount: 2,
        repeatInterval: 55,
        angleStepDeg: 18,
        count: 10,
        spreadDeg: 360,
        aimAtPlayer: false,
        shape: 'orb',
        color: COLORS.enemyBulletCyan,
        radius: Math.round(8 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 240, dx: -480, dy: 0 },
        ],
      };
    case 'spiral':
      return {
        id: makeTrackId(),
        name: '회전 나선탄',
        spawnFrame: 0,
        repeatCount: 8,
        repeatInterval: 14,
        angleStepDeg: 18,
        count: 3,
        spreadDeg: 360,
        aimAtPlayer: false,
        shape: 'diamond',
        color: COLORS.enemyBulletViolet,
        radius: Math.round(9 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 260, dx: -520, dy: 0 },
        ],
      };
    case 'wave':
      return {
        id: makeTrackId(),
        name: 'S자 웨이브탄',
        spawnFrame: 0,
        repeatCount: 3,
        repeatInterval: 26,
        angleStepDeg: 0,
        count: 2,
        spreadDeg: 26,
        aimAtPlayer: false,
        shape: 'orb',
        color: COLORS.enemyBulletLime,
        radius: Math.round(9 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 60, dx: -140, dy: -75 },
          { frame: 130, dx: -300, dy: 75 },
          { frame: 200, dx: -460, dy: -65 },
          { frame: 270, dx: -620, dy: 0 },
        ],
      };
    case 'boomerang':
      return {
        id: makeTrackId(),
        name: '부메랑 회귀탄',
        spawnFrame: 0,
        repeatCount: 2,
        repeatInterval: 50,
        angleStepDeg: 20,
        count: 3,
        spreadDeg: 80,
        aimAtPlayer: false,
        shape: 'diamond',
        color: COLORS.enemyBulletMagenta,
        radius: Math.round(10 * 1.25),
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 90, dx: -320, dy: -90 },
          { frame: 170, dx: -410, dy: 30 },
          { frame: 260, dx: -140, dy: 120 },
        ],
      };
  }
}

export function createDefaultPatternBank(): MonsterPatternBank {
  const bossPat4TrackA = {
    ...createPresetTrack('spiral'),
    name: '역회전 교차 나선',
    angleStepDeg: -18,
    repeatCount: 10,
    repeatInterval: 12,
    color: COLORS.enemyBulletMagenta,
  };
  const bossPat4TrackB = {
    ...createPresetTrack('ring'),
    name: '전방위 압박 링',
    spawnFrame: 35,
    count: 13,
    repeatCount: 3,
    repeatInterval: 55,
    color: COLORS.enemyBulletCyan,
  };

  return {
    drone: makeDefaultSlotsForMonster([createPresetTrack('straight')]),
    turret: makeDefaultSlotsForMonster([
      {
        ...createPresetTrack('fan'),
        name: '2-Way 조준탄',
        count: 2,
        spreadDeg: 22,
        repeatCount: 1,
      },
    ]),
    gunship: makeDefaultSlotsForMonster([createPresetTrack('fan')], [createPresetTrack('ring')]),
    cruiser: makeDefaultSlotsForMonster([createPresetTrack('spiral')], [createPresetTrack('wave')]),
    boss: makeDefaultSlotsForMonster(
      // Boss Pattern 1: Spiral + Aimed Fan
      [createPresetTrack('spiral'), { ...createPresetTrack('fan'), spawnFrame: 50, repeatCount: 1 }],
      // Boss Pattern 2: Ring + Boomerang
      [createPresetTrack('ring'), createPresetTrack('boomerang')],
      // Boss Pattern 3: S-Wave Curtain + Aimed Needles
      [
        createPresetTrack('wave'),
        {
          ...createPresetTrack('fan'),
          name: '조준침 연사',
          spawnFrame: 40,
          count: 4,
          spreadDeg: 36,
          repeatCount: 2,
          repeatInterval: 55,
        },
      ],
      // Boss Pattern 4: Reverse Cross Spiral + 13-Way Ring
      [bossPat4TrackA, bossPat4TrackB],
    ),
  };
}

export function loadPatternBank(): MonsterPatternBank {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultPatternBank();
    const parsed = JSON.parse(raw) as MonsterPatternBank;
    const defaults = createDefaultPatternBank();
    return { ...defaults, ...parsed };
  } catch {
    return createDefaultPatternBank();
  }
}

export function savePatternBank(bank: MonsterPatternBank): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bank));
  } catch {
    // Ignore storage quota errors
  }
}

export function clonePatternBank(bank: MonsterPatternBank): MonsterPatternBank {
  return JSON.parse(JSON.stringify(bank)) as MonsterPatternBank;
}
