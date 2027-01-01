import { GAME_HEIGHT, GAME_WIDTH } from './constants';
import { InputState } from './types';

const STICK_MOVE_DEADZONE = 0.18;
const STICK_AIM_DEADZONE = 0.22;
const STICK_NAV_THRESHOLD = 0.55;

// Repeat timing for holding WASD / D-pad / Left Stick in menus
const NAV_INITIAL_DELAY = 0.32;
const NAV_REPEAT_INTERVAL = 0.13;

type NavDir = 'up' | 'down' | 'left' | 'right';

function applyRadialDeadzone(x: number, y: number, deadzone: number): { x: number; y: number; mag: number } {
  const rawMag = Math.hypot(x, y);
  if (rawMag <= deadzone) {
    return { x: 0, y: 0, mag: 0 };
  }
  const scaledMag = Math.min(1, (rawMag - deadzone) / (1 - deadzone));
  return {
    x: (x / rawMag) * scaledMag,
    y: (y / rawMag) * scaledMag,
    mag: scaledMag,
  };
}

export class InputManager {
  private canvas: HTMLCanvasElement;
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private mouseLeft = false;
  private mouseLeftJustPressed = false;
  private mouseMiddleJustPressed = false;
  private mouseX = GAME_WIDTH * 0.65;
  private mouseY = GAME_HEIGHT * 0.5;
  private mouseMoved = false;

  // Gamepad state (edge detection & smooth right-stick aim persistence)
  private gamepadAimMode = false;
  private gamepadAimAngle = 0;
  private stickAimSpeed = 50; // 10..100 configurable from settings
  private prevGpPause = false;
  private prevGpSelect = false;
  private prevGpBack = false;
  private prevGpFold = false;
  private prevGpResetMeta = false;
  private prevGpForce = false;

  // Menu navigation repeat timers (unified across WASD, Arrows, D-pad, Left Stick)
  private navHeldDir: NavDir | null = null;
  private navHoldTimer = 0;
  private navRepeatTimer = 0;

  // Touch state for mobile play
  private isTouchMode = false;
  private activeMoveTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private touchMoveDx = 0;
  private touchMoveDy = 0;

  private touchForceJustPressed = false;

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

