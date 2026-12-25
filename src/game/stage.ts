import { GAME_HEIGHT, GAME_WIDTH, MAX_STAGES } from './constants';
import { MonsterDef, MonsterRole } from './monsterData';
import { Enemy } from './types';

export function getStageHpMultiplier(role: MonsterRole, stageNumber: number): number {
  const clamped = Math.max(1, Math.min(MAX_STAGES, stageNumber));
  const t = (clamped - 1) / (MAX_STAGES - 1); // 0.0 at Stage 1 -> 1.0 at Stage 10
  if (role === 'normal') {
    return 1.5 + 0.45 * t; // 1.50x -> 1.95x (< 2.0x)
  }
  if (role === 'elite') {
    return 3.0 + 1.8 * t; // 3.00x -> 4.80x (< 5.0x)
  }
  return 10.0 + 9.5 * t; // 10.0x -> 19.5x (< 20.0x)
}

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
  patternSlots: number[]; // e.g. [1, 2], [1, 2, 3], [1, 2, 3, 4]; empty = all enabled slots
}

export interface StageDef {
  stageNumber: number;
  name: string;
  durationSec: number;
  events: StageSpawnEvent[];
}

const STAGE_STORAGE_KEY = 'force_danmaku_stages_v4';

export function makeEventId(): string {
  return `ev_${Math.random().toString(36).slice(2, 8)}`;
}

function ev(
  time: number,
  monsterId: string,
  spawnY: number,
  count = 1,
  spacingY = 0,
  patternSlots: number[] = [1],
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
    patternSlots,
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
    patternSlots: [],
  };
}

