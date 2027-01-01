import './style.css';
import { BalanceModal } from './editor/balanceModal';
import { LevelEditor } from './editor/levelEditor';
import { PatternEditor } from './editor/patternEditor';
import {
  ACCOUNT_UPGRADE_DEFS,
  AccountUpgradeId,
  getAccountLevelInfo,
  getWitchStartingShot,
  getWitchUpgradeCost,
  WITCH_META_DEFS,
} from './game/metaData';
import { getStageHpMultiplier } from './game/stage';
import { InputState, WitchId } from './game/types';
import { FIXED_DT, toRomanNumeral } from './game/constants';
import { GameEngine, getWitchBGrowth, SLOT_SYMBOL_META, SLOT_SYMBOLS } from './game/engine';
import { InputManager } from './game/input';
import { GameRenderer } from './render/renderer';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

const engine = new GameEngine();
const input = new InputManager(canvas);
const renderer = new GameRenderer(canvas);

// Front-end UI elements
const uiTitle = document.getElementById('ui-title')!;
const uiTitleMetaBar = document.getElementById('ui-title-meta-bar')!;
const uiShop = document.getElementById('ui-shop')!;
const uiShopAccountLv = document.getElementById('ui-shop-account-lv')!;
const uiShopCoins = document.getElementById('ui-shop-coins')!;
const feShopGrid = document.getElementById('fe-shop-grid')!;
const uiStages = document.getElementById('ui-stages')!;
const uiWitch = document.getElementById('ui-witch')!;
const uiWitchStageBadge = document.getElementById('ui-witch-stage-badge')!;
const feWitchGrid = document.getElementById('fe-witch-grid')!;
const stageGrid = document.getElementById('fe-stage-grid')!;
const uiPause = document.getElementById('ui-pause')!;
const uiPauseStage = document.getElementById('ui-pause-stage')!;
const uiOptions = document.getElementById('ui-options')!;
const uiGameOver = document.getElementById('ui-gameover')!;
const uiGameOverStats = document.getElementById('ui-gameover-stats')!;
const uiGameOverReward = document.getElementById('ui-gameover-reward')!;
const uiEnding = document.getElementById('ui-ending')!;
const uiEndingStats = document.getElementById('ui-ending-stats')!;
const uiEndingReward = document.getElementById('ui-ending-reward')!;
const btnInGameMenu = document.getElementById('btn-ingame-menu')!;
const slotFoldWrap = document.getElementById('slot-fold-wrap')!;
const slotFoldPanel = document.getElementById('slot-fold-panel')!;
const slotFoldWitch = document.getElementById('slot-fold-witch')!;
const slotFoldList = document.getElementById('slot-fold-list')!;
const btnSlotFold = document.getElementById('btn-slot-fold')!;

let slotFoldOpen = false;
slotFoldList.innerHTML = SLOT_SYMBOLS.map((sym) => {
  const m = SLOT_SYMBOL_META[sym];
  return `
    <div class="slot-fold-row">
      <span class="slot-fold-icon" style="color:${m.color}">${m.icon}</span>
      <div class="slot-fold-text">
        <span class="slot-fold-name">${m.title}</span>
        <span class="slot-fold-desc">${m.desc}</span>
      </div>
    </div>
  `;
}).join('');

function toggleSlotFold(): void {
  slotFoldOpen = !slotFoldOpen;
  slotFoldPanel.classList.toggle('hidden', !slotFoldOpen);
  btnSlotFold.textContent = slotFoldOpen ? '▼ 정보 접기 [G / Y]' : '▲ 정보 펼치기 [G / Y]';
}

btnSlotFold.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleSlotFold();
  btnSlotFold.blur();
});

const optVolume = document.getElementById('opt-volume') as HTMLInputElement;
const optVolumeVal = document.getElementById('opt-volume-val')!;
const optMute = document.getElementById('opt-mute') as HTMLInputElement;
const optShake = document.getElementById('opt-shake') as HTMLInputElement;
const optStickAim = document.getElementById('opt-stick-aim') as HTMLInputElement;
const optStickAimVal = document.getElementById('opt-stick-aim-val')!;

