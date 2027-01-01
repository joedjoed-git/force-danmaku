export type GameMode = 'title' | 'playing' | 'paused' | 'upgrade' | 'gameover' | 'clear';

export interface GameSettings {
  volume: number; // 0..100
  muted: boolean;
  screenShake: boolean;
  stickAimSpeed: number; // 10..100 (default 50)
  manualStickAim: boolean; // true = manual R-Stick/Mouse aim, false = auto-target nearest enemy
}

export type UpgradeId = 'bomb' | 'multishot' | 'drone';

export type WitchId = 'witch_a' | 'witch_b' | 'witch_c' | 'witch_d';

export interface UpgradeOption {
  id: UpgradeId;
  keyLabel: string;
  title: string;
  subtitle: string;
  desc: string;
  accent: string;
  currentLevel: number;
}

export interface PlayerUpgrades {
  multishot: number; // 1..10
  drones: number;
  bombRateLevel: number;
}

export interface PickupItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'shot' | 'gem' | 'shield';
  age: number;
}

export type DroneState = 'entering' | 'orbit' | 'retreating';

export interface OrbitDrone {
  angle: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: DroneState;
  fireCooldown: number;
}

export type ForceState = 'attached_front' | 'attached_rear' | 'launching' | 'floating' | 'recalling';

export type BulletShape = 'orb' | 'needle' | 'diamond';

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  // Smooth analog movement vector (-1..1), combining WASD/Arrows + Left Thumbstick
  moveX: number;
  moveY: number;
  mouseX: number;
  mouseY: number;
  mouseMoved: boolean;
  mouseLeftJustPressed: boolean;
  // Gamepad Right Thumbstick aiming
  gamepadConnected: boolean;
  gamepadAimMode: boolean;
  gamepadAimAngle: number;
  // Unified UI Navigation (WASD / Arrows / D-pad / Left Thumbstick) & Select (Space / Facebutton Down)
  uiNavUp: boolean;
  uiNavDown: boolean;
  uiNavLeft: boolean;
  uiNavRight: boolean;
  uiSelectJustPressed: boolean;
  uiBackJustPressed: boolean;
  foldToggleJustPressed: boolean;
  isTouchMode: boolean;
  touchMoveDx: number;
  touchMoveDy: number;
  digitJustPressed: number | null;
  forceJustPressed: boolean;
  bombJustPressed: boolean;
  pauseJustPressed: boolean;
  restartJustPressed: boolean;
  resetMetaJustPressed: boolean;
  muteJustPressed: boolean;
  confirmJustPressed: boolean;
}

export interface Player {
  witchId: WitchId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimX: number;
  aimY: number;
  aimAngle: number;
  autoTargetActive: boolean;
  autoTargetX: number;
  autoTargetY: number;
  fireCooldown: number;
  invulnTimer: number;
  hitFlash: number;
  lives: number;
  revivesLeft: number;
  bombGauge: number; // 0..100%
  alive: boolean;
  upgrades: PlayerUpgrades;
}

export interface ForcePod {
  active: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: ForceState;
  angle: number;
  fireCooldown: number;
  hitFlash: number;
  blockedCount: number;
}

export interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: string;
  fromForce: boolean;
  homing?: boolean;
  homingTurnRate?: number;
  pierceLeft?: number;
  hitEnemyIds?: number[];
}

export interface WaveBeam {
  x: number;
  y: number;
  angle: number;
  length: number;
  halfHeight: number;
  power: number; // 0..1 charge level
  damagePerSec: number;
  life: number;
  maxLife: number;
  cancelsBullets: boolean;
  // Optional curved tracking target (Witch C's homing Bézier laser!)
  ctrlX?: number;
  ctrlY?: number;
  endX?: number;
  endY?: number;
  lockedEnemyId?: number | null;
}

export interface BulletPathMotion {
  originX: number;
  originY: number;
  rotationRad: number;
  localFrame: number;
  keyframes: { frame: number; dx: number; dy: number }[];
}

export interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  shape: BulletShape;
  grazed: boolean;
  age: number;
  pathMotion?: BulletPathMotion;
}

export type EnemyKind = string;

