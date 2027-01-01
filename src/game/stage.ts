import { BalanceConfig, computeRoleHpMultiplier, createDefaultBalance } from './balanceData';
import { GAME_HEIGHT, GAME_WIDTH, toRomanNumeral } from './constants';
import { MonsterDef, MonsterRole } from './monsterData';
import { Enemy } from './types';

export function getStageHpMultiplier(
  role: MonsterRole,
  stageNumber: number,
  balance: BalanceConfig = createDefaultBalance(),
): number {
  return computeRoleHpMultiplier(role, stageNumber, balance);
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

const STAGE_STORAGE_KEY = 'force_danmaku_stages_v7';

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

function buildExtendedPageEvents(
  act1: StageSpawnEvent[],
  bossSlots: number[],
  phaseNumber: number,
): StageSpawnEvent[] {
  // Tight 2m 26s Escalating Phase Arc (5 distinct intensity acts -> Final 30s Rush -> Boss!):
  // Act 0 (0:00~0:27): Warm-up / Scouting
  // Act 1 (0:27~0:54): Mirrored Lanes + Mid Elite Anchor
  // Act 2 (0:54~1:21): Pressure Rise (upgraded pattern slots + tighter cadence)
  // Act 3 (1:21~1:48): Heavy Push (extra drones + dual flank pressure)
  // Act 4 (1:48~2:18): FINAL 30s RUSH! (dense swarm + elite pincer before Boss!)
  // 2:22 Boss Warning -> 2:26 Boss Arrival
  const events: StageSpawnEvent[] = [];
  const actOffsets = [0, 27, 54, 81, 108];
  const actTimeScales = [1.0, 0.98, 0.94, 0.9, 0.84];

  for (let b = 0; b < actOffsets.length; b++) {
    const offset = actOffsets[b];
    const timeScale = actTimeScales[b];
    const mirror = b % 2 === 1;
    const isFinalRush = b === 4;

    for (const e of act1) {
      const t = Number((offset + e.time * timeScale).toFixed(1));
      if (t > 138) continue;
      const yPos = mirror
        ? Math.max(80, Math.min(GAME_HEIGHT - 80, GAME_HEIGHT - e.spawnY))
        : e.spawnY;
      const upgradedSlots =
        (e.monsterId === 'gunship' || e.monsterId === 'cruiser') && (phaseNumber >= 2 || b >= 2)
          ? [1, 2]
          : e.patternSlots;
      const extraCount = isFinalRush && e.monsterId === 'drone' ? 2 : b >= 3 && e.monsterId === 'drone' ? 1 : 0;
      events.push({
        ...e,
        id: makeEventId(),
        time: t,
        spawnY: yPos,
        spacingY: mirror ? -e.spacingY : e.spacingY,
        count: e.count + extraCount,
        patternSlots: upgradedSlots,
      });
    }

    // Mid-act escalating elite anchors
    if (b === 1) {
      events.push(ev(Number((offset + 21.0).toFixed(1)), phaseNumber >= 2 ? 'cruiser' : 'gunship', 360, 1, 0, [1, 2]));
    } else if (b === 3) {
      events.push(ev(Number((offset + 19.5).toFixed(1)), 'gunship', 220, 1, 0, [1, 2]));
      events.push(ev(Number((offset + 22.5).toFixed(1)), phaseNumber >= 2 ? 'cruiser' : 'gunship', 500, 1, 0, [1, 2]));
    } else if (isFinalRush) {
      // Climax Final 30s Rush pincer waves!
      events.push(ev(112.0, 'drone', 170, 4, 42, [1]));
      events.push(ev(116.5, 'gunship', 240, 1, 0, [1, 2]));
      events.push(ev(121.0, 'drone', 550, 4, -42, [1]));
      events.push(ev(126.0, phaseNumber >= 2 ? 'cruiser' : 'gunship', 480, 1, 0, [1, 2]));
      events.push(ev(131.5, 'cruiser', 360, 1, 0, [1, 2]));
      events.push(ev(134.0, 'drone', 220, 3, 120, [1]));
    }
  }

  // Brief 4s calm breath -> Boss Warning (142s / 2:22) -> Boss Arrival (146s / 2:26)
  events.push(warn(142.0));
  events.push(ev(146.0, 'boss', GAME_HEIGHT / 2, 1, 0, bossSlots, GAME_WIDTH + 100));

  events.sort((a, b) => a.time - b.time);
  return events;
}

export function createDefaultStages(): StageDef[] {
  return [
    {
      stageNumber: 1,
      name: `PHASE ${toRomanNumeral(1)} — 위 세계의 마을 (보스 P1~2)`,
      durationSec: 340,
      events: buildExtendedPageEvents(
        [
          ev(1.4, 'drone', 200, 2, 48, [1]),
          ev(4.8, 'drone', 500, 2, -48, [1]),
          ev(8.2, 'turret', 200, 1, 0, [1]),
          ev(10.6, 'drone', 360, 2, 45, [1]),
          ev(13.8, 'gunship', 320, 1, 0, [1]),
          ev(17.0, 'drone', 180, 2, 50, [1]),
          ev(19.2, 'turret', 540, 1, 0, [1]),
          ev(21.8, 'gunship', 460, 1, 0, [1]),
          ev(24.0, 'drone', 440, 3, 48, [1]),
        ],
        [1, 2],
        1,
      ),
    },
    {
      stageNumber: 2,
      name: `PHASE ${toRomanNumeral(2)} — 아래 세계의 마을 (보스 P1~3)`,
      durationSec: 340,
      events: buildExtendedPageEvents(
        [
          ev(1.2, 'drone', 180, 3, 44, [1]),
          ev(4.2, 'turret', 220, 1, 0, [1]),
          ev(4.2, 'turret', 500, 1, 0, [1]),
          ev(7.4, 'gunship', 360, 1, 0, [1, 2]),
          ev(10.4, 'drone', 520, 3, -44, [1]),
          ev(13.5, 'cruiser', 260, 1, 0, [1]),
          ev(16.8, 'gunship', 480, 1, 0, [1, 2]),
          ev(19.5, 'drone', 220, 3, 46, [1]),
          ev(22.2, 'cruiser', 440, 1, 0, [1]),
          ev(24.2, 'turret', 160, 1, 0, [1]),
        ],
        [1, 2, 3],
        2,
      ),
    },
    {
      stageNumber: 3,
      name: `PHASE ${toRomanNumeral(3)} — 어두운 밤 하늘 (보스 P1~4)`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.2, 'gunship', 240, 1, 0, [1, 2]),
          ev(1.2, 'drone', 480, 3, -40, [1]),
          ev(4.6, 'drone', 200, 3, 44, [1]),
          ev(7.8, 'cruiser', 360, 1, 0, [1, 2]),
          ev(11.0, 'turret', 150, 1, 0, [1]),
          ev(11.0, 'turret', 570, 1, 0, [1]),
          ev(14.2, 'gunship', 220, 1, 0, [1, 2]),
          ev(14.2, 'gunship', 500, 1, 0, [1, 2]),
          ev(17.6, 'drone', 320, 4, 42, [1]),
          ev(20.8, 'cruiser', 240, 1, 0, [1, 2]),
          ev(23.5, 'gunship', 360, 1, 0, [1, 2]),
        ],
        [1, 2, 3, 4],
        3,
      ),
    },
    {
      stageNumber: 4,
      name: `PHASE ${toRomanNumeral(4)} — 충돌 직전의 두 세계`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'cruiser', 240, 1, 0, [1, 2]),
          ev(1.0, 'drone', 480, 4, -40, [1]),
          ev(4.4, 'gunship', 180, 1, 0, [1, 2]),
          ev(4.4, 'gunship', 540, 1, 0, [2]),
          ev(7.8, 'drone', 200, 4, 45, [1]),
          ev(11.0, 'cruiser', 360, 1, 0, [1, 2]),
          ev(11.0, 'turret', 140, 1, 0, [1]),
          ev(11.0, 'turret', 580, 1, 0, [1]),
          ev(14.8, 'gunship', 220, 1, 0, [1, 2]),
          ev(14.8, 'gunship', 500, 1, 0, [1, 2]),
          ev(18.5, 'drone', 460, 4, -44, [1]),
          ev(21.8, 'cruiser', 220, 1, 0, [1, 2]),
          ev(21.8, 'cruiser', 500, 1, 0, [1, 2]),
        ],
        [1, 2, 3, 4],
        4,
      ),
    },
    {
      stageNumber: 5,
      name: `PHASE ${toRomanNumeral(5)} — 익스트림 코어`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'cruiser', 200, 1, 0, [1, 2]),
          ev(1.0, 'cruiser', 520, 1, 0, [2, 1]),
          ev(4.6, 'drone', 170, 5, 46, [1]),
          ev(8.2, 'gunship', 180, 1, 0, [1, 2]),
          ev(8.2, 'gunship', 360, 1, 0, [2]),
          ev(8.2, 'gunship', 540, 1, 0, [1, 2]),
          ev(12.2, 'turret', 140, 1, 0, [1]),
          ev(12.2, 'turret', 580, 1, 0, [1]),
          ev(15.6, 'cruiser', 360, 1, 0, [1, 2]),
          ev(19.0, 'cruiser', 220, 1, 0, [1, 2]),
          ev(19.0, 'cruiser', 500, 1, 0, [1, 2]),
          ev(22.6, 'drone', 280, 5, 42, [1]),
        ],
        [1, 2, 3, 4],
        5,
      ),
    },
    {
      stageNumber: 6,
      name: `PHASE ${toRomanNumeral(6)} — 밤의 황동 회랑`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'gunship', 200, 1, 0, [1, 2]),
          ev(1.0, 'gunship', 520, 1, 0, [2, 1]),
          ev(4.4, 'drone', 180, 5, 45, [1]),
          ev(8.0, 'cruiser', 240, 1, 0, [1, 2]),
          ev(8.0, 'cruiser', 480, 1, 0, [2, 1]),
          ev(12.4, 'turret', 130, 1, 0, [1]),
          ev(12.4, 'turret', 590, 1, 0, [1]),
          ev(15.6, 'gunship', 360, 1, 0, [1, 2]),
          ev(19.0, 'cruiser', 200, 1, 0, [1, 2]),
          ev(19.0, 'cruiser', 520, 1, 0, [1, 2]),
          ev(22.8, 'drone', 240, 5, 44, [1]),
        ],
        [1, 2, 3, 4],
        6,
      ),
    },
    {
      stageNumber: 7,
      name: `PHASE ${toRomanNumeral(7)} — 붉은 황혼의 경계`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'cruiser', 360, 1, 0, [1, 2]),
          ev(3.2, 'drone', 150, 5, 46, [1]),
          ev(6.6, 'gunship', 180, 1, 0, [1, 2]),
          ev(6.6, 'gunship', 540, 1, 0, [1, 2]),
          ev(10.8, 'cruiser', 220, 1, 0, [1, 2]),
          ev(10.8, 'cruiser', 500, 1, 0, [2, 1]),
          ev(15.2, 'turret', 160, 1, 0, [1]),
          ev(15.2, 'turret', 360, 1, 0, [1]),
          ev(15.2, 'turret', 560, 1, 0, [1]),
          ev(19.0, 'gunship', 240, 1, 0, [1, 2]),
          ev(19.0, 'gunship', 480, 1, 0, [1, 2]),
          ev(22.8, 'cruiser', 360, 1, 0, [1, 2]),
        ],
        [1, 2, 3, 4],
        7,
      ),
    },
    {
      stageNumber: 8,
      name: `PHASE ${toRomanNumeral(8)} — 심야의 마녀 함대`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'cruiser', 200, 1, 0, [1, 2]),
          ev(1.0, 'cruiser', 520, 1, 0, [2, 1]),
          ev(4.8, 'gunship', 180, 1, 0, [1, 2]),
          ev(4.8, 'gunship', 360, 1, 0, [2]),
          ev(4.8, 'gunship', 540, 1, 0, [1, 2]),
          ev(9.2, 'drone', 200, 6, 44, [1]),
          ev(13.2, 'cruiser', 360, 1, 0, [1, 2]),
          ev(16.8, 'cruiser', 200, 1, 0, [1, 2]),
          ev(16.8, 'cruiser', 520, 1, 0, [1, 2]),
          ev(20.8, 'turret', 140, 1, 0, [1]),
          ev(20.8, 'turret', 580, 1, 0, [1]),
          ev(23.2, 'gunship', 240, 1, 0, [1, 2]),
        ],
        [1, 2, 3, 4],
        8,
      ),
    },
    {
      stageNumber: 9,
      name: `PHASE ${toRomanNumeral(9)} — 붕괴 직전의 중간계`,
      durationSec: 345,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'gunship', 160, 1, 0, [1, 2]),
          ev(1.0, 'gunship', 360, 1, 0, [2]),
          ev(1.0, 'gunship', 560, 1, 0, [1, 2]),
          ev(5.0, 'cruiser', 220, 1, 0, [1, 2]),
          ev(5.0, 'cruiser', 500, 1, 0, [2, 1]),
          ev(9.6, 'drone', 180, 6, 46, [1]),
          ev(13.6, 'cruiser', 180, 1, 0, [1, 2]),
          ev(13.6, 'cruiser', 360, 1, 0, [2, 1]),
          ev(13.6, 'cruiser', 540, 1, 0, [1, 2]),
          ev(18.8, 'gunship', 220, 1, 0, [1, 2]),
          ev(18.8, 'gunship', 500, 1, 0, [1, 2]),
          ev(22.6, 'turret', 140, 1, 0, [1]),
          ev(22.6, 'turret', 580, 1, 0, [1]),
        ],
        [1, 2, 3, 4],
        9,
      ),
    },
    {
      stageNumber: 10,
      name: `FINAL PHASE ${toRomanNumeral(10)} — 상·하계 충돌점`,
      durationSec: 350,
      events: buildExtendedPageEvents(
        [
          ev(1.0, 'cruiser', 200, 1, 0, [1, 2]),
          ev(1.0, 'cruiser', 520, 1, 0, [2, 1]),
          ev(5.0, 'gunship', 160, 1, 0, [1, 2]),
          ev(5.0, 'gunship', 360, 1, 0, [2]),
          ev(5.0, 'gunship', 560, 1, 0, [1, 2]),
          ev(9.8, 'cruiser', 360, 1, 0, [1, 2]),
          ev(13.2, 'drone', 180, 6, 46, [1]),
          ev(16.8, 'cruiser', 220, 1, 0, [1, 2]),
          ev(16.8, 'cruiser', 500, 1, 0, [2, 1]),
          ev(21.0, 'gunship', 200, 1, 0, [1, 2]),
          ev(21.0, 'gunship', 520, 1, 0, [1, 2]),
          ev(23.8, 'cruiser', 360, 1, 0, [1, 2]),
        ],
        [1, 2, 3, 4],
        10,
      ),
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
  balance: BalanceConfig = createDefaultBalance(),
): Enemy {
  const hpScale = getStageHpMultiplier(def.role, stageNumber, balance);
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
    transformTimer: 0,
    transformDuration: 2.2,
    targetX: def.role === 'boss' ? GAME_WIDTH - 230 : GAME_WIDTH - 245,
    targetY: y,
  };
}
