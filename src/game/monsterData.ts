export type MonsterRole = 'normal' | 'elite' | 'boss';

export type MonsterShape =
  | 'chevron'
  | 'diamond'
  | 'gunship'
  | 'octastar'
  | 'boss_hex'
  | 'triangle'
  | 'hexagon';

export type MonsterMoveStyle =
  | 'straight'
  | 'sine'
  | 'hover_sine'
  | 'cruiser_weave'
  | 'boss_oscillate';

export interface MonsterDef {
  id: string;
  name: string;
  role: MonsterRole;
  shape: MonsterShape;
  color: string;
  radius: number;
  hp: number;
  score: number;
  moveStyle: MonsterMoveStyle;
  speed: number;
  bossPhases: number; // Only used when role === 'boss' (>= 1)
}

const MONSTER_STORAGE_KEY = 'force_danmaku_monsters_v2';

export const MONSTER_SHAPES: { value: MonsterShape; label: string }[] = [
  { value: 'chevron', label: '화살촉 (Chevron)' },
  { value: 'diamond', label: '다이아몬드 (Diamond)' },
  { value: 'gunship', label: '건쉽 (Gunship)' },
  { value: 'octastar', label: '팔각성 (Octastar)' },
  { value: 'boss_hex', label: '보스 장갑 (Boss Hex)' },
  { value: 'triangle', label: '삼각 요격기 (Triangle)' },
  { value: 'hexagon', label: '육각 코어 (Hexagon)' },
];

export const MONSTER_MOVE_STYLES: { value: MonsterMoveStyle; label: string }[] = [
  { value: 'straight', label: '직진 (Straight)' },
  { value: 'sine', label: '사인파 이동 (Sine Wave)' },
  { value: 'hover_sine', label: '전진 후 정지·상하 (Hover)' },
  { value: 'cruiser_weave', label: '순양함 체공 후 이탈 (Cruiser)' },
  { value: 'boss_oscillate', label: '보스 중앙 체공·왕복 (Boss)' },
];

export function createDefaultMonsters(): MonsterDef[] {
  return [
    {
      id: 'drone',
      name: 'Drone (드론)',
      role: 'normal',
      shape: 'chevron',
      color: '#ec4899',
      radius: 16,
      hp: 20,
      score: 300,
      moveStyle: 'sine',
      speed: 235,
      bossPhases: 1,
    },
    {
      id: 'turret',
      name: 'Turret (터렛)',
      role: 'normal',
      shape: 'diamond',
      color: '#f59e0b',
      radius: 22,
      hp: 72,
      score: 800,
      moveStyle: 'straight',
      speed: 115,
      bossPhases: 1,
    },
    {
      id: 'gunship',
      name: 'Gunship (건쉽)',
      role: 'elite',
      shape: 'gunship',
      color: '#06b6d4',
      radius: 28,
      hp: 145,
      score: 1600,
      moveStyle: 'hover_sine',
      speed: 130,
      bossPhases: 1,
    },
    {
      id: 'cruiser',
      name: 'Cruiser (순양함)',
      role: 'elite',
      shape: 'octastar',
      color: '#8b5cf6',
      radius: 38,
      hp: 340,
      score: 4000,
      moveStyle: 'cruiser_weave',
      speed: 120,
      bossPhases: 1,
    },
    {
      id: 'boss',
      name: 'Boss (AEGIS-01)',
      role: 'boss',
      shape: 'boss_hex',
      color: '#e11d48',
      radius: Math.round(56 * 1.5),
      hp: 1150,
      score: 25000,
      moveStyle: 'boss_oscillate',
      speed: 120,
      bossPhases: 2,
    },
  ];
}

export function loadMonsters(): MonsterDef[] {
  try {
    const raw = localStorage.getItem(MONSTER_STORAGE_KEY);
    if (!raw) return createDefaultMonsters();
    const parsed = JSON.parse(raw) as MonsterDef[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return createDefaultMonsters();
  } catch {
    return createDefaultMonsters();
  }
}

export function saveMonsters(monsters: MonsterDef[]): void {
  try {
    localStorage.setItem(MONSTER_STORAGE_KEY, JSON.stringify(monsters));
  } catch {
    // Ignore storage quota errors
  }
}

export function cloneMonsters(monsters: MonsterDef[]): MonsterDef[] {
  return JSON.parse(JSON.stringify(monsters)) as MonsterDef[];
}

export function makeCustomMonsterId(): string {
  return `mob_${Math.random().toString(36).slice(2, 7)}`;
}
