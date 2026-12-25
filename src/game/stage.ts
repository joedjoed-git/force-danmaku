import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import { MonsterDef } from './monsterData';
import { Enemy } from './types';

export interface StageSpawnEvent {
  id: string;
  time: number; // Seconds since stage start
  type: 'spawn' | 'warning';
  monsterId: string;
  spawnX: number;
  spawnY: number;
  count: number;
  spacingX: number;
  spacingY: number;
  patternSlot: number; // 0 = cycle enabled patterns, 1..4 = specific slot
}

export interface StageDef {
  stageNumber: number;
  name: string;
  durationSec: number;
  events: StageSpawnEvent[];
}

const STAGE_STORAGE_KEY = 'force_danmaku_stages_v1';

export function makeEventId(): string {
  return `ev_${Math.random().toString(36).slice(2, 8)}`;
}

function ev(
  time: number,
  monsterId: string,
  spawnY: number,
  count = 1,
  spacingY = 0,
  patternSlot = 0,
  spawnX = GAME_WIDTH + 40,
): StageSpawnEvent {
  return {
    id: makeEventId(),
    time,
    type: 'spawn',
    monsterId,
    spawnX,
    spawnY,
    count,
    spacingX: 52,
    spacingY,
    patternSlot,
  };
}

function warn(time: number): StageSpawnEvent {
  return {
    id: makeEventId(),
    time,
    type: 'warning',
    monsterId: 'boss',
    spawnX: GAME_WIDTH + 100,
    spawnY: GAME_HEIGHT / 2,
    count: 1,
    spacingX: 0,
    spacingY: 0,
    patternSlot: 0,
  };
}