type SubScreen = 'none' | 'stages' | 'witch' | 'options' | 'shop';
let activeSubScreen: SubScreen = 'none';
let pendingStageNumber = 1;
let editorOpen = false;

function renderWitchSelectGrid(): void {
  feWitchGrid.innerHTML = WITCH_META_DEFS.map((w) => {
    const unlocked = engine.meta.unlockedWitches.includes(w.id);
    const lv = engine.meta.witchLevels[w.id] ?? 1;
    const startShot = getWitchStartingShot(lv);
    return `
      <button class="fe-witch-btn ${unlocked ? '' : 'locked'}" data-witch="${w.id}" style="border-color:${unlocked ? w.accent : ''}" type="button">
        <span class="fe-w-tag" style="color:${w.accent}">${w.tag}</span>
        <span class="fe-w-name">${w.name}</span>
        <span class="fe-w-lv">${unlocked ? `Lv.${lv} · 시작 ${startShot}발` : `🔒 ${w.unlockCost} 🪙 (상점에서 해금)`}</span>
        <span class="fe-w-desc">${w.desc.replace(/\n/g, '<br />')}</span>
      </button>
    `;
  }).join('');

  feWitchGrid.querySelectorAll<HTMLButtonElement>('[data-witch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const witchId = (btn.dataset.witch as WitchId) ?? 'witch_a';
      if (!engine.meta.unlockedWitches.includes(witchId)) {
        openShop();
        return;
      }
      activeSubScreen = 'none';
      engine.startNewGame(pendingStageNumber, witchId);
    });
  });
}

function renderHeartRowSvg(fullHearts: number, nextPieces: number, showNextContainer: boolean): string {
  const fullSvg = (idx: number) => `
    <svg class="hp-heart hp-heart-full" viewBox="0 0 18 16" aria-label="Full Heart ${idx + 1}">
      <path d="M5 1h3v2h2V1h3v1h2v2h1v4h-1v2h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H2V8H1V4h1V2h2V1z" fill="#b82e24" stroke="#2b1a12" stroke-width="1.4"/>
      <rect x="4" y="4" width="2" height="2" fill="#fca5a5"/>
    </svg>`;

  const pieceSvg = (pieces: number) => `
    <svg class="hp-heart hp-heart-piece" viewBox="0 0 18 16" aria-label="Heart Piece ${pieces}/3">
      <defs>
        <clipPath id="hp-clip-${pieces}">
          <rect x="0" y="0" width="${pieces === 1 ? 6 : pieces === 2 ? 12 : 0}" height="16"/>
        </clipPath>
      </defs>
      <path d="M5 1h3v2h2V1h3v1h2v2h1v4h-1v2h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H2V8H1V4h1V2h2V1z" fill="#cfc1a4" stroke="#4a3322" stroke-width="1.4" stroke-dasharray="2 1"/>
      <path d="M5 1h3v2h2V1h3v1h2v2h1v4h-1v2h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H2V8H1V4h1V2h2V1z" fill="#c9382b" clip-path="url(#hp-clip-${pieces})"/>
      <line x1="6" y1="2" x2="6" y2="14" stroke="#3b2416" stroke-width="0.9" opacity="0.55"/>
      <line x1="12" y1="2" x2="12" y2="14" stroke="#3b2416" stroke-width="0.9" opacity="0.55"/>
    </svg>`;

  let html = '<div class="hp-hearts-row">';
  for (let i = 0; i < fullHearts; i++) {
    html += fullSvg(i);
  }
  if (showNextContainer) {
    html += pieceSvg(nextPieces);
  }
  html += '</div>';
  return html;
}

