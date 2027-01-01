import { WitchId } from './types';

export type AccountUpgradeId =
  | 'maxLife'
  | 'revive'
  | 'droneCount'
  | 'attackPower'
  | 'slotSpeed'
  | 'coinGreed'
  | 'moveSpeed';

export interface AccountUpgradeDef {
  id: AccountUpgradeId;
  icon: string;
  title: string;
  desc: string;
  maxLevel: number;
  costs: number[];
  formatValue: (level: number) => string;
}

export interface WitchMetaDef {
  id: WitchId;
  code: string;
  name: string;
  tag: string;
  desc: string;
  accent: string;
  unlockCost: number; // 0 = unlocked by default
  maxLevel: number;
}

export interface MetaProgress {
  coins: number;
  totalExp: number;
  accountUpgrades: Record<AccountUpgradeId, number>;
  unlockedWitches: WitchId[];
  witchLevels: Record<WitchId, number>;
  singleWitchMigrated?: boolean;
}

const META_STORAGE_KEY = 'force_danmaku_meta_v1';

export const ACCOUNT_UPGRADE_DEFS: AccountUpgradeDef[] = [
  {
    id: 'maxLife',
    icon: '❤️',
    title: '최대 생명력',
    desc: '1→2→3단계 완성마다 시작 라이프 +1 (3Lv·6Lv)',
    maxLevel: 6,
    costs: [75, 130, 200, 300, 440, 620],
    formatValue: (lv) => {
      const bonus = Math.floor(lv / 3);
      const step = lv % 3;
      return lv >= 6 ? `+${bonus} LIFE (MAX)` : `+${bonus} LIFE (단계 ${step}/3)`;
    },
  },
  {
    id: 'revive',
    icon: '🕊️',
    title: '불사조의 부활',
    desc: '치명타 사망 시 1회 부활 + 화면 탄막 전체 소거 + 3.2초 무적',
    maxLevel: 1,
    costs: [320],
    formatValue: (lv) => (lv >= 1 ? '1회 부활 활성 (MAX)' : '미해금 (0회)'),
  },
  {
    id: 'droneCount',
    icon: '🛸',
    title: '드론 편대 증설',
    desc: '1→2→3단계 완성마다 슬롯 드론 +1기 (기본 2기)',
    maxLevel: 6,
    costs: [70, 125, 190, 280, 410, 580],
    formatValue: (lv) => {
      const total = 2 + Math.floor(lv / 3);
      const step = lv % 3;
      return lv >= 6 ? `${total}기 출격 (MAX)` : `${total}기 출격 (조각 ${step}/3)`;
    },
  },
  {
    id: 'attackPower',
    icon: '⚔️',
    title: '기초 화력 강화',
    desc: '모든 마녀의 공격 데미지 +10%/Lv',
    maxLevel: 5,
    costs: [80, 160, 280, 450, 700],
    formatValue: (lv) => `+${lv * 10}% DMG`,
  },
  {
    id: 'slotSpeed',
    icon: '⚙️',
    title: '크로노 슬롯 가속',
    desc: '크로노 슬롯 충전 속도 +12%/Lv',
    maxLevel: 5,
    costs: [90, 180, 300, 480, 750],
    formatValue: (lv) => `+${lv * 12}% CHARGE`,
  },
  {
    id: 'coinGreed',
    icon: '🪙',
    title: '황금 수집술',
    desc: '전투 코인 획득량 +20%/Lv',
    maxLevel: 5,
    costs: [100, 200, 350, 550, 850],
    formatValue: (lv) => `+${lv * 20}% COINS`,
  },
  {
    id: 'moveSpeed',
    icon: '🪶',
    title: '비행 기동력',
    desc: '빗자루 이동 속도 +6%/Lv',
    maxLevel: 5,
    costs: [70, 140, 240, 380, 600],
    formatValue: (lv) => `+${lv * 6}% SPD`,
  },
];

