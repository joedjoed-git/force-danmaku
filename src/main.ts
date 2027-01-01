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
  SLOT_UPGRADE_DEFS,
  WITCH_META_DEFS,
} from './game/metaData';
import { getStageHpMultiplier } from './game/stage';
import { InputState, SlotSymbolId, WitchId } from './game/types';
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
const feShopDetail = document.getElementById('fe-shop-detail')!;
const uiStages = document.getElementById('ui-stages')!;
const uiWitch = document.getElementById('ui-witch')!;
const uiWitchStageBadge = document.getElementById('ui-witch-stage-badge')!;
const feWitchGrid = document.getElementById('fe-witch-grid')!;
const stageGrid = document.getElementById('fe-stage-grid')!;
const uiPause = document.getElementById('ui-pause')!;
const uiPauseStage = document.getElementById('ui-pause-stage')!;
const uiOptions = document.getElementById('ui-options')!;
const uiGameOver = document.getElementById('ui-gameover')!;
const uiGameOverLog = document.getElementById('ui-gameover-log')!;
const uiGameOverReward = document.getElementById('ui-gameover-reward')!;
const uiEnding = document.getElementById('ui-ending')!;
const uiEndingLog = document.getElementById('ui-ending-log')!;
const uiEndingReward = document.getElementById('ui-ending-reward')!;
const btnInGameMenu = document.getElementById('btn-ingame-menu')!;
const uiResetToast = document.getElementById('ui-reset-toast')!;
let resetToastTimer: number | null = null;

function showToast(message: string): void {
  uiResetToast.textContent = message;
  uiResetToast.classList.remove('hidden');
  if (resetToastTimer !== null) {
    window.clearTimeout(resetToastTimer);
  }
  resetToastTimer = window.setTimeout(() => {
    uiResetToast.classList.add('hidden');
    resetToastTimer = null;
  }, 2400);
}

function triggerFullMetaReset(): void {
  engine.resetMetaProgress();
  selectedShopItem = { kind: 'witch', id: 'witch_a' };
  refreshSlotFoldGuide();
  syncMetaTitleBar();
  renderWitchSelectGrid();
  if (activeSubScreen === 'shop') {
    renderShopUI('[data-tile-witch="witch_a"]');
  }
  showToast('🔄 계정 · 마녀 성장 정보 초기화 완료! (LV.1 · 0🪙)');
}

function formatPlayTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildRunResultHtml(): string {
  const s = engine.state;
  const p = s.player;
  const bank = engine.lastRunBankResult;
  const coinsEarned = bank ? bank.coinsEarned : Math.floor(s.runCoins);
  const wDef = WITCH_META_DEFS.find((w) => w.id === p.witchId) ?? WITCH_META_DEFS[0];
  const wLv = engine.meta.witchLevels[p.witchId] ?? 1;
  const totalKills = s.killsNormal + s.killsElite + s.killsBoss;
  const romanPhase = toRomanNumeral(s.stageNumber);

  return `
    <div class="fe-result-row">
      <span class="fe-result-label">⏱ 플레이 타임</span>
      <span class="fe-result-val fe-result-val-accent">${formatPlayTime(s.runPlayTime)}</span>
      <span class="fe-result-sub">도달: PHASE ${romanPhase}</span>
    </div>
    <div class="fe-result-row">
      <span class="fe-result-label">🪙 골드 획득량</span>
      <span class="fe-result-val fe-result-val-gold">+${coinsEarned.toLocaleString()} 🪙</span>
      <span class="fe-result-sub">누적 보유: ${engine.meta.coins.toLocaleString()} 🪙</span>
    </div>
    <div class="fe-result-row">
      <span class="fe-result-label">★ 최종 점수</span>
      <span class="fe-result-val">${s.score.toLocaleString()}</span>
      <span class="fe-result-sub">${s.isNewHighScore ? 'NEW HIGH SCORE!' : `BEST ${s.highScore.toLocaleString()}`}</span>
    </div>
    <div class="fe-result-row">
      <span class="fe-result-label">⚔ 처치 기록 (총 ${totalKills})</span>
      <span class="fe-result-val">일반 ${s.killsNormal} · 엘리트 ${s.killsElite}</span>
      <span class="fe-result-sub">보스 처치 ${s.killsBoss}회</span>
    </div>
    <div class="fe-result-row">
      <span class="fe-result-label">🎰 크로노 슬롯 발동</span>
      <span class="fe-result-val">${s.slotTriggers}회</span>
      <span class="fe-result-sub">+SHOT ${s.shotPickups} · GEM ${s.gemPickups}</span>
    </div>
    <div class="fe-result-row">
      <span class="fe-result-label">⚡ 최대 콤보 / 그레이즈</span>
      <span class="fe-result-val">${s.maxChain} CHAIN</span>
      <span class="fe-result-sub">GRAZE ${s.graze}</span>
    </div>
    <div class="fe-result-row fe-result-row-wide">
      <span class="fe-result-label">🧙 출격 마녀</span>
      <span class="fe-result-val" style="font-size:12.5px;">${wDef.name} (Lv.${wLv}) · SHOT ${p.upgrades.multishot}/${engine.balance.maxMultishot}${s.revivesUsed > 0 ? ` · 🕊️ 부활 ${s.revivesUsed}회` : ''}</span>
    </div>
  `;
}