function renderDroneRowSvg(fullDrones: number, nextPieces: number, showNextContainer: boolean): string {
  const fullSvg = (idx: number) => `
    <svg class="hp-heart" viewBox="0 0 18 16" aria-label="Full Drone ${idx + 1}">
      <polygon points="9,1 16,8 9,15 2,8" fill="#3a7d5c" stroke="#261a11" stroke-width="1.4"/>
      <rect x="7" y="6" width="4" height="4" fill="#bbf7d0"/>
    </svg>`;

  const pieceSvg = (pieces: number) => `
    <svg class="hp-heart" viewBox="0 0 18 16" aria-label="Drone Piece ${pieces}/3">
      <defs>
        <clipPath id="dr-clip-${pieces}">
          <rect x="0" y="0" width="${pieces === 1 ? 6 : pieces === 2 ? 12 : 0}" height="16"/>
        </clipPath>
      </defs>
      <polygon points="9,1 16,8 9,15 2,8" fill="#cfc1a4" stroke="#4a3322" stroke-width="1.4" stroke-dasharray="2 1"/>
      <polygon points="9,1 16,8 9,15 2,8" fill="#3a7d5c" clip-path="url(#dr-clip-${pieces})"/>
      <line x1="6" y1="2" x2="6" y2="14" stroke="#3b2416" stroke-width="0.9" opacity="0.55"/>
      <line x1="12" y1="2" x2="12" y2="14" stroke="#3b2416" stroke-width="0.9" opacity="0.55"/>
    </svg>`;

  let html = '<div class="hp-hearts-row">';
  for (let i = 0; i < fullDrones; i++) {
    html += fullSvg(i);
  }
  if (showNextContainer) {
    html += pieceSvg(nextPieces);
  }
  html += '</div>';
  return html;
}

