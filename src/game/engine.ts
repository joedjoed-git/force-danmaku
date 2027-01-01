import { SoundEngine } from './audio';
import {
  BalanceConfig,
  computeBossBulletCount,
  computePressureBulletSpeedScale,
  computePressureCadenceScale,
  loadBalance,
} from './balanceData';
import {
  COLORS,
  FORCE_CONFIG,
  GAME_HEIGHT,
  GAME_WIDTH,
  getUpgradeCardRects,
  PLAYER_CONFIG,
  PLAYFIELD_LEFT,
  PLAYFIELD_WIDTH,
  toRomanNumeral,
} from './constants';
import {
  ACCOUNT_UPGRADE_DEFS,
  AccountUpgradeId,
  createDefaultMeta,
  getAccountLevelInfo,
  getSlotAegisStats,
  getSlotBombStats,
  getSlotDroneStats,
  getSlotPowerStats,
  getSlotRapidStats,
  getSlotSevenStats,
  getWitchDamageMultiplier,
  getWitchStartingShot,
  getWitchUpgradeCost,
  loadMetaProgress,
  MetaProgress,
  saveMetaProgress,
  SLOT_UPGRADE_DEFS,
  WITCH_META_DEFS,
} from './metaData';
import { loadMonsters, MonsterDef } from './monsterData';
import {
  BulletTrack,
  evaluatePathAtFrame,
  loadPatternBank,
  MonsterPatternBank,
} from './patternData';
import { ensureSafeBossSpacing, fireAimedFan, fireCrossSpiral } from './patterns';
import { createEnemyFromDef, loadStages, StageDef } from './stage';
import {
  Enemy,
  GameSettings,
  GameState,
  InputState,
  PlayerDeathDust,
  SlotBingoLine,
  SlotMachineState,
  SlotSymbolId,
  Star,
  UpgradeId,
  WitchId,
} from './types';

export const SLOT_SYMBOLS: SlotSymbolId[] = ['bomb', 'rapid', 'power', 'aegis', 'drone', 'seven'];

export const SLOT_SYMBOL_META: Record<
  SlotSymbolId,
  { icon: string; short: string; title: string; desc: string; color: string; bg: string }
> = {
  bomb: {
    icon: '💣',
    short: 'BOMB',
    title: '크로노 폭격',
    desc: '탄막 소거 + 강타 (2줄↑ 3초 연타)',
    color: '#fb7185',
    bg: 'rgba(244, 63, 94, 0.28)',
  },
  rapid: {
    icon: '🔥',
    short: 'RAPID',
    title: '연사 폭주',
    desc: '공격속도 대폭↑ + 임시 +2발',
    color: '#fb923c',
    bg: 'rgba(249, 115, 22, 0.24)',
  },
  power: {
    icon: '⚡',
    short: 'POWER',
    title: '화력 증폭',
    desc: '모든 공격 데미지 1.65배',
    color: '#facc15',
    bg: 'rgba(250, 204, 21, 0.24)',
  },
  aegis: {
    icon: '🛡',
    short: 'AEGIS',
    title: '무제한 쉴드·감속',
    desc: '지속 중 무한 쉴드 + 탄막 38% 감속',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.24)',
  },
  drone: {
    icon: '🛸',
    short: 'DRONE',
    title: '드론 편대 출격',
    desc: '지속 중 좌측에서 드론 진입·지원 후 철수',
    color: '#34d399',
    bg: 'rgba(52, 211, 153, 0.24)',
  },
  seven: {
    icon: '7',
    short: '777!',
    title: '777 잭팟',
    desc: '폭탄 + 연사 + 화력 + 발사체 +1',
    color: '#e879f9',
    bg: 'rgba(232, 121, 249, 0.28)',
  },
};

const SLOT_BINGO_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function createInitialSlotState(): SlotMachineState {
  return {
    phase: 'charging',
    gauge: 0,
    grid: ['bomb', 'power', 'seven', 'aegis', 'seven', 'rapid', 'seven', 'power', 'bomb'],
    targetGrid: ['bomb', 'power', 'seven', 'aegis', 'seven', 'rapid', 'seven', 'power', 'bomb'],
    spinTimer: 0,
    spinDuration: 1.75,
    tickTimer: 0,
    lockedCols: [true, true, true],
    colLockElapsed: [1, 1, 1],
    bingoLines: [],
    activeBuffs: [],
    buffTimer: 0,
    buffDuration: 12,
    bingoFlash: 0,
    pendingBombStrikes: 0,
    nextBombStrikeTimer: 0,
    totalBombStrikes: 0,
  };
}

function pickWeightedSlotSymbol(sevenWeight = 0.08): SlotSymbolId {
  const r = Math.random();
  if (r < sevenWeight) return 'seven';
  const rem = (r - sevenWeight) / Math.max(0.01, 1 - sevenWeight);
  if (rem < 0.22) return 'bomb';
  if (rem < 0.44) return 'rapid';
  if (rem < 0.64) return 'power';
  if (rem < 0.82) return 'aegis';
  return 'drone';
}

function getPageSubtitle(pageNum: number): string {
  if (pageNum === 1) return '위 세계의 마을 — 구릿빛 황혼';
  if (pageNum === 2) return '아래 세계의 마을 — 깊은 밤';
  if (pageNum === 3) return '어두운 밤 하늘 — 폭풍의 달';
  if (pageNum === 4) return '충돌 직전의 두 세계';
  if (pageNum >= 10) return '최종 페이지 — 두 세계의 경계';
  return '중간계의 끝없는 저항';
}

function generateSlotTargetGrid(sevenLv = 1): SlotSymbolId[] {
  const { sevenWeight, doubleBingoChance } = getSlotSevenStats(sevenLv);
  const grid: SlotSymbolId[] = Array.from({ length: 9 }, () => pickWeightedSlotSymbol(sevenWeight));

  // Guarantee at least 1 exciting Bingo line on the 3x3 board!
  const primaryLine = SLOT_BINGO_LINES[Math.floor(Math.random() * SLOT_BINGO_LINES.length)];
  const primarySym = pickWeightedSlotSymbol(sevenWeight);
  for (const idx of primaryLine) {
    grid[idx] = primarySym;
  }

  // Double Bingo probability scales with 777 symbol level (6% at Lv.1 -> 26% at Lv.5)!
  if (Math.random() < doubleBingoChance) {
    const secondLine = SLOT_BINGO_LINES[Math.floor(Math.random() * SLOT_BINGO_LINES.length)];
    if (secondLine !== primaryLine) {
      const shared = secondLine.some((idx) => primaryLine.includes(idx));
      const secondSym = shared ? primarySym : pickWeightedSlotSymbol(sevenWeight);
      for (const idx of secondLine) {
        grid[idx] = secondSym;
      }
    }
  }

  return grid;
}

function detectSlotBingoLines(grid: SlotSymbolId[]): SlotBingoLine[] {
  const lines: SlotBingoLine[] = [];
  for (const cells of SLOT_BINGO_LINES) {
    const s0 = grid[cells[0]];
    if (s0 && grid[cells[1]] === s0 && grid[cells[2]] === s0) {
      lines.push({ cells, symbol: s0 });
    }
  }
  return lines;
}

function createStars(): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < 95; i++) {
    const layer = i % 3;
    stars.push({
      x: Math.random() * GAME_WIDTH,
      y: Math.random() * GAME_HEIGHT,
      speed: layer === 0 ? 45 : layer === 1 ? 110 : 210,
      size: layer === 0 ? 1.2 : layer === 1 ? 1.8 : 2.5,
      alpha: layer === 0 ? 0.25 : layer === 1 ? 0.5 : 0.85,
    });
  }
  return stars;
}

export function createInitialState(
  highScore = 0,
  muted = false,
  witchId: WitchId = 'witch_a',
): GameState {
  return {
    mode: 'title',
    stageNumber: 1,
    stageTime: 0,
    scrollX: 0,
    score: 0,
    highScore,
    runCoins: 0,
    runBanked: false,
    runPlayTime: 0,
    killsNormal: 0,
    killsElite: 0,
    killsBoss: 0,
    maxChain: 0,
    slotTriggers: 0,
    shotPickups: 0,
    gemPickups: 0,
    hitsTaken: 0,
    revivesUsed: 0,
    elitesSinceShotDrop: 0,
    isNewHighScore: false,
    graze: 0,
    chain: 0,
    chainTimer: 0,
    hitstopTimer: 0,
    playerHitFlash: 0,
    shakeTimer: 0,
    shakeIntensity: 0,
    warningTimer: 0,
    pageBannerTimer: 0,
    pageBannerTitle: '',
    pageBannerSub: '',
    pageGraceTimer: 0,
    bgBlendFromStage: 1,
    bgBlendProgress: 1,
    slotNotifyTimer: 0,
    slotNotifyBadge: '',
    slotNotifyTitle: '',
    slotNotifyDesc: '',
    slotNotifyColor: '#fde047',
    bossSpawned: false,
    bossDeathSeq: null,
    playerDeathSeq: null,
    slot: createInitialSlotState(),
    eliteDropToggle: false,
    stageEventIndex: 0,
    nextEnemyId: 1,
    muted,
    upgradeOptions: [],
    hoveredUpgradeIndex: -1,
    player: {
      witchId,
      x: PLAYER_CONFIG.startX,
      y: PLAYER_CONFIG.startY,
      vx: 0,
      vy: 0,
      aimX: GAME_WIDTH * 0.65,
      aimY: PLAYER_CONFIG.startY,
      aimAngle: 0,
      autoTargetActive: false,
      autoTargetX: GAME_WIDTH * 0.65,
      autoTargetY: PLAYER_CONFIG.startY,
      fireCooldown: 0,
      invulnTimer: 1.5,
      hitFlash: 0,
      lives: PLAYER_CONFIG.startingLives,
      revivesLeft: 0,
      bombGauge: 0,
      alive: true,
      upgrades: {
        multishot: 1,
        drones: 0,
        bombRateLevel: 1,
      },
    },
    force: {
      active: false,
      hp: 0,
      maxHp: 3,
      x: PLAYER_CONFIG.startX + FORCE_CONFIG.attachOffsetX,
      y: PLAYER_CONFIG.startY,
      vx: 0,
      vy: 0,
      state: 'attached_front',
      angle: 0,
      fireCooldown: 0,
      hitFlash: 0,
      blockedCount: 0,
    },
    drones: [],
    playerBullets: [],
    waveBeams: [],
    enemyBullets: [],
    enemies: [],
    pickups: [],
    particles: [],
    floatingTexts: [],
    stars: createStars(),
    bombWaves: [],
  };
}

export const IN_RUN_SHOT_PICKUP_CAP = 3;

/**
 * Sub-linear volley damage budget (Soft Cap):
 * Stronger Lv 1 baseline (+32%) so Phase I feels crisp, while scaling smoothly
 * from 1.0x -> ~2.95x across 1..20 projectiles instead of exploding linearly to 17.3x!
 */
function getSoftCappedVolleyBudget(effectiveCount: number, baseSingleDmg: number): number {
  const n = Math.max(1, effectiveCount);
  const progress = Math.min(1, (n - 1) / 19);
  const mult = 1 + 1.95 * Math.pow(progress, 0.68);
  return baseSingleDmg * mult;
}

export function getWitchBGrowth(level: number): { straight: number; lasers: number } {
  const lv = Math.max(1, Math.round(level));
  // Scales cleanly up to Lv 20: auxiliary tracking lasers unlock every 3 levels (max 5), straight shots up to 15!
  const lasers = Math.min(5, Math.floor((lv - 1) / 3));
  const straight = Math.min(15, lv - lasers);
  return { straight, lasers };
}

export class GameEngine {
  public state: GameState;
  public sound: SoundEngine;
  public monsters: MonsterDef[];
  public stages: StageDef[];
  public patternBank: MonsterPatternBank;
  public balance: BalanceConfig;
  public settings: GameSettings;
  public meta: MetaProgress;
  public lastRunBankResult: { coinsEarned: number; leveledUp: boolean; newLevel: number } | null = null;
  private startStageNumber = 1;
  private rushNotified = false;

  constructor() {
    this.sound = new SoundEngine();
    this.monsters = loadMonsters();
    this.stages = loadStages();
    this.patternBank = loadPatternBank();
    this.balance = loadBalance();
    this.settings = this.loadSettings();
    this.meta = loadMetaProgress();
    this.sound.muted = this.settings.muted;
    this.sound.volume = this.settings.volume / 100;
    this.state = createInitialState(0, this.settings.muted);
  }

  public setBalance(balance: BalanceConfig): void {
    this.balance = balance;
  }

  public setMonsters(monsters: MonsterDef[]): void {
    this.monsters = monsters;
  }

  public setStages(stages: StageDef[]): void {
    this.stages = stages;
  }

  public getMonsterDef(id: string): MonsterDef {
    return this.monsters.find((m) => m.id === id) ?? this.monsters[0];
  }

  public getStageDef(stageNumber: number): StageDef {
    return (
      this.stages.find((st) => st.stageNumber === stageNumber) ??
      this.stages[this.stages.length - 1]
    );
  }

