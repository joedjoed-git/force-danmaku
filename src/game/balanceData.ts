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
  // Escalating Pressure & Final Rush parameters
  rushStartSec: number; // Seconds into Phase when Final Rush starts (default 108)
  phaseBulletSpeedRamp: number; // +bullet speed across 0%->100% of a Phase (default 0.18)
  stageBulletSpeedRamp: number; // +bullet speed per Phase number (default 0.08)
  rushSpeedBoost: number; // Extra bullet speed boost during Final Rush (default 0.14)
  phaseCadenceRamp: number; // +enemy fire cadence across 0%->100% of a Phase (default 0.22)
  stageCadenceRamp: number; // +enemy fire cadence per Phase number (default 0.07)
  rushCadenceBoost: number; // Extra fire cadence boost during Final Rush (default 0.14)
}

const BALANCE_STORAGE_KEY = 'force_danmaku_balance_v14';

export function createDefaultBalance(): BalanceConfig {
  return {
    maxStages: 10,
    normalHpMin: 1.2,
    normalHpMax: 3.6,
    eliteHpMin: 2.4,
    eliteHpMax: 7.8,
    bossHpMin: 5.0,
    bossHpMax: 23.0,
    bossBulletBoostPerStage: 0.32,
    enemyBulletSpeedScale: 0.98,
    enemyBulletSizeScale: 1.0,
    enemyBulletDensityScale: 0.78,
    enemySpawnCountScale: 2.0,
    maxMultishot: 20,
    eliteDropsShotItem: true,
    shotDropChance: 18,
    shieldMaxHp: 3,
    shieldDropChance: 0,
    gemBonusScore: 10000,
    bombPassiveRate: 0.75,
    bombGainNormal: 2.4,
    bombGainElite: 6.0,
    bombGainBoss: 14.0,
    rushStartSec: 108,
    phaseBulletSpeedRamp: 0.18,
    stageBulletSpeedRamp: 0.08,
    rushSpeedBoost: 0.14,
    phaseCadenceRamp: 0.22,
    stageCadenceRamp: 0.07,
    rushCadenceBoost: 0.14,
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

export function computePressureBulletSpeedScale(
  cfg: BalanceConfig,
  stageNumber: number,
  stageTime: number,
  bossSpawned: boolean,
): number {
  const phaseEnd = Math.max(40, cfg.rushStartSec + 34);
  const phaseProg = Math.min(1, Math.max(0, stageTime) / phaseEnd);
  const stageBoost = Math.min(0.6, Math.max(0, stageNumber - 1) * cfg.stageBulletSpeedRamp);
  const rushBoost = stageTime >= cfg.rushStartSec && !bossSpawned ? cfg.rushSpeedBoost : 0;
  return cfg.enemyBulletSpeedScale * (1 + phaseProg * cfg.phaseBulletSpeedRamp + stageBoost + rushBoost);
}

export function computePressureCadenceScale(
  cfg: BalanceConfig,
  stageNumber: number,
  stageTime: number,
  bossSpawned: boolean,
): number {
  const phaseEnd = Math.max(40, cfg.rushStartSec + 34);
  const phaseProg = Math.min(1, Math.max(0, stageTime) / phaseEnd);
  const stageBoost = Math.min(0.55, Math.max(0, stageNumber - 1) * cfg.stageCadenceRamp);
  const rushBoost = stageTime >= cfg.rushStartSec && !bossSpawned ? cfg.rushCadenceBoost : 0;
  return 1 + phaseProg * cfg.phaseCadenceRamp + stageBoost + rushBoost;
}