function renderShopUI(refocusSelector?: string): void {
  const lvInfo = getAccountLevelInfo(engine.meta.totalExp);
  uiShopAccountLv.textContent = `ACCOUNT LV.${lvInfo.level} (${lvInfo.currentXp}/${lvInfo.nextXp} EXP)`;
  uiShopCoins.textContent = `🪙 ${engine.meta.coins.toLocaleString()} COINS`;

  // Unified Full-Screen Tile View: Account Research (6 tiles) + Witches (4 tiles) = 5x2 grid!
  const researchTiles = ACCOUNT_UPGRADE_DEFS.map((def) => {
    const curLv = engine.meta.accountUpgrades[def.id] ?? 0;
    const isMax = curLv >= def.maxLevel;
    const cost = isMax ? 0 : def.costs[curLv] ?? 99999;
    const canBuy = !isMax && engine.meta.coins >= cost;
    const extraVisual =
      def.id === 'maxLife'
        ? renderHeartRowSvg(2 + Math.floor(curLv / 3), curLv % 3, !isMax)
        : def.id === 'droneCount'
          ? renderDroneRowSvg(2 + Math.floor(curLv / 3), curLv % 3, !isMax)
          : '';
    return `
      <div class="fe-shop-item">
        <div>
          <span class="fe-shop-cat fe-shop-cat-research">계정 연구</span>
          <div class="fe-shop-item-top">
            <span class="fe-shop-item-title">${def.icon} ${def.title}</span>
            <span class="fe-shop-item-lv">Lv.${curLv}/${def.maxLevel}</span>
          </div>
          ${extraVisual}
          <div class="fe-shop-item-desc">${def.desc}<br /><strong style="color:#fde047">현재: ${def.formatValue(curLv)}</strong></div>
        </div>
        <button class="fe-shop-buy-btn" data-buy-account="${def.id}" ${canBuy ? '' : 'disabled'} type="button">
          ${isMax ? 'MAX LEVEL' : `🪙 ${cost.toLocaleString()} 강화`}
        </button>
      </div>
    `;
  }).join('');

  const witchTiles = WITCH_META_DEFS.map((w) => {
    const unlocked = engine.meta.unlockedWitches.includes(w.id);
    const curLv = engine.meta.witchLevels[w.id] ?? 1;
    const isMax = curLv >= w.maxLevel;
    const cost = unlocked ? getWitchUpgradeCost(curLv) : w.unlockCost;
    const canAfford = unlocked ? !isMax && engine.meta.coins >= cost : engine.meta.coins >= cost;
    const startShot = getWitchStartingShot(curLv);
    const dmgPct = (curLv - 1) * 8;
    return `
      <div class="fe-shop-item is-witch ${unlocked ? '' : 'locked'}" style="border-color:${unlocked ? w.accent : ''}">
        <div>
          <span class="fe-shop-cat fe-shop-cat-witch">마녀 해금 · 성장</span>
          <div class="fe-shop-item-top">
            <span class="fe-shop-item-title" style="color:${w.accent}">${w.name}</span>
            <span class="fe-shop-item-lv">${unlocked ? `Lv.${curLv}/${w.maxLevel}` : 'LOCKED'}</span>
          </div>
          <div class="fe-shop-item-desc">
            ${w.desc.replace(/\n/g, '<br />')}<br />
            <strong style="color:#fde047">${unlocked ? `시작 ${startShot}발 · 화력 +${dmgPct}%` : `해금 필요: ${w.unlockCost} 🪙`}</strong>
          </div>
        </div>
        <button class="fe-shop-buy-btn" data-witch-action="${unlocked ? 'upgrade' : 'unlock'}" data-witch-id="${w.id}" ${canAfford ? '' : 'disabled'} type="button">
          ${!unlocked ? `🔓 🪙 ${cost.toLocaleString()} 해금` : isMax ? 'MAX LEVEL' : `🪙 ${cost.toLocaleString()} 레벨업`}
        </button>
      </div>
    `;
  }).join('');

  feShopGrid.innerHTML = researchTiles + witchTiles;

  feShopGrid.querySelectorAll<HTMLButtonElement>('[data-buy-account]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.buyAccount as AccountUpgradeId;
      if (engine.buyAccountUpgrade(id)) {
        renderShopUI(`[data-buy-account="${id}"]`);
        syncMetaTitleBar();
      }
    });
  });

  feShopGrid.querySelectorAll<HTMLButtonElement>('[data-witch-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.witchAction;
      const id = btn.dataset.witchId as WitchId;
      const ok = action === 'unlock' ? engine.unlockWitch(id) : engine.upgradeWitch(id);
      if (ok) {
        renderShopUI(`[data-witch-id="${id}"]`);
        renderWitchSelectGrid();
        syncMetaTitleBar();
      }
    });
  });

  if (refocusSelector) {
    const nextBtn = feShopGrid.querySelector<HTMLElement>(refocusSelector);
    if (nextBtn && !(nextBtn as HTMLButtonElement).disabled) {
      setUIFocus(nextBtn);
    }
  }
}

function syncMetaTitleBar(): void {
  const lvInfo = getAccountLevelInfo(engine.meta.totalExp);
  uiTitleMetaBar.textContent = `ACCOUNT LV.${lvInfo.level} · 🪙 ${engine.meta.coins.toLocaleString()} COINS`;
}

function openShop(): void {
  renderShopUI();
  activeSubScreen = 'shop';
}

function openWitchSelect(stageNumber: number): void {
  pendingStageNumber = stageNumber;
  uiWitchStageBadge.textContent = `PHASE ${toRomanNumeral(stageNumber)} SORTIE`;
  renderWitchSelectGrid();
  activeSubScreen = 'witch';
}

function renderStageSelectGrid(): void {
  stageGrid.innerHTML = engine.stages
    .map((st) => {
      const bossMult = getStageHpMultiplier('boss', st.stageNumber, engine.balance).toFixed(1);
      const count = st.events.filter((e) => e.type === 'spawn').length;
      return `
        <button class="fe-stage-btn" data-stage="${st.stageNumber}" type="button">
          <span class="fe-st-num">${st.name}</span>
          <span class="fe-st-desc">웨이브 ${count}개 · 보스 HP ${bossMult}x</span>
        </button>
      `;
    })
    .join('');

  stageGrid.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stageNum = Number(btn.dataset.stage) || 1;
      openWitchSelect(stageNum);
    });
  });
}

