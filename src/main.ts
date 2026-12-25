import './style.css';
import { PatternEditor } from './editor/patternEditor';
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
const uiPause = document.getElementById('ui-pause')!;
const uiPauseStage = document.getElementById('ui-pause-stage')!;
const uiOptions = document.getElementById('ui-options')!;
const uiGameOver = document.getElementById('ui-gameover')!;
const uiGameOverStats = document.getElementById('ui-gameover-stats')!;
const btnInGameMenu = document.getElementById('btn-ingame-menu')!;

const optVolume = document.getElementById('opt-volume') as HTMLInputElement;
const optVolumeVal = document.getElementById('opt-volume-val')!;
const optMute = document.getElementById('opt-mute') as HTMLInputElement;
const optShake = document.getElementById('opt-shake') as HTMLInputElement;

type SubScreen = 'none' | 'stages' | 'options';
let activeSubScreen: SubScreen = 'none';
let editorOpen = false;

// Pattern Editor integration
const editorRoot = document.getElementById('pattern-editor');
let editor: PatternEditor | null = null;
if (editorRoot) {
  editor = new PatternEditor(
    editorRoot,
    engine.patternBank,
    (updatedBank) => {
      engine.setPatternBank(updatedBank);
    },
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
}

syncOptionsInputs();

// Title Screen Menu buttons
document.getElementById('btn-title-start')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.startNewGame(1);
});

document.getElementById('btn-title-stage')?.addEventListener('click', () => {
  activeSubScreen = 'stages';
});

document.getElementById('btn-title-editor')?.addEventListener('click', () => {
  if (!editor) return;
  activeSubScreen = 'none';
  editorOpen = true;
  editor.open(engine.patternBank);
});

document.getElementById('btn-title-options')?.addEventListener('click', () => {
  syncOptionsInputs();
  activeSubScreen = 'options';
});

// Stage Select buttons
document.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const stageNum = Number(btn.dataset.stage) || 1;
    activeSubScreen = 'none';
    engine.startNewGame(stageNum);
  });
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

document.getElementById('btn-options-close')?.addEventListener('click', () => {
  activeSubScreen = 'none';
});

// Game Over buttons
document.getElementById('btn-gameover-restart')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.restartCurrentStage();
});

document.getElementById('btn-gameover-title')?.addEventListener('click', () => {
  activeSubScreen = 'none';
  engine.returnToTitle();
});

const btnBomb = document.getElementById('btn-bomb');
const btnCharge = document.getElementById('btn-charge');
const mobileControls = document.getElementById('mobile-controls');

function syncFrontEndUI(): void {
  const s = engine.state;
  const mode = s.mode;

  // Toggle Front-end overlays cleanly based on mode & active sub-screen
  uiTitle.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'none');
  uiStages.classList.toggle('hidden', mode !== 'title' || activeSubScreen !== 'stages');
  uiPause.classList.toggle('hidden', mode !== 'paused' || activeSubScreen !== 'none');
  uiOptions.classList.toggle('hidden', activeSubScreen !== 'options');
  uiGameOver.classList.toggle('hidden', mode !== 'gameover');
  btnInGameMenu.classList.toggle('hidden', mode !== 'playing');

  if (mobileControls) {
    mobileControls.style.visibility = mode === 'playing' ? 'visible' : 'hidden';
  }

  if (mode === 'paused') {
    uiPauseStage.textContent = `STAGE ${s.stageNumber}`;
  } else if (mode === 'gameover') {
    uiGameOverStats.textContent = `STAGE ${s.stageNumber} · SCORE ${s.score} · GRAZE ${s.graze}`;
  }

  // Mobile button live status
  const p = s.player;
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
  if (btnCharge) {
    if (p.chargeCooldown > 0) {
      btnCharge.textContent = `${Math.ceil(p.chargeCooldown)}s`;
      btnCharge.classList.add('cooldown');
    } else {
      btnCharge.textContent = 'WAVE';
      btnCharge.classList.remove('cooldown');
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
      const polled = input.poll();
      // If Esc/P is pressed while Options modal is open, close Options first
      if (polled.pauseJustPressed && activeSubScreen !== 'none') {
        activeSubScreen = 'none';
        polled.pauseJustPressed = false;
      }
      engine.update(FIXED_DT, polled);
      accumulator -= FIXED_DT;
    }

    renderer.render(engine.state);
    syncFrontEndUI();
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