function buildRunLogText(): string {
  const s = engine.state;
  const p = s.player;
  const bank = engine.lastRunBankResult;
  const coinsEarned = bank ? bank.coinsEarned : Math.floor(s.runCoins);
  const wDef = WITCH_META_DEFS.find((w) => w.id === p.witchId) ?? WITCH_META_DEFS[0];
  const wLv = engine.meta.witchLevels[p.witchId] ?? 1;
  const accLv = getAccountLevelInfo(engine.meta.totalExp).level;
  const totalKills = s.killsNormal + s.killsElite + s.killsBoss;
  const outcome = s.mode === 'clear' ? 'CLEAR' : 'GAME_OVER';
  const u = engine.meta.accountUpgrades;
  const sl = engine.meta.slotLevels;
  return [
    `[FORCE//DANMAKU RUN LOG] ${outcome}`,
    `PlayTime: ${formatPlayTime(s.runPlayTime)} (PhaseTime: ${formatPlayTime(s.stageTime)}) | Phase: PHASE ${toRomanNumeral(s.stageNumber)} | AccLv: ${accLv} | Witch: ${wDef.name} Lv.${wLv}`,
    `Gold: +${coinsEarned} (Total ${engine.meta.coins}) | Score: ${s.score} | MaxChain: ${s.maxChain} | Graze: ${s.graze} | Hits: ${s.hitsTaken} | ReviveUsed: ${s.revivesUsed}`,
    `Kills: ${totalKills} (Normal ${s.killsNormal} / Elite ${s.killsElite} / Boss ${s.killsBoss}) | SlotProcs: ${s.slotTriggers} | Shot: ${p.upgrades.multishot}/${engine.balance.maxMultishot} (+${s.shotPickups}) | Gem: ${s.gemPickups}`,
    `Research: Revive:${u.revive ?? 0} | Atk:${u.attackPower ?? 0} | SlotSpd:${u.slotSpeed ?? 0} | Greed:${u.coinGreed ?? 0} | Move:${u.moveSpeed ?? 0}`,
    `SlotLv: BOMB:${sl?.bomb ?? 1} RAPID:${sl?.rapid ?? 1} PWR:${sl?.power ?? 1} AEGIS:${sl?.aegis ?? 1} DRONE:${sl?.drone ?? 1} 777:${sl?.seven ?? 1}`,
  ].join('\n');
}

function copyRunResultLog(): void {
  const text = buildRunLogText();
  engine.sound.uiClick();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast('📋 결과 로그가 클립보드에 복사되었습니다!'))
      .catch(() => showToast('📋 로그 복사 완료 (콘솔에도 출력됨)'));
  } else {
    showToast('📋 결과 로그가 콘솔에 출력되었습니다!');
  }
  console.info(text);
}
const slotFoldWrap = document.getElementById('slot-fold-wrap')!;
const slotFoldPanel = document.getElementById('slot-fold-panel')!;
const slotFoldWitch = document.getElementById('slot-fold-witch')!;
const slotFoldList = document.getElementById('slot-fold-list')!;
const btnSlotFold = document.getElementById('btn-slot-fold')!;

function refreshSlotFoldGuide(): void {
  slotFoldList.innerHTML = SLOT_SYMBOLS.map((sym) => {
    const m = SLOT_SYMBOL_META[sym];
    const def = SLOT_UPGRADE_DEFS.find((d) => d.id === sym);
    const lv = engine.getSlotLevel(sym);
    const liveDesc = def ? def.formatValue(lv) : m.desc;
    return `
      <div class="slot-fold-row">
        <span class="slot-fold-icon" style="color:${m.color}">${m.icon}</span>
        <div class="slot-fold-text">
          <span class="slot-fold-name">${m.title} <small style="color:#8f5600;">Lv.${lv}</small></span>
          <span class="slot-fold-desc">${liveDesc}</span>
        </div>
      </div>
    `;
  }).join('');
}

let slotFoldOpen = false;
refreshSlotFoldGuide();