// Shared Balance Settings Modal (accessible from both Pattern Editor & Level Design Tool)
let patternEditor: PatternEditor | null = null;
let levelEditor: LevelEditor | null = null;

const balanceModal = new BalanceModal(engine.balance, (updatedBalance) => {
  engine.setBalance(updatedBalance);
  patternEditor?.setBalance(updatedBalance);
  levelEditor?.setBalance(updatedBalance);
  renderStageSelectGrid();
});

const openBalanceModal = () => {
  balanceModal.open(engine.balance);
};

// Pattern & Monster Editor integration
const editorRoot = document.getElementById('pattern-editor');
if (editorRoot) {
  patternEditor = new PatternEditor(
    editorRoot,
    engine.monsters,
    engine.patternBank,
    engine.balance,
    (updatedMonsters, updatedBank) => {
      engine.setMonsters(updatedMonsters);
      engine.setPatternBank(updatedBank);
    },
    openBalanceModal,
    () => {
      editorOpen = false;
    },
  );
}

// Level Design Tool integration
const levelRoot = document.getElementById('level-editor');
if (levelRoot) {
  levelEditor = new LevelEditor(
    levelRoot,
    engine.monsters,
    engine.patternBank,
    engine.stages,
    engine.balance,
    (updatedStages) => {
      engine.setStages(updatedStages);
      renderStageSelectGrid();
    },
    (stageNumber, updatedStages) => {
      engine.setStages(updatedStages);
      renderStageSelectGrid();
      editorOpen = false;
      activeSubScreen = 'none';
      engine.startNewGame(stageNumber);
    },
    openBalanceModal,
    () => {
      editorOpen = false;
    },
  );
}

function syncOptionsInputs(): void {
  optVolume.value = String(engine.settings.volume);
  optVolumeVal.textContent = `${engine.settings.volume}%`;
  optMute.checked = engine.settings.muted;
  optShake.checked = engine.settings.screenShake;
  optStickAim.value = String(engine.settings.stickAimSpeed);
  optStickAimVal.textContent = `${engine.settings.stickAimSpeed}%`;
  input.setStickAimSpeed(engine.settings.stickAimSpeed);
}

syncOptionsInputs();
renderStageSelectGrid();
renderWitchSelectGrid();
syncMetaTitleBar();

// Title Screen Menu buttons
document.getElementById('btn-title-start')?.addEventListener('click', () => {
  openWitchSelect(1);
});

document.getElementById('btn-title-shop')?.addEventListener('click', () => {
  openShop();
});

document.getElementById('btn-shop-back')?.addEventListener('click', () => {
  activeSubScreen = 'none';
});

document.getElementById('btn-witch-back')?.addEventListener('click', () => {
  activeSubScreen = 'none';
});

document.getElementById('btn-title-stage')?.addEventListener('click', () => {
  renderStageSelectGrid();
  activeSubScreen = 'stages';
});

document.getElementById('btn-title-level-editor')?.addEventListener('click', () => {
  if (!levelEditor) return;
  activeSubScreen = 'none';
  editorOpen = true;
  levelEditor.open(engine.monsters, engine.patternBank, engine.stages, engine.balance);
});

document.getElementById('btn-title-editor')?.addEventListener('click', () => {
  if (!patternEditor) return;
  activeSubScreen = 'none';
  editorOpen = true;
  patternEditor.open(engine.monsters, engine.patternBank, engine.balance);
});

document.getElementById('btn-title-options')?.addEventListener('click', () => {
  syncOptionsInputs();
  activeSubScreen = 'options';
});

document.getElementById('btn-stage-back')?.addEventListener('click', () => {
  activeSubScreen = 'none';
});

// In-Game Menu button (opens Pause overlay)
btnInGameMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  activeSubScreen = 'none';
  engine.togglePause();
});

// Pause Menu buttons
document.getElementById('btn-pause-resume')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.state.mode = 'playing';
});

