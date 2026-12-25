import { MonsterRole } from './monsterData';

export interface BalanceConfig {
  maxStages: number; // Ending stage number (default 10)
  normalHpMin: number; // Stage 1 multiplier (default 1.5)
  normalHpMax: number; // Final stage cap (default 1.95)
  eliteHpMin: number; // Stage 1 multiplier (default 3.0)
  eliteHpMax: number; // Final stage cap (default 4.8)
  bossHpMin: number; // Stage 1 multiplier (default 10.0)
  bossHpMax: number; // Final stage cap (default 19.5)
  bossBulletBoostPerStage: number; // e.g. 0.3 = +30% per stage from Stage 2+
  enemyBulletSpeedScale: number; // Global multiplier on enemy bullet speed (default 1.0)
  enemyBulletSizeScale: number; // Global multiplier on enemy bullet radius (default 1.0, rounded px)
  maxMultishot: number; // Max player projectile count (default 15)
  eliteDropsShotItem: boolean; // Whether elite enemies drop +SHOT/GEM or SHIELD item
  shieldMaxHp: number; // Hit-based Shield durability (default 3 hits, 50% of 6)
  shieldDropChance: number; // Shield drop rate % on elite kill (default 10%)
  gemBonusScore: number; // Score awarded by GEM pickup when at max shot (default 10000)
  bombPassiveRate: number; // Natural bomb recharge % per sec (default 1.2)
  bombGainNormal: number; // Bomb % gained on normal kill (default 5)
  bombGainElite: number; // Bomb % gained on elite kill (default 10)
  bombGainBoss: number; // Bomb % gained on boss phase/kill (default 20)
}

const BALANCE_STORAGE_KEY = 'force_danmaku_balance_v4';

export function createDefaultBalance(): BalanceConfig {
  return {
    maxStages: 10,
    normalHpMin: 1.5,
    normalHpMax: 1.95,
    eliteHpMin: 3.0,
    eliteHpMax: 4.8,
    bossHpMin: 10.0,
    bossHpMax: 19.5,
    bossBulletBoostPerStage: 0.3,
    enemyBulletSpeedScale: 1.0,
    enemyBulletSizeScale: 1.0,
    maxMultishot: 15,
    eliteDropsShotItem: true,
    shieldMaxHp: 3,
    shieldDropChance: 10,
    gemBonusScore: 10000,
    bombPassiveRate: 1.2,
    bombGainNormal: 5,
    bombGainElite: 10,
    bombGainBoss: 20,
  };
}

export function loadBalance(): BalanceConfig {
  try {
    const raw = localStorage.getItem(BALANCE_STORAGE_KEY);
    if (!raw) return createDefaultBalance();
    const parsed = JSON.parse(raw) as Partial<BalanceConfig>;
    return { ...createDefaultBalance(), ...parsed };
  } catch {
    return createDefaultBalance();
  }
}

export function saveBalance(cfg: BalanceConfig): void {
  try {
    localStorage.setItem(BALANCE_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function cloneBalance(cfg: BalanceConfig): BalanceConfig {
  return { ...cfg };
}

export function computeRoleHpMultiplier(
  role: MonsterRole,
  stageNumber: number,
  cfg: BalanceConfig,
): number {
  const maxSt = Math.max(2, cfg.maxStages);
  const clamped = Math.max(1, Math.min(maxSt, stageNumber));
  const t = (clamped - 1) / (maxSt - 1);

  if (role === 'normal') {
    return cfg.normalHpMin + (cfg.normalHpMax - cfg.normalHpMin) * t;
  }
  if (role === 'elite') {
    return cfg.eliteHpMin + (cfg.eliteHpMax - cfg.eliteHpMin) * t;
  }
  return cfg.bossHpMin + (cfg.bossHpMax - cfg.bossHpMin) * t;
}

export function computeBossBulletCount(
  baseCount: number,
  stageNumber: number,
  cfg: BalanceConfig,
): number {
  const count = Math.max(1, Math.round(baseCount));
  if (stageNumber < 2 || cfg.bossBulletBoostPerStage <= 0) return count;
  const boost = 1 + (stageNumber - 1) * cfg.bossBulletBoostPerStage;
  const boosted = Math.round(count * boost);
  return Math.min(36, Math.max(count + (stageNumber - 1), boosted));
}
