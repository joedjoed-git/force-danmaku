import './style.css';
import { BalanceModal } from './editor/balanceModal';
import { LevelEditor } from './editor/levelEditor';
import { PatternEditor } from './editor/patternEditor';
import { getStageHpMultiplier } from './game/stage';
import { InputState, WitchId } from './game/types';
import { FIXED_DT } from './game/constants';
import { GameEngine } from './game/engine';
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
const uiStages = document.getElementById('ui-stages')!;
const uiWitch = document.getElementById('ui-witch')!;
const uiWitchStageBadge = document.getElementById('ui-witch-stage-badge')!;
const stageGrid = document.getElementById('fe-stage-grid')!;
const uiPause = document.getElementById('ui-pause')!;
const uiPauseStage = document.getElementById('ui-pause-stage')!;
const uiOptions = document.getElementById('ui-options')!;
const uiGameOver = document.getElementById('ui-gameover')!;
const uiGameOverStats = document.getElementById('ui-gameover-stats')!;
const uiEnding = document.getElementById('ui-ending')!;
const uiEndingStats = document.getElementById('ui-ending-stats')!;
const btnInGameMenu = document.getElementById('btn-ingame-menu')!;

const optVolume = document.getElementById('opt-volume') as HTMLInputElement;
const optVolumeVal = document.getElementById('opt-volume-val')!;
const optMute = document.getElementById('opt-mute') as HTMLInputElement;
const optShake = document.getElementById('opt-shake') as HTMLInputElement;
const optStickAim = document.getElementById('opt-stick-aim') as HTMLInputElement;
const optStickAimVal = document.getElementById('opt-stick-aim-val')!;

type SubScreen = 'none' | 'stages' | 'witch' | 'options';
let activeSubScreen: SubScreen = 'none';
let pendingStageNumber = 1;
let editorOpen = false;

function openWitchSelect(stageNumber: number): void {
  pendingStageNumber = stageNumber;
  uiWitchStageBadge.textContent = `STAGE ${stageNumber} SORTIE`;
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

// Title Screen Menu buttons
document.getElementById('btn-title-start')?.addEventListener('click', () => {
  openWitchSelect(1);
});

document.querySelectorAll<HTMLButtonElement>('[data-witch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const witchId = (btn.dataset.witch as WitchId) ?? 'witch_a';
    activeSubScreen = 'none';
    engine.startNewGame(pendingStageNumber, witchId);
  });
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

document.getElementById('btn-gameover-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

document.getElementById('btn-ending-replay')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.startNewGame(1);
});

document.getElementById('btn-ending-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

const btnForce = document.getElementById('btn-force');
const btnBomb = document.getElementById('btn-bomb');
const mobileControls = document.getElementById('mobile-controls');
const gamepadBadge = document.getElementById('gamepad-status-badge');

// Unified UI Focus & Select controller (WASD / D-pad / Left Thumbstick + Space / Facebutton Down)
const overlayMap: Record<string, HTMLElement> = {
  title: uiTitle,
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
  uiStages.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'stages');
  uiWitch.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'witch');
  uiPause.classList.toggle('hidden', mode !== 'paused' || activeSubScreen !== 'none');
  uiOptions.classList.toggle('hidden', activeSubScreen !== 'options');
  uiGameOver.classList.toggle('hidden', mode !== 'gameover');
  uiEnding.classList.toggle('hidden', mode !== 'clear');
  btnInGameMenu.classList.toggle('hidden', mode !== 'playing');

  if (mobileControls) {
    mobileControls.style.visibility = mode === 'playing' ? 'visible' : 'hidden';
  }

  if (mode === 'paused') {
    uiPauseStage.textContent = `STAGE ${s.stageNumber}`;
  } else if (mode === 'gameover') {
    uiGameOverStats.textContent = `STAGE ${s.stageNumber} · SCORE ${s.score} · GRAZE ${s.graze}`;
  } else if (mode === 'clear') {
    uiEndingStats.textContent = `FINAL SCORE ${s.score}  |  GRAZE ${s.graze}  |  SHOT ${s.player.upgrades.multishot}/${engine.balance.maxMultishot}  |  DRONE ${s.player.upgrades.drones}`;
  }

  const p = s.player;
  if (btnForce) {
    if (s.force.active) {
      btnForce.textContent = `HP${s.force.hp}`;
      btnForce.classList.remove('cooldown');
    } else {
      btnForce.textContent = 'SHLD';
      btnForce.classList.add('cooldown');
    }
  }
  if (btnBomb) {
    const pct = Math.floor(p.bombGauge);
    if (pct >= 100) {
      btnBomb.textContent = 'BOMB';
      btnBomb.classList.add('ready');
      btnBomb.classList.remove('cooldown');
    } else {
      btnBomb.textContent = `${pct}%`;
      btnBomb.classList.remove('ready');
      btnBomb.classList.add('cooldown');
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