document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.restartCurrentStage();
});

document.getElementById('btn-pause-options')?.addEventListener('click', () => {
  syncOptionsInputs();
  activeSubScreen = 'options';
});

document.getElementById('btn-pause-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

// Shared Options controls
optVolume.addEventListener('input', () => {
  const v = Number(optVolume.value) || 0;
  optVolumeVal.textContent = `${v}%`;
  engine.updateSettings({ volume: v });
});

optMute.addEventListener('change', () => {
  engine.updateSettings({ muted: optMute.checked });
});

optShake.addEventListener('change', () => {
  engine.updateSettings({ screenShake: optShake.checked });
});

optStickAim.addEventListener('input', () => {
  const v = Number(optStickAim.value) || 50;
  optStickAimVal.textContent = `${v}%`;
  engine.updateSettings({ stickAimSpeed: v });
  input.setStickAimSpeed(v);
});

document.getElementById('btn-options-close')?.addEventListener('click', () => {
  activeSubScreen = 'none';
});

// Game Over & Ending buttons
document.getElementById('btn-gameover-restart')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.restartCurrentStage();
});

document.getElementById('btn-gameover-shop')?.addEventListener('click', () => {
  openShop();
});

document.getElementById('btn-gameover-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

document.getElementById('btn-ending-replay')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.startNewGame(1);
});

document.getElementById('btn-ending-shop')?.addEventListener('click', () => {
  openShop();
});