export function createDefaultStages(): StageDef[] {
  return [
    {
      stageNumber: 1,
      name: 'STAGE 1 — 외곽 초계선',
      durationSec: 36,
      events: [
        ev(0.8, 'drone', 190, 4, 42),
        ev(3.0, 'drone', 500, 4, -42),
        ev(5.5, 'turret', 160, 1),
        ev(5.5, 'turret', 560, 1),
        ev(6.8, 'drone', 360, 4, 0),
        ev(9.5, 'gunship', 230, 1),
        ev(10.3, 'gunship', 490, 1),
        ev(12.6, 'drone', 150, 4, 50),
        ev(13.2, 'drone', 570, 4, -50),
        ev(16.0, 'cruiser', 360, 1),
        ev(18.2, 'turret', 120, 1),
        ev(18.2, 'turret', 600, 1),
        ev(21.5, 'gunship', 200, 1),
        ev(21.5, 'gunship', 520, 1),
        ev(23.0, 'drone', 260, 4, 48),
        warn(26.2),
        ev(28.6, 'boss', GAME_HEIGHT / 2, 1, 0, 0, GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 2,
      name: 'STAGE 2 — 화력 돌파',
      durationSec: 38,
      events: [
        ev(0.8, 'drone', 160, 5, 40),
        ev(2.6, 'turret', 240, 1),
        ev(2.6, 'turret', 480, 1),
        ev(5.0, 'gunship', 360, 1),
        ev(7.5, 'drone', 540, 5, -40),
        ev(10.0, 'cruiser', 240, 1),
        ev(12.5, 'cruiser', 480, 1),
        ev(16.5, 'gunship', 180, 1),
        ev(16.5, 'gunship', 540, 1),
        ev(19.0, 'turret', 360, 1),
        ev(21.5, 'drone', 200, 6, 45),
        warn(26.0),
        ev(28.4, 'boss', GAME_HEIGHT / 2, 1, 0, 0, GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 3,
      name: 'STAGE 3 — 고밀도 탄막 구역',
      durationSec: 40,
      events: [
        ev(0.8, 'gunship', 220, 1),
        ev(0.8, 'gunship', 500, 1),
        ev(3.5, 'drone', 360, 6, 35),
        ev(6.5, 'cruiser', 360, 1),
        ev(9.5, 'turret', 140, 1),
        ev(9.5, 'turret', 580, 1),
        ev(13.0, 'cruiser', 220, 1),
        ev(13.0, 'cruiser', 500, 1),
        ev(18.5, 'gunship', 360, 1),
        ev(21.0, 'drone', 160, 6, 45),
        warn(26.5),
        ev(29.0, 'boss', GAME_HEIGHT / 2, 1, 0, 0, GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 4,
      name: 'STAGE 4 — 엘리트 함대',
      durationSec: 40,
      events: [
        ev(0.8, 'cruiser', 240, 1),
        ev(2.0, 'cruiser', 480, 1),
        ev(6.0, 'gunship', 160, 1),
        ev(6.0, 'gunship', 360, 1),
        ev(6.0, 'gunship', 560, 1),
        ev(11.5, 'drone', 200, 6, 45),
        ev(14.5, 'cruiser', 360, 1),
        ev(18.0, 'turret', 150, 1),
        ev(18.0, 'turret', 570, 1),
        ev(21.5, 'gunship', 240, 1),
        ev(21.5, 'gunship', 480, 1),
        warn(26.5),
        ev(29.0, 'boss', GAME_HEIGHT / 2, 1, 0, 0, GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 5,
      name: 'STAGE 5 — 익스트림 코어',
      durationSec: 42,
      events: [
        ev(0.8, 'cruiser', 200, 1),
        ev(0.8, 'cruiser', 520, 1),
        ev(5.0, 'drone', 160, 6, 48),
        ev(8.0, 'gunship', 180, 1),
        ev(8.0, 'gunship', 360, 1),
        ev(8.0, 'gunship', 540, 1),
        ev(13.5, 'cruiser', 360, 1),
        ev(16.5, 'cruiser', 220, 1),
        ev(16.5, 'cruiser', 500, 1),
        ev(22.0, 'drone', 200, 7, 42),
        warn(27.0),
        ev(29.5, 'boss', GAME_HEIGHT / 2, 1, 0, 0, GAME_WIDTH + 100),
      ],
    },
  ];
}

export function loadStages(): StageDef[] {
  try {
    const raw = localStorage.getItem(STAGE_STORAGE_KEY);
    if (!raw) return createDefaultStages();
    const parsed = JSON.parse(raw) as StageDef[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return createDefaultStages();
  } catch {
    return createDefaultStages();
  }
}

export function saveStages(stages: StageDef[]): void {
  try {
    localStorage.setItem(STAGE_STORAGE_KEY, JSON.stringify(stages));
  } catch {
    // Ignore storage quota errors
  }
}

export function cloneStages(stages: StageDef[]): StageDef[] {
  return JSON.parse(JSON.stringify(stages)) as StageDef[];
}

export function createEnemyFromDef(
  id: number,
  def: MonsterDef,
  x: number,
  y: number,
  stageNumber = 1,
  forcedPatternSlot = 0,
): Enemy {
  const hpScale = 1 + (stageNumber - 1) * 0.45;
  const scoreScale = 1 + (stageNumber - 1) * 0.5;
  const baseHp = Math.max(1, Math.round(def.hp * hpScale));
  const phases = def.role === 'boss' ? Math.max(1, def.bossPhases) : 1;
  const phaseHp: number[] = [];
  for (let i = 0; i < phases; i++) {
    phaseHp.push(Math.round(baseHp * (1 + i * 0.25)));
  }

  return {
    id,
    kind: def.id,
    name: def.name,
    role: def.role,
    shape: def.shape,
    color: def.color,
    moveStyle: def.moveStyle,
    speed: def.speed,
    forcedPatternSlot,
    x,
    y,
    vx: -def.speed,
    vy: 0,
    baseY: y,
    radius: def.radius,
    hp: phaseHp[0],
    maxHp: phaseHp[0],
    score: Math.round(def.score * scoreScale),
    age: 0,
    fireTimer: 0.85,
    patternStep: 0,
    patternFrame: 0,
    activePatternIdx: 0,
    hitFlash: 0,
    phase: 0,
    maxPhases: phases,
    phaseHp,
    targetX: def.role === 'boss' ? GAME_WIDTH - 230 : GAME_WIDTH - 245,
    targetY: y,
  };
}