export const WITCH_META_DEFS: WitchMetaDef[] = [
  {
    id: 'witch_a',
    code: 'A',
    name: 'A 마녀 (클라라)',
    tag: 'TYPE A · SPREAD',
    desc: '성장할수록 넓어지는 부채꼴 확산탄\n최대 20발 동시 발사',
    accent: '#fbbf24',
    unlockCost: 0,
    maxLevel: 10,
  },
  {
    id: 'witch_b',
    code: 'B',
    name: 'B 마녀 (벨라)',
    tag: 'TYPE B · LINEAR + LASER',
    desc: '직선 밀집탄 + 성장 시 곡선 유도 레이저\n안정적인 집중 화력형',
    accent: '#38bdf8',
    unlockCost: 120,
    maxLevel: 10,
  },
  {
    id: 'witch_c',
    code: 'C',
    name: 'C 마녀 (루나)',
    tag: 'TYPE C · TWIN SPIRAL',
    desc: '조준 방향으로 교차하며 뻗어나가는\n보랏빛 쌍둥이 파동탄 특화형',
    accent: '#c084fc',
    unlockCost: 250,
    maxLevel: 10,
  },
  {
    id: 'witch_d',
    code: 'D',
    name: 'D 마녀 (노바)',
    tag: 'TYPE D · PIERCING NOVA',
    desc: '적 무리를 꿰뚫고 다단 타격하는\n대형 관통 진홍 마력포',
    accent: '#fb7185',
    unlockCost: 500,
    maxLevel: 10,
  },
];

export function createDefaultMeta(): MetaProgress {
  return {
    coins: 0,
    totalExp: 0,
    accountUpgrades: {
      maxLife: 0,
      revive: 0,
      droneCount: 0,
      attackPower: 0,
      slotSpeed: 0,
      coinGreed: 0,
      moveSpeed: 0,
    },
    unlockedWitches: ['witch_a'],
    witchLevels: {
      witch_a: 1,
      witch_b: 1,
      witch_c: 1,
      witch_d: 1,
    },
    singleWitchMigrated: true,
  };
}

export function loadMetaProgress(): MetaProgress {
  const def = createDefaultMeta();
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    const levels = { ...def.witchLevels, ...(parsed.witchLevels ?? {}) };
    let unlocked = Array.isArray(parsed.unlockedWitches)
      ? Array.from(new Set<WitchId>(['witch_a', ...parsed.unlockedWitches]))
      : ['witch_a' as WitchId];
    // One-time migration: Witch B now unlocks via Coins (unless already leveled up by player)
    if (!parsed.singleWitchMigrated && (levels.witch_b ?? 1) <= 1) {
      unlocked = unlocked.filter((id) => id !== 'witch_b');
    }
    const result: MetaProgress = {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
      totalExp: typeof parsed.totalExp === 'number' && Number.isFinite(parsed.totalExp) ? Math.max(0, Math.floor(parsed.totalExp)) : 0,
      accountUpgrades: { ...def.accountUpgrades, ...(parsed.accountUpgrades ?? {}) },
      unlockedWitches: unlocked,
      witchLevels: levels,
      singleWitchMigrated: true,
    };
    if (!parsed.singleWitchMigrated) {
      saveMetaProgress(result);
    }
    return result;
  } catch {
    return def;
  }
}

export function saveMetaProgress(meta: MetaProgress): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAccountLevelInfo(totalExp: number): {
  level: number;
  currentXp: number;
  nextXp: number;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalExp));
  while (true) {
    const needed = 120 + (level - 1) * 80;
    if (remaining < needed) {
      return { level, currentXp: remaining, nextXp: needed };
    }
    remaining -= needed;
    level += 1;
  }
}

export function getBonusLives(maxLifeUpgradeLevel: number): number {
  return Math.floor(Math.max(0, maxLifeUpgradeLevel) / 3);
}

export function getSlotDroneCount(droneUpgradeLevel: number): number {
  return 2 + Math.floor(Math.max(0, droneUpgradeLevel) / 3);
}

const WITCH_UPGRADE_COSTS = [80, 140, 220, 320, 450, 620, 820, 1060, 1350];

export function getWitchUpgradeCost(currentLevel: number): number {
  const idx = Math.max(0, Math.min(WITCH_UPGRADE_COSTS.length - 1, currentLevel - 1));
  return WITCH_UPGRADE_COSTS[idx];
}

export function getWitchStartingShot(witchLevel: number): number {
  // Lv 1-2: 1 shot, Lv 3-4: 2 shots, Lv 5-6: 3 shots, Lv 7-8: 4 shots, Lv 9-10: 5 shots
  return 1 + Math.floor(Math.max(0, witchLevel - 1) / 2);
}

export function getWitchDamageMultiplier(witchLevel: number): number {
  return 1 + Math.max(0, witchLevel - 1) * 0.08;
}
