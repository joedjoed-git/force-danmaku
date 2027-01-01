import { SlotSymbolId, WitchId } from './types';

export type AccountUpgradeId =
  | 'revive'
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

export interface SlotUpgradeDef {
  id: SlotSymbolId;
  icon: string;
  name: string;
  tag: string;
  desc: string;
  color: string;
  maxLevel: number;
  costs: number[]; // length 4: Lv1->2, Lv2->3, Lv3->4, Lv4->5
  formatValue: (level: number) => string;
}

export interface MetaProgress {
  coins: number;
  totalExp: number;
  accountUpgrades: Record<AccountUpgradeId, number>;
  slotLevels: Record<SlotSymbolId, number>;
  unlockedWitches: WitchId[];
  witchLevels: Record<WitchId, number>;
  singleWitchMigrated?: boolean;
}

const META_STORAGE_KEY = 'force_danmaku_meta_v1';

export const ACCOUNT_UPGRADE_DEFS: AccountUpgradeDef[] = [
  {
    id: 'revive',
    icon: '🕊️',
    title: '불사조의 부활',
    desc: '2 HP 고정 · 사망 시 1회 부활 (Lv.1 HP 1 / Lv.2 풀회복 / Lv.3 풀회복+슬롯 100%)',
    maxLevel: 3,
    costs: [200, 380, 620],
    formatValue: (lv) => {
      if (lv <= 0) return '미해금 (부활 0회)';
      if (lv === 1) return '1회 부활 · HP 1 + 탄막 소거';
      if (lv === 2) return '1회 부활 · HP 2(풀) + 3.5초 무적';
      return '1회 부활 · HP 2(풀) + 크로노 슬롯 100% (MAX)';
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

export function getSlotBombStats(lv: number): { damage: number; followUpDelay: number } {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  return {
    damage: 120 + (c - 1) * 50,
    followUpDelay: Number(Math.max(1.8, 3.0 - (c - 1) * 0.3).toFixed(1)),
  };
}

export function getSlotRapidStats(lv: number): {
  duration: number;
  fireRateMult: number;
  bonusShots: number;
} {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  const mults = [0.8, 0.74, 0.68, 0.63, 0.58];
  const bonus = [1, 1, 2, 2, 3];
  return {
    duration: 6 + (c - 1) * 1.5,
    fireRateMult: mults[c - 1],
    bonusShots: bonus[c - 1],
  };
}

export function getSlotPowerStats(lv: number): { duration: number; dmgMult: number } {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  return {
    duration: 6 + (c - 1) * 1.5,
    dmgMult: Number((1.3 + (c - 1) * 0.2).toFixed(2)),
  };
}

export function getSlotAegisStats(lv: number): { duration: number; bulletTimeScale: number } {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  return {
    duration: 5 + (c - 1) * 1.5,
    bulletTimeScale: Number(Math.max(0.52, 0.8 - (c - 1) * 0.07).toFixed(2)),
  };
}

export function getSlotDroneStats(lv: number): {
  duration: number;
  count: number;
  fireInterval: number;
} {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  const counts = [1, 2, 2, 3, 4];
  return {
    duration: 6 + (c - 1) * 1.5,
    count: counts[c - 1],
    fireInterval: Number(Math.max(0.13, 0.23 - (c - 1) * 0.025).toFixed(3)),
  };
}

export function getSlotSevenStats(lv: number): {
  duration: number;
  sevenWeight: number;
  doubleBingoChance: number;
} {
  const c = Math.max(1, Math.min(5, Math.floor(lv)));
  return {
    duration: 7 + (c - 1) * 1.5,
    sevenWeight: Number((0.08 + (c - 1) * 0.03).toFixed(2)),
    doubleBingoChance: Number((0.06 + (c - 1) * 0.05).toFixed(2)),
  };
}

export const SLOT_UPGRADE_DEFS: SlotUpgradeDef[] = [
  {
    id: 'bomb',
    icon: '💣',
    name: '크로노 폭격 (BOMB)',
    tag: 'SLOT SYMBOL · BLAST',
    desc: '화면 전체 적 탄막 소거 + 광역 폭격\n강화 시 폭격 화력↑ & 2줄 빙고 연타 간격 단축',
    color: '#fb7185',
    maxLevel: 5,
    costs: [70, 140, 240, 380],
    formatValue: (lv) => {
      const s = getSlotBombStats(lv);
      return `폭격 ${s.damage} DMG · 연타 ${s.followUpDelay}초`;
    },
  },
  {
    id: 'rapid',
    icon: '🔥',
    name: '연사 폭주 (RAPID)',
    tag: 'SLOT SYMBOL · HASTE',
    desc: '일정 시간 공격 속도 대폭 가속 + 임시 발사체 추가\n강화 시 지속시간·연사속도·임시 탄환 증가',
    color: '#fb923c',
    maxLevel: 5,
    costs: [70, 140, 240, 380],
    formatValue: (lv) => {
      const s = getSlotRapidStats(lv);
      const pct = Math.round((1 / s.fireRateMult - 1) * 100);
      return `${s.duration}초 · 연사 +${pct}% · 임시 +${s.bonusShots}발`;
    },
  },
  {
    id: 'power',
    icon: '⚡',
    name: '화력 증폭 (POWER)',
    tag: 'SLOT SYMBOL · OVERDRIVE',
    desc: '지속 중 모든 마녀 공격의 데미지 배율 증폭\n강화 시 지속시간과 화력 배율 대폭 상승',
    color: '#facc15',
    maxLevel: 5,
    costs: [70, 140, 240, 380],
    formatValue: (lv) => {
      const s = getSlotPowerStats(lv);
      return `${s.duration}초 · 모든 데미지 ${s.dmgMult}배`;
    },
  },
  {
    id: 'aegis',
    icon: '🛡',
    name: '무제한 쉴드 (AEGIS)',
    tag: 'SLOT SYMBOL · BARRIER',
    desc: '지속 중 무한 방어막 전개 + 적 탄막 시간 감속\n강화 시 쉴드 지속시간과 탄막 감속률 대폭 강화',
    color: '#38bdf8',
    maxLevel: 5,
    costs: [75, 150, 260, 400],
    formatValue: (lv) => {
      const s = getSlotAegisStats(lv);
      const slowPct = Math.round((1 - s.bulletTimeScale) * 100);
      return `${s.duration}초 · 무한 쉴드 · 탄막 ${slowPct}% 감속`;
    },
  },
  {
    id: 'drone',
    icon: '🛸',
    name: '드론 편대 (DRONE)',
    tag: 'SLOT SYMBOL · SQUADRON',
    desc: '좌측에서 지원 드론 편대 출격, 종료 시 철수\n강화 시 출격 기체 수(1→4기)·연사력·지속시간 증가',
    color: '#34d399',
    maxLevel: 5,
    costs: [75, 150, 260, 400],
    formatValue: (lv) => {
      const s = getSlotDroneStats(lv);
      return `${s.duration}초 · 드론 ${s.count}기 · 연사 ${s.fireInterval}s`;
    },
  },
  {
    id: 'seven',
    icon: '7',
    name: '777 잭팟 (JACKPOT)',
    tag: 'SLOT SYMBOL · LUCK',
    desc: '폭격+연사+화력+영구 +1 SHOT 동시 발동!\n강화 시 777 출현률 & 더블 빙고 확률 대폭 상승',
    color: '#e879f9',
    maxLevel: 5,
    costs: [90, 180, 310, 480],
    formatValue: (lv) => {
      const s = getSlotSevenStats(lv);
      return `${s.duration}초 · 777 ${Math.round(s.sevenWeight * 100)}% · 더블빙고 ${Math.round(s.doubleBingoChance * 100)}%`;
    },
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
      revive: 0,
      attackPower: 0,
      slotSpeed: 0,
      coinGreed: 0,
      moveSpeed: 0,
    },
    slotLevels: {
      bomb: 1,
      rapid: 1,
      power: 1,
      aegis: 1,
      drone: 1,
      seven: 1,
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
      slotLevels: { ...def.slotLevels, ...(parsed.slotLevels ?? {}) },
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

export function getBonusLives(_unused = 0): number {
  return 0;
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