export function createDefaultStages(): StageDef[] {
  return [
    {
      // STAGE 1 (50%): 일반 몬스터 중심 (패턴 1) + 보스 패턴 [1, 2] 반복
      stageNumber: 1,
      name: 'STAGE 1 — 외곽 초계선 (보스 P1~2)',
      durationSec: 36,
      events: [
        ev(1.2, 'drone', 200, 2, 48, [1]),
        ev(4.2, 'drone', 500, 2, -48, [1]),
        ev(7.5, 'turret', 200, 1, 0, [1]),
        ev(9.5, 'drone', 360, 2, 45, [1]),
        ev(12.5, 'gunship', 320, 1, 0, [1]),
        ev(15.5, 'drone', 180, 2, 50, [1]),
        ev(17.5, 'turret', 540, 1, 0, [1]),
        ev(20.0, 'gunship', 460, 1, 0, [1]),
        ev(22.8, 'turret', 240, 1, 0, [1]),
        ev(24.0, 'drone', 440, 3, 48, [1]),
        warn(26.8),
        ev(29.2, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2], GAME_WIDTH + 100),
      ],
    },
    {
      // STAGE 2 (60%): 정예 Cruiser 합류 + Gunship 패턴 [1, 2] + 보스 패턴 [1, 2, 3]
      stageNumber: 2,
      name: 'STAGE 2 — 화력 돌파 (보스 P1~3)',
      durationSec: 38,
      events: [
        ev(1.0, 'drone', 180, 3, 44, [1]),
        ev(3.8, 'turret', 220, 1, 0, [1]),
        ev(3.8, 'turret', 500, 1, 0, [1]),
        ev(6.8, 'gunship', 360, 1, 0, [1, 2]),
        ev(9.5, 'drone', 520, 3, -44, [1]),
        ev(12.5, 'cruiser', 260, 1, 0, [1]),
        ev(15.8, 'gunship', 480, 1, 0, [1, 2]),
        ev(18.2, 'drone', 220, 3, 46, [1]),
        ev(20.8, 'cruiser', 440, 1, 0, [1]),
        ev(23.0, 'turret', 160, 1, 0, [1]),
        ev(23.0, 'gunship', 360, 1, 0, [1, 2]),
        ev(24.5, 'drone', 480, 3, -44, [1]),
        warn(26.8),
        ev(29.2, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3], GAME_WIDTH + 100),
      ],
    },
    {
      // STAGE 3 (70%): 정예 Cruiser 패턴 [1, 2] 해금 + 보스 패턴 [1, 2, 3, 4]
      stageNumber: 3,
      name: 'STAGE 3 — 고밀도 탄막 구역 (보스 P1~4)',
      durationSec: 40,
      events: [
        ev(1.0, 'gunship', 240, 1, 0, [1, 2]),
        ev(1.0, 'drone', 480, 3, -40, [1]),
        ev(4.2, 'drone', 200, 3, 44, [1]),
        ev(7.2, 'cruiser', 360, 1, 0, [1, 2]),
        ev(10.2, 'turret', 150, 1, 0, [1]),
        ev(10.2, 'turret', 570, 1, 0, [1]),
        ev(13.2, 'gunship', 220, 1, 0, [1, 2]),
        ev(13.2, 'gunship', 500, 1, 0, [1, 2]),
        ev(16.2, 'drone', 320, 4, 42, [1]),
        ev(19.2, 'cruiser', 240, 1, 0, [1, 2]),
        ev(19.2, 'cruiser', 480, 1, 0, [2]),
        ev(22.5, 'gunship', 360, 1, 0, [1, 2]),
        ev(22.5, 'drone', 180, 4, 48, [1]),
        warn(26.8),
        ev(29.2, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      // STAGE 4 (80%): 엘리트 편대 + 보스 패턴 [1, 2, 3, 4]
      stageNumber: 4,
      name: 'STAGE 4 — 엘리트 함대 (보스 P1~4)',
      durationSec: 40,
      events: [
        ev(0.9, 'cruiser', 240, 1, 0, [1, 2]),
        ev(0.9, 'drone', 480, 4, -40, [1]),
        ev(4.0, 'gunship', 180, 1, 0, [1, 2]),
        ev(4.0, 'gunship', 540, 1, 0, [2]),
        ev(7.2, 'drone', 200, 4, 45, [1]),
        ev(10.0, 'cruiser', 360, 1, 0, [1, 2]),
        ev(10.0, 'turret', 140, 1, 0, [1]),
        ev(10.0, 'turret', 580, 1, 0, [1]),
        ev(13.5, 'gunship', 220, 1, 0, [1, 2]),
        ev(13.5, 'gunship', 360, 1, 0, [2]),
        ev(13.5, 'gunship', 500, 1, 0, [1, 2]),
        ev(17.2, 'drone', 460, 4, -44, [1]),
        ev(20.2, 'cruiser', 220, 1, 0, [1, 2]),
        ev(20.2, 'cruiser', 500, 1, 0, [1, 2]),
        ev(23.2, 'drone', 240, 4, 46, [1]),
        warn(26.8),
        ev(29.2, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      // STAGE 5 (90%): 익스트림 코어 + 보스 패턴 [1, 2, 3, 4]
      stageNumber: 5,
      name: 'STAGE 5 — 익스트림 코어 (보스 P1~4)',
      durationSec: 42,
      events: [
        ev(0.8, 'cruiser', 200, 1, 0, [1, 2]),
        ev(0.8, 'cruiser', 520, 1, 0, [2, 1]),
        ev(4.0, 'drone', 170, 5, 46, [1]),
        ev(7.2, 'gunship', 180, 1, 0, [1, 2]),
        ev(7.2, 'gunship', 360, 1, 0, [2]),
        ev(7.2, 'gunship', 540, 1, 0, [1, 2]),
        ev(10.8, 'turret', 140, 1, 0, [1]),
        ev(10.8, 'turret', 580, 1, 0, [1]),
        ev(10.8, 'drone', 340, 4, 40, [1]),
        ev(14.2, 'cruiser', 360, 1, 0, [1, 2]),
        ev(17.0, 'cruiser', 220, 1, 0, [1, 2]),
        ev(17.0, 'cruiser', 500, 1, 0, [1, 2]),
        ev(20.2, 'gunship', 200, 1, 0, [1, 2]),
        ev(20.2, 'gunship', 520, 1, 0, [1, 2]),
        ev(20.2, 'drone', 280, 5, 42, [1]),
        ev(23.5, 'drone', 520, 4, -45, [1]),
        warn(27.0),
        ev(29.5, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 6,
      name: 'STAGE 6 — 밤의 황동 회랑',
      durationSec: 42,
      events: [
        ev(0.8, 'gunship', 200, 1, 0, [1, 2]),
        ev(0.8, 'gunship', 520, 1, 0, [2, 1]),
        ev(3.8, 'drone', 180, 5, 45, [1]),
        ev(7.0, 'cruiser', 240, 1, 0, [1, 2]),
        ev(7.0, 'cruiser', 480, 1, 0, [2, 1]),
        ev(11.5, 'turret', 130, 1, 0, [1]),
        ev(11.5, 'turret', 590, 1, 0, [1]),
        ev(14.0, 'gunship', 360, 1, 0, [1, 2]),
        ev(17.2, 'cruiser', 200, 1, 0, [1, 2]),
        ev(17.2, 'cruiser', 520, 1, 0, [1, 2]),
        ev(21.0, 'drone', 240, 5, 44, [1]),
        ev(23.8, 'gunship', 220, 1, 0, [1, 2]),
        ev(23.8, 'gunship', 500, 1, 0, [2]),
        warn(27.2),
        ev(29.6, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 7,
      name: 'STAGE 7 — 붉은 황혼의 경계',
      durationSec: 42,
      events: [
        ev(0.8, 'cruiser', 360, 1, 0, [1, 2]),
        ev(2.5, 'drone', 150, 5, 46, [1]),
        ev(5.5, 'gunship', 180, 1, 0, [1, 2]),
        ev(5.5, 'gunship', 540, 1, 0, [1, 2]),
        ev(9.5, 'cruiser', 220, 1, 0, [1, 2]),
        ev(9.5, 'cruiser', 500, 1, 0, [2, 1]),
        ev(14.0, 'turret', 160, 1, 0, [1]),
        ev(14.0, 'turret', 360, 1, 0, [1]),
        ev(14.0, 'turret', 560, 1, 0, [1]),
        ev(17.5, 'gunship', 240, 1, 0, [1, 2]),
        ev(17.5, 'gunship', 480, 1, 0, [1, 2]),
        ev(21.0, 'cruiser', 360, 1, 0, [1, 2]),
        ev(23.5, 'drone', 520, 5, -45, [1]),
        warn(27.2),
        ev(29.6, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 8,
      name: 'STAGE 8 — 심야의 마녀 함대',
      durationSec: 42,
      events: [
        ev(0.8, 'cruiser', 200, 1, 0, [1, 2]),
        ev(0.8, 'cruiser', 520, 1, 0, [2, 1]),
        ev(4.2, 'gunship', 180, 1, 0, [1, 2]),
        ev(4.2, 'gunship', 360, 1, 0, [2]),
        ev(4.2, 'gunship', 540, 1, 0, [1, 2]),
        ev(8.5, 'drone', 200, 6, 44, [1]),
        ev(12.0, 'cruiser', 360, 1, 0, [1, 2]),
        ev(15.2, 'cruiser', 200, 1, 0, [1, 2]),
        ev(15.2, 'cruiser', 520, 1, 0, [1, 2]),
        ev(19.5, 'turret', 140, 1, 0, [1]),
        ev(19.5, 'turret', 580, 1, 0, [1]),
        ev(22.0, 'gunship', 240, 1, 0, [1, 2]),
        ev(22.0, 'gunship', 480, 1, 0, [1, 2]),
        warn(27.2),
        ev(29.6, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 9,
      name: 'STAGE 9 — 붕괴 직전의 중간계',
      durationSec: 44,
      events: [
        ev(0.8, 'gunship', 160, 1, 0, [1, 2]),
        ev(0.8, 'gunship', 360, 1, 0, [2]),
        ev(0.8, 'gunship', 560, 1, 0, [1, 2]),
        ev(4.5, 'cruiser', 220, 1, 0, [1, 2]),
        ev(4.5, 'cruiser', 500, 1, 0, [2, 1]),
        ev(9.0, 'drone', 180, 6, 46, [1]),
        ev(12.5, 'cruiser', 180, 1, 0, [1, 2]),
        ev(12.5, 'cruiser', 360, 1, 0, [2, 1]),
        ev(12.5, 'cruiser', 540, 1, 0, [1, 2]),
        ev(18.0, 'gunship', 220, 1, 0, [1, 2]),
        ev(18.0, 'gunship', 500, 1, 0, [1, 2]),
        ev(21.5, 'turret', 140, 1, 0, [1]),
        ev(21.5, 'turret', 580, 1, 0, [1]),
        ev(23.5, 'drone', 520, 5, -45, [1]),
        warn(27.5),
        ev(30.0, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
      ],
    },
    {
      stageNumber: 10,
      name: 'FINAL STAGE 10 — 상·하계 충돌점',
      durationSec: 46,
      events: [
        ev(0.8, 'cruiser', 200, 1, 0, [1, 2]),
        ev(0.8, 'cruiser', 520, 1, 0, [2, 1]),
        ev(4.5, 'gunship', 160, 1, 0, [1, 2]),
        ev(4.5, 'gunship', 360, 1, 0, [2]),
        ev(4.5, 'gunship', 560, 1, 0, [1, 2]),
        ev(9.0, 'cruiser', 360, 1, 0, [1, 2]),
        ev(12.0, 'drone', 180, 6, 46, [1]),
        ev(15.5, 'cruiser', 220, 1, 0, [1, 2]),
        ev(15.5, 'cruiser', 500, 1, 0, [2, 1]),
        ev(20.0, 'gunship', 200, 1, 0, [1, 2]),
        ev(20.0, 'gunship', 520, 1, 0, [1, 2]),
        ev(23.5, 'cruiser', 360, 1, 0, [1, 2]),
        warn(28.0),
        ev(30.6, 'boss', GAME_HEIGHT / 2, 1, 0, [1, 2, 3, 4], GAME_WIDTH + 100),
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
  allowedPatternSlots: number[] = [],
): Enemy {
  const hpScale = getStageHpMultiplier(def.role, stageNumber);
  const scoreScale = 1 + (stageNumber - 1) * 0.4;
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
    allowedPatternSlots: [...allowedPatternSlots],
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