export interface Enemy {
  id: number;
  kind: EnemyKind; // MonsterDef.id
  name: string;
  role: 'normal' | 'elite' | 'boss';
  shape: 'chevron' | 'diamond' | 'gunship' | 'octastar' | 'boss_hex' | 'triangle' | 'hexagon';
  color: string;
  moveStyle: 'straight' | 'sine' | 'hover_sine' | 'cruiser_weave' | 'boss_oscillate';
  speed: number;
  allowedPatternSlots: number[]; // Empty = all enabled slots, e.g. [1, 2] or [1, 2, 3, 4]
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseY: number;
  radius: number;
  hp: number;
  maxHp: number;
  score: number;
  age: number;
  fireTimer: number;
  patternStep: number;
  patternFrame: number;
  activePatternIdx: number;
  hitFlash: number;
  // Boss-specific
  phase: number;
  maxPhases: number;
  phaseHp: number[];
  transformTimer: number; // > 0 during Boss Phase 1 -> 2 transformation (INVULNERABLE!)
  transformDuration: number;
  targetX: number;
  targetY: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'spark' | 'ring';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
}

export interface BombWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

export interface BossDeathSeq {
  x: number;
  y: number;
  radius: number;
  color: string;
  timer: number;
  duration: number;
  nextPopTimer: number;
  finalBlastDone: boolean;
  flashAlpha: number;
}

export interface PlayerDeathDust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  twinkleOffset: number;
  swayAmp: number;
}

export interface PlayerDeathSeq {
  x: number;
  y: number;
  timer: number;
  duration: number;
  flashAlpha: number;
  dustBurstDone: boolean;
  dust: PlayerDeathDust[];
}

export type SlotSymbolId = 'bomb' | 'rapid' | 'power' | 'aegis' | 'drone' | 'seven';

export type SlotPhase = 'charging' | 'spinning' | 'active';

export interface SlotBingoLine {
  cells: [number, number, number]; // indices 0..8 in row-major 3x3 grid
  symbol: SlotSymbolId;
}

export interface SlotMachineState {
  phase: SlotPhase;
  gauge: number; // 0..100 during 'charging'
  grid: SlotSymbolId[]; // length 9 (row-major 3x3: 0..2 top, 3..5 mid, 6..8 bot)
  targetGrid: SlotSymbolId[]; // final result for the current spin
  spinTimer: number;
  spinDuration: number;
  tickTimer: number;
  lockedCols: [boolean, boolean, boolean];
  colLockElapsed: [number, number, number]; // Seconds since each column locked (for spring bounce!)
  bingoLines: SlotBingoLine[];
  activeBuffs: SlotSymbolId[];
  buffTimer: number;
  buffDuration: number;
  bingoFlash: number;
  pendingBombStrikes: number;
  nextBombStrikeTimer: number;
  totalBombStrikes: number;
}

export interface GameState {
  mode: GameMode;
  stageNumber: number;
  stageTime: number;
  scrollX: number;
  score: number;
  highScore: number;
  runCoins: number;
  runBanked: boolean;
  runPlayTime: number; // Total active run playtime in seconds
  killsNormal: number;
  killsElite: number;
  killsBoss: number;
  maxChain: number;
  slotTriggers: number;
  shotPickups: number;
  gemPickups: number;
  hitsTaken: number;
  revivesUsed: number;
  elitesSinceShotDrop: number;
  isNewHighScore: boolean;
  graze: number;
  chain: number;
  chainTimer: number;
  hitstopTimer: number;
  playerHitFlash: number;
  shakeTimer: number;
  shakeIntensity: number;
  warningTimer: number;
  pageBannerTimer: number;
  pageBannerTitle: string;
  pageBannerSub: string;
  pageGraceTimer: number; // Calm transition breath before next Page's monsters start spawning
  bgBlendFromStage: number; // Previous stage number for smooth crossfade
  bgBlendProgress: number; // 0..1 crossfade blend ratio (1 = fully blended)
  slotNotifyTimer: number; // In-game Chrono Slot activation toast timer
  slotNotifyBadge: string;
  slotNotifyTitle: string;
  slotNotifyDesc: string;
  slotNotifyColor: string;
  bossSpawned: boolean;
  bossDeathSeq: BossDeathSeq | null;
  playerDeathSeq: PlayerDeathSeq | null;
  slot: SlotMachineState;
  eliteDropToggle: boolean;
  stageEventIndex: number;
  nextEnemyId: number;
  muted: boolean;
  upgradeOptions: UpgradeOption[];
  hoveredUpgradeIndex: number;
  player: Player;
  force: ForcePod;
  drones: OrbitDrone[];
  playerBullets: PlayerBullet[];
  waveBeams: WaveBeam[];
  enemyBullets: EnemyBullet[];
  enemies: Enemy[];
  pickups: PickupItem[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  stars: Star[];
  bombWaves: BombWave[];
}
