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

const editorRoot = document.getElementById('pattern-editor');
const btnOpenEditor = document.getElementById('btn-open-editor');
let editorOpen = false;

if (editorRoot) {
  const editor = new PatternEditor(
    editorRoot,
    engine.patternBank,
    (updatedBank) => {
      engine.setPatternBank(updatedBank);
    },
    () => {
      editorOpen = false;
    },
  );

  btnOpenEditor?.addEventListener('click', (e) => {
    e.stopPropagation();
    editorOpen = true;
    if (engine.state.mode === 'playing') {
      engine.state.mode = 'paused';
    }
    editor.open(engine.patternBank);
  });
}

const btnBomb = document.getElementById('btn-bomb');
const btnCharge = document.getElementById('btn-charge');

function syncMobileButtons(): void {
  const p = engine.state.player;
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
    // Fixed-timestep simulation (60Hz) for deterministic bullet patterns
    while (accumulator >= FIXED_DT) {
      const polled = input.poll();
      engine.update(FIXED_DT, polled);
      accumulator -= FIXED_DT;
    }

    renderer.render(engine.state);
    syncMobileButtons();
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