  private loadSettings(): GameSettings {
    try {
      const raw = localStorage.getItem('force_danmaku_settings_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>;
        return {
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(100, parsed.volume)) : 80,
          muted: Boolean(parsed.muted),
          screenShake: parsed.screenShake !== false,
          stickAimSpeed:
            typeof parsed.stickAimSpeed === 'number'
              ? Math.max(10, Math.min(100, parsed.stickAimSpeed))
              : 50,
          manualStickAim: parsed.manualStickAim !== false,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { volume: 80, muted: false, screenShake: true, stickAimSpeed: 50, manualStickAim: true };
  }

  public updateSettings(next: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...next };
    this.sound.muted = this.settings.muted;
    this.sound.volume = this.settings.volume / 100;
    this.state.muted = this.settings.muted;
    try {
      localStorage.setItem('force_danmaku_settings_v1', JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors
    }
  }

  public setPatternBank(bank: MonsterPatternBank): void {
    this.patternBank = bank;
  }

  public startNewGame(stageNumber = 1, witchId?: WitchId): void {
    this.bankRunRewards();
    this.startStageNumber = Math.max(1, stageNumber);
    const chosenWitch = witchId ?? this.state.player.witchId;
    const hs = Math.max(this.state.highScore, this.state.score);
    this.state = createInitialState(hs, this.settings.muted, chosenWitch);
    this.state.stageNumber = this.startStageNumber;
    this.state.mode = 'playing';
    this.lastRunBankResult = null;
    this.rushNotified = false;

    // Apply persistent Account Upgrades & Witch Level bonuses!
    // Base HP is strictly fixed at 2 HP so every hit & portrait damage state carries high tension!
    const witchLv = this.meta.witchLevels[chosenWitch] ?? 1;
    this.state.player.lives = PLAYER_CONFIG.startingLives;
    this.state.player.revivesLeft = (this.meta.accountUpgrades.revive ?? 0) >= 1 ? 1 : 0;
    this.state.player.upgrades.multishot = Math.min(
      this.balance.maxMultishot,
      getWitchStartingShot(witchLv),
    );

    this.state.pageBannerTimer = 2.4;
    this.state.pageBannerTitle = `PHASE ${toRomanNumeral(this.startStageNumber)}`;
    this.state.pageBannerSub = getPageSubtitle(this.startStageNumber);
    this.sound.gameStart();
  }

  public restartCurrentStage(): void {
    this.startNewGame(this.state.stageNumber, this.state.player.witchId);
  }

  public returnToTitle(): void {
    this.bankRunRewards();
    const hs = Math.max(this.state.highScore, this.state.score);
    this.state = createInitialState(hs, this.settings.muted, this.state.player.witchId);
    this.state.mode = 'title';
  }

  public bankRunRewards(): { coinsEarned: number; leveledUp: boolean; newLevel: number } {
    const s = this.state;
    if (s.runBanked || s.runCoins <= 0) {
      const info = getAccountLevelInfo(this.meta.totalExp);
      return { coinsEarned: 0, leveledUp: false, newLevel: info.level };
    }
    s.runBanked = true;
    const prevLv = getAccountLevelInfo(this.meta.totalExp).level;
    const earned = Math.floor(s.runCoins);
    this.meta.coins += earned;
    this.meta.totalExp += earned;
    saveMetaProgress(this.meta);
    const nextLv = getAccountLevelInfo(this.meta.totalExp).level;
    const result = { coinsEarned: earned, leveledUp: nextLv > prevLv, newLevel: nextLv };
    this.lastRunBankResult = result;
    if (result.leveledUp) {
      this.sound.levelUpFanfare();
    }
    return result;
  }

  public resetMetaProgress(): void {
    this.meta = createDefaultMeta();
    saveMetaProgress(this.meta);
    this.lastRunBankResult = null;
    // Also ensure currently selected witch falls back to default unlocked Clara
    this.state.player.witchId = 'witch_a';
    this.sound.metaReset();
  }

  public buyAccountUpgrade(id: AccountUpgradeId): boolean {
    const def = ACCOUNT_UPGRADE_DEFS.find((d) => d.id === id);
    if (!def) return false;
    const curLv = this.meta.accountUpgrades[id] ?? 0;
    if (curLv >= def.maxLevel) return false;
    const cost = def.costs[curLv] ?? 99999;
    if (this.meta.coins < cost) return false;
    this.meta.coins -= cost;
    this.meta.accountUpgrades[id] = curLv + 1;
    saveMetaProgress(this.meta);
    this.sound.shopPurchase();
    return true;
  }

  public unlockWitch(witchId: WitchId): boolean {
    if (this.meta.unlockedWitches.includes(witchId)) return false;
    const def = WITCH_META_DEFS.find((w) => w.id === witchId);
    if (!def) return false;
    if (this.meta.coins < def.unlockCost) return false;
    this.meta.coins -= def.unlockCost;
    this.meta.unlockedWitches.push(witchId);
    saveMetaProgress(this.meta);
    this.sound.witchUnlock();
    return true;
  }

  public upgradeWitch(witchId: WitchId): boolean {
    if (!this.meta.unlockedWitches.includes(witchId)) return false;
    const def = WITCH_META_DEFS.find((w) => w.id === witchId);
    if (!def) return false;
    const curLv = this.meta.witchLevels[witchId] ?? 1;
    if (curLv >= def.maxLevel) return false;
    const cost = getWitchUpgradeCost(curLv);
    if (this.meta.coins < cost) return false;
    this.meta.coins -= cost;
    this.meta.witchLevels[witchId] = curLv + 1;
    saveMetaProgress(this.meta);
    this.sound.shopPurchase();
    return true;
  }

  public getSlotLevel(sym: SlotSymbolId): number {
    return Math.max(1, Math.min(5, this.meta.slotLevels?.[sym] ?? 1));
  }

  public upgradeSlotSymbol(sym: SlotSymbolId): boolean {
    const def = SLOT_UPGRADE_DEFS.find((d) => d.id === sym);
    if (!def) return false;
    const curLv = this.getSlotLevel(sym);
    if (curLv >= def.maxLevel) return false;
    const cost = def.costs[curLv - 1] ?? 99999;
    if (this.meta.coins < cost) return false;
    this.meta.coins -= cost;
    this.meta.slotLevels[sym] = curLv + 1;
    saveMetaProgress(this.meta);
    this.sound.shopPurchase();
    return true;
  }

  private getPressureBulletSpeedScale(): number {
    return computePressureBulletSpeedScale(
      this.balance,
      this.state.stageNumber,
      this.state.stageTime,
      this.state.bossSpawned,
    );
  }

  private getPressureCadenceScale(): number {
    return computePressureCadenceScale(
      this.balance,
      this.state.stageNumber,
      this.state.stageTime,
      this.state.bossSpawned,
    );
  }

  private grantRunCoins(baseAmount: number): void {
    const greedLv = this.meta.accountUpgrades.coinGreed ?? 0;
    const mult = 1 + greedLv * 0.2;
    // Deliberate roguelite economy (15% base rate): 1-2 short runs = 1 meaningful upgrade!
    this.state.runCoins += baseAmount * 0.15 * mult;
  }

  private getMetaDamageMultiplier(): number {
    const atkLv = this.meta.accountUpgrades.attackPower ?? 0;
    const witchLv = this.meta.witchLevels[this.state.player.witchId] ?? 1;
    return (1 + atkLv * 0.1) * getWitchDamageMultiplier(witchLv);
  }

  public togglePause(): void {
    if (this.state.mode === 'playing') {
      this.state.mode = 'paused';
      this.sound.pauseToggle(true);
    } else if (this.state.mode === 'paused') {
      this.state.mode = 'playing';
      this.sound.pauseToggle(false);
    }
  }

  public update(dt: number, input: InputState): void {
    const s = this.state;

    if (input.muteJustPressed) {
      this.updateSettings({ muted: !this.settings.muted });
    }

    // Background stars always scroll smoothly
    this.updateStars(dt, s.mode === 'playing' ? 1 : 0.35);

    if (s.mode === 'title') {
      s.scrollX += 45 * dt;
      s.player.aimX = input.mouseX;
      s.player.aimY = input.mouseY;
      return;
    }

    if (s.mode === 'paused') {
      if (input.pauseJustPressed) {
        s.mode = 'playing';
        this.sound.pauseToggle(false);
      } else if (input.restartJustPressed) {
        this.restartCurrentStage();
      }
      return;
    }

    if (s.mode === 'upgrade') {
      s.player.aimX = input.mouseX;
      s.player.aimY = input.mouseY;
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      this.updateUpgradeSelection(input);
      return;
    }

    if (s.mode === 'gameover' || s.mode === 'clear') {
      s.player.aimX = input.mouseX;
      s.player.aimY = input.mouseY;
      this.updateParticles(dt);
      if (input.restartJustPressed) {
        this.restartCurrentStage();
      }
      return;
    }

    // Playing mode
    if (input.pauseJustPressed && !s.playerDeathSeq) {
      s.mode = 'paused';
      this.sound.pauseToggle(true);
      return;
    }
    if (input.restartJustPressed) {
      this.restartCurrentStage();
      return;
    }

    if (s.shakeTimer > 0) {
      s.shakeTimer = Math.max(0, s.shakeTimer - dt);
    }
    if (s.playerHitFlash > 0) {
      s.playerHitFlash = Math.max(0, s.playerHitFlash - dt * 1.9);
    }

    // Impact hitstop freeze frame so player immediately feels every hit!
    if (s.hitstopTimer > 0) {
      s.hitstopTimer = Math.max(0, s.hitstopTimer - dt);
      return;
    }

    // Dramatic slow-motion during player luminous dust disintegration!
    if (s.playerDeathSeq) {
      const slowDt = dt * 0.16;
      s.scrollX += 140 * slowDt;
      this.updatePlayerDeathSeq(dt);
      this.updatePlayerBullets(slowDt);
      this.updateEnemies(slowDt);
      this.updateEnemyBullets(slowDt);
      this.updateBombWaves(slowDt);
      this.updateParticles(dt * 0.65);
      this.updateFloatingTexts(dt);
      return;
    }

    // Track total active run playtime for the Run Result Log!
    if (s.player.alive) {
      s.runPlayTime += dt;
    }

    // Advance stageTime only after calm Page transition breath finishes!
    if (s.pageGraceTimer > 0) {
      s.pageGraceTimer = Math.max(0, s.pageGraceTimer - dt);
    } else {
      s.stageTime += dt;
      // Trigger dramatic Final Rush alert before Boss (configurable via BalanceModal!)
      if (!this.rushNotified && !s.bossSpawned && s.stageTime >= this.balance.rushStartSec) {
        this.rushNotified = true;
        this.sound.warning();
        this.addFloatingText(
          PLAYFIELD_LEFT + PLAYFIELD_WIDTH * 0.5,
          GAME_HEIGHT * 0.3,
          '⚠ FINAL RUSH!! 적 공세 격화!',
          '#fb7185',
        );
      }
    }
    s.scrollX += 140 * dt;

    if (s.bgBlendProgress < 1) {
      // Smooth 3.2s crossfade between previous Page background and new Page background
      s.bgBlendProgress = Math.min(1, s.bgBlendProgress + dt / 3.2);
    }
    if (s.slotNotifyTimer > 0) {
      s.slotNotifyTimer = Math.max(0, s.slotNotifyTimer - dt);
    }
    if (s.warningTimer > 0) {
      s.warningTimer = Math.max(0, s.warningTimer - dt);
    }
    if (s.pageBannerTimer > 0) {
      s.pageBannerTimer = Math.max(0, s.pageBannerTimer - dt);
    }
    if (s.chainTimer > 0) {
      s.chainTimer -= dt;
      if (s.chainTimer <= 0) {
        s.chain = 0;
      }
    }

    this.processStageTimeline();
    this.updateSlotMachine(dt);
    this.updatePlayer(dt, input);
    this.updateForcePod(dt, input);
    this.updateDrones(dt);
    this.updatePlayerBullets(dt);
    this.updateWaveBeams(dt);
    this.updateEnemies(dt);
    this.updateBossDeathSeq(dt);
    this.updatePickups(dt);
    this.updateEnemyBullets(dt);
    this.updateBombWaves(dt);
    this.updateParticles(dt);
    this.updateFloatingTexts(dt);

    if (s.score > s.highScore) {
      s.highScore = s.score;
      s.isNewHighScore = true;
    }
  }

  private updateStars(dt: number, speedScale: number): void {
    for (const star of this.state.stars) {
      star.x -= star.speed * speedScale * dt;
      if (star.x < -4) {
        star.x = GAME_WIDTH + 4;
        star.y = Math.random() * GAME_HEIGHT;
      }
    }
  }

  private processStageTimeline(): void {
    const s = this.state;
    const stageDef = this.getStageDef(s.stageNumber);
    const events = stageDef.events;

    while (s.stageEventIndex < events.length && s.stageTime >= events[s.stageEventIndex].time) {
      const ev = events[s.stageEventIndex];
      s.stageEventIndex++;

      if (ev.type === 'warning') {
        s.warningTimer = 2.4;
        this.sound.warning();
        continue;
      }

      const def = this.getMonsterDef(ev.monsterId);
      if (!def) continue;

      if (def.role === 'boss') {
        s.bossSpawned = true;
        this.sound.bossAppear();
      }

      let count = Math.max(1, ev.count);
      if (def.role !== 'boss') {
        const scale = this.balance.enemySpawnCountScale;
        if (def.role === 'elite') {
          // Keep Phase I-II elites honest (1x) so early waves don't flood; ramp smoothly in later phases!
          if (s.stageNumber <= 2) {
            count = Math.max(1, ev.count);
          } else if (s.stageNumber <= 5) {
            count = Math.max(1, Math.round(count * Math.min(1.5, scale * 0.65)));
          } else {
            count = Math.max(1, Math.round(count * Math.max(1, scale * 0.8)));
          }
        } else {
          count = Math.max(1, Math.round(count * scale));
        }
      }
      for (let i = 0; i < count; i++) {
        const sx = ev.spawnX + i * Math.max(38, ev.spacingX);
        const autoSpreadY = ev.spacingY !== 0 ? i * ev.spacingY : (i - (count - 1) * 0.5) * 58;
        const sy = Math.max(54, Math.min(GAME_HEIGHT - 54, ev.spawnY + autoSpreadY));
        s.enemies.push(
          createEnemyFromDef(s.nextEnemyId++, def, sx, sy, s.stageNumber, ev.patternSlots, this.balance),
        );
      }
    }
  }

  private updatePlayer(dt: number, input: InputState): void {
    const p = this.state.player;
    if (!p.alive) return;

    if (p.invulnTimer > 0) {
      p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    }
    if (p.hitFlash > 0) {
      p.hitFlash = Math.max(0, p.hitFlash - dt);
    }

    const speed = PLAYER_CONFIG.normalSpeed * (1 + (this.meta.accountUpgrades.moveSpeed ?? 0) * 0.06);

    p.vx = input.moveX * speed;
    p.vy = input.moveY * speed;
    const nextX = p.x + p.vx * dt + input.touchMoveDx * 1.08;
    const nextY = p.y + p.vy * dt + input.touchMoveDy * 1.08;
    p.x = Math.max(PLAYFIELD_LEFT + PLAYER_CONFIG.marginX, Math.min(GAME_WIDTH - PLAYER_CONFIG.marginX, nextX));
    p.y = Math.max(PLAYER_CONFIG.marginY, Math.min(GAME_HEIGHT - PLAYER_CONFIG.marginY, nextY));

    // Aiming: Auto-target on mobile touch OR when manualStickAim is OFF; otherwise R-Stick or Mouse
    if (input.isTouchMode || !this.settings.manualStickAim) {
      let nearest: Enemy | null = null;
      let bestDistSq = Infinity;
      for (const e of this.state.enemies) {
        if (e.x > GAME_WIDTH + 30 || e.x < PLAYFIELD_LEFT - 30) continue;
        const ex = e.x - p.x;
        const ey = e.y - p.y;
        const dSq = ex * ex + ey * ey;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = e;
        }
      }
      if (nearest) {
        p.autoTargetActive = true;
        p.autoTargetX = nearest.x;
        p.autoTargetY = nearest.y;
        p.aimX = nearest.x;
        p.aimY = nearest.y;
        p.aimAngle = Math.atan2(nearest.y - p.y, nearest.x - p.x);
      } else {
        p.autoTargetActive = false;
        p.aimAngle = 0;
        p.aimX = Math.min(GAME_WIDTH - 40, p.x + 260);
        p.aimY = p.y;
      }
    } else if (input.gamepadAimMode) {
      p.autoTargetActive = false;
      p.aimAngle = input.gamepadAimAngle;
      const reticleDist = 210;
      p.aimX = Math.max(PLAYFIELD_LEFT + 20, Math.min(GAME_WIDTH - 20, p.x + Math.cos(p.aimAngle) * reticleDist));
      p.aimY = Math.max(20, Math.min(GAME_HEIGHT - 20, p.y + Math.sin(p.aimAngle) * reticleDist));
    } else {
      p.autoTargetActive = false;
      p.aimX = Math.max(PLAYFIELD_LEFT + 8, input.mouseX);
      p.aimY = input.mouseY;
      p.aimAngle = Math.atan2(p.aimY - p.y, p.aimX - p.x);
    }

    // Always-on Witch primary shot (accelerated during RAPID or 777 slot buff, scaled by RAPID level!)
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.fireCooldown <= 0) {
      const rapidStats = getSlotRapidStats(this.getSlotLevel('rapid'));
      const rapidMult = this.hasSlotBuff('rapid')
        ? rapidStats.fireRateMult
        : this.hasSlotBuff('seven')
          ? Math.min(0.74, rapidStats.fireRateMult + 0.05)
          : 1;
      p.fireCooldown = PLAYER_CONFIG.fireInterval * rapidMult;
      this.firePlayerMainShot();
    }

    // Witch B auxiliary weakened curved tracking lasers (unlocks 1..4 at Lv 4, 7, 10, 13!)
    if (p.witchId === 'witch_b') {
      this.updateWitchBTrackingLasers();
    } else {
      this.state.waveBeams.length = 0;
    }
  }