document.getElementById('btn-ending-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

const btnForce = document.getElementById('btn-force');
const mobileControls = document.getElementById('mobile-controls');
const gamepadBadge = document.getElementById('gamepad-status-badge');

// Unified UI Focus & Select controller (WASD / D-pad / Left Thumbstick + Space / Facebutton Down)
const overlayMap: Record<string, HTMLElement> = {
  title: uiTitle,
  shop: uiShop,
  stages: uiStages,
  witch: uiWitch,
  pause: uiPause,
  options: uiOptions,
  gameover: uiGameOver,
  ending: uiEnding,
};

let currentOverlayKey: string | null = null;
let focusedEl: HTMLElement | null = null;

function getActiveOverlayKey(): string | null {
  const mode = engine.state.mode;
  if (activeSubScreen === 'options') return 'options';
  if (activeSubScreen === 'shop') return 'shop';
  if (mode === 'title') {
    if (activeSubScreen === 'stages') return 'stages';
    if (activeSubScreen === 'witch') return 'witch';
    return 'title';
  }
  if (mode === 'paused') return 'pause';
  if (mode === 'gameover') return 'gameover';
  if (mode === 'clear') return 'ending';
  return null;
}

function getFocusableItems(overlay: HTMLElement): HTMLElement[] {
  return Array.from(
    overlay.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
  ).filter((el) => el.offsetParent !== null);
}

function setUIFocus(el: HTMLElement | null): void {
  if (focusedEl && focusedEl !== el) {
    focusedEl.classList.remove('ui-focused');
    focusedEl.closest('.fe-opt-row')?.classList.remove('ui-focused-row');
  }
  focusedEl = el;
  if (focusedEl) {
    focusedEl.classList.add('ui-focused');
    focusedEl.closest('.fe-opt-row')?.classList.add('ui-focused-row');
    focusedEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

// Keep mouse hover in sync with keyboard/gamepad UI focus
Object.values(overlayMap).forEach((overlay) => {
  overlay.addEventListener(
    'pointerover',
    (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('button, input');
      if (target && overlay.contains(target)) {
        setUIFocus(target);
      }
    },
    true,
  );
});

function moveUIFocus(overlay: HTMLElement, dir: 'up' | 'down' | 'left' | 'right'): void {
  const items = getFocusableItems(overlay);
  if (items.length === 0) return;
  if (!focusedEl || !items.includes(focusedEl)) {
    setUIFocus(items[0]);
    return;
  }

  // Volume slider adjustment on Left/Right
  if (focusedEl instanceof HTMLInputElement && focusedEl.type === 'range') {
    if (dir === 'left' || dir === 'right') {
      const step = dir === 'right' ? 5 : -5;
      const nextVal = Math.max(0, Math.min(100, (Number(focusedEl.value) || 0) + step));
      focusedEl.value = String(nextVal);
      focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
  }

  const curIdx = items.indexOf(focusedEl);
  const curRect = focusedEl.getBoundingClientRect();
  const cx = curRect.left + curRect.width * 0.5;
  const cy = curRect.top + curRect.height * 0.5;

  // Spatial 2D search in the requested direction
  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const cand of items) {
    if (cand === focusedEl) continue;
    const r = cand.getBoundingClientRect();
    const dx = r.left + r.width * 0.5 - cx;
    const dy = r.top + r.height * 0.5 - cy;

    let primary = 0;
    let secondary = 0;
    if (dir === 'up') {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else if (dir === 'down') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (dir === 'left') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    }

    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (best) {
    setUIFocus(best);
  } else {
    // Wrap-around fallback for clean cycling
    if (dir === 'down' || dir === 'right') {
      setUIFocus(items[(curIdx + 1) % items.length]);
    } else {
      setUIFocus(items[(curIdx - 1 + items.length) % items.length]);
    }
  }
}

function activateFocusedUI(): void {
  if (!focusedEl) return;
  if (focusedEl instanceof HTMLInputElement && focusedEl.type === 'checkbox') {
    focusedEl.checked = !focusedEl.checked;
    focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (focusedEl instanceof HTMLButtonElement) {
    focusedEl.click();
    focusedEl.blur();
  }
}

function handleOverlayNavigation(polled: InputState): void {
  const key = getActiveOverlayKey();
  if (key !== currentOverlayKey) {
    currentOverlayKey = key;
    if (key) {
      const items = getFocusableItems(overlayMap[key]);
      setUIFocus(items[0] ?? null);
    } else {
      setUIFocus(null);
    }
  }

  if (!key) return;
  const overlay = overlayMap[key];
  if (focusedEl && !overlay.contains(focusedEl)) {
    const items = getFocusableItems(overlay);
    setUIFocus(items[0] ?? null);
  }

  if (polled.uiNavUp) moveUIFocus(overlay, 'up');
  else if (polled.uiNavDown) moveUIFocus(overlay, 'down');
  else if (polled.uiNavLeft) moveUIFocus(overlay, 'left');
  else if (polled.uiNavRight) moveUIFocus(overlay, 'right');

  if (polled.uiSelectJustPressed) {
    activateFocusedUI();
  } else if (polled.uiBackJustPressed) {
    if (activeSubScreen !== 'none') {
      activeSubScreen = 'none';
    } else if (engine.state.mode === 'paused') {
      engine.state.mode = 'playing';
    }
  }
}

function syncFrontEndUI(): void {
  const s = engine.state;
  const mode = s.mode;

  uiTitle.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'none');
  uiShop.classList.toggle('hidden', activeSubScreen !== 'shop');
  uiStages.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'stages');
  uiWitch.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'witch');
  uiPause.classList.toggle('hidden', mode !== 'paused' || activeSubScreen !== 'none');
  uiOptions.classList.toggle('hidden', activeSubScreen !== 'options');
  uiGameOver.classList.toggle('hidden', mode !== 'gameover' || activeSubScreen !== 'none');
  uiEnding.classList.toggle('hidden', mode !== 'clear' || activeSubScreen !== 'none');
  btnInGameMenu.classList.toggle('hidden', mode !== 'playing');
  slotFoldWrap.classList.toggle('hidden', mode !== 'playing');

  if (mode === 'playing' && slotFoldOpen) {
    const p = s.player;
    const wDef = WITCH_META_DEFS.find((w) => w.id === p.witchId) ?? WITCH_META_DEFS[0];
    let weaponLine = `부채꼴 ${p.upgrades.multishot}/${engine.balance.maxMultishot}발`;
    if (p.witchId === 'witch_b') {
      const g = getWitchBGrowth(p.upgrades.multishot);
      weaponLine = `직선 ${g.straight}발 + 유도레이저 ${g.lasers}줄기`;
    } else if (p.witchId === 'witch_c') {
      weaponLine = `쌍둥이 파동탄 Lv.${p.upgrades.multishot}`;
    } else if (p.witchId === 'witch_d') {
      weaponLine = `관통 마력포 Lv.${p.upgrades.multishot}`;
    }
    const wLv = engine.meta.witchLevels[p.witchId] ?? 1;
    slotFoldWitch.innerHTML = `
      <span class="slot-fold-icon" style="color:#8f2d22">✦</span>
      <div class="slot-fold-text">
        <span class="slot-fold-name">${wDef.name} (Lv.${wLv})</span>
        <span class="slot-fold-desc">${weaponLine}</span>
      </div>
    `;
  }

  if (mode === 'title') {
    syncMetaTitleBar();
  }

  if (mobileControls) {
    mobileControls.style.visibility = mode === 'playing' ? 'visible' : 'hidden';
  }

  const bank = engine.lastRunBankResult;
  const rewardText = bank
    ? `🪙 +${bank.coinsEarned.toLocaleString()} COINS 획득${bank.leveledUp ? ` · ★ ACCOUNT LV.${bank.newLevel} UP!` : ''}`
    : `🪙 +${Math.floor(engine.state.runCoins).toLocaleString()} COINS`;

  const romanPhase = toRomanNumeral(s.stageNumber);
  if (mode === 'paused') {
    uiPauseStage.textContent = `PHASE ${romanPhase}`;
  } else if (mode === 'gameover') {
    uiGameOverStats.textContent = `PHASE ${romanPhase} · SCORE ${s.score} · GRAZE ${s.graze}`;
    uiGameOverReward.textContent = rewardText;
  } else if (mode === 'clear') {
    uiEndingStats.textContent = `ALL X PHASES CLEAR · SCORE ${s.score} | GRAZE ${s.graze} | SHOT ${s.player.upgrades.multishot}/${engine.balance.maxMultishot}`;
    uiEndingReward.textContent = rewardText;
  }

  if (btnForce) {
    if (s.force.active) {
      btnForce.textContent = `HP${s.force.hp}`;
      btnForce.classList.remove('cooldown');
    } else {
      btnForce.textContent = 'SHLD';
      btnForce.classList.add('cooldown');
    }
  }
}

let lastTime = performance.now();
let accumulator = 0;

function frame(now: number): void {
  const delta = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (!editorOpen) {
    accumulator += delta;
    while (accumulator >= FIXED_DT) {
      const polled = input.poll(FIXED_DT);
      if (gamepadBadge) {
        gamepadBadge.classList.toggle('connected', polled.gamepadConnected);
        gamepadBadge.textContent = polled.gamepadConnected ? '🎮 GAMEPAD ON' : '🎮 GAMEPAD';
      }
      if (polled.foldToggleJustPressed && engine.state.mode === 'playing') {
        toggleSlotFold();
      }
      if (polled.pauseJustPressed && activeSubScreen !== 'none') {
        activeSubScreen = 'none';
        polled.pauseJustPressed = false;
      }
      const overlayKey = getActiveOverlayKey();
      if (overlayKey) {
        handleOverlayNavigation(polled);
      }
      engine.update(FIXED_DT, polled);
      accumulator -= FIXED_DT;
    }

    renderer.render(engine.state);
    syncFrontEndUI();
    // Ensure focus initializes immediately after a mode/subscreen change
    const nextKey = getActiveOverlayKey();
    if (nextKey !== currentOverlayKey) {
      currentOverlayKey = nextKey;
      if (nextKey) {
        const items = getFocusableItems(overlayMap[nextKey]);
        setUIFocus(items[0] ?? null);
      } else {
        setUIFocus(null);
      }
    }
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
