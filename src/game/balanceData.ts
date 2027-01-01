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
  enemyBulletDensityScale: number; // Global multiplier on enemy bullet volume (default 0.7 = -30%)
  enemySpawnCountScale: number; // Global multiplier on non-boss enemy spawn count (default 1.25 = +25%)
  maxMultishot: number; // Max player projectile count (default 20)
  eliteDropsShotItem: boolean; // Whether elite enemies drop +SHOT/GEM or SHIELD item
  shotDropChance: number; // +SHOT drop % on elite kill (default 45%; rest is GEM/SHIELD)
  shieldMaxHp: number; // Hit-based Shield durability (default 3 hits, 50% of 6)
  shieldDropChance: number; // Shield drop rate % on elite kill (default 10%)
  gemBonusScore: number; // Score awarded by GEM pickup (default 10000)
  bombPassiveRate: number; // Legacy field kept for modal compatibility
  bombGainNormal: number;
  bombGainElite: number;
  bombGainBoss: number;
}

const BALANCE_STORAGE_KEY = 'force_danmaku_balance_v11';

export function createDefaultBalance(): BalanceConfig {
  return {
    maxStages: 10,
    normalHpMin: 1.38,
    normalHpMax: 1.9,
    eliteHpMin: 2.75,
    eliteHpMax: 4.65,
    bossHpMin: 5.0,
    bossHpMax: 19.5,
    bossBulletBoostPerStage: 0.3,
    enemyBulletSpeedScale: 0.95,
    enemyBulletSizeScale: 1.0,
    enemyBulletDensityScale: 0.7,
    enemySpawnCountScale: 2.12,
    maxMultishot: 20,
    eliteDropsShotItem: true,
    shotDropChance: 16.5,
    shieldMaxHp: 3,
    shieldDropChance: 0,
    gemBonusScore: 10000,
    bombPassiveRate: 1.02,
    bombGainNormal: 3.75,
    bombGainElite: 8.5,
    bombGainBoss: 17.5,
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