    if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      this.enableTouchMode();
    }
  }

  public setStickAimSpeed(speed: number): void {
    this.stickAimSpeed = Math.max(10, Math.min(100, speed));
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
    if (Math.hypot(pos.x - this.mouseX, pos.y - this.mouseY) > 1.5) {
      this.mouseMoved = true;
      this.gamepadAimMode = false;
    }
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
    this.mouseMiddleJustPressed = false;
    this.activeMoveTouchId = null;
    this.navHeldDir = null;
    this.navHoldTimer = 0;
    this.navRepeatTimer = 0;
  };

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (gp && gp.connected) return gp;
    }
    return null;
  }

  public poll(dt = 1 / 60): InputState {
    const h = (codes: string[]) => codes.some((c) => this.held.has(c));
    const jp = (codes: string[]) => codes.some((c) => this.justPressed.has(c));

    // 1) Keyboard movement (WASD primary + Arrow keys secondary)
    const kbUp = h(['KeyW', 'ArrowUp']);
    const kbDown = h(['KeyS', 'ArrowDown']);
    const kbLeft = h(['KeyA', 'ArrowLeft']);
    const kbRight = h(['KeyD', 'ArrowRight']);

    let kbMoveX = (kbRight ? 1 : 0) - (kbLeft ? 1 : 0);
    let kbMoveY = (kbDown ? 1 : 0) - (kbUp ? 1 : 0);
    if (kbMoveX !== 0 && kbMoveY !== 0) {
      const inv = 1 / Math.SQRT2;
      kbMoveX *= inv;
      kbMoveY *= inv;
    }

    // 2) Gamepad polling (Standard Gamepad layout)
    const gp = this.getActiveGamepad();
    let gpConnected = false;
    let gpMoveX = 0;
    let gpMoveY = 0;
    let gpDpadUp = false;
    let gpDpadDown = false;
    let gpDpadLeft = false;
    let gpDpadRight = false;
    let gpStickUp = false;
    let gpStickDown = false;
    let gpStickLeft = false;
    let gpStickRight = false;

    let gpPauseJustPressed = false;
    let gpSelectJustPressed = false;
    let gpBackJustPressed = false;
    let gpFoldJustPressed = false;
    let gpResetMetaJustPressed = false;
    let gpForceJustPressed = false;

    if (gp) {
      gpConnected = true;

      // Left Thumbstick (axes 0, 1) -> Movement + UI Focus
      const ls = applyRadialDeadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0, STICK_MOVE_DEADZONE);
      gpMoveX = ls.x;
      gpMoveY = ls.y;
      if (ls.mag >= STICK_NAV_THRESHOLD) {
        if (Math.abs(ls.x) >= Math.abs(ls.y)) {
          if (ls.x < 0) gpStickLeft = true;
          else gpStickRight = true;
        } else {
          if (ls.y < 0) gpStickUp = true;
          else gpStickDown = true;
        }
      }

      // Right Thumbstick (axes 2, 3) -> Smoothly interpolated Aim Direction
      const rs = applyRadialDeadzone(gp.axes[2] ?? 0, gp.axes[3] ?? 0, STICK_AIM_DEADZONE);
      if (rs.mag > 0) {
        const targetAngle = Math.atan2(rs.y, rs.x);
        this.gamepadAimMode = true;

        // Shortest signed angular delta (-PI .. +PI)
        let diff = targetAngle - this.gamepadAimAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        // Quadratic tilt curve: gentle micro-aim on slight tilt, smooth sweep on full tilt
        const curvedMag = 0.25 + 0.75 * (rs.mag * rs.mag);
        const speedNorm = Math.max(0.1, Math.min(1, this.stickAimSpeed / 100));
        const maxStep = (2.2 + speedNorm * 11.8) * curvedMag * dt;
        const smoothFactor = 1 - Math.exp(-(4.5 + speedNorm * 9.5) * curvedMag * dt);
        const desiredStep = diff * smoothFactor;
        const clampedStep =
          Math.abs(desiredStep) > maxStep ? Math.sign(desiredStep) * maxStep : desiredStep;

        this.gamepadAimAngle += clampedStep;
        while (this.gamepadAimAngle > Math.PI) this.gamepadAimAngle -= Math.PI * 2;
        while (this.gamepadAimAngle < -Math.PI) this.gamepadAimAngle += Math.PI * 2;
      }

      // D-pad (buttons 12..15) -> UI Focus (also works for movement if desired? Keep D-pad for UI Focus!)
      gpDpadUp = Boolean(gp.buttons[12]?.pressed);
      gpDpadDown = Boolean(gp.buttons[13]?.pressed);
      gpDpadLeft = Boolean(gp.buttons[14]?.pressed);
      gpDpadRight = Boolean(gp.buttons[15]?.pressed);

      // Menu / Start Button (button 9) -> Pause / Menu
      const gpPauseNow = Boolean(gp.buttons[9]?.pressed);
      gpPauseJustPressed = gpPauseNow && !this.prevGpPause;
      this.prevGpPause = gpPauseNow;

      // Facebutton Down (button 0: Xbox A / PS Cross) -> Select / Confirm
      const gpSelectNow = Boolean(gp.buttons[0]?.pressed);
      gpSelectJustPressed = gpSelectNow && !this.prevGpSelect;
      this.prevGpSelect = gpSelectNow;

      // Facebutton Right (button 1: Xbox B / PS Circle) -> Back / Cancel
      const gpBackNow = Boolean(gp.buttons[1]?.pressed);
      gpBackJustPressed = gpBackNow && !this.prevGpBack;
      this.prevGpBack = gpBackNow;

      // Facebutton Top (button 3: Xbox Y / PS Triangle) -> Toggle Left Sidebar Fold Info!
      const gpFoldNow = Boolean(gp.buttons[3]?.pressed);
      gpFoldJustPressed = gpFoldNow && !this.prevGpFold;
      this.prevGpFold = gpFoldNow;

      // Right Thumbstick Press (button 11: R3) -> Reset Account & Shop/Witch Growth!
      const gpResetNow = Boolean(gp.buttons[11]?.pressed);
      gpResetMetaJustPressed = gpResetNow && !this.prevGpResetMeta;
      this.prevGpResetMeta = gpResetNow;

      // Left Bumper / Right Bumper (button 4 or 5) -> Optional Shield Launch/Recall
      const gpForceNow = Boolean(gp.buttons[4]?.pressed || gp.buttons[5]?.pressed);
      gpForceJustPressed = gpForceNow && !this.prevGpForce;
      this.prevGpForce = gpForceNow;
    } else {
      this.prevGpPause = false;
      this.prevGpSelect = false;
      this.prevGpBack = false;
      this.prevGpFold = false;
      this.prevGpResetMeta = false;
      this.prevGpForce = false;
    }

    // Combine Keyboard + Left Thumbstick analog movement
    let moveX = kbMoveX + gpMoveX;
    let moveY = kbMoveY + gpMoveY;
    const moveMag = Math.hypot(moveX, moveY);
    if (moveMag > 1) {
      moveX /= moveMag;
      moveY /= moveMag;
    }

    // 3) Unified UI Focus navigation (WASD / Arrows / D-pad / Left Thumbstick) with clean repeat
    const navUpHeld = kbUp || gpDpadUp || gpStickUp;
    const navDownHeld = kbDown || gpDpadDown || gpStickDown;
    const navLeftHeld = kbLeft || gpDpadLeft || gpStickLeft;
    const navRightHeld = kbRight || gpDpadRight || gpStickRight;

    let activeNavDir: NavDir | null = null;
    if (navUpHeld && !navDownHeld) activeNavDir = 'up';
    else if (navDownHeld && !navUpHeld) activeNavDir = 'down';
    else if (navLeftHeld && !navRightHeld) activeNavDir = 'left';
    else if (navRightHeld && !navLeftHeld) activeNavDir = 'right';

    let uiNavUp = false;
    let uiNavDown = false;
    let uiNavLeft = false;
    let uiNavRight = false;

    if (activeNavDir === null) {
      this.navHeldDir = null;
      this.navHoldTimer = 0;
      this.navRepeatTimer = 0;
    } else if (activeNavDir !== this.navHeldDir) {
      this.navHeldDir = activeNavDir;
      this.navHoldTimer = 0;
      this.navRepeatTimer = 0;
      if (activeNavDir === 'up') uiNavUp = true;
      else if (activeNavDir === 'down') uiNavDown = true;
      else if (activeNavDir === 'left') uiNavLeft = true;
      else if (activeNavDir === 'right') uiNavRight = true;
    } else {
      this.navHoldTimer += dt;
      if (this.navHoldTimer >= NAV_INITIAL_DELAY) {
        this.navRepeatTimer += dt;
        if (this.navRepeatTimer >= NAV_REPEAT_INTERVAL) {
          this.navRepeatTimer -= NAV_REPEAT_INTERVAL;
          if (activeNavDir === 'up') uiNavUp = true;
          else if (activeNavDir === 'down') uiNavDown = true;
          else if (activeNavDir === 'left') uiNavLeft = true;
          else if (activeNavDir === 'right') uiNavRight = true;
        }
      }
    }

    let digitJustPressed: number | null = null;
    if (jp(['Digit1', 'Numpad1'])) digitJustPressed = 1;
    else if (jp(['Digit2', 'Numpad2'])) digitJustPressed = 2;
    else if (jp(['Digit3', 'Numpad3'])) digitJustPressed = 3;

    const uiSelectJustPressed = jp(['Space', 'Enter']) || gpSelectJustPressed;
    const uiBackJustPressed = gpBackJustPressed;

    const state: InputState = {
      up: kbUp || gpMoveY < -0.35,
      down: kbDown || gpMoveY > 0.35,
      left: kbLeft || gpMoveX < -0.35,
      right: kbRight || gpMoveX > 0.35,
      moveX,
      moveY,
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      mouseMoved: this.mouseMoved,
      mouseLeftJustPressed: this.mouseLeftJustPressed,
      gamepadConnected: gpConnected,
      gamepadAimMode: this.gamepadAimMode,
      gamepadAimAngle: this.gamepadAimAngle,
      uiNavUp,
      uiNavDown,
      uiNavLeft,
      uiNavRight,
      uiSelectJustPressed,
      uiBackJustPressed,
      foldToggleJustPressed: jp(['KeyG']) || gpFoldJustPressed,
      isTouchMode: this.isTouchMode,
      touchMoveDx: this.touchMoveDx,
      touchMoveDy: this.touchMoveDy,
      digitJustPressed,
      forceJustPressed:
        jp(['KeyE', 'KeyQ', 'KeyX', 'KeyK']) ||
        this.mouseMiddleJustPressed ||
        this.touchForceJustPressed ||
        gpForceJustPressed,
      bombJustPressed: false, // Manual Bomb removed — Bomb now triggers via 3x3 Arcana Reel Bingo!
      pauseJustPressed: jp(['Escape', 'KeyP']) || gpPauseJustPressed,
      restartJustPressed: false,
      resetMetaJustPressed: jp(['KeyR']) || gpResetMetaJustPressed,
      muteJustPressed: jp(['KeyM']),
      confirmJustPressed: uiSelectJustPressed || this.mouseLeftJustPressed,
    };

    this.justPressed.clear();
    this.mouseMoved = false;
    this.mouseLeftJustPressed = false;
    this.mouseMiddleJustPressed = false;
    this.touchForceJustPressed = false;
    this.touchMoveDx = 0;
    this.touchMoveDy = 0;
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