  private updateWitchBTrackingLasers(): void {
    const s = this.state;
    const p = s.player;
    const lv = Math.min(this.balance.maxMultishot, Math.max(1, p.upgrades.multishot));
    const { lasers } = getWitchBGrowth(lv);

    s.waveBeams.length = 0;
    if (lasers <= 0) return;

    const cos = Math.cos(p.aimAngle);
    const sin = Math.sin(p.aimAngle);
    const perpX = -sin;
    const perpY = cos;

    // Collect candidate enemies near the Aim cone, sorted by proximity to the aim ray
    const candidates: { enemy: Enemy; score: number }[] = [];
    for (const e of s.enemies) {
      if (e.x > GAME_WIDTH + 30 || e.x < -30) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) continue;
      const angleToEnemy = Math.atan2(dy, dx);
      let diff = angleToEnemy - p.aimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= 0.85) {
        const perpDist = Math.abs(-dx * sin + dy * cos);
        candidates.push({ enemy: e, score: perpDist * 1.6 + dist * 0.28 });
      }
    }
    candidates.sort((a, b) => a.score - b.score);

    // Emit `lasers` weakened auxiliary tracking beams (thin, balanced DPS = 55/sec each)
    for (let i = 0; i < lasers; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2) + 1;
      const wingOffset = side * (14 + tier * 9);
      const startX = p.x + cos * 12 + perpX * wingOffset;
      const startY = p.y + sin * 12 + perpY * wingOffset;

      const target = candidates.length > 0 ? candidates[i % candidates.length].enemy : null;
      let ctrlX: number | undefined;
      let ctrlY: number | undefined;
      let endX: number | undefined;
      let endY: number | undefined;
      let lockedEnemyId: number | null = null;

      if (target) {
        lockedEnemyId = target.id;
        const dist = Math.hypot(target.x - startX, target.y - startY);
        const ctrlDist = Math.min(280, dist * 0.52);
        // Curve gracefully outward from each wing before bending onto the tracked enemy!
        ctrlX = startX + cos * ctrlDist + perpX * wingOffset * 2.2;
        ctrlY = startY + sin * ctrlDist + perpY * wingOffset * 2.2;
        endX = target.x;
        endY = target.y;
      }

      const powerStats = getSlotPowerStats(this.getSlotLevel('power'));
      const powerMult =
        (this.hasSlotBuff('power')
          ? powerStats.dmgMult
          : this.hasSlotBuff('seven')
            ? Math.max(1.3, powerStats.dmgMult - 0.1)
            : 1) * this.getMetaDamageMultiplier();
      s.waveBeams.push({
        x: startX,
        y: startY,
        angle: p.aimAngle,
        length: 1400,
        halfHeight: powerMult > 1 ? 5 : 3.5, // Sleek thin auxiliary tracking laser
        power: 0.4,
        damagePerSec: 42 * powerMult, // Balanced auxiliary tracking DPS
        life: 0.08,
        maxLife: 0.08,
        cancelsBullets: false,
        ctrlX,
        ctrlY,
        endX,
        endY,
        lockedEnemyId,
      });
    }
  }

  private firePlayerMainShot(): void {
    const p = this.state.player;
    const bullets = this.state.playerBullets;
    const speed = 1120;
    const a = p.aimAngle;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const perpX = -sin;
    const perpY = cos;
    const muzzleX = p.x + cos * 18;
    const muzzleY = p.y + sin * 18;

    const hasRapid = this.hasSlotBuff('rapid') || this.hasSlotBuff('seven');
    const hasPower = this.hasSlotBuff('power') || this.hasSlotBuff('seven');
    const rapidStats = getSlotRapidStats(this.getSlotLevel('rapid'));
    const powerStats = getSlotPowerStats(this.getSlotLevel('power'));
    const dmgMult =
      (this.hasSlotBuff('power')
        ? powerStats.dmgMult
        : this.hasSlotBuff('seven')
          ? Math.max(1.3, powerStats.dmgMult - 0.1)
          : 1) * this.getMetaDamageMultiplier();
    const bonusShots = hasRapid ? rapidStats.bonusShots : 0;

    const lv = Math.min(this.balance.maxMultishot, Math.max(1, p.upgrades.multishot));
    const radius = Math.round(8 * 1.5) + (hasPower ? 2 : 0); // 12px PC bullet (14px during POWER)

    if (p.witchId === 'witch_b') {
      // Witch B (Bella): Straight linear shots + Auxiliary curved tracking lasers
      const { straight } = getWitchBGrowth(lv);
      const totalStraight = straight + bonusShots;
      const perBulletDmg =
        Math.max(8.5, getSoftCappedVolleyBudget(totalStraight, 14.0) / Math.pow(totalStraight, 0.82)) *
        dmgMult;
      const spacing = totalStraight >= 8 ? 5.2 : 6.4;
      const halfSpan = ((totalStraight - 1) * spacing) / 2;
      for (let i = 0; i < totalStraight; i++) {
        const offset = i * spacing - halfSpan;
        bullets.push({
          x: muzzleX + perpX * offset,
          y: muzzleY + perpY * offset,
          vx: cos * speed,
          vy: sin * speed,
          radius,
          damage: perBulletDmg,
          color: hasPower ? '#fde047' : '#38bdf8',
          fromForce: false,
        });
      }
    } else if (p.witchId === 'witch_c') {
      // Witch C (Luna): Non-homing Twin Wave Spiral firing in crisscrossing arcs along player's Aim!
      const count = Math.max(2, Math.min(16, lv + bonusShots + 1));
      const perBulletDmg =
        Math.max(9.0, getSoftCappedVolleyBudget(lv + bonusShots, 15.0) / Math.pow(count, 0.76)) *
        dmgMult;
      const waveSpeed = 980;
      const tPhase = this.state.stageTime * 14;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const pairIdx = Math.floor(i / 2);
        const lateralOffset = side * (8 + pairIdx * 7) * Math.sin(tPhase + pairIdx * 0.9);
        const angleSpread = side * (0.04 + pairIdx * 0.035) * Math.cos(tPhase + pairIdx * 0.7);
        const angle = a + angleSpread;
        bullets.push({
          x: muzzleX + perpX * lateralOffset,
          y: muzzleY + perpY * lateralOffset,
          vx: Math.cos(angle) * waveSpeed,
          vy: Math.sin(angle) * waveSpeed,
          radius: radius + 1,
          damage: perBulletDmg,
          color: hasPower ? '#fde047' : '#c084fc',
          fromForce: false,
        });
      }
    } else if (p.witchId === 'witch_d') {
      // Witch D (Nova): Heavy Piercing Crimson Energy Bolts punching through entire waves!
      const count = Math.max(1, Math.min(9, Math.ceil((lv + bonusShots) * 0.5)));
      const perBoltDmg =
        Math.max(13.0, getSoftCappedVolleyBudget(lv + bonusShots, 16.5) / Math.pow(count, 0.8)) *
        dmgMult;
      const novaSpeed = 1020;
      const spacing = 14;
      const halfSpan = ((count - 1) * spacing) / 2;
      for (let i = 0; i < count; i++) {
        const offset = i * spacing - halfSpan;
        bullets.push({
          x: muzzleX + perpX * offset,
          y: muzzleY + perpY * offset,
          vx: cos * novaSpeed,
          vy: sin * novaSpeed,
          radius: radius + 4,
          damage: perBoltDmg,
          color: hasPower ? '#fde047' : '#fb7185',
          fromForce: false,
          pierceLeft: 3,
          hitEnemyIds: [],
        });
      }
    } else {
      // Witch A (Clara): Pure Spread fan — strong per-bullet floor so leveling up ALWAYS boosts single-target & crowd power!
      const count = lv + bonusShots;
      const perBulletDmg =
        Math.max(9.2, getSoftCappedVolleyBudget(count, 14.5) / Math.pow(count, 0.72)) * dmgMult;
      if (count === 1) {
        bullets.push({
          x: muzzleX,
          y: muzzleY,
          vx: cos * speed,
          vy: sin * speed,
          radius,
          damage: perBulletDmg,
          color: hasPower ? '#fef08a' : '#fbbf24',
          fromForce: false,
        });
      } else {
        const step = Math.min(0.095, 0.92 / Math.max(1, count - 1));
        const halfSpan = ((count - 1) * step) / 2;
        for (let i = 0; i < count; i++) {
          const angle = a + i * step - halfSpan;
          bullets.push({
            x: muzzleX,
            y: muzzleY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius,
            damage: perBulletDmg,
            color: hasPower ? '#fef08a' : '#fbbf24',
            fromForce: false,
          });
        }
      }
    }
    this.sound.shot();
  }

  private updatePickups(dt: number): void {
    const s = this.state;
    const p = s.player;
    const remaining = [];
    const maxLife = 12.5; // Roams inside the playfield for 12.5s, blinks before vanishing!
    const minX = PLAYFIELD_LEFT + 28;
    const maxX = GAME_WIDTH - 28;
    const minY = 36;
    const maxY = GAME_HEIGHT - 36;

    for (const item of s.pickups) {
      item.age += dt;
      if (item.age >= maxLife) continue;

      // Gentle wandering drift + crisp wall bounce so items stay in play and reward active dodging/chasing!
      item.x += item.vx * dt;
      item.y += item.vy * dt + Math.sin(item.age * 4.5) * 22 * dt;

      if (item.x < minX) {
        item.x = minX;
        item.vx = Math.abs(item.vx);
      } else if (item.x > maxX) {
        item.x = maxX;
        item.vx = -Math.abs(item.vx);
      }
      if (item.y < minY) {
        item.y = minY;
        item.vy = Math.abs(item.vy);
      } else if (item.y > maxY) {
        item.y = maxY;
        item.vy = -Math.abs(item.vy);
      }

      // Dynamically turn floating +SHOT items into high-score GEMs once player hits max multishot OR the per-run +SHOT cap (3)!
      if (
        item.kind === 'shot' &&
        (p.upgrades.multishot >= this.balance.maxMultishot || s.shotPickups >= IN_RUN_SHOT_PICKUP_CAP)
      ) {
        item.kind = 'gem';
      }

      if (p.alive) {
        const dx = p.x - item.x;
        const dy = p.y - item.y;
        const dist = Math.hypot(dx, dy);

        // Gentle magnet pull when near player
        const magnetRange = 135;
        const magnetSpeed = 360;
        if (dist < magnetRange && dist > 1) {
          item.x += (dx / dist) * magnetSpeed * dt;
          item.y += (dy / dist) * magnetSpeed * dt;
        }

        if (dist < 30) {
          if (item.kind === 'shield') {
            this.sound.aegisActivate();
            this.addSlotGauge(6.5);
            const f = s.force;
            const wasActive = f.active;
            if (!f.active) {
              f.state = 'attached_front';
              f.x = p.x + FORCE_CONFIG.attachOffsetX;
              f.y = p.y;
            }
            f.active = true;
            f.maxHp = Math.max(1, this.balance.shieldMaxHp);
            f.hp = f.maxHp;
            this.spawnBurst(item.x, item.y, COLORS.forceCore, 16, 200);
            this.addFloatingText(
              p.x,
              p.y - 36,
              wasActive ? `SHIELD RECHARGED! (${f.hp})` : `SHIELD ON! (HP ${f.hp})`,
              '#fbbf24',
            );
          } else if (
            item.kind === 'gem' ||
            p.upgrades.multishot >= this.balance.maxMultishot ||
            s.shotPickups >= IN_RUN_SHOT_PICKUP_CAP
          ) {
            // GEM gives +8% Chrono Slot charge + Gold Coins (15% rate) + Score!
            this.sound.pickupGem();
            s.gemPickups += 1;
            this.addSlotGauge(8);
            const greedMult = 1 + (this.meta.accountUpgrades.coinGreed ?? 0) * 0.2;
            this.grantRunCoins(12);
            const displayCoins = Math.max(1, Math.round(12 * 0.15 * greedMult));
            const bonus = this.balance.gemBonusScore;
            s.score += bonus;
            this.spawnBurst(item.x, item.y, '#fbbf24', 18, 220);
            this.addFloatingText(p.x, p.y - 34, `GEM +${displayCoins}🪙 · SLOT +8%!`, '#fde047');
          } else {
            this.sound.pickupShot();
            s.shotPickups += 1;
            this.addSlotGauge(5);
            p.upgrades.multishot += 1;
            this.spawnBurst(item.x, item.y, '#38bdf8', 14, 180);
            this.addFloatingText(
              p.x,
              p.y - 34,
              `SHOT +1 (${s.shotPickups}/${IN_RUN_SHOT_PICKUP_CAP} · 총 ${p.upgrades.multishot}발)`,
              '#38bdf8',
            );
          }
          continue;
        }
      }

      remaining.push(item);
    }
    s.pickups = remaining;
  }

  private updateDrones(dt: number): void {
    const s = this.state;
    const p = s.player;
    if (s.drones.length === 0) return;

    const orbitRadius = 56;
    const orbitSpeed = 2.8;
    const remaining = [];

    for (const drone of s.drones) {
      if (drone.state === 'retreating' || !p.alive) {
        // Swoop briskly back off the left edge of the playfield!
        drone.vx = Math.min(drone.vx - 1100 * dt, -340);
        drone.x += drone.vx * dt;
        drone.y += drone.vy * dt;
        if (Math.random() < 0.45) {
          this.spawnSpark(drone.x + 10, drone.y, COLORS.bulletDrone, 1);
        }
        if (drone.x < PLAYFIELD_LEFT - 50) {
          continue;
        }
        remaining.push(drone);
        continue;
      }

      drone.angle += orbitSpeed * dt;
      const targetX = p.x + Math.cos(drone.angle) * orbitRadius;
      const targetY = p.y + Math.sin(drone.angle) * orbitRadius;

      if (drone.state === 'entering') {
        // Swoop in fast ("휘릭!") from outside the left edge to orbit position!
        const dx = targetX - drone.x;
        const dy = targetY - drone.y;
        const dist = Math.hypot(dx, dy);
        const step = 920 * dt;
        if (dist <= step + 8) {
          drone.x = targetX;
          drone.y = targetY;
          drone.state = 'orbit';
        } else {
          drone.x += (dx / dist) * step;
          drone.y += (dy / dist) * step;
          if (Math.random() < 0.55) {
            this.spawnSpark(drone.x - 10, drone.y, COLORS.bulletDrone, 1);
          }
        }
      } else {
        drone.x = targetX;
        drone.y = targetY;
      }

      drone.fireCooldown = Math.max(0, drone.fireCooldown - dt);
      if (drone.state === 'orbit' && drone.fireCooldown <= 0) {
        const droneStats = getSlotDroneStats(this.getSlotLevel('drone'));
        drone.fireCooldown = droneStats.fireInterval;

        // Drones fire straight along player's aim angle (no auto-tracking projectiles!)
        const targetAngle = p.aimAngle;
        const powerStats = getSlotPowerStats(this.getSlotLevel('power'));
        const dmgMult =
          (this.hasSlotBuff('power')
            ? powerStats.dmgMult
            : this.hasSlotBuff('seven')
              ? Math.max(1.3, powerStats.dmgMult - 0.1)
              : 1) * this.getMetaDamageMultiplier();
        const spd = 980;
        s.playerBullets.push({
          x: drone.x,
          y: drone.y,
          vx: Math.cos(targetAngle) * spd,
          vy: Math.sin(targetAngle) * spd,
          radius: Math.round(7 * 1.5),
          damage: 9.5 * dmgMult,
          color: COLORS.bulletDrone,
          fromForce: false,
        });
      }

      remaining.push(drone);
    }

    s.drones = remaining;
    p.upgrades.drones = remaining.filter((d) => d.state !== 'retreating').length;
  }

  private updateUpgradeSelection(input: InputState): void {
    const s = this.state;
    const count = s.upgradeOptions.length;
    if (count === 0) return;

    const rects = getUpgradeCardRects(count);

    // Ensure a valid focused index for WASD / D-pad / Left Stick
    if (s.hoveredUpgradeIndex < 0 || s.hoveredUpgradeIndex >= count) {
      s.hoveredUpgradeIndex = 0;
    }

    // Mouse hover updates focus only when mouse actually moves over a card
    let mouseOverIndex = -1;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (
        input.mouseX >= r.x &&
        input.mouseX <= r.x + r.w &&
        input.mouseY >= r.y &&
        input.mouseY <= r.y + r.h
      ) {
        mouseOverIndex = i;
        break;
      }
    }
    if (input.mouseMoved && mouseOverIndex >= 0) {
      s.hoveredUpgradeIndex = mouseOverIndex;
    }

    // WASD / D-pad / Left Thumbstick focus cycling
    if (input.uiNavLeft || input.uiNavUp) {
      s.hoveredUpgradeIndex = (s.hoveredUpgradeIndex - 1 + count) % count;
    } else if (input.uiNavRight || input.uiNavDown) {
      s.hoveredUpgradeIndex = (s.hoveredUpgradeIndex + 1) % count;
    }

    // Number keys 1/2/3 still work directly
    if (
      input.digitJustPressed !== null &&
      input.digitJustPressed >= 1 &&
      input.digitJustPressed <= count
    ) {
      const opt = s.upgradeOptions[input.digitJustPressed - 1];
      if (opt) {
        this.applyUpgradeAndNextStage(opt.id);
      }
      return;
    }

    // Space bar / Facebutton Down selects the focused card
    if (input.uiSelectJustPressed) {
      const opt = s.upgradeOptions[s.hoveredUpgradeIndex];
      if (opt) {
        this.applyUpgradeAndNextStage(opt.id);
      }
      return;
    }

    // Mouse click selects the clicked card
    if (input.mouseLeftJustPressed && mouseOverIndex >= 0) {
      const opt = s.upgradeOptions[mouseOverIndex];
      if (opt) {
        this.applyUpgradeAndNextStage(opt.id);
      }
    }
  }

  private applyUpgradeAndNextStage(id: UpgradeId): void {
    const s = this.state;
    const p = s.player;

    if (id === 'bomb') {
      p.upgrades.bombRateLevel += 1;
      this.addSlotGauge(40);
    } else if (id === 'multishot') {
      if (p.upgrades.multishot < this.balance.maxMultishot) {
        p.upgrades.multishot += 1;
      } else {
        s.score += 5000;
      }
    } else if (id === 'drone') {
      p.upgrades.drones += 1;
      // Rebuild evenly spaced orbit drones around player
      const total = p.upgrades.drones;
      const baseAngle = s.drones.length > 0 ? s.drones[0].angle : 0;
      s.drones = [];
      for (let i = 0; i < total; i++) {
        const angle = baseAngle + (i * Math.PI * 2) / total;
        s.drones.push({
          angle,
          x: p.x + Math.cos(angle) * 54,
          y: p.y + Math.sin(angle) * 54,
          vx: 0,
          vy: 0,
          state: 'orbit',
          fireCooldown: 0.12 * i,
        });
      }
    }

    this.sound.upgradeSelect();

    // Advance to next stage
    s.stageNumber += 1;
    s.stageTime = 0;
    s.stageEventIndex = 0;
    s.bossSpawned = false;
    this.rushNotified = false;
    s.warningTimer = 0;
    s.enemies.length = 0;
    s.enemyBullets.length = 0;
    s.waveBeams.length = 0;
    s.pickups.length = 0;
    p.invulnTimer = 1.6;
    s.mode = 'playing';

    this.addFloatingText(GAME_WIDTH * 0.5, GAME_HEIGHT * 0.36, `STAGE ${s.stageNumber} START!`, '#38bdf8');
  }

  private triggerSlotBomb(label = '💣 BINGO BOMB!! 빠방!!'): void {
    const s = this.state;
    const p = s.player;
    p.invulnTimer = Math.max(p.invulnTimer, 2.0);

    s.bombWaves.push(
      {
        x: p.x,
        y: p.y,
        radius: 24,
        maxRadius: 1500,
        life: 0.72,
        maxLife: 0.72,
      },
      {
        x: p.x,
        y: p.y,
        radius: 10,
        maxRadius: 960,
        life: 0.5,
        maxLife: 0.5,
      },
    );

    // Clear all enemy bullets into score!
    const cleared = s.enemyBullets.length;
    for (const b of s.enemyBullets) {
      this.spawnSpark(b.x, b.y, '#fb7185', 2);
    }
    s.enemyBullets.length = 0;

    if (cleared > 0) {
      const bonus = cleared * 60;
      s.score += bonus;
    }
    this.addFloatingText(PLAYFIELD_LEFT + PLAYFIELD_WIDTH * 0.5, GAME_HEIGHT * 0.34, label, '#fda4af');

    // High-damage blast strike scaled by BOMB symbol level (120 at Lv.1 -> 320 at Lv.5)!
    const bombStats = getSlotBombStats(this.getSlotLevel('bomb'));
    const blastDamage = bombStats.damage * this.getMetaDamageMultiplier();
    for (const e of s.enemies) {
      this.damageEnemy(e, blastDamage);
    }

    this.addShake(0.55, 16);
    this.sound.bomb();
  }

  private updateForcePod(dt: number, input: InputState): void {
    const s = this.state;
    const p = s.player;
    const f = s.force;

    if (!f.active) return;

    f.angle += dt * (f.state === 'launching' ? 12 : 4.2);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);

    // Toggle launch / recall
    if (input.forceJustPressed) {
      if (f.state === 'attached_front') {
        f.state = 'launching';
        f.vx = FORCE_CONFIG.launchSpeed;
        f.vy = 0;
        this.sound.forceToggle(true);
        this.spawnBurst(f.x, f.y, COLORS.forceCore, 10, 180);
      } else if (f.state === 'attached_rear') {
        f.state = 'launching';
        f.vx = -FORCE_CONFIG.launchSpeed * 0.75;
        f.vy = 0;
        this.sound.forceToggle(true);
        this.spawnBurst(f.x, f.y, COLORS.forceCore, 10, 180);
      } else if (f.state === 'floating' || f.state === 'launching') {
        f.state = 'recalling';
        this.sound.forceToggle(false);
      } else if (f.state === 'recalling') {
        f.state = 'floating';
        f.vx = 0;
        f.vy = 0;
      }
    }

    if (f.state === 'attached_front') {
      f.x = p.x + FORCE_CONFIG.attachOffsetX;
      f.y = p.y;
    } else if (f.state === 'attached_rear') {
      f.x = p.x - FORCE_CONFIG.attachOffsetX;
      f.y = p.y;
    } else if (f.state === 'launching') {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= Math.pow(0.08, dt);
      if (Math.abs(f.vx) < 90 || f.x > GAME_WIDTH - 140 || f.x < 70) {
        f.state = 'floating';
        f.vx = 0;
        f.vy = 0;
      }
    } else if (f.state === 'floating') {
      // Gently track player's Y position like R-Type Force
      const dy = p.y - f.y;
      f.y += Math.max(-220, Math.min(220, dy * 3.2)) * dt;
      f.x = Math.max(60, Math.min(GAME_WIDTH - 90, f.x));
      f.y = Math.max(40, Math.min(GAME_HEIGHT - 40, f.y));
    } else if (f.state === 'recalling') {
      const dx = p.x - f.x;
      const dy = p.y - f.y;
      const dist = Math.hypot(dx, dy);
      if (dist < FORCE_CONFIG.attachOffsetX + 12) {
        f.state = f.x >= p.x ? 'attached_front' : 'attached_rear';
        f.vx = 0;
        f.vy = 0;
        this.spawnBurst(f.x, f.y, COLORS.forceCore, 8, 120);
      } else {
        f.x += (dx / dist) * FORCE_CONFIG.recallSpeed * dt;
        f.y += (dy / dist) * FORCE_CONFIG.recallSpeed * dt;
      }
    }

    // Force Pod auto-fires alongside player (aimed toward cursor or rear when rear-docked)
    f.fireCooldown = Math.max(0, f.fireCooldown - dt);
    if (p.alive && f.fireCooldown <= 0) {
      f.fireCooldown = FORCE_CONFIG.fireInterval;
      const aimAngle =
        f.state === 'attached_rear'
          ? Math.PI
          : Math.atan2(p.aimY - f.y, p.aimX - f.x);
      const spd = 960;
      const cos = Math.cos(aimAngle);
      const sin = Math.sin(aimAngle);
      s.playerBullets.push({
        x: f.x + cos * 14,
        y: f.y + sin * 14,
        vx: cos * spd,
        vy: sin * spd,
        radius: Math.round(8 * 1.5),
        damage: 12,
        color: COLORS.bulletForce,
        fromForce: true,
      });
      if (f.state === 'floating' || f.state === 'launching') {
        const spread = 0.28;
        s.playerBullets.push(
          { x: f.x, y: f.y, vx: Math.cos(aimAngle - spread) * 840, vy: Math.sin(aimAngle - spread) * 840, radius: Math.round(6 * 1.5), damage: 8, color: COLORS.bulletForce, fromForce: true },
          { x: f.x, y: f.y, vx: Math.cos(aimAngle + spread) * 840, vy: Math.sin(aimAngle + spread) * 840, radius: Math.round(6 * 1.5), damage: 8, color: COLORS.bulletForce, fromForce: true },
        );
      }
    }

    // Force Pod contact damage against enemies
    for (const e of s.enemies) {
      const dist = Math.hypot(e.x - f.x, e.y - f.y);
      if (dist < e.radius + FORCE_CONFIG.radius) {
        this.damageEnemy(e, FORCE_CONFIG.contactDamagePerSec * dt);
        f.hitFlash = 0.08;
        if (Math.random() < 0.35) {
          this.spawnSpark((e.x + f.x) * 0.5, (e.y + f.y) * 0.5, COLORS.forceCore, 1);
        }
      }
    }
  }

  private updatePlayerBullets(dt: number): void {
    const s = this.state;
    const next = [];
    for (const b of s.playerBullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < PLAYFIELD_LEFT - 40 || b.x > GAME_WIDTH + 40 || b.y < -40 || b.y > GAME_HEIGHT + 40) {
        continue;
      }

      let destroyed = false;
      for (const e of s.enemies) {
        if (b.hitEnemyIds && b.hitEnemyIds.includes(e.id)) continue;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const r = b.radius + e.radius;
        if (dx * dx + dy * dy <= r * r) {
          this.damageEnemy(e, b.damage);
          this.spawnSpark(b.x, b.y, b.color, 2);
          if (b.pierceLeft && b.pierceLeft > 0) {
            b.pierceLeft -= 1;
            b.hitEnemyIds?.push(e.id);
          } else {
            destroyed = true;
            break;
          }
        }
      }
      if (!destroyed) {
        next.push(b);
      }
    }
    s.playerBullets = next;
  }

  private updateWaveBeams(dt: number): void {
    const s = this.state;
    const p = s.player;
    const aliveBeams = [];

    for (const beam of s.waveBeams) {
      beam.life -= dt;
      if (beam.life <= 0) continue;

      const cos = Math.cos(beam.angle);
      const sin = Math.sin(beam.angle);
      beam.x = p.x + cos * 22;
      beam.y = p.y + sin * 22;

      if (
        beam.ctrlX !== undefined &&
        beam.ctrlY !== undefined &&
        beam.endX !== undefined &&
        beam.endY !== undefined
      ) {
        // Curved Bézier tracking laser collision (sample 12 points along the curve + locked enemy!)
        const samples = 12;
        const hitIds = new Set<number>();
        for (let i = 1; i <= samples; i++) {
          const t = i / samples;
          const mt = 1 - t;
          const sx = mt * mt * beam.x + 2 * mt * t * beam.ctrlX + t * t * beam.endX;
          const sy = mt * mt * beam.y + 2 * mt * t * beam.ctrlY + t * t * beam.endY;
          for (const e of s.enemies) {
            if (hitIds.has(e.id)) continue;
            const r = beam.halfHeight + e.radius;
            const dx = e.x - sx;
            const dy = e.y - sy;
            if (dx * dx + dy * dy <= r * r) {
              hitIds.add(e.id);
              this.damageEnemy(e, beam.damagePerSec * dt);
              if (Math.random() < 0.45) {
                this.spawnSpark(sx, sy, '#f5d0fe', 2);
              }
            }
          }
        }
      } else {
        // Straight piercing laser collision
        for (const e of s.enemies) {
          const dx = e.x - beam.x;
          const dy = e.y - beam.y;
          const proj = dx * cos + dy * sin;
          const perp = Math.abs(-dx * sin + dy * cos);
          if (proj >= -e.radius && proj <= beam.length + e.radius && perp <= beam.halfHeight + e.radius) {
            this.damageEnemy(e, beam.damagePerSec * dt);
            if (Math.random() < 0.5) {
              this.spawnSpark(e.x - cos * e.radius * 0.6, e.y - sin * e.radius * 0.6, COLORS.waveBeamInner, 2);
            }
          }
        }
      }

      // Full-charge Wave Cannon cancels enemy bullets in its path!
      if (beam.cancelsBullets) {
        const remaining = [];
        for (const eb of s.enemyBullets) {
          const dx = eb.x - beam.x;
          const dy = eb.y - beam.y;
          const proj = dx * cos + dy * sin;
          const perp = Math.abs(-dx * sin + dy * cos);
          if (proj >= -eb.radius && proj <= beam.length + eb.radius && perp <= beam.halfHeight + eb.radius) {
            this.spawnSpark(eb.x, eb.y, COLORS.waveBeamInner, 2);
            s.score += 25;
          } else {
            remaining.push(eb);
          }
        }
        s.enemyBullets = remaining;
      }

      aliveBeams.push(beam);
    }

    s.waveBeams = aliveBeams;
  }

  private updateEnemies(dt: number): void {
    const s = this.state;
    const p = s.player;
    const survivors: Enemy[] = [];

    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      this.updateEnemyBehavior(e, dt, p.x, p.y);

      // Remove off-screen non-boss enemies
      if (e.role !== 'boss' && (e.x < -120 || e.y < -120 || e.y > GAME_HEIGHT + 120)) {
        continue;
      }

      // Player body collision with enemy
      if (p.alive && p.invulnTimer <= 0) {
        const dist = Math.hypot(e.x - p.x, e.y - p.y);
        if (dist < e.radius * 0.78 + PLAYER_CONFIG.hitboxRadius) {
          this.onPlayerHit();
        }
      }

      survivors.push(e);
    }

    s.enemies = survivors;
  }

  private updateEnemyBehavior(e: Enemy, dt: number, px: number, py: number): void {
    // 0) Invulnerable Boss Phase 1 -> 2 Transformation Sequence!
    if (e.transformTimer > 0) {
      e.transformTimer = Math.max(0, e.transformTimer - dt);
      const progress = 1 - e.transformTimer / Math.max(0.1, e.transformDuration);
      // Smoothly refill Boss HP bar from 0% -> 100% during transformation
      e.hp = Math.max(1, Math.round(e.maxHp * progress));
      // Hold & steady near arena center-right while rearing up
      const holdX = GAME_WIDTH - 270;
      const holdY = GAME_HEIGHT / 2;
      e.x += (holdX - e.x) * Math.min(1, dt * 3.0);
      e.y += (holdY - e.y) * Math.min(1, dt * 3.0);

      // Swirling crimson-lunar energy sparks during transformation
      if (Math.random() < 0.55) {
        const ang = Math.random() * Math.PI * 2;
        const dist = e.radius * (0.6 + Math.random() * 0.7);
        this.spawnSpark(
          e.x + Math.cos(ang) * dist,
          e.y + Math.sin(ang) * dist,
          Math.random() < 0.5 ? '#f43f5e' : '#fef08a',
          1,
        );
      }

      if (e.transformTimer <= 0) {
        e.hp = e.maxHp;
        this.addShake(0.35, 11);
        this.spawnBurst(e.x, e.y, '#f43f5e', 34, 340);
        this.state.bombWaves.push({
          x: e.x,
          y: e.y,
          radius: 20,
          maxRadius: 340,
          life: 0.42,
          maxLife: 0.42,
        });
        this.addFloatingText(e.x, e.y - e.radius - 20, 'WEREWOLF AWAKENED!', '#fda4af');
      }
      return;
    }

    // 1) Movement driven by MonsterDef.moveStyle
    let canFire = false;
    if (e.moveStyle === 'sine') {
      e.x -= e.speed * dt;
      e.y = e.baseY + Math.sin(e.age * 4.2) * 55;
      canFire = e.x < GAME_WIDTH - 40 && e.x > 120;
    } else if (e.moveStyle === 'straight') {
      e.x -= e.speed * dt;
      canFire = e.x < GAME_WIDTH - 40 && e.x > 100;
    } else if (e.moveStyle === 'hover_sine') {
      if (e.x > e.targetX) {
        e.x -= e.speed * dt;
      } else {
        e.x -= 28 * dt;
        e.y = e.baseY + Math.sin(e.age * 2.2) * 42;
      }
      canFire = e.x < GAME_WIDTH - 20;
    } else if (e.moveStyle === 'cruiser_weave') {
      if (e.x > e.targetX) {
        e.x -= e.speed * dt;
      } else {
        e.y = e.baseY + Math.sin(e.age * 1.4) * 90;
        if (e.age > 9.5) {
          e.x -= 90 * dt;
        }
      }
      canFire = e.x < GAME_WIDTH - 30;
    } else if (e.moveStyle === 'boss_oscillate') {
      // Dynamic Up/Down AND Forward/Backward patrol!
      const homeX = GAME_WIDTH - 280;
      if (e.age < 1.35) {
        e.x += (homeX - e.x) * Math.min(1, dt * 2.8);
      } else {
        const t = e.age - 1.35;
        const speedMult = e.phase === 0 ? 1.0 : 1.3;
        const desiredY = GAME_HEIGHT / 2 + Math.sin(t * 1.15 * speedMult) * 205;
        const desiredX = homeX + Math.cos(t * 0.72 * speedMult) * 135;
        e.x += (desiredX - e.x) * Math.min(1, dt * 3.5);
        e.y += (desiredY - e.y) * Math.min(1, dt * 3.5);
      }
      canFire = e.x <= GAME_WIDTH - 90;
    }

    if (!canFire) return;

    // 2) Execute custom editor patterns (stage-configured slot list like [1,2] or [1,2,3,4])
    const bankPatterns = this.patternBank[e.kind] ?? [];
    const allowed =
      e.allowedPatternSlots.length > 0
        ? e.allowedPatternSlots
            .map((slot) => bankPatterns.find((p) => p.slot === slot && p.tracks.length > 0))
            .filter((p): p is NonNullable<typeof p> => Boolean(p))
        : [];
    const activeList =
      allowed.length > 0
        ? allowed
        : bankPatterns.filter((p) => p.enabled && p.tracks.length > 0);

    if (activeList.length > 0) {
      const pattern = activeList[e.activePatternIdx % activeList.length];
      for (const track of pattern.tracks) {
        if (track.keyframes.length === 0) continue;
        for (let r = 0; r < track.repeatCount; r++) {
          const triggerFrame = track.spawnFrame + r * Math.max(1, track.repeatInterval);
          if (e.patternFrame === triggerFrame) {
            this.spawnPatternTrackBullets(e, track, r, px, py);
          }
        }
      }
      e.patternFrame += 1;
      const effectiveLoop = Math.max(
        18,
        Math.round(Math.max(15, pattern.loopFrames) / this.getPressureCadenceScale()),
      );
      if (e.patternFrame >= effectiveLoop) {
        e.patternFrame = 0;
        e.activePatternIdx = (e.activePatternIdx + 1) % activeList.length;
      }
      return;
    }

    // 3) Fallback default shot if all slots are disabled
    const bullets = this.state.enemyBullets;
    e.fireTimer -= dt;
    if (e.fireTimer > 0) return;

    if (e.role === 'boss') {
      e.patternStep++;
      e.fireTimer = 0.24;
      const bossArms = 4 + Math.max(0, this.state.stageNumber - 1);
      fireCrossSpiral(
        bullets,
        e.x - 18,
        e.y,
        bossArms,
        e.patternStep * 0.23,
        118,
        Math.round(9 * 1.25),
        COLORS.enemyBulletMagenta,
        COLORS.enemyBulletCyan,
      );
    } else {
      e.fireTimer = 1.5;
      fireAimedFan(
        bullets,
        e.x - 10,
        e.y,
        px,
        py,
        1,
        0,
        130,
        Math.round(8 * 1.25),
        COLORS.enemyBulletMagenta,
        'orb',
      );
    }
  }

  private spawnPatternTrackBullets(
    e: Enemy,
    track: BulletTrack,
    repeatIndex: number,
    px: number,
    py: number,
  ): void {
    // Apply global -30% enemy danmaku density scale (enemyBulletDensityScale = 0.70)
    const density = Math.max(0.25, this.balance.enemyBulletDensityScale);
    let count = Math.max(1, Math.round(track.count * density));
    let effectiveSpreadDeg = track.spreadDeg;
    const bulletRadius = Math.max(3, Math.round(track.radius * this.balance.enemyBulletSizeScale));
    if (e.role === 'boss') {
      const boostedCount = computeBossBulletCount(count, this.state.stageNumber, this.balance);
      const safe = ensureSafeBossSpacing(boostedCount, effectiveSpreadDeg, bulletRadius);
      count = safe.count;
      effectiveSpreadDeg = safe.spreadDeg;
    }
    const spreadRad = (effectiveSpreadDeg * Math.PI) / 180;
    const stepRad = (track.angleStepDeg * Math.PI) / 180;

    // Base keyframes are authored assuming -X is "forward" (left).
    // When aiming at player, rotate so -X aligns with (player - enemy).
    let baseRot = repeatIndex * stepRad;
    if (track.aimAtPlayer) {
      const toPlayer = Math.atan2(py - e.y, px - e.x);
      baseRot += toPlayer - Math.PI;
    }

    const isFullRing = effectiveSpreadDeg >= 359;
    for (let i = 0; i < count; i++) {
      let offsetRad = 0;
      if (count > 1) {
        if (isFullRing) {
          offsetRad = (i * Math.PI * 2) / count;
        } else {
          const t = i / (count - 1) - 0.5;
          offsetRad = t * spreadRad;
        }
      }
      const rot = baseRot + offsetRad;
      const start = evaluatePathAtFrame(track.keyframes, 0, rot);
      if (!start) continue;

      this.state.enemyBullets.push({
        x: e.x + start.dx,
        y: e.y + start.dy,
        vx: start.vx * 60 * this.balance.enemyBulletSpeedScale,
        vy: start.vy * 60 * this.balance.enemyBulletSpeedScale,
        radius: bulletRadius,
        color: track.color,
        shape: track.shape,
        grazed: false,
        age: 0,
        pathMotion: {
          originX: e.x,
          originY: e.y,
          rotationRad: rot,
          localFrame: 0,
          keyframes: track.keyframes,
        },
      });
    }
  }

  private damageEnemy(e: Enemy, amount: number): void {
    if (e.hp <= 0) return;
    // Completely INVULNERABLE while transforming between phases!
    if (e.transformTimer > 0) {
      if (Math.random() < 0.25) {
        this.spawnSpark(e.x - e.radius * 0.6, e.y + (Math.random() - 0.5) * 40, '#fef08a', 1);
      }
      return;
    }
    e.hp -= amount;
    e.hitFlash = 0.06;
    this.sound.enemyHit();
    this.addSlotGauge(Math.min(1.0, amount * 0.032));

    if (e.hp <= 0) {
      // Boss phase transition -> enter invulnerable Transformation Sequence!
      if (e.role === 'boss' && e.phase + 1 < e.maxPhases) {
        e.phase += 1;
        e.maxHp = e.phaseHp[e.phase];
        e.hp = 1; // Refills smoothly 0% -> 100% during transformTimer
        e.transformDuration = 2.2;
        e.transformTimer = 2.2;
        e.patternStep = 0;
        e.patternFrame = 0;
        e.fireTimer = 1.0;
        this.addSlotGauge(this.balance.bombGainBoss);
        this.cancelAllEnemyBullets(100);
        this.addShake(0.45, 11);
        this.sound.bossPhaseBreak();
        this.sound.bossTransformHowl();
        this.spawnBurst(e.x, e.y, COLORS.enemyBulletAmber, 34, 340);
        this.addFloatingText(e.x, e.y - 72, 'TRANSFORMING... (INVULNERABLE)', '#fbbf24');
        return;
      }

      // Destroyed — big jump to Chrono Slot Gauge + Gold Coins based on enemy role!
      const s = this.state;
      if (e.role === 'normal') s.killsNormal += 1;
      else if (e.role === 'elite') s.killsElite += 1;
      else s.killsBoss += 1;

      const killSlotGain =
        e.role === 'normal'
          ? this.balance.bombGainNormal
          : e.role === 'elite'
            ? this.balance.bombGainElite
            : this.balance.bombGainBoss;
      this.addSlotGauge(killSlotGain);
      this.grantRunCoins(e.role === 'normal' ? 3 : e.role === 'elite' ? 15 : 80);

      // Shield is Chrono Slot (AEGIS) ONLY! Elites drop +SHOT up to IN_RUN_SHOT_PICKUP_CAP (3/run),
      // with a 4-elite bad-luck pity guarantee so players never suffer 0-drop streaks!
      if (e.role === 'elite' && this.balance.eliteDropsShotItem) {
        const canDropShot =
          s.player.upgrades.multishot < this.balance.maxMultishot &&
          s.shotPickups < IN_RUN_SHOT_PICKUP_CAP;
        s.elitesSinceShotDrop += 1;
        const pityTriggered = s.elitesSinceShotDrop >= 4;
        const dropShot =
          canDropShot && (pityTriggered || Math.random() * 100 < this.balance.shotDropChance);
        if (dropShot) {
          s.elitesSinceShotDrop = 0;
        }
        const ang = Math.random() * Math.PI * 2;
        const roamSpd = 75 + Math.random() * 40;
        s.pickups.push({
          x: Math.max(PLAYFIELD_LEFT + 32, Math.min(GAME_WIDTH - 32, e.x)),
          y: Math.max(40, Math.min(GAME_HEIGHT - 40, e.y)),
          vx: Math.cos(ang) * roamSpd,
          vy: Math.sin(ang) * roamSpd,
          kind: dropShot ? 'shot' : 'gem',
          age: 0,
        });
      } else if (e.role === 'normal' && Math.random() < 0.13) {
        const ang = Math.random() * Math.PI * 2;
        const roamSpd = 68 + Math.random() * 40;
        s.pickups.push({
          x: Math.max(PLAYFIELD_LEFT + 32, Math.min(GAME_WIDTH - 32, e.x)),
          y: Math.max(40, Math.min(GAME_HEIGHT - 40, e.y)),
          vx: Math.cos(ang) * roamSpd,
          vy: Math.sin(ang) * roamSpd,
          kind: 'gem',
          age: 0,
        });
      }

      s.chain += 1;
      if (s.chain > s.maxChain) s.maxChain = s.chain;
      s.chainTimer = 3.0;
      const gained = Math.round(e.score * (1 + Math.min(2, s.chain * 0.08)));
      s.score += gained;

      const isLarge = e.role === 'elite' || e.role === 'boss';
      this.addFloatingText(e.x, e.y - 14, `+${gained}`, '#e0f2fe');

      if (e.role === 'boss') {
        // Start dramatic multi-pop + final blast Boss death sequence!
        this.cancelAllEnemyBullets(150);
        s.player.invulnTimer = Math.max(s.player.invulnTimer, 3.0);
        this.sound.bossDeathPop();
        this.addShake(0.35, 9);
        s.bossDeathSeq = {
          x: e.x,
          y: e.y,
          radius: e.radius,
          color: e.color,
          timer: 0,
          duration: 2.45,
          nextPopTimer: 0.14,
          finalBlastDone: false,
          flashAlpha: 0,
        };
      } else {
        this.sound.enemyDestroy(isLarge);
        this.spawnBurst(e.x, e.y, isLarge ? '#fbbf24' : '#38bdf8', isLarge ? 36 : 16, isLarge ? 320 : 210);
        if (isLarge) {
          this.addShake(0.22, 6);
        }
      }
    }
  }

  private updateBossDeathSeq(dt: number): void {
    const s = this.state;
    const seq = s.bossDeathSeq;
    if (!seq) return;

    seq.timer += dt;
    if (seq.flashAlpha > 0) {
      seq.flashAlpha = Math.max(0, seq.flashAlpha - dt * 1.45);
    }

    // Phase 1 (0.0s ~ 1.75s): "펑! 펑! 펑! 펑!" rapid chain explosions across Boss hull
    if (!seq.finalBlastDone) {
      seq.nextPopTimer -= dt;
      if (seq.nextPopTimer <= 0 && seq.timer < 1.72) {
        const progress = seq.timer / 1.72;
        seq.nextPopTimer = Math.max(0.08, 0.2 - progress * 0.1);
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * seq.radius * 0.92;
        const px = seq.x + Math.cos(angle) * dist;
        const py = seq.y + Math.sin(angle) * dist;
        const popColor = Math.random() < 0.5 ? '#fbbf24' : '#f43f5e';
        this.spawnBurst(px, py, popColor, 18, 260);
        this.sound.bossDeathPop();
        this.addShake(0.18, 7 + progress * 5);
      }

      // Phase 2 (1.75s): "콰과광!!" massive core detonation + shockwave + white flash
      if (seq.timer >= 1.75) {
        seq.finalBlastDone = true;
        seq.flashAlpha = 0.85;
        this.sound.bossFinalExplosion();
        this.addShake(0.65, 18);
        this.spawnBurst(seq.x, seq.y, '#ffffff', 42, 460);
        this.spawnBurst(seq.x, seq.y, '#fbbf24', 38, 380);
        this.spawnBurst(seq.x, seq.y, seq.color, 32, 320);

        // Dual expanding shockwave rings
        s.bombWaves.push(
          { x: seq.x, y: seq.y, radius: 18, maxRadius: 560, life: 0.55, maxLife: 0.55 },
          { x: seq.x, y: seq.y, radius: 10, maxRadius: 360, life: 0.42, maxLife: 0.42 },
        );
        this.addFloatingText(seq.x, seq.y - 30, 'TARGET DESTROYED!', '#fde047');
      }
    }

    // Phase 3 (2.45s): Sequence complete -> Page Clear Coin Bonus + Seamless Next Page (NO upgrade pause!)
    if (seq.timer >= seq.duration) {
      s.bossDeathSeq = null;
      this.grantRunCoins(50 * s.stageNumber);
      if (s.stageNumber >= this.balance.maxStages) {
        this.bankRunRewards();
        this.sound.victoryFanfare();
        s.mode = 'clear';
      } else {
        this.advanceToNextPage();
      }
    }
  }

  private advanceToNextPage(): void {
    const s = this.state;
    const p = s.player;
    const prevStage = s.stageNumber;
    s.bgBlendFromStage = prevStage;
    s.bgBlendProgress = 0; // Start smooth 3.2s background crossfade!
    s.stageNumber += 1;
    s.stageTime = 0;
    s.stageEventIndex = 0;
    s.bossSpawned = false;
    this.rushNotified = false;
    s.warningTimer = 0;
    s.enemyBullets.length = 0;
    p.invulnTimer = Math.max(p.invulnTimer, 2.2);
    // Extended 3.5s calm breathing pause between pages while the world blends into the next Page!
    s.pageGraceTimer = 3.5;
    s.pageBannerTimer = 3.5;
    s.pageBannerTitle = `PHASE ${toRomanNumeral(s.stageNumber)}`;
    s.pageBannerSub = getPageSubtitle(s.stageNumber);
    this.sound.phaseStart();
  }

  private deploySlotDroneSquad(): number {
    const s = this.state;
    const p = s.player;
    const count = getSlotDroneStats(this.getSlotLevel('drone')).count;
    s.drones = [];
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count;
      const spreadY = (i - (count - 1) * 0.5) * 72;
      s.drones.push({
        angle,
        x: PLAYFIELD_LEFT - 45 - i * 26,
        y: Math.max(60, Math.min(GAME_HEIGHT - 60, p.y + spreadY)),
        vx: 0,
        vy: 0,
        state: 'entering',
        fireCooldown: 0.12 * i,
      });
    }
    p.upgrades.drones = count;
    this.sound.droneDeploy();
    return count;
  }

  private retreatSlotDroneSquad(): void {
    const s = this.state;
    if (s.drones.length > 0) {
      this.sound.droneRetreat();
    }
    for (let i = 0; i < s.drones.length; i++) {
      const d = s.drones[i];
      d.state = 'retreating';
      d.vx = -220;
      d.vy = (i % 2 === 0 ? -1 : 1) * (45 + (i % 3) * 28);
    }
  }

  private cancelAllEnemyBullets(pointsPerBullet: number): void {
    const s = this.state;
    const count = s.enemyBullets.length;
    for (const b of s.enemyBullets) {
      this.spawnSpark(b.x, b.y, '#fbbf24', 2);
    }
    s.enemyBullets.length = 0;
    if (count > 0) {
      const bonus = count * pointsPerBullet;
      s.score += bonus;
      this.addFloatingText(GAME_WIDTH * 0.5, 160, `CANCEL BONUS +${bonus}`, '#fbbf24');
    }
  }

  private updateEnemyBullets(dt: number): void {
    const s = this.state;
    const p = s.player;
    const f = s.force;
    const next = [];

    const aegisStats = getSlotAegisStats(this.getSlotLevel('aegis'));
    const bulletTimeScale = this.hasSlotBuff('aegis') ? aegisStats.bulletTimeScale : 1;
    const pressureSpeedScale = this.getPressureBulletSpeedScale();
    const effDt = dt * bulletTimeScale;
    const velocityPressureMult =
      pressureSpeedScale / Math.max(0.1, this.balance.enemyBulletSpeedScale);

    for (const b of s.enemyBullets) {
      if (b.pathMotion) {
        b.pathMotion.localFrame += pressureSpeedScale * bulletTimeScale;
        const pos = evaluatePathAtFrame(
          b.pathMotion.keyframes,
          b.pathMotion.localFrame,
          b.pathMotion.rotationRad,
        );
        if (pos) {
          b.x = b.pathMotion.originX + pos.dx;
          b.y = b.pathMotion.originY + pos.dy;
          b.vx = pos.vx * 60 * pressureSpeedScale;
          b.vy = pos.vy * 60 * pressureSpeedScale;
        } else {
          b.x += b.vx * effDt * velocityPressureMult;
          b.y += b.vy * effDt * velocityPressureMult;
        }
      } else {
        b.x += b.vx * effDt * velocityPressureMult;
        b.y += b.vy * effDt * velocityPressureMult;
      }
      b.age += dt;

      // Stay alive until completely outside the playfield
      const margin = Math.round(b.radius * 2) + 24;
      if (
        b.x < PLAYFIELD_LEFT - margin ||
        b.x > GAME_WIDTH + margin ||
        b.y < -margin ||
        b.y > GAME_HEIGHT + margin ||
        b.age > 24
      ) {
        continue;
      }

      // 1) Chrono Slot AEGIS Timed Unlimited Shield (blocks unlimited bullets until buff expires!)
      if (f.active) {
        const fdx = b.x - f.x;
        const fdy = b.y - f.y;
        const fr = FORCE_CONFIG.radius + b.radius;
        if (fdx * fdx + fdy * fdy <= fr * fr) {
          f.hitFlash = 0.08;
          f.blockedCount += 1;
          s.score += 30;
          this.sound.forceBlock();
          this.spawnSpark(b.x, b.y, COLORS.forceCore, 3);
          continue;
        }
      }

      // 2) Player hitbox & graze check
      if (p.alive) {
        const pdx = b.x - p.x;
        const pdy = b.y - p.y;
        const distSq = pdx * pdx + pdy * pdy;

        const hitR = PLAYER_CONFIG.hitboxRadius + b.radius * 0.68;
        if (p.invulnTimer <= 0 && distSq <= hitR * hitR) {
          this.onPlayerHit();
          continue;
        }

        const grazeR = PLAYER_CONFIG.grazeRadius + b.radius;
        if (!b.grazed && distSq <= grazeR * grazeR) {
          b.grazed = true;
          s.graze += 1;
          s.score += 100;
          s.chainTimer = Math.max(s.chainTimer, 2.5);
          this.sound.graze();
          this.spawnSpark((b.x + p.x) * 0.5, (b.y + p.y) * 0.5, '#e0f2fe', 2);
        }
      }

      next.push(b);
    }

    s.enemyBullets = next;
  }

  private onPlayerHit(): void {
    const s = this.state;
    const p = s.player;
    if (!p.alive || s.playerDeathSeq) return;

    p.lives -= 1;
    s.hitsTaken += 1;
    s.chain = 0;
    s.playerHitFlash = 1.0;
    p.hitFlash = 0.45;

    // Clear nearby bullets with sparks for fair visual breathing room
    const clearRadius = p.lives <= 0 ? 320 : 250;
    const kept = [];
    for (const b of s.enemyBullets) {
      if (Math.hypot(b.x - p.x, b.y - p.y) <= clearRadius) {
        this.spawnSpark(b.x, b.y, '#fda4af', 2);
      } else {
        kept.push(b);
      }
    }
    s.enemyBullets = kept;

    // Vivid crimson + white impact bursts & shockwave rings
    this.spawnBurst(p.x, p.y, '#f43f5e', 34, 340);
    this.spawnBurst(p.x, p.y, '#ffffff', 16, 220);
    s.particles.push(
      {
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        size: 24,
        color: '#f43f5e',
        life: 0.42,
        maxLife: 0.42,
        shape: 'ring',
      },
      {
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        size: 12,
        color: '#ffffff',
        life: 0.3,
        maxLife: 0.3,
        shape: 'ring',
      },
    );

    if (p.lives <= 0 && p.revivesLeft > 0) {
      // Dramatic 3-Tier Phoenix Resurrection!
      // Lv.1: HP 1 + bullet clear + 3.0s invuln
      // Lv.2: HP 2 (Full) + bullet clear + 3.5s invuln
      // Lv.3: HP 2 (Full) + bullet clear + 3.5s invuln + Instant 100% Chrono Slot Spin!
      const reviveLv = Math.max(1, this.meta.accountUpgrades.revive ?? 1);
      p.revivesLeft -= 1;
      s.revivesUsed += 1;
      p.lives = reviveLv >= 2 ? PLAYER_CONFIG.startingLives : 1;
      p.invulnTimer = reviveLv >= 2 ? 3.5 : 3.0;
      s.hitstopTimer = 0.14;
      this.addShake(0.55, 16);
      this.sound.reviveFanfare();

      // Clear every enemy bullet on screen into golden sparks!
      for (const b of s.enemyBullets) {
        this.spawnSpark(b.x, b.y, '#fde047', 2);
      }
      s.enemyBullets.length = 0;

      // Golden resurrection shockwaves & radiance burst
      s.bombWaves.push(
        { x: p.x, y: p.y, radius: 18, maxRadius: 1450, life: 0.72, maxLife: 0.72 },
        { x: p.x, y: p.y, radius: 10, maxRadius: 900, life: 0.48, maxLife: 0.48 },
      );
      this.spawnBurst(p.x, p.y, '#fde047', 42, 380);
      this.spawnBurst(p.x, p.y, '#ffffff', 24, 260);

      let reviveBanner = '🕊️ RESURRECTION! (HP 1 · 기사회생!)';
      if (reviveLv >= 3) {
        reviveBanner = '🕊️ PHOENIX OVERDRIVE!! (HP 2 + SLOT 100%!)';
        if (s.slot.phase === 'charging') {
          this.addSlotGauge(100);
        }
      } else if (reviveLv >= 2) {
        reviveBanner = '🕊️ FULL RESURRECTION!! (HP 2 회복!)';
      }
      this.addFloatingText(
        PLAYFIELD_LEFT + PLAYFIELD_WIDTH * 0.5,
        GAME_HEIGHT * 0.36,
        reviveBanner,
        '#fde047',
      );
      return;
    }

    if (p.lives <= 0) {
      // Fatal hit: begin dramatic glowing light -> dust disintegration sequence!
      p.alive = false;
      s.waveBeams.length = 0;
      s.drones.length = 0;
      s.force.active = false;
      s.hitstopTimer = 0.12;
      this.addShake(0.6, 18);
      this.sound.playerDeath();

      const dust: PlayerDeathDust[] = [];
      const palette = ['#ffffff', '#fef08a', '#bae6fd', '#fde68a', '#f9a8d4'];
      // Initial rising motes as body starts glowing
      for (let i = 0; i < 36; i++) {
        const ox = (Math.random() - 0.5) * 52;
        const oy = (Math.random() - 0.5) * 44;
        const maxLife = 1.1 + Math.random() * 0.9;
        dust.push({
          x: p.x + ox,
          y: p.y + oy,
          vx: (Math.random() - 0.5) * 28 + 10,
          vy: -24 - Math.random() * 55,
          size: 1.8 + Math.random() * 2.8,
          color: palette[Math.floor(Math.random() * palette.length)],
          life: maxLife,
          maxLife,
          twinkleOffset: Math.random() * Math.PI * 2,
          swayAmp: 10 + Math.random() * 20,
        });
      }

      s.playerDeathSeq = {
        x: p.x,
        y: p.y,
        timer: 0,
        duration: 2.65,
        flashAlpha: 0.72,
        dustBurstDone: false,
        dust,
      };
    } else {
      s.hitstopTimer = 0.095;
      this.addShake(0.5, 15);
      this.sound.playerHit();
      p.invulnTimer = PLAYER_CONFIG.invulnDuration;
      this.addFloatingText(
        p.x,
        p.y - 36,
        p.lives === 1 ? 'HIT! LAST LIFE!' : 'HIT! -1 LIFE',
        p.lives === 1 ? '#fde047' : '#fda4af',
      );
    }
  }

  private updatePlayerDeathSeq(dt: number): void {
    const s = this.state;
    const seq = s.playerDeathSeq;
    if (!seq) return;

    seq.timer += dt;
    if (seq.flashAlpha > 0) {
      seq.flashAlpha = Math.max(0, seq.flashAlpha - dt * 1.35);
    }

    // At peak radiance (t = 0.48s), body dissolves into a cloud of glowing light dust!
    if (!seq.dustBurstDone && seq.timer >= 0.48) {
      seq.dustBurstDone = true;
      seq.flashAlpha = Math.max(seq.flashAlpha, 0.78);
      this.addShake(0.35, 9);

      const palette = ['#ffffff', '#fef08a', '#bae6fd', '#fde68a', '#e0f2fe', '#fbcfe8'];
      for (let i = 0; i < 150; i++) {
        // Sample particles from witch silhouette region so she visibly crumbles into dust
        const angle = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random());
        const ox = Math.cos(angle) * 32 * rad;
        const oy = Math.sin(angle) * 26 * rad;
        const burstSpd = 18 + Math.random() * 95;
        const maxLife = 1.15 + Math.random() * 1.15;
        seq.dust.push({
          x: seq.x + ox,
          y: seq.y + oy,
          vx: Math.cos(angle) * burstSpd * 0.7 + 14 + (Math.random() - 0.5) * 25,
          vy: Math.sin(angle) * burstSpd * 0.45 - 32 - Math.random() * 78,
          size: 1.6 + Math.random() * 3.6,
          color: palette[Math.floor(Math.random() * palette.length)],
          life: maxLife,
          maxLife,
          twinkleOffset: Math.random() * Math.PI * 2,
          swayAmp: 12 + Math.random() * 28,
        });
      }

      // Radiant expanding rings on dissolution
      s.particles.push(
        {
          x: seq.x,
          y: seq.y,
          vx: 0,
          vy: 0,
          size: 20,
          color: '#fef08a',
          life: 0.7,
          maxLife: 0.7,
          shape: 'ring',
        },
        {
          x: seq.x,
          y: seq.y,
          vx: 0,
          vy: 0,
          size: 12,
          color: '#ffffff',
          life: 0.52,
          maxLife: 0.52,
          shape: 'ring',
        },
      );
    }

    // Drift, gently sway, and fade all light dust motes
    const nextDust = [];
    for (const d of seq.dust) {
      d.life -= dt;
      if (d.life <= 0) continue;
      const sway = Math.sin(seq.timer * 4.5 + d.twinkleOffset) * d.swayAmp;
      d.x += (d.vx + sway) * dt;
      d.y += d.vy * dt;
      // Gentle air drag on horizontal velocity, slight buoyant float upward
      d.vx *= Math.pow(0.45, dt);
      d.vy = d.vy * Math.pow(0.75, dt) - 14 * dt;
      nextDust.push(d);
    }
    seq.dust = nextDust;

    // Complete -> bank run coins & EXP, then show Game Over overlay cleanly
    if (seq.timer >= seq.duration) {
      s.playerDeathSeq = null;
      this.bankRunRewards();
      this.sound.gameOverJingle();
      s.mode = 'gameover';
    }
  }

  private updateBombWaves(dt: number): void {
    const next = [];
    for (const w of this.state.bombWaves) {
      w.life -= dt;
      if (w.life <= 0) continue;
      const progress = 1 - w.life / w.maxLife;
      w.radius = 20 + progress * w.maxRadius;
      next.push(w);
    }
    this.state.bombWaves = next;
  }

  private updateParticles(dt: number): void {
    const next = [];
    for (const pt of this.state.particles) {
      pt.life -= dt;
      if (pt.life <= 0) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.25, dt);
      pt.vy *= Math.pow(0.25, dt);
      next.push(pt);
    }
    this.state.particles = next;
  }

  private updateFloatingTexts(dt: number): void {
    const next = [];
    for (const ft of this.state.floatingTexts) {
      ft.life -= dt;
      if (ft.life <= 0) continue;
      ft.y += ft.vy * dt;
      next.push(ft);
    }
    this.state.floatingTexts = next;
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.25 + Math.random() * 0.85);
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 3.5,
        color,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        shape: 'circle',
      });
    }
    this.state.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16,
      color,
      life: 0.26,
      maxLife: 0.26,
      shape: 'ring',
    });
  }

  private spawnSpark(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 140;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.2,
        color,
        life: 0.16 + Math.random() * 0.14,
        maxLife: 0.3,
        shape: 'spark',
      });
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    this.state.floatingTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  public hasSlotBuff(sym: SlotSymbolId): boolean {
    const slot = this.state.slot;
    return slot.phase === 'active' && slot.activeBuffs.includes(sym);
  }

  private addSlotGauge(amount: number): void {
    const s = this.state;
    const slot = s.slot;
    if (!s.player.alive || slot.phase !== 'charging' || amount <= 0) return;

    const metaSlotBonus = (this.meta.accountUpgrades.slotSpeed ?? 0) * 0.12;
    const rateMult = 1 + metaSlotBonus + (s.player.upgrades.bombRateLevel - 1) * 0.25;
    slot.gauge = Math.min(100, slot.gauge + amount * rateMult);
    if (slot.gauge >= 100) {
      // Trigger 3x3 Arcana Reel Spin!
      slot.phase = 'spinning';
      slot.spinTimer = 0;
      slot.spinDuration = 1.9;
      slot.tickTimer = 0;
      slot.lockedCols = [false, false, false];
      slot.colLockElapsed = [0, 0, 0];
      slot.bingoLines = [];
      slot.activeBuffs = [];
      slot.pendingBombStrikes = 0;
      slot.nextBombStrikeTimer = 0;
      slot.totalBombStrikes = 0;
      slot.targetGrid = generateSlotTargetGrid(this.getSlotLevel('seven'));
      this.sound.slotStart();
      this.addFloatingText(s.player.x, s.player.y - 44, 'CHRONO SLOT SPIN!!', '#fde047');
    }
  }

  private updateSlotMachine(dt: number): void {
    const s = this.state;
    const slot = s.slot;
    if (slot.bingoFlash > 0) {
      slot.bingoFlash = Math.max(0, slot.bingoFlash - dt * 1.4);
    }

    if (slot.phase === 'charging') {
      // Slow natural passive recharge so survival ("존버") steadily builds toward the next 777 spin!
      if (s.player.alive && !s.playerDeathSeq) {
        this.addSlotGauge(this.balance.bombPassiveRate * dt);
      }
      return;
    }

    if (slot.phase === 'spinning') {
      slot.spinTimer += dt;
      slot.tickTimer -= dt;

      // Advance lock bounce timers for already-locked reels
      for (let col = 0; col < 3; col++) {
        if (slot.lockedCols[col]) {
          slot.colLockElapsed[col] += dt;
        }
      }

      // Lock columns 0 -> 1 -> 2 sequentially ("띡! 띡! 짠!!")
      const lockTimes = [0.72, 1.24, 1.76];
      for (let col = 0; col < 3; col++) {
        if (!slot.lockedCols[col] && slot.spinTimer >= lockTimes[col]) {
          slot.lockedCols[col] = true;
          slot.colLockElapsed[col] = 0;
          for (let row = 0; row < 3; row++) {
            const idx = row * 3 + col;
            slot.grid[idx] = slot.targetGrid[idx];
          }
          this.sound.slotStop(col);
        }
      }

      // Spin unlocked columns rapidly with "띠리리리링~" audio ticks
      if (slot.tickTimer <= 0) {
        slot.tickTimer = 0.068;
        let anySpinning = false;
        for (let col = 0; col < 3; col++) {
          if (slot.lockedCols[col]) continue;
          anySpinning = true;
          for (let row = 0; row < 3; row++) {
            const idx = row * 3 + col;
            const cur = SLOT_SYMBOLS.indexOf(slot.grid[idx]);
            slot.grid[idx] = SLOT_SYMBOLS[(cur + 1 + ((row + col) % 2)) % SLOT_SYMBOLS.length];
          }
        }
        if (anySpinning) {
          this.sound.slotTick(Math.floor(slot.spinTimer * 18));
        }
      }

      // Finish spin -> evaluate 3x3 Bingo lines & grant timed/instant abilities!
      if (slot.spinTimer >= slot.spinDuration) {
        for (let i = 0; i < 9; i++) {
          slot.grid[i] = slot.targetGrid[i];
        }
        slot.lockedCols = [true, true, true];
        const lines = detectSlotBingoLines(slot.grid);
        slot.bingoLines = lines;

        const uniqueBuffs: SlotSymbolId[] = [];
        for (const l of lines) {
          if (!uniqueBuffs.includes(l.symbol)) {
            uniqueBuffs.push(l.symbol);
          }
        }

        if (uniqueBuffs.length > 0) {
          s.slotTriggers += 1;
          slot.activeBuffs = uniqueBuffs;
          const isSeven = uniqueBuffs.includes('seven');
          const hasBomb = uniqueBuffs.includes('bomb');
          const isBombOnly = uniqueBuffs.length === 1 && hasBomb;
          const bombStats = getSlotBombStats(this.getSlotLevel('bomb'));
          const totalStrikes = hasBomb || isSeven ? Math.max(1, lines.length) : 0;
          const minBombDuration =
            totalStrikes > 0 ? (totalStrikes - 1) * bombStats.followUpDelay + 2.4 : 0;

          // Compute dynamic buff duration from the player's upgraded Chrono Slot symbol levels!
          let bestDuration = 6;
          for (const sym of uniqueBuffs) {
            if (sym === 'rapid') bestDuration = Math.max(bestDuration, getSlotRapidStats(this.getSlotLevel('rapid')).duration);
            else if (sym === 'power') bestDuration = Math.max(bestDuration, getSlotPowerStats(this.getSlotLevel('power')).duration);
            else if (sym === 'aegis') bestDuration = Math.max(bestDuration, getSlotAegisStats(this.getSlotLevel('aegis')).duration);
            else if (sym === 'drone') bestDuration = Math.max(bestDuration, getSlotDroneStats(this.getSlotLevel('drone')).duration);
            else if (sym === 'seven') bestDuration = Math.max(bestDuration, getSlotSevenStats(this.getSlotLevel('seven')).duration);
          }

          slot.buffDuration = isBombOnly
            ? minBombDuration
            : Math.max(minBombDuration, bestDuration + Math.max(0, lines.length - 1) * 2.5);
          slot.buffTimer = slot.buffDuration;
          slot.phase = 'active';
          slot.bingoFlash = 1.0;
          slot.totalBombStrikes = totalStrikes;
          slot.pendingBombStrikes = Math.max(0, totalStrikes - 1);
          slot.nextBombStrikeTimer = slot.pendingBombStrikes > 0 ? bombStats.followUpDelay : 0;

          this.sound.slotBingo(lines.length, isSeven);
          this.spawnBurst(s.player.x, s.player.y, isSeven ? '#e879f9' : '#fde047', 26, 260);

          // Strike 1 fires immediately; for 2+ line Bingo, follow-up strikes fire every 3.0s!
          if (totalStrikes > 0) {
            const strikeTag = totalStrikes > 1 ? ` [1/${totalStrikes}]` : '';
            this.triggerSlotBomb(
              isSeven
                ? `★ 777 JACKPOT STRIKE${strikeTag}!! 빠방!! ★`
                : `💣 BINGO STRIKE${strikeTag}!! 빠방!!`,
            );
          }
          if (uniqueBuffs.includes('aegis')) {
            this.sound.aegisActivate();
            const f = s.force;
            if (!f.active) {
              f.state = 'attached_front';
              f.x = s.player.x + FORCE_CONFIG.attachOffsetX;
              f.y = s.player.y;
            }
            f.active = true;
            f.maxHp = 999;
            f.hp = 999;
          }
          if (uniqueBuffs.includes('drone')) {
            const count = this.deploySlotDroneSquad();
            this.addFloatingText(
              s.player.x,
              s.player.y - 52,
              `🛸 DRONE SQUAD DEPLOYED! (${count}기)`,
              '#34d399',
            );
          }
          if (isSeven && s.player.upgrades.multishot < this.balance.maxMultishot) {
            s.player.upgrades.multishot += 1;
            this.addFloatingText(
              s.player.x,
              s.player.y - 72,
              `777 BONUS! SHOT +1 (${s.player.upgrades.multishot}/${this.balance.maxMultishot})`,
              '#f0abfc',
            );
          }

          const titles = uniqueBuffs.map((b) => `${SLOT_SYMBOL_META[b].icon} ${SLOT_SYMBOL_META[b].title}`).join('  +  ');
          const descs = uniqueBuffs.map((b) => SLOT_SYMBOL_META[b].desc).join(' · ');
          const badge =
            lines.length >= 2
              ? `★★ ${lines.length}-LINE BINGO! ★★`
              : `★ CHRONO SLOT BINGO! ★`;
          // Keep notification alive for the ENTIRE active buff duration!
          s.slotNotifyTimer = slot.buffDuration;
          s.slotNotifyBadge = badge;
          s.slotNotifyTitle = titles;
          s.slotNotifyDesc = descs;
          s.slotNotifyColor = isSeven ? '#e879f9' : SLOT_SYMBOL_META[uniqueBuffs[0]].color;
        } else {
          slot.phase = 'charging';
          slot.gauge = 0;
        }
      }
    } else if (slot.phase === 'active') {
      for (let col = 0; col < 3; col++) {
        slot.colLockElapsed[col] += dt;
      }
      // Handle delayed multi-line Bingo Bomb follow-up strikes (every 3.0s)!
      if (slot.pendingBombStrikes > 0 && s.player.alive && !s.playerDeathSeq) {
        slot.nextBombStrikeTimer -= dt;
        if (slot.nextBombStrikeTimer <= 0) {
          slot.pendingBombStrikes -= 1;
          const strikeIdx = slot.totalBombStrikes - slot.pendingBombStrikes;
          const isSeven = slot.activeBuffs.includes('seven');
          this.triggerSlotBomb(
            isSeven
              ? `★ 777 FOLLOW-UP STRIKE [${strikeIdx}/${slot.totalBombStrikes}]!! ★`
              : `💣 BINGO STRIKE [${strikeIdx}/${slot.totalBombStrikes}]!! 빠방!!`,
          );
          if (slot.pendingBombStrikes > 0) {
            slot.nextBombStrikeTimer = getSlotBombStats(this.getSlotLevel('bomb')).followUpDelay;
          }
        }
      }

      slot.buffTimer -= dt;
      if (slot.buffTimer <= 0) {
        // Expire timed AEGIS unlimited shield & retreat Chrono Slot Drones cleanly when buff ends!
        if (s.force.active) {
          this.spawnBurst(s.force.x, s.force.y, COLORS.forceCore, 14, 180);
          s.force.active = false;
          s.force.hp = 0;
        }
        if (s.drones.length > 0) {
          this.retreatSlotDroneSquad();
        }
        slot.buffTimer = 0;
        slot.phase = 'charging';
        slot.gauge = 0;
        slot.bingoLines = [];
        slot.activeBuffs = [];
        slot.pendingBombStrikes = 0;
        slot.nextBombStrikeTimer = 0;
        slot.totalBombStrikes = 0;
        this.sound.slotExpire();
        this.addFloatingText(s.player.x, s.player.y - 36, 'CHRONO SLOT READY — RECHARGE!', '#94a3b8');
      }
    }
  }

  private addShake(duration: number, intensity: number): void {
    if (!this.settings.screenShake) return;
    this.state.shakeTimer = Math.max(this.state.shakeTimer, duration);
    this.state.shakeIntensity = Math.max(this.state.shakeIntensity, intensity);
  }
}
