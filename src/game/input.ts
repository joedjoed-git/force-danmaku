import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import { InputState } from './types';

export class InputManager {
  private canvas: HTMLCanvasElement;
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private mouseLeft = false;
  private mouseLeftJustPressed = false;
  private mouseRightJustPressed = false;
  private mouseMiddleJustPressed = false;
  private mouseX = GAME_WIDTH * 0.65;
  private mouseY = GAME_HEIGHT * 0.5;

  // Touch state for mobile play
  private isTouchMode = false;
  private activeMoveTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private touchMoveDx = 0;
  private touchMoveDy = 0;

  // Wave button hold + directional drag aiming
  private waveTouchId: number | null = null;
  private waveOriginX = 0;
  private waveOriginY = 0;
  private touchChargeHeld = false;
  private waveAimOverride: number | null = null;
  private clearWaveOverrideNextPoll = false;

  private touchForceJustPressed = false;
  private touchBombJustPressed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);

    // Canvas touch events (relative drag movement + tap for menus/upgrades)
    canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    canvas.addEventListener('touchend', this.onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', this.onTouchEnd, { passive: false });

    // Mobile overlay buttons
    this.bindMobileButtons();

    // Auto-enable touch mode on coarse pointer devices (phones/tablets)
    if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      this.enableTouchMode();
    }
  }

  private enableTouchMode(): void {
    if (!this.isTouchMode) {
      this.isTouchMode = true;
      document.body.classList.add('touch-mode');
    }
  }

  private toCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: this.mouseX, y: this.mouseY };
    }
    const x = ((clientX - rect.left) / rect.width) * GAME_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * GAME_HEIGHT;
    return {
      x: Math.max(0, Math.min(GAME_WIDTH, x)),
      y: Math.max(0, Math.min(GAME_HEIGHT, y)),
    };
  }

  private bindMobileButtons(): void {
    // WAVE HOLD button: supports holding AND dragging in any direction to aim the Wave Cannon!
    const chargeBtn = document.getElementById('btn-charge');
    if (chargeBtn) {
      chargeBtn.addEventListener(
        'touchstart',
        (e: TouchEvent) => {
          e.preventDefault();
          e.stopPropagation();
          this.enableTouchMode();
          const t = e.changedTouches[0];
          if (!t) return;
          this.waveTouchId = t.identifier;
          this.waveOriginX = t.clientX;
          this.waveOriginY = t.clientY;
          this.touchChargeHeld = true;
          this.waveAimOverride = null;
          this.clearWaveOverrideNextPoll = false;
          chargeBtn.classList.add('active');
        },
        { passive: false },
      );

      chargeBtn.addEventListener(
        'touchmove',
        (e: TouchEvent) => {
          e.preventDefault();
          e.stopPropagation();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === this.waveTouchId) {
              const dx = t.clientX - this.waveOriginX;
              const dy = t.clientY - this.waveOriginY;
              if (Math.hypot(dx, dy) >= 10) {
                this.waveAimOverride = Math.atan2(dy, dx);
              }
              break;
            }
          }
        },
        { passive: false },
      );

      const endWaveTouch = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.waveTouchId) {
            this.waveTouchId = null;
            this.touchChargeHeld = false;
            this.clearWaveOverrideNextPoll = true;
            chargeBtn.classList.remove('active');
            break;
          }
        }
      };

      chargeBtn.addEventListener('touchend', endWaveTouch, { passive: false });
      chargeBtn.addEventListener('touchcancel', endWaveTouch, { passive: false });

      // Mouse fallback if clicked on hybrid touch/desktop
      chargeBtn.addEventListener('mousedown', (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        this.touchChargeHeld = true;
        chargeBtn.classList.add('active');
      });
      window.addEventListener('mouseup', () => {
        if (this.waveTouchId === null && this.touchChargeHeld) {
          this.touchChargeHeld = false;
          chargeBtn.classList.remove('active');
        }
      });
    }

    const bindTap = (id: string, onTap: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      const tap = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.enableTouchMode();
        onTap();
      };
      el.addEventListener('touchstart', tap, { passive: false });
      el.addEventListener('mousedown', tap);
    };

    bindTap('btn-force', () => {
      this.touchForceJustPressed = true;
    });
    bindTap('btn-bomb', () => {
      this.touchBombJustPressed = true;
    });
  }

  private onTouchStart = (e: TouchEvent): void => {
    e.preventDefault();
    this.enableTouchMode();
    const touch = e.changedTouches[0];
    if (!touch) return;
    const pos = this.toCanvasCoords(touch.clientX, touch.clientY);
    this.mouseX = pos.x;
    this.mouseY = pos.y;
    this.mouseLeftJustPressed = true;

    if (this.activeMoveTouchId === null) {
      this.activeMoveTouchId = touch.identifier;
      this.lastTouchX = pos.x;
      this.lastTouchY = pos.y;
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    e.preventDefault();
    this.enableTouchMode();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === this.activeMoveTouchId) {
        const pos = this.toCanvasCoords(touch.clientX, touch.clientY);
        this.touchMoveDx += pos.x - this.lastTouchX;
        this.touchMoveDy += pos.y - this.lastTouchY;
        this.lastTouchX = pos.x;
        this.lastTouchY = pos.y;
        this.mouseX = pos.x;
        this.mouseY = pos.y;
        break;
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.activeMoveTouchId) {
        this.activeMoveTouchId = null;
        break;
      }
    }
  };

  private updateMouseCoords(e: MouseEvent): void {
    const pos = this.toCanvasCoords(e.clientX, e.clientY);
    this.mouseX = pos.x;
    this.mouseY = pos.y;
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (this.isTouchMode) return;
    this.updateMouseCoords(e);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.isTouchMode) return;
    this.updateMouseCoords(e);
    if (e.button === 0) {
      if (!this.mouseLeft) {
        this.mouseLeftJustPressed = true;
      }
      this.mouseLeft = true;
    } else if (e.button === 1) {
      e.preventDefault();
      this.mouseMiddleJustPressed = true;
    } else if (e.button === 2) {
      e.preventDefault();
      this.mouseRightJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeft = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!this.held.has(code)) {
      this.justPressed.add(code);
    }
    this.held.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private onBlur = (): void => {
    this.held.clear();
    this.justPressed.clear();
    this.mouseLeft = false;
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.mouseMiddleJustPressed = false;
    this.activeMoveTouchId = null;
    this.waveTouchId = null;
    this.touchChargeHeld = false;
    this.waveAimOverride = null;
  };

  public poll(): InputState {
    const h = (codes: string[]) => codes.some((c) => this.held.has(c));
    const jp = (codes: string[]) => codes.some((c) => this.justPressed.has(c));

    let digitJustPressed: number | null = null;
    if (jp(['Digit1', 'Numpad1'])) digitJustPressed = 1;
    else if (jp(['Digit2', 'Numpad2'])) digitJustPressed = 2;
    else if (jp(['Digit3', 'Numpad3'])) digitJustPressed = 3;

    const state: InputState = {
      up: h(['ArrowUp', 'KeyW']),
      down: h(['ArrowDown', 'KeyS']),
      left: h(['ArrowLeft', 'KeyA']),
      right: h(['ArrowRight', 'KeyD']),
      charge: this.mouseLeft || this.touchChargeHeld || h(['Space', 'KeyC']),
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      mouseLeftJustPressed: this.mouseLeftJustPressed,
      isTouchMode: this.isTouchMode,
      touchMoveDx: this.touchMoveDx,
      touchMoveDy: this.touchMoveDy,
      waveAimOverride: this.waveAimOverride,
      digitJustPressed,
      forceJustPressed:
        jp(['KeyE', 'KeyQ', 'KeyX', 'KeyK']) || this.mouseMiddleJustPressed || this.touchForceJustPressed,
      bombJustPressed: jp(['KeyV', 'KeyB']) || this.mouseRightJustPressed || this.touchBombJustPressed,
      pauseJustPressed: jp(['KeyP', 'Escape']),
      restartJustPressed: jp(['KeyR']),
      muteJustPressed: jp(['KeyM']),
      confirmJustPressed: jp(['Enter', 'Space', 'KeyZ']) || this.mouseLeftJustPressed,
    };

    this.justPressed.clear();
    this.mouseLeftJustPressed = false;
    this.mouseRightJustPressed = false;
    this.mouseMiddleJustPressed = false;
    this.touchForceJustPressed = false;
    this.touchBombJustPressed = false;
    this.touchMoveDx = 0;
    this.touchMoveDy = 0;
    if (this.clearWaveOverrideNextPoll) {
      this.waveAimOverride = null;
      this.clearWaveOverrideNextPoll = false;
    }
    return state;
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('touchmove', this.onTouchMove);
    this.canvas.removeEventListener('touchend', this.onTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.onTouchEnd);
  }
}