function toggleSlotFold(): void {
  slotFoldOpen = !slotFoldOpen;
  slotFoldPanel.classList.toggle('hidden', !slotFoldOpen);
  btnSlotFold.textContent = slotFoldOpen ? '▼ 정보 접기 [G / Y]' : '▲ 정보 펼치기 [G / Y]';
  engine.sound.uiFold(slotFoldOpen);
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
const optManualAim = document.getElementById('opt-manual-aim') as HTMLInputElement;

type SubScreen = 'none' | 'stages' | 'witch' | 'options' | 'shop';
let activeSubScreen: SubScreen = 'none';
let pendingStageNumber = 1;
let editorOpen = false;

const WITCH_PORTRAIT_URLS: Record<WitchId, string> = {
  witch_a: './assets/portraits/witch_portrait_healthy.jpg',
  witch_b: './assets/portraits/bella_healthy.jpg',
  witch_c: './assets/portraits/luna_healthy.jpg',
  witch_d: './assets/portraits/nova_healthy.jpg',
};

const WITCH_SPRITE_URLS: Record<WitchId, string> = {
  witch_a: './assets/sprites/player_witch_a.png',
  witch_b: './assets/sprites/player_witch_b.png',
  witch_c: './assets/sprites/player_witch_c.png',
  witch_d: './assets/sprites/player_witch_d.png',
};

const previewSprites: Partial<Record<WitchId, HTMLImageElement>> = {};
(['witch_a', 'witch_b', 'witch_c', 'witch_d'] as WitchId[]).forEach((wid) => {
  const img = new Image();
  img.src = WITCH_SPRITE_URLS[wid];
  previewSprites[wid] = img;
});

type ShopSelection =
  | { kind: 'witch'; id: WitchId }
  | { kind: 'slot'; id: SlotSymbolId }
  | { kind: 'account'; id: AccountUpgradeId };

let selectedShopItem: ShopSelection = { kind: 'witch', id: 'witch_a' };
let shopPreviewTime = 0;

function renderWitchSelectGrid(): void {
  feWitchGrid.innerHTML = WITCH_META_DEFS.map((w) => {
    const unlocked = engine.meta.unlockedWitches.includes(w.id);
    const lv = engine.meta.witchLevels[w.id] ?? 1;
    const startShot = getWitchStartingShot(lv);
    return `
      <button class="fe-witch-btn ${unlocked ? '' : 'locked'}" data-witch="${w.id}" type="button">
        <img class="fe-witch-select-thumb" src="${WITCH_PORTRAIT_URLS[w.id]}" alt="${w.name}" />
        <span class="fe-w-tag" style="color:#8f2d22">${w.tag}</span>
        <span class="fe-w-name">${w.name}</span>
        <span class="fe-w-lv">${unlocked ? `Lv.${lv} · 시작 ${startShot}발` : `🔒 ${w.unlockCost} 🪙 (연구소에서 해금)`}</span>
        <span class="fe-w-desc">${w.desc.replace(/\n/g, '<br />')}</span>
      </button>
    `;
  }).join('');

  feWitchGrid.querySelectorAll<HTMLButtonElement>('[data-witch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const witchId = (btn.dataset.witch as WitchId) ?? 'witch_a';
      if (!engine.meta.unlockedWitches.includes(witchId)) {
        selectedShopItem = { kind: 'witch', id: witchId };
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

function renderShopDetailPanel(): void {
  if (selectedShopItem.kind === 'witch') {
    const w = WITCH_META_DEFS.find((d) => d.id === selectedShopItem.id) ?? WITCH_META_DEFS[0];
    const unlocked = engine.meta.unlockedWitches.includes(w.id);
    const curLv = engine.meta.witchLevels[w.id] ?? 1;
    const isMax = curLv >= w.maxLevel;
    const cost = unlocked ? getWitchUpgradeCost(curLv) : w.unlockCost;
    const canAfford = unlocked ? !isMax && engine.meta.coins >= cost : engine.meta.coins >= cost;
    const startShot = getWitchStartingShot(curLv);
    const dmgPct = (curLv - 1) * 8;

    feShopDetail.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="fe-detail-top">
          <div class="fe-detail-portrait-frame">
            <img class="fe-detail-portrait-img" src="${WITCH_PORTRAIT_URLS[w.id]}" alt="${w.name}" />
          </div>
          <div class="fe-detail-meta">
            <span class="fe-shop-cat fe-shop-cat-witch" style="align-self:flex-start;">마녀 해금 · 성장</span>
            <div class="fe-detail-title">${w.name}</div>
            <div class="fe-detail-tag">${w.tag}</div>
            <div class="fe-detail-desc">${w.desc.replace(/\n/g, '<br />')}</div>
          </div>
        </div>
        <div class="fe-detail-stats-box">
          <span>상태: ${unlocked ? `해금 완료 (Lv.${curLv} / ${w.maxLevel})` : `미해금 (🪙 ${w.unlockCost} COINS 필요)`}</span>
          <span>출격 시 시작 발사체: ${startShot}발  |  마녀 화력 보너스: +${dmgPct}%</span>
        </div>
        <div class="fe-detail-preview-wrap">
          <span class="fe-detail-preview-label">✦ 인게임 픽셀 디자인 &amp; 실시간 발사 패턴 프리뷰</span>
          <canvas id="shop-preview-canvas" class="fe-detail-preview-canvas" width="380" height="136"></canvas>
        </div>
      </div>
      <button id="btn-shop-detail-action" class="fe-detail-action-btn" data-skip-nav="true" ${canAfford ? '' : 'disabled'} type="button">
        ${!unlocked ? `🔓 🪙 ${cost.toLocaleString()} COINS로 마녀 해금 [SPACE / A]` : isMax ? 'MAX LEVEL 달성' : `🪙 ${cost.toLocaleString()} COINS로 Lv.${curLv + 1} 강화 [SPACE / A]`}
      </button>
    `;

    document.getElementById('btn-shop-detail-action')?.addEventListener('click', () => {
      const ok = unlocked ? engine.upgradeWitch(w.id) : engine.unlockWitch(w.id);
      if (ok) {
        renderShopUI(`[data-tile-witch="${w.id}"]`);
        renderWitchSelectGrid();
        syncMetaTitleBar();
      }
    });
  } else if (selectedShopItem.kind === 'slot') {
    const def = SLOT_UPGRADE_DEFS.find((d) => d.id === selectedShopItem.id) ?? SLOT_UPGRADE_DEFS[0];
    const curLv = engine.getSlotLevel(def.id);
    const isMax = curLv >= def.maxLevel;
    const cost = isMax ? 0 : def.costs[curLv - 1] ?? 99999;
    const canBuy = !isMax && engine.meta.coins >= cost;

    feShopDetail.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="fe-detail-top">
          <div class="fe-tile-icon-box" style="width:92px;height:92px;font-size:44px;border-color:${def.color};">${def.icon}</div>
          <div class="fe-detail-meta">
            <span class="fe-shop-cat fe-shop-cat-slot" style="align-self:flex-start;">🎰 크로노 슬롯 강화</span>
            <div class="fe-detail-title">${def.name}</div>
            <div class="fe-detail-tag">${def.tag} · LEVEL ${curLv} / ${def.maxLevel}</div>
            <div class="fe-detail-desc">${def.desc.replace(/\n/g, '<br />')}</div>
          </div>
        </div>
        <div class="fe-detail-stats-box">
          <span>현재 효과 (Lv.${curLv}): ${def.formatValue(curLv)}</span>
          <span>${isMax ? '최대 강화 단계에 도달했습니다!' : `다음 단계 (Lv.${curLv + 1}): ${def.formatValue(curLv + 1)}`}</span>
        </div>
      </div>
      <button id="btn-shop-detail-action" class="fe-detail-action-btn" data-skip-nav="true" ${canBuy ? '' : 'disabled'} type="button">
        ${isMax ? 'MAX LEVEL 달성' : `🪙 ${cost.toLocaleString()} COINS로 Lv.${curLv + 1} 강화 [SPACE / A]`}
      </button>
    `;

    document.getElementById('btn-shop-detail-action')?.addEventListener('click', () => {
      if (engine.upgradeSlotSymbol(def.id)) {
        refreshSlotFoldGuide();
        renderShopUI(`[data-tile-slot="${def.id}"]`);
        syncMetaTitleBar();
      }
    });
  } else {
    const def = ACCOUNT_UPGRADE_DEFS.find((d) => d.id === selectedShopItem.id) ?? ACCOUNT_UPGRADE_DEFS[0];
    const curLv = engine.meta.accountUpgrades[def.id] ?? 0;
    const isMax = curLv >= def.maxLevel;
    const cost = isMax ? 0 : def.costs[curLv] ?? 99999;
    const canBuy = !isMax && engine.meta.coins >= cost;
    const extraVisual =
      def.id === 'revive'
        ? renderHeartRowSvg(curLv >= 2 ? 2 : curLv === 1 ? 1 : 0, curLv === 0 ? 0 : curLv >= 3 ? 3 : 0, curLv === 0)
        : '';

    feShopDetail.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="fe-detail-top">
          <div class="fe-tile-icon-box" style="width:92px;height:92px;font-size:46px;">${def.icon}</div>
          <div class="fe-detail-meta">
            <span class="fe-shop-cat fe-shop-cat-research" style="align-self:flex-start;">계정 영구 연구</span>
            <div class="fe-detail-title">${def.title}</div>
            <div class="fe-detail-tag">LEVEL ${curLv} / ${def.maxLevel}</div>
            <div class="fe-detail-desc">${def.desc}</div>
          </div>
        </div>
        ${extraVisual}
        <div class="fe-detail-stats-box">
          <span>현재 효과: ${def.formatValue(curLv)}</span>
          <span>${isMax ? '최대 강화 단계에 도달했습니다.' : `다음 단계 (Lv.${curLv + 1}): ${def.formatValue(curLv + 1)}`}</span>
        </div>
      </div>
      <button id="btn-shop-detail-action" class="fe-detail-action-btn" data-skip-nav="true" ${canBuy ? '' : 'disabled'} type="button">
        ${isMax ? 'MAX LEVEL 달성' : `🪙 ${cost.toLocaleString()} COINS로 연구 강화 [SPACE / A]`}
      </button>
    `;

    document.getElementById('btn-shop-detail-action')?.addEventListener('click', () => {
      if (engine.buyAccountUpgrade(def.id)) {
        renderShopUI(`[data-tile-account="${def.id}"]`);
        syncMetaTitleBar();
      }
    });
  }
}

function drawWitchShopPreview(dt: number): void {
  if (activeSubScreen !== 'shop' || selectedShopItem.kind !== 'witch') return;
  const cvs = document.getElementById('shop-preview-canvas') as HTMLCanvasElement | null;
  if (!cvs) return;
  const ctx = cvs.getContext('2d');
  if (!ctx) return;

  shopPreviewTime += dt;
  const wId = selectedShopItem.id;
  const t = shopPreviewTime;
  const cw = cvs.width;
  const ch = cvs.height;

  // Dark starlight preview arena
  ctx.fillStyle = '#141926';
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = 'rgba(226, 214, 185, 0.25)';
  for (let i = 0; i < 18; i++) {
    const sx = ((i * 73 - t * (35 + (i % 3) * 25)) % cw + cw) % cw;
    const sy = (i * 29) % ch;
    ctx.fillRect(sx, sy, 2, 2);
  }

  // Dummy target silhouette on right side for laser/piercing preview
  const targetX = cw - 52;
  const targetY = ch * 0.5 + Math.sin(t * 2.2) * 28;
  ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
  ctx.beginPath();
  ctx.arc(targetX, targetY, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Witch sprite on left side
  const px = 64;
  const py = ch * 0.5 + Math.sin(t * 5) * 4;
  const sprite = previewSprites[wId];
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, px - 36, py - 27, 72, 54);
  }

  // Live signature firing pattern preview!
  const mx = px + 24;
  const my = py;
  if (wId === 'witch_a') {
    // Clara: Spread Fan!
    const waves = 4;
    for (let w = 0; w < waves; w++) {
      const prog = ((t * 2.4 + w / waves) % 1);
      const dist = prog * (cw - mx - 10);
      for (let i = -2; i <= 2; i++) {
        const ang = i * 0.14;
        const bx = mx + Math.cos(ang) * dist;
        const by = my + Math.sin(ang) * dist;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, by, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (wId === 'witch_b') {
    // Bella: Dense Linear Shots + Curved Tracking Lasers!
    for (let w = 0; w < 5; w++) {
      const prog = ((t * 2.8 + w / 5) % 1);
      const bx = mx + prog * (cw - mx - 10);
      for (let lane = -1; lane <= 1; lane++) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, my + lane * 8, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Auxiliary curved tracking lasers bending onto the target
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(px + 12, py + side * 14);
      ctx.quadraticCurveTo(px + 120, py + side * 52, targetX, targetY);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  } else if (wId === 'witch_c') {
    // Luna: Crisscrossing Twin Wave Spiral!
    for (let w = 0; w < 6; w++) {
      const prog = ((t * 2.2 + w / 6) % 1);
      const dist = prog * (cw - mx - 10);
      for (const side of [-1, 1]) {
        const bx = mx + dist;
        const by = my + side * Math.sin(prog * 10 + t * 5) * 26;
        ctx.fillStyle = '#c084fc';
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f5d0fe';
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Nova: Heavy Piercing Crimson Bolts!
    for (let w = 0; w < 3; w++) {
      const prog = ((t * 1.9 + w / 3) % 1);
      const bx = mx + prog * (cw - mx);
      for (const lane of [-1, 1]) {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.45)';
        ctx.beginPath();
        ctx.arc(bx, my + lane * 12, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(bx, my + lane * 12, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bx, my + lane * 12, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function renderShopUI(refocusSelector?: string): void {
  const lvInfo = getAccountLevelInfo(engine.meta.totalExp);
  uiShopAccountLv.textContent = `ACCOUNT LV.${lvInfo.level} (${lvInfo.currentXp}/${lvInfo.nextXp} EXP)`;
  uiShopCoins.textContent = `🪙 ${engine.meta.coins.toLocaleString()} COINS`;

  // Left Unified Tile View: 4 Witch Portrait Tiles + 6 Account Research Tiles!
  const witchTiles = WITCH_META_DEFS.map((w) => {
    const unlocked = engine.meta.unlockedWitches.includes(w.id);
    const curLv = engine.meta.witchLevels[w.id] ?? 1;
    const isSel = selectedShopItem.kind === 'witch' && selectedShopItem.id === w.id;
    return `
      <button class="fe-tile-btn ${unlocked ? '' : 'locked'} ${isSel ? 'selected' : ''}" data-tile-witch="${w.id}" type="button">
        <div class="fe-tile-thumb-wrap">
          <img class="fe-tile-thumb" src="${WITCH_PORTRAIT_URLS[w.id]}" alt="${w.name}" />
          ${unlocked ? '' : `<span class="fe-tile-lock-tag">🔒 ${w.unlockCost}🪙</span>`}
        </div>
        <span class="fe-tile-name">${w.name}</span>
        <span class="fe-tile-sub">${unlocked ? `Lv.${curLv}/${w.maxLevel}` : '미해금'}</span>
      </button>
    `;
  }).join('');

  const slotTiles = SLOT_UPGRADE_DEFS.map((def) => {
    const curLv = engine.getSlotLevel(def.id);
    const isSel = selectedShopItem.kind === 'slot' && selectedShopItem.id === def.id;
    return `
      <button class="fe-tile-btn ${isSel ? 'selected' : ''}" data-tile-slot="${def.id}" type="button">
        <div class="fe-tile-icon-box" style="border-color:${def.color};">${def.icon}</div>
        <span class="fe-tile-name">${def.name.split(' ')[0]}</span>
        <span class="fe-tile-sub">🎰 Lv.${curLv}/${def.maxLevel}</span>
      </button>
    `;
  }).join('');

  const researchTiles = ACCOUNT_UPGRADE_DEFS.map((def) => {
    const curLv = engine.meta.accountUpgrades[def.id] ?? 0;
    const isSel = selectedShopItem.kind === 'account' && selectedShopItem.id === def.id;
    return `
      <button class="fe-tile-btn ${isSel ? 'selected' : ''}" data-tile-account="${def.id}" type="button">
        <div class="fe-tile-icon-box">${def.icon}</div>
        <span class="fe-tile-name">${def.title}</span>
        <span class="fe-tile-sub">Lv.${curLv}/${def.maxLevel}</span>
      </button>
    `;
  }).join('');

  feShopGrid.innerHTML = witchTiles + slotTiles + researchTiles;

  feShopGrid.querySelectorAll<HTMLButtonElement>('[data-tile-witch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tileWitch as WitchId;
      selectedShopItem = { kind: 'witch', id };
      renderShopUI(`[data-tile-witch="${id}"]`);
    });
  });

  feShopGrid.querySelectorAll<HTMLButtonElement>('[data-tile-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tileSlot as SlotSymbolId;
      selectedShopItem = { kind: 'slot', id };
      renderShopUI(`[data-tile-slot="${id}"]`);
    });
  });

  feShopGrid.querySelectorAll<HTMLButtonElement>('[data-tile-account]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tileAccount as AccountUpgradeId;
      selectedShopItem = { kind: 'account', id };
      renderShopUI(`[data-tile-account="${id}"]`);
    });
  });

  renderShopDetailPanel();

  if (refocusSelector) {
    const nextBtn = feShopGrid.querySelector<HTMLElement>(refocusSelector);
    if (nextBtn) {
      setUIFocus(nextBtn);
    }
  }
}

function syncMetaTitleBar(): void {
  const lvInfo = getAccountLevelInfo(engine.meta.totalExp);
  uiTitleMetaBar.textContent = `ACCOUNT LV.${lvInfo.level} · 🪙 ${engine.meta.coins.toLocaleString()} COINS`;
}

function openShop(): void {
  activeSubScreen = 'shop';
  const sel =
    selectedShopItem.kind === 'witch'
      ? `[data-tile-witch="${selectedShopItem.id}"]`
      : `[data-tile-account="${selectedShopItem.id}"]`;
  renderShopUI(sel);
  currentOverlayKey = 'shop';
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
  optManualAim.checked = engine.settings.manualStickAim;
  input.setStickAimSpeed(engine.settings.stickAimSpeed);
}

syncOptionsInputs();
renderStageSelectGrid();
renderWitchSelectGrid();
syncMetaTitleBar();

// Title Screen Menu buttons
document.getElementById('btn-title-start')?.addEventListener('click', () => {
  engine.sound.uiClick();
  openWitchSelect(1);
});

document.getElementById('btn-title-shop')?.addEventListener('click', () => {
  engine.sound.uiClick();
  openShop();
});

document.getElementById('btn-shop-reset-meta')?.addEventListener('click', () => {
  triggerFullMetaReset();
});

document.getElementById('btn-shop-back')?.addEventListener('click', () => {
  engine.sound.uiBack();
  activeSubScreen = 'none';
});

document.getElementById('btn-witch-back')?.addEventListener('click', () => {
  engine.sound.uiBack();
  activeSubScreen = 'none';
});

document.getElementById('btn-title-stage')?.addEventListener('click', () => {
  engine.sound.uiClick();
  renderStageSelectGrid();
  activeSubScreen = 'stages';
});

document.getElementById('btn-title-level-editor')?.addEventListener('click', () => {
  if (!levelEditor) return;
  engine.sound.uiClick();
  activeSubScreen = 'none';
  editorOpen = true;
  levelEditor.open(engine.monsters, engine.patternBank, engine.stages, engine.balance);
});

document.getElementById('btn-title-editor')?.addEventListener('click', () => {
  if (!patternEditor) return;
  engine.sound.uiClick();
  activeSubScreen = 'none';
  editorOpen = true;
  patternEditor.open(engine.monsters, engine.patternBank, engine.balance);
});

document.getElementById('btn-title-options')?.addEventListener('click', () => {
  engine.sound.uiClick();
  syncOptionsInputs();
  activeSubScreen = 'options';
});

document.getElementById('btn-stage-back')?.addEventListener('click', () => {
  engine.sound.uiBack();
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
  engine.sound.pauseToggle(false);
});

document.getElementById('btn-pause-restart')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.restartCurrentStage();
});

document.getElementById('btn-pause-options')?.addEventListener('click', () => {
  engine.sound.uiClick();
  syncOptionsInputs();
  activeSubScreen = 'options';
});

document.getElementById('btn-pause-title')?.addEventListener('click', () => {
  engine.sound.uiBack();
  activeSubScreen = 'none';
  engine.returnToTitle();
});

// Shared Options controls
optVolume.addEventListener('input', () => {
  const v = Number(optVolume.value) || 0;
  optVolumeVal.textContent = `${v}%`;
  engine.updateSettings({ volume: v });
  engine.sound.uiHover();
});

optMute.addEventListener('change', () => {
  engine.updateSettings({ muted: optMute.checked });
  if (!optMute.checked) engine.sound.uiClick();
});

optShake.addEventListener('change', () => {
  engine.updateSettings({ screenShake: optShake.checked });
  engine.sound.uiClick();
});

optManualAim.addEventListener('change', () => {
  engine.updateSettings({ manualStickAim: optManualAim.checked });
  engine.sound.uiClick();
});

optStickAim.addEventListener('input', () => {
  const v = Number(optStickAim.value) || 50;
  optStickAimVal.textContent = `${v}%`;
  engine.updateSettings({ stickAimSpeed: v });
  input.setStickAimSpeed(v);
  engine.sound.uiHover();
});

document.getElementById('btn-options-close')?.addEventListener('click', () => {
  engine.sound.uiBack();
  activeSubScreen = 'none';
});

// Game Over & Ending buttons
document.getElementById('btn-gameover-restart')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.restartCurrentStage();
});

document.getElementById('btn-gameover-shop')?.addEventListener('click', () => {
  engine.sound.uiClick();
  openShop();
});

document.getElementById('btn-gameover-copy')?.addEventListener('click', () => {
  copyRunResultLog();
});

document.getElementById('btn-gameover-title')?.addEventListener('click', () => {
  engine.sound.uiBack();
  activeSubScreen = 'none';
  engine.returnToTitle();
});

document.getElementById('btn-ending-replay')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.startNewGame(1);
});

document.getElementById('btn-ending-shop')?.addEventListener('click', () => {
  engine.sound.uiClick();
  openShop();
});

document.getElementById('btn-ending-copy')?.addEventListener('click', () => {
  copyRunResultLog();
});

document.getElementById('btn-ending-title')?.addEventListener('click', () => {
  engine.sound.uiBack();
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
    overlay.querySelectorAll<HTMLElement>(
      'button:not([disabled]):not([data-skip-nav]), input:not([disabled])',
    ),
  ).filter((el) => el.offsetParent !== null);
}

function syncShopSelectionFromFocus(el: HTMLElement | null): void {
  if (!el || activeSubScreen !== 'shop') return;
  const witchId = el.dataset.tileWitch as WitchId | undefined;
  const slotId = el.dataset.tileSlot as SlotSymbolId | undefined;
  const accId = el.dataset.tileAccount as AccountUpgradeId | undefined;
  let changed = false;

  if (witchId && (selectedShopItem.kind !== 'witch' || selectedShopItem.id !== witchId)) {
    selectedShopItem = { kind: 'witch', id: witchId };
    changed = true;
  } else if (slotId && (selectedShopItem.kind !== 'slot' || selectedShopItem.id !== slotId)) {
    selectedShopItem = { kind: 'slot', id: slotId };
    changed = true;
  } else if (accId && (selectedShopItem.kind !== 'account' || selectedShopItem.id !== accId)) {
    selectedShopItem = { kind: 'account', id: accId };
    changed = true;
  }

  if (changed) {
    feShopGrid.querySelectorAll('.fe-tile-btn.selected').forEach((node) => node.classList.remove('selected'));
    el.classList.add('selected');
    renderShopDetailPanel();
  }
}

function setUIFocus(el: HTMLElement | null, playSound = false): void {
  const changed = focusedEl !== el;
  if (focusedEl && changed) {
    focusedEl.classList.remove('ui-focused');
    focusedEl.closest('.fe-opt-row')?.classList.remove('ui-focused-row');
  }
  focusedEl = el;
  if (focusedEl) {
    focusedEl.classList.add('ui-focused');
    focusedEl.closest('.fe-opt-row')?.classList.add('ui-focused-row');
    focusedEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    syncShopSelectionFromFocus(focusedEl);
    if (playSound && changed) {
      engine.sound.uiHover();
    }
  }
}

// Keep mouse hover in sync with keyboard/gamepad UI focus
Object.values(overlayMap).forEach((overlay) => {
  overlay.addEventListener(
    'pointerover',
    (e) => {
      const el = e.target as HTMLElement | null;
      let target = el?.closest<HTMLElement>('button, input') ?? null;
      if (!target) {
        const optRow = el?.closest<HTMLElement>('.fe-opt-row');
        if (optRow) {
          target = optRow.querySelector<HTMLElement>('input, button');
        }
      }
      if (target && overlay.contains(target)) {
        setUIFocus(target, true);
      }
    },
    true,
  );
});

function moveUIFocus(overlay: HTMLElement, dir: 'up' | 'down' | 'left' | 'right'): void {
  const items = getFocusableItems(overlay);
  if (items.length === 0) return;
  if (!focusedEl || !items.includes(focusedEl)) {
    setUIFocus(items[0], true);
    return;
  }

  // Slider adjustment on Left/Right (respects input min/max!)
  if (focusedEl instanceof HTMLInputElement && focusedEl.type === 'range') {
    if (dir === 'left' || dir === 'right') {
      const minV = Number(focusedEl.min) || 0;
      const maxV = Number(focusedEl.max) || 100;
      const step = dir === 'right' ? 5 : -5;
      const nextVal = Math.max(minV, Math.min(maxV, (Number(focusedEl.value) || 0) + step));
      focusedEl.value = String(nextVal);
      focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
  }

  // Checkbox ON/OFF toggle on Left/Right as well as Space / Facebutton Down!
  if (focusedEl instanceof HTMLInputElement && focusedEl.type === 'checkbox') {
    if (dir === 'left' || dir === 'right') {
      focusedEl.checked = !focusedEl.checked;
      focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
  }

  const curIdx = items.indexOf(focusedEl);

  // Linear 1-column menus (Options, Title, Pause): Up/Down steps cleanly through EVERY row without skipping!
  if (
    (overlay === uiOptions || overlay === uiTitle || overlay === uiPause) &&
    (dir === 'up' || dir === 'down')
  ) {
    const nextIdx =
      dir === 'down' ? (curIdx + 1) % items.length : (curIdx - 1 + items.length) % items.length;
    setUIFocus(items[nextIdx], true);
    return;
  }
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
    setUIFocus(best, true);
  } else {
    // Wrap-around fallback for clean cycling
    if (dir === 'down' || dir === 'right') {
      setUIFocus(items[(curIdx + 1) % items.length], true);
    } else {
      setUIFocus(items[(curIdx - 1 + items.length) % items.length], true);
    }
  }
}

function activateFocusedUI(): void {
  if (!focusedEl) return;

  // In Shop Tile View: pressing Space / Facebutton Down on a focused tile immediately buys/unlocks it!
  if (
    activeSubScreen === 'shop' &&
    (focusedEl.dataset.tileWitch || focusedEl.dataset.tileSlot || focusedEl.dataset.tileAccount)
  ) {
    const actionBtn = document.getElementById('btn-shop-detail-action') as HTMLButtonElement | null;
    if (actionBtn && !actionBtn.disabled) {
      actionBtn.click();
    } else {
      engine.sound.uiError();
    }
    return;
  }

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
      engine.sound.uiBack();
      activeSubScreen = 'none';
    } else if (engine.state.mode === 'paused') {
      engine.state.mode = 'playing';
      engine.sound.pauseToggle(false);
    }
  }
}

let lastRenderedResultKey = '';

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
    const reviveTag = p.revivesLeft > 0 ? ` · 🕊️ 부활 대기 (${p.revivesLeft})` : '';
    slotFoldWitch.innerHTML = `
      <span class="slot-fold-icon" style="color:#8f2d22">✦</span>
      <div class="slot-fold-text">
        <span class="slot-fold-name">${wDef.name} (Lv.${wLv})${reviveTag}</span>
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
    const rKey = `gameover_${s.score}_${Math.floor(s.runPlayTime)}_${engine.meta.coins}`;
    if (rKey !== lastRenderedResultKey) {
      lastRenderedResultKey = rKey;
      uiGameOverReward.textContent = rewardText;
      uiGameOverLog.innerHTML = buildRunResultHtml();
    }
  } else if (mode === 'clear') {
    const rKey = `clear_${s.score}_${Math.floor(s.runPlayTime)}_${engine.meta.coins}`;
    if (rKey !== lastRenderedResultKey) {
      lastRenderedResultKey = rKey;
      uiEndingReward.textContent = rewardText;
      uiEndingLog.innerHTML = buildRunResultHtml();
    }
  } else {
    lastRenderedResultKey = '';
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
      if (polled.resetMetaJustPressed) {
        triggerFullMetaReset();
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
    drawWitchShopPreview(delta);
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
