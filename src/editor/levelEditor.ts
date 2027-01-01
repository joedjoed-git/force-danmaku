import {
  BalanceConfig,
  computeBossBulletCount,
  computePressureBulletSpeedScale,
  computePressureCadenceScale,
} from '../game/balanceData';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../game/constants';
import { MonsterDef } from '../game/monsterData';
import { evaluatePathAtFrame, MonsterPatternBank } from '../game/patternData';
import { ensureSafeBossSpacing } from '../game/patterns';
import {
  cloneStages,
  createDefaultStages,
  createEnemyFromDef,
  makeEventId,
  saveStages,
  StageDef,
  StageSpawnEvent,
} from '../game/stage';
import { Enemy, EnemyBullet } from '../game/types';

const CANVAS_W = GAME_WIDTH;
const CANVAS_H = GAME_HEIGHT;

export class LevelEditor {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private monsters: MonsterDef[];
  private patternBank: MonsterPatternBank;
  private stages: StageDef[];
  private balance: BalanceConfig;

  private onApply: (stages: StageDef[]) => void;
  private onPlayStage: (stageNumber: number, stages: StageDef[]) => void;
  private onOpenBalance: () => void;
  private onClose: () => void;

  private activeStageIdx = 0;
  private selectedEventId: string | null = null;
  private brushMonsterId = 'drone';

  // Full-play simulation state
  private playing = true;
  private playTime = 0;
  private speed = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private accum = 0;

  // Live preview simulation entities
  private simEnemies: Enemy[] = [];
  private simBullets: EnemyBullet[] = [];
  private simEventCursor = 0;
  private simWarningTimer = 0;
  private simNextId = 1;

  private draggingEventId: string | null = null;

  constructor(
    root: HTMLElement,
    initialMonsters: MonsterDef[],
    initialPatterns: MonsterPatternBank,
    initialStages: StageDef[],
    initialBalance: BalanceConfig,
    onApply: (stages: StageDef[]) => void,
    onPlayStage: (stageNumber: number, stages: StageDef[]) => void,
    onOpenBalance: () => void,
    onClose: () => void,
  ) {
    this.root = root;
    this.monsters = initialMonsters;
    this.patternBank = initialPatterns;
    this.stages = cloneStages(initialStages);
    this.balance = initialBalance;
    this.onApply = onApply;
    this.onPlayStage = onPlayStage;
    this.onOpenBalance = onOpenBalance;
    this.onClose = onClose;

    this.buildShell();
    this.canvas = this.root.querySelector('#le-canvas') as HTMLCanvasElement;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get level editor canvas 2D context');
    this.ctx = ctx;

    this.bindEvents();
  }

  public setBalance(balance: BalanceConfig): void {
    this.balance = balance;
    this.resetSimulationTo(this.playTime);
  }

  public open(
    monsters: MonsterDef[],
    patterns: MonsterPatternBank,
    stages: StageDef[],
    balance: BalanceConfig,
  ): void {
    this.monsters = monsters;
    this.patternBank = patterns;
    this.stages = cloneStages(stages);
    this.balance = balance;
    if (!this.monsters.some((m) => m.id === this.brushMonsterId)) {
      this.brushMonsterId = this.monsters[0]?.id ?? 'drone';
    }
    this.activeStageIdx = Math.min(this.activeStageIdx, Math.max(0, this.stages.length - 1));
    this.sortActiveEvents();
    this.selectedEventId = this.getStage().events[0]?.id ?? null;

    this.root.classList.remove('hidden');
    this.renderAllUI();
    this.resetSimulationTo(0);
    this.playing = true;
    this.lastTs = performance.now();
    this.startLoop();
  }

  public close(): void {
    this.stopLoop();
    this.root.classList.add('hidden');
    this.onClose();
  }

  private getStage(): StageDef {
    return this.stages[this.activeStageIdx] ?? this.stages[0];
  }

  private getMonster(id: string): MonsterDef {
    return this.monsters.find((m) => m.id === id) ?? this.monsters[0];
  }

  private getSelectedEvent(): StageSpawnEvent | null {
    if (!this.selectedEventId) return null;
    return this.getStage().events.find((e) => e.id === this.selectedEventId) ?? null;
  }

  private sortActiveEvents(): void {
    this.getStage().events.sort((a, b) => a.time - b.time);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="pe-topbar">
        <div class="pe-top-group">
          <button id="le-btn-back" class="pe-btn pe-btn-primary" type="button">◀ 타이틀로</button>
          <span class="pe-title">LEVEL DESIGN TOOL (FULL PLAY)</span>
        </div>
        <div class="pe-top-group">
          <label class="pe-label">스테이지</label>
          <select id="le-stage-select" class="pe-select"></select>
          <button id="le-btn-add-stage" class="pe-btn pe-btn-sm pe-btn-accent" type="button">+ 스테이지</button>
          <button id="le-btn-del-stage" class="pe-btn pe-btn-sm" type="button">삭제</button>
        </div>
        <div class="pe-top-group">
          <button id="le-btn-balance" class="pe-btn" type="button">⚙ 밸런스</button>
          <button id="le-btn-reset" class="pe-btn" type="button">기본값</button>
          <button id="le-btn-export" class="pe-btn" type="button">JSON 내보내기</button>
          <button id="le-btn-import" class="pe-btn" type="button">JSON 불러오기</button>
          <input id="le-file-import" type="file" accept=".json" style="display:none" />
          <button id="le-btn-save" class="pe-btn pe-btn-accent" type="button">저장</button>
          <button id="le-btn-play" class="pe-btn pe-btn-primary" type="button">▶ 이 스테이지 플레이</button>
        </div>
      </div>

      <div class="pe-body">
        <aside class="pe-left">
          <div class="pe-section">
            <div class="pe-section-head"><span>스테이지 설정</span></div>
            <div class="pe-row">
              <label class="pe-label">이름</label>
              <input id="le-st-name" class="pe-text" type="text" />
            </div>
            <div class="pe-row">
              <label class="pe-label">총 길이(초)</label>
              <input id="le-st-dur" class="pe-num" type="number" min="10" max="300" step="2" />
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head">
              <span>등장 타임라인</span>
              <div style="display:flex;gap:4px">
                <button id="le-btn-add-spawn" class="pe-btn pe-btn-sm pe-btn-accent" type="button">+ 일반</button>
                <button id="le-btn-add-boss" class="pe-btn pe-btn-sm" style="border-color:#f43f5e;color:#fda4af" type="button">+ 보스</button>
                <button id="le-btn-add-warn" class="pe-btn pe-btn-sm" type="button">+ 경고</button>
              </div>
            </div>
            <div id="le-event-list" class="pe-track-list"></div>
          </div>
        </aside>

        <main class="pe-center">
          <div class="pe-canvas-wrap">
            <canvas id="le-canvas" width="${CANVAS_W}" height="${CANVAS_H}"></canvas>
            <div class="pe-canvas-hint">
              캔버스 클릭: 현재 시점(t)과 해당 Y 위치에 선택 브러시 몬스터 배치 &nbsp;|&nbsp; 우측 마커 드래그: 등장 Y 위치 조정
            </div>
          </div>
          <div class="pe-timeline">
            <button id="le-tl-play" class="pe-btn pe-btn-sm" type="button">⏸ 일시정지</button>
            <button id="le-tl-zero" class="pe-btn pe-btn-sm" type="button">⏮ 0.0s</button>
            <button id="le-tl-rush" class="pe-btn pe-btn-sm" style="border-color:#fb7185;color:#fda4af" type="button">⚡ 러시</button>
            <button id="le-tl-prev" class="pe-btn pe-btn-sm" type="button">◀ -0.5s</button>
            <button id="le-tl-next" class="pe-btn pe-btn-sm" type="button">+0.5s ▶</button>
            <select id="le-tl-speed" class="pe-select pe-select-sm">
              <option value="0.5">0.5x</option>
              <option value="1" selected>1.0x</option>
              <option value="2">2.0x</option>
            </select>
            <input id="le-tl-slider" class="pe-slider" type="range" min="0" max="40" step="0.1" value="0" />
            <span id="le-tl-readout" class="pe-readout">0.0s / 36.0s</span>
          </div>
        </main>

        <aside class="pe-right">
          <div class="pe-section">
            <div class="pe-section-head"><span>클릭 배치 브러시</span></div>
            <label class="pe-field">
              <span>배치할 몬스터 유형</span>
              <select id="le-brush-monster" class="pe-select"></select>
            </label>
          </div>
          <div id="le-inspector" class="pe-inspector"></div>
        </aside>
      </div>
    `;
  }

  private bindEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;

    q<HTMLButtonElement>('#le-btn-back').addEventListener('click', () => {
      this.saveAndApply();
      this.close();
    });

    q<HTMLButtonElement>('#le-btn-save').addEventListener('click', () => {
      this.saveAndApply();
      const btn = q<HTMLButtonElement>('#le-btn-save');
      btn.textContent = '✓ 저장됨!';
      setTimeout(() => {
        btn.textContent = '저장';
      }, 900);
    });

    q<HTMLButtonElement>('#le-btn-play').addEventListener('click', () => {
      this.saveAndApply();
      const stNum = this.getStage().stageNumber;
      this.stopLoop();
      this.root.classList.add('hidden');
      this.onPlayStage(stNum, cloneStages(this.stages));
    });

    q<HTMLButtonElement>('#le-btn-balance').addEventListener('click', () => {
      this.onOpenBalance();
    });

    q<HTMLButtonElement>('#le-tl-rush')?.addEventListener('click', () => {
      const target = Math.min(this.getStage().durationSec, this.balance.rushStartSec);
      this.resetSimulationTo(target);
    });

    q<HTMLButtonElement>('#le-btn-reset').addEventListener('click', () => {
      if (confirm('모든 스테이지 구성을 기본값으로 초기화할까요?')) {
        this.stages = createDefaultStages();
        this.activeStageIdx = 0;
        this.selectedEventId = this.getStage().events[0]?.id ?? null;
        this.renderAllUI();
        this.resetSimulationTo(0);
      }
    });

    q<HTMLButtonElement>('#le-btn-export').addEventListener('click', () => {
      const json = JSON.stringify(this.stages, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'force-danmaku-stages.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    const fileIn = q<HTMLInputElement>('#le-file-import');
    q<HTMLButtonElement>('#le-btn-import').addEventListener('click', () => fileIn.click());
    fileIn.addEventListener('change', () => {
      const file = fileIn.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as StageDef[];
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].events) {
            this.stages = parsed;
            this.activeStageIdx = 0;
            this.selectedEventId = this.getStage().events[0]?.id ?? null;
            this.renderAllUI();
            this.resetSimulationTo(0);
            this.saveAndApply();
          } else {
            alert('올바른 스테이지 JSON 형식이 아닙니다.');
          }
        } catch {
          alert('JSON 파일을 읽는 데 실패했습니다.');
        }
      };
      reader.readAsText(file);
      fileIn.value = '';
    });

    q<HTMLSelectElement>('#le-stage-select').addEventListener('change', (e) => {
      this.activeStageIdx = Number((e.target as HTMLSelectElement).value) || 0;
      this.sortActiveEvents();
      this.selectedEventId = this.getStage().events[0]?.id ?? null;
      this.renderAllUI();
      this.resetSimulationTo(0);
    });

    q<HTMLButtonElement>('#le-btn-add-stage').addEventListener('click', () => {
      const nextNum =
        this.stages.reduce((max, s) => Math.max(max, s.stageNumber), 0) + 1;
      const bossId = this.monsters.find((m) => m.role === 'boss')?.id ?? this.monsters[0].id;
      const newStage: StageDef = {
        stageNumber: nextNum,
        name: `STAGE ${nextNum} — 커스텀 스테이지`,
        durationSec: 36,
        events: [
          {
            id: makeEventId(),
            time: 1.0,
            type: 'spawn',
            monsterId: this.brushMonsterId,
            spawnX: GAME_WIDTH + 40,
            spawnY: GAME_HEIGHT / 2,
            count: 3,
            spacingX: 52,
            spacingY: 45,
            patternSlots: [1],
          },
          {
            id: makeEventId(),
            time: 26.0,
            type: 'warning',
            monsterId: bossId,
            spawnX: GAME_WIDTH + 100,
            spawnY: GAME_HEIGHT / 2,
            count: 1,
            spacingX: 0,
            spacingY: 0,
            patternSlots: [],
          },
          {
            id: makeEventId(),
            time: 28.5,
            type: 'spawn',
            monsterId: bossId,
            spawnX: GAME_WIDTH + 100,
            spawnY: GAME_HEIGHT / 2,
            count: 1,
            spacingX: 0,
            spacingY: 0,
            patternSlots: [1, 2, 3, 4],
          },
        ],
      };
      this.stages.push(newStage);
      this.activeStageIdx = this.stages.length - 1;
      this.selectedEventId = newStage.events[0].id;
      this.renderAllUI();
      this.resetSimulationTo(0);
    });

    q<HTMLButtonElement>('#le-btn-del-stage').addEventListener('click', () => {
      if (this.stages.length <= 1) {
        alert('최소 1개 이상의 스테이지가 필요합니다.');
        return;
      }
      const cur = this.getStage();
      if (!confirm(`"${cur.name}" 스테이지를 삭제할까요?`)) return;
      this.stages.splice(this.activeStageIdx, 1);
      this.activeStageIdx = Math.max(0, this.activeStageIdx - 1);
      this.selectedEventId = this.getStage().events[0]?.id ?? null;
      this.renderAllUI();
      this.resetSimulationTo(0);
    });

    q<HTMLInputElement>('#le-st-name').addEventListener('input', (e) => {
      this.getStage().name = (e.target as HTMLInputElement).value;
      this.renderStageDropdown();
    });

    q<HTMLInputElement>('#le-st-dur').addEventListener('change', (e) => {
      this.getStage().durationSec = Math.max(10, Math.min(300, Number((e.target as HTMLInputElement).value) || 36));
      this.syncTimelineRange();
    });

    q<HTMLSelectElement>('#le-brush-monster').addEventListener('change', (e) => {
      this.brushMonsterId = (e.target as HTMLSelectElement).value;
    });

    q<HTMLButtonElement>('#le-btn-add-spawn').addEventListener('click', () => {
      this.addSpawnEventAt(Number(this.playTime.toFixed(1)), GAME_HEIGHT / 2);
    });

    q<HTMLButtonElement>('#le-btn-add-boss').addEventListener('click', () => {
      const bossDef = this.monsters.find((m) => m.role === 'boss') ?? this.monsters[0];
      const ev: StageSpawnEvent = {
        id: makeEventId(),
        time: Number(this.playTime.toFixed(1)),
        type: 'spawn',
        monsterId: bossDef.id,
        spawnX: GAME_WIDTH + 100,
        spawnY: GAME_HEIGHT / 2,
        count: 1,
        spacingX: 0,
        spacingY: 0,
        patternSlots: [1, 2],
      };
      this.getStage().events.push(ev);
      this.sortActiveEvents();
      this.selectedEventId = ev.id;
      this.renderEventList();
      this.renderInspector();
      this.resetSimulationTo(this.playTime);
    });

    q<HTMLButtonElement>('#le-btn-add-warn').addEventListener('click', () => {
      const ev: StageSpawnEvent = {
        id: makeEventId(),
        time: Number(this.playTime.toFixed(1)),
        type: 'warning',
        monsterId: 'boss',
        spawnX: GAME_WIDTH + 100,
        spawnY: GAME_HEIGHT / 2,
        count: 1,
        spacingX: 0,
        spacingY: 0,
        patternSlots: [],
      };
      this.getStage().events.push(ev);
      this.sortActiveEvents();
      this.selectedEventId = ev.id;
      this.renderEventList();
      this.renderInspector();
    });

    // Timeline controls
    const playBtn = q<HTMLButtonElement>('#le-tl-play');
    playBtn.addEventListener('click', () => {
      this.playing = !this.playing;
      playBtn.textContent = this.playing ? '⏸ 일시정지' : '▶ 재생';
    });
    q<HTMLButtonElement>('#le-tl-zero').addEventListener('click', () => {
      this.resetSimulationTo(0);
    });
    q<HTMLButtonElement>('#le-tl-prev').addEventListener('click', () => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      this.resetSimulationTo(Math.max(0, this.playTime - 0.5));
    });
    q<HTMLButtonElement>('#le-tl-next').addEventListener('click', () => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      this.resetSimulationTo(Math.min(this.getStage().durationSec, this.playTime + 0.5));
    });
    q<HTMLSelectElement>('#le-tl-speed').addEventListener('change', (e) => {
      this.speed = Number((e.target as HTMLSelectElement).value) || 1;
    });
    q<HTMLInputElement>('#le-tl-slider').addEventListener('input', (e) => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      this.resetSimulationTo(Number((e.target as HTMLInputElement).value) || 0);
    });

    // Canvas click-to-place & drag Y marker
    this.canvas.addEventListener('mousedown', (e) => this.onCanvasMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onCanvasMouseMove(e));
    window.addEventListener('mouseup', () => {
      if (this.draggingEventId) {
        this.draggingEventId = null;
        this.resetSimulationTo(this.playTime);
      }
    });
  }

  private toCanvasCoords(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  }

  private onCanvasMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    const pos = this.toCanvasCoords(e);

    // Check if clicking the selected event's right-edge spawn marker to drag Y
    const sel = this.getSelectedEvent();
    if (sel && sel.type === 'spawn') {
      const markerX = Math.min(CANVAS_W - 24, sel.spawnX);
      if (Math.hypot(pos.x - markerX, pos.y - sel.spawnY) <= 24) {
        this.draggingEventId = sel.id;
        return;
      }
    }

    // Otherwise place a new spawn event at current playTime & clicked Y
    const clampedY = Math.round(Math.max(55, Math.min(CANVAS_H - 55, pos.y)));
    this.addSpawnEventAt(Number(this.playTime.toFixed(1)), clampedY);
  }

  private onCanvasMouseMove(e: MouseEvent): void {
    if (!this.draggingEventId) return;
    const sel = this.getSelectedEvent();
    if (!sel || sel.id !== this.draggingEventId) return;
    const pos = this.toCanvasCoords(e);
    sel.spawnY = Math.round(Math.max(55, Math.min(CANVAS_H - 55, pos.y)));
    this.renderInspector();
    this.renderEventList();
  }

  private addSpawnEventAt(time: number, spawnY: number): void {
    const def = this.getMonster(this.brushMonsterId);
    const ev: StageSpawnEvent = {
      id: makeEventId(),
      time,
      type: 'spawn',
      monsterId: def.id,
      spawnX: def.role === 'boss' ? GAME_WIDTH + 100 : GAME_WIDTH + 40,
      spawnY,
      count: def.role === 'normal' ? 3 : 1,
      spacingX: 52,
      spacingY: def.role === 'normal' ? 40 : 0,
      patternSlots: def.role === 'boss' ? [1, 2] : [1],
    };
    this.getStage().events.push(ev);
    this.sortActiveEvents();
    this.selectedEventId = ev.id;
    this.renderEventList();
    this.renderInspector();
    this.resetSimulationTo(this.playTime);
  }

  private saveAndApply(): void {
    this.sortActiveEvents();
    saveStages(this.stages);
    this.onApply(cloneStages(this.stages));
  }

  private renderAllUI(): void {
    this.renderStageDropdown();
    const st = this.getStage();
    (this.root.querySelector('#le-st-name') as HTMLInputElement).value = st.name;
    (this.root.querySelector('#le-st-dur') as HTMLInputElement).value = String(st.durationSec);

    const brushSel = this.root.querySelector('#le-brush-monster') as HTMLSelectElement;
    brushSel.innerHTML = this.monsters
      .map((m) => `<option value="${m.id}" ${m.id === this.brushMonsterId ? 'selected' : ''}>${m.name}</option>`)
      .join('');

    this.renderEventList();
    this.renderInspector();
    this.syncTimelineRange();
  }

  private renderStageDropdown(): void {
    const sel = this.root.querySelector('#le-stage-select') as HTMLSelectElement;
    sel.innerHTML = this.stages
      .map((st, idx) => `<option value="${idx}" ${idx === this.activeStageIdx ? 'selected' : ''}>${st.name}</option>`)
      .join('');
  }

  private renderEventList(): void {
    const container = this.root.querySelector('#le-event-list');
    if (!container) return;
    const events = this.getStage().events;

    if (events.length === 0) {
      container.innerHTML = `<div class="pe-empty">등장 이벤트가 없습니다.<br/>캔버스를 클릭하거나 [+ 적]을 누르세요.</div>`;
      return;
    }

    container.innerHTML = events
      .map((ev) => {
        const sel = ev.id === this.selectedEventId ? 'selected' : '';
        if (ev.type === 'warning') {
          return `
            <div class="pe-track-item ${sel}" data-ev-id="${ev.id}">
              <span class="pe-swatch" style="background:#f43f5e"></span>
              <div class="pe-track-meta">
                <div class="pe-track-name">${ev.time.toFixed(1)}s · WARNING</div>
                <div class="pe-track-sub">보스 출현 경고 배너</div>
              </div>
              <button class="pe-icon-btn pe-danger" data-ev-del="${ev.id}" type="button">×</button>
            </div>
          `;
        }
        const mob = this.getMonster(ev.monsterId);
        const roleTag = mob.role === 'boss' ? '[보스]' : mob.role === 'elite' ? '[정예]' : '[일반]';
        const patTxt =
          ev.patternSlots.length > 0 ? ev.patternSlots.map((n) => `P${n}`).join(',') : '전체';
        return `
          <div class="pe-track-item ${sel}" data-ev-id="${ev.id}">
            <span class="pe-swatch" style="background:${mob.color}"></span>
            <div class="pe-track-meta">
              <div class="pe-track-name">${ev.time.toFixed(1)}s · ${roleTag} ${mob.name} ×${ev.count}</div>
              <div class="pe-track-sub">Y:${ev.spawnY} · 패턴: ${patTxt}</div>
            </div>
            <button class="pe-icon-btn" data-ev-dup="${ev.id}" title="복제" type="button">⧉</button>
            <button class="pe-icon-btn pe-danger" data-ev-del="${ev.id}" title="삭제" type="button">×</button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLElement>('[data-ev-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        const id = el.dataset.evId ?? null;
        this.selectedEventId = id;
        const found = this.getSelectedEvent();
        if (found) {
          this.resetSimulationTo(found.time);
        }
        this.renderEventList();
        this.renderInspector();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ev-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = events.find((x) => x.id === btn.dataset.evDup);
        if (!src) return;
        const copy: StageSpawnEvent = { ...src, id: makeEventId(), time: Number((src.time + 1.5).toFixed(1)) };
        events.push(copy);
        this.sortActiveEvents();
        this.selectedEventId = copy.id;
        this.renderEventList();
        this.renderInspector();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ev-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = this.getStage();
        st.events = st.events.filter((x) => x.id !== btn.dataset.evDel);
        if (this.selectedEventId === btn.dataset.evDel) {
          this.selectedEventId = st.events[0]?.id ?? null;
        }
        this.renderEventList();
        this.renderInspector();
        this.resetSimulationTo(this.playTime);
      });
    });
  }

  private renderInspector(): void {
    const container = this.root.querySelector('#le-inspector');
    if (!container) return;
    const ev = this.getSelectedEvent();
    if (!ev) {
      container.innerHTML = `<div class="pe-empty">좌측 타임라인에서 이벤트를 선택하거나<br/>캔버스를 클릭해 몬스터를 배치하세요.</div>`;
      return;
    }

    container.innerHTML = `
      <div class="pe-section">
        <div class="pe-section-head"><span>선택 이벤트 설정</span></div>
        <div class="pe-grid2">
          <label class="pe-field">
            <span>등장 시점(초)</span>
            <input id="le-ev-time" class="pe-num" type="number" min="0" max="300" step="0.1" value="${ev.time}" />
          </label>
          <label class="pe-field">
            <span>이벤트 유형</span>
            <select id="le-ev-type" class="pe-select">
              <option value="spawn" ${ev.type === 'spawn' ? 'selected' : ''}>몬스터 스폰</option>
              <option value="warning" ${ev.type === 'warning' ? 'selected' : ''}>보스 경고</option>
            </select>
          </label>
        </div>
        ${
          ev.type === 'spawn'
            ? `
          <label class="pe-field">
            <span>몬스터 종류 (일반 / 정예 / 보스)</span>
            <select id="le-ev-mob" class="pe-select">
              ${this.monsters
                .map((m) => {
                  const tag = m.role === 'boss' ? '[보스]' : m.role === 'elite' ? '[정예]' : '[일반]';
                  return `<option value="${m.id}" ${m.id === ev.monsterId ? 'selected' : ''}>${tag} ${m.name}</option>`;
                })
                .join('')}
            </select>
          </label>
          <div class="pe-field">
            <span>사용 공격 패턴 (복수 선택 시 순환 반복)</span>
            <div style="display:flex;gap:8px;padding:4px 0">
              ${[1, 2, 3, 4]
                .map(
                  (slot) =>
                    `<label class="pe-check"><input type="checkbox" data-ev-pslot="${slot}" ${ev.patternSlots.includes(slot) ? 'checked' : ''} /> P${slot}</label>`,
                )
                .join('')}
            </div>
          </div>
          <div class="pe-grid2">
            <label class="pe-field"><span>등장 X</span><input id="le-ev-x" class="pe-num" type="number" min="400" max="1500" step="10" value="${ev.spawnX}" /></label>
            <label class="pe-field"><span>등장 Y</span><input id="le-ev-y" class="pe-num" type="number" min="50" max="670" step="10" value="${ev.spawnY}" /></label>
            <label class="pe-field"><span>등장 수</span><input id="le-ev-count" class="pe-num" type="number" min="1" max="12" value="${ev.count}" /></label>
            <label class="pe-field"><span>편대 X간격</span><input id="le-ev-sx" class="pe-num" type="number" min="-150" max="200" step="4" value="${ev.spacingX}" /></label>
            <label class="pe-field"><span>편대 Y간격</span><input id="le-ev-sy" class="pe-num" type="number" min="-150" max="150" step="4" value="${ev.spacingY}" /></label>
          </div>
        `
            : ''
        }
      </div>
    `;

    const bind = (sel: string, fn: (val: string) => void) => {
      const el = container.querySelector(sel) as HTMLInputElement | HTMLSelectElement | null;
      el?.addEventListener('change', () => {
        fn(el.value);
        this.sortActiveEvents();
        this.renderEventList();
        this.resetSimulationTo(this.playTime);
      });
    };

    bind('#le-ev-time', (v) => (ev.time = Math.max(0, Number(v) || 0)));
    bind('#le-ev-type', (v) => {
      ev.type = v as 'spawn' | 'warning';
      this.renderInspector();
    });
    bind('#le-ev-mob', (v) => (ev.monsterId = v));
    bind('#le-ev-x', (v) => (ev.spawnX = Math.round(Number(v) || GAME_WIDTH + 40)));
    bind('#le-ev-y', (v) => (ev.spawnY = Math.max(50, Math.min(670, Math.round(Number(v) || 360)))));
    bind('#le-ev-count', (v) => (ev.count = Math.max(1, Math.min(12, Math.round(Number(v) || 1)))));
    bind('#le-ev-sx', (v) => (ev.spacingX = Math.round(Number(v) || 0)));
    bind('#le-ev-sy', (v) => (ev.spacingY = Math.round(Number(v) || 0)));

    container.querySelectorAll<HTMLInputElement>('[data-ev-pslot]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const checked: number[] = [];
        container.querySelectorAll<HTMLInputElement>('[data-ev-pslot]').forEach((box) => {
          if (box.checked) checked.push(Number(box.dataset.evPslot));
        });
        ev.patternSlots = checked;
        this.renderEventList();
        this.resetSimulationTo(this.playTime);
      });
    });
  }

  private syncTimelineRange(): void {
    const slider = this.root.querySelector('#le-tl-slider') as HTMLInputElement | null;
    if (slider) slider.max = String(this.getStage().durationSec);
    this.syncTimelineReadout();
  }

  private syncTimelineReadout(): void {
    const slider = this.root.querySelector('#le-tl-slider') as HTMLInputElement | null;
    const readout = this.root.querySelector('#le-tl-readout');
    if (slider) slider.value = this.playTime.toFixed(1);
    if (readout) {
      readout.textContent = `${this.playTime.toFixed(1)}s / ${this.getStage().durationSec.toFixed(1)}s`;
    }
  }

  private resetSimulationTo(targetSec: number): void {
    this.playTime = 0;
    this.simEnemies = [];
    this.simBullets = [];
    this.simEventCursor = 0;
    this.simWarningTimer = 0;
    this.simNextId = 1;

    // Fast-forward simulation cleanly at 60Hz up to targetSec
    const dt = 1 / 60;
    const steps = Math.round(Math.max(0, targetSec) * 60);
    for (let i = 0; i < steps; i++) {
      this.stepSimulation(dt);
    }
    this.syncTimelineReadout();
  }

  private stepSimulation(dt: number): void {
    const st = this.getStage();
    this.playTime += dt;
    if (this.simWarningTimer > 0) this.simWarningTimer = Math.max(0, this.simWarningTimer - dt);

    while (this.simEventCursor < st.events.length && this.playTime >= st.events[this.simEventCursor].time) {
      const ev = st.events[this.simEventCursor++];
      if (ev.type === 'warning') {
        this.simWarningTimer = 2.2;
        continue;
      }
      const def = this.getMonster(ev.monsterId);
      for (let i = 0; i < Math.max(1, ev.count); i++) {
        const sx = ev.spawnX + i * ev.spacingX;
        const sy = Math.max(50, Math.min(GAME_HEIGHT - 50, ev.spawnY + i * ev.spacingY));
        this.simEnemies.push(
          createEnemyFromDef(this.simNextId++, def, sx, sy, st.stageNumber, ev.patternSlots, this.balance),
        );
      }
    }

    const mockPx = 180;
    const mockPy = GAME_HEIGHT / 2;

    const nextEnemies: Enemy[] = [];
    for (const e of this.simEnemies) {
      e.age += dt;
      let canFire = false;
      if (e.moveStyle === 'sine') {
        e.x -= e.speed * dt;
        e.y = e.baseY + Math.sin(e.age * 4.2) * 55;
        canFire = e.x < GAME_WIDTH - 40 && e.x > 120;
      } else if (e.moveStyle === 'straight') {
        e.x -= e.speed * dt;
        canFire = e.x < GAME_WIDTH - 40 && e.x > 100;
      } else if (e.moveStyle === 'hover_sine') {
        if (e.x > e.targetX) e.x -= e.speed * dt;
        else {
          e.x -= 28 * dt;
          e.y = e.baseY + Math.sin(e.age * 2.2) * 42;
        }
        canFire = e.x < GAME_WIDTH - 20;
      } else if (e.moveStyle === 'cruiser_weave') {
        if (e.x > e.targetX) e.x -= e.speed * dt;
        else {
          e.y = e.baseY + Math.sin(e.age * 1.4) * 90;
          if (e.age > 9.5) e.x -= 90 * dt;
        }
        canFire = e.x < GAME_WIDTH - 30;
      } else {
        const homeX = GAME_WIDTH - 280;
        if (e.age < 1.35) {
          e.x += (homeX - e.x) * Math.min(1, dt * 2.8);
        } else {
          const t = e.age - 1.35;
          const desiredY = GAME_HEIGHT / 2 + Math.sin(t * 1.15) * 205;
          const desiredX = homeX + Math.cos(t * 0.72) * 135;
          e.x += (desiredX - e.x) * Math.min(1, dt * 3.5);
          e.y += (desiredY - e.y) * Math.min(1, dt * 3.5);
        }
        canFire = e.x <= GAME_WIDTH - 90;
      }

      if (e.role !== 'boss' && (e.x < -120 || e.y < -120 || e.y > GAME_HEIGHT + 120)) {
        continue;
      }

      if (canFire) {
        const bankPatterns = this.patternBank[e.kind] ?? [];
        const allowed =
          e.allowedPatternSlots.length > 0
            ? e.allowedPatternSlots
                .map((slot) => bankPatterns.find((p) => p.slot === slot && p.tracks.length > 0))
                .filter((p): p is NonNullable<typeof p> => Boolean(p))
            : [];
        const activeList = allowed.length > 0 ? allowed : bankPatterns.filter((p) => p.enabled && p.tracks.length > 0);
        if (activeList.length > 0) {
          const pat = activeList[e.activePatternIdx % activeList.length];
          for (const tr of pat.tracks) {
            if (tr.keyframes.length === 0) continue;
            for (let r = 0; r < tr.repeatCount; r++) {
              if (e.patternFrame === tr.spawnFrame + r * Math.max(1, tr.repeatInterval)) {
                let count = Math.max(1, Math.round(tr.count));
                let effSpread = tr.spreadDeg;
                const bulletRadius = Math.max(3, Math.round(tr.radius * this.balance.enemyBulletSizeScale));
                if (e.role === 'boss') {
                  const boosted = computeBossBulletCount(count, st.stageNumber, this.balance);
                  const safe = ensureSafeBossSpacing(boosted, effSpread, bulletRadius);
                  count = safe.count;
                  effSpread = safe.spreadDeg;
                }
                const spreadRad = (effSpread * Math.PI) / 180;
                const stepRad = (tr.angleStepDeg * Math.PI) / 180;
                let baseRot = r * stepRad;
                if (tr.aimAtPlayer) baseRot += Math.atan2(mockPy - e.y, mockPx - e.x) - Math.PI;
                const isRing = effSpread >= 359;
                for (let i = 0; i < count; i++) {
                  const off = count > 1 ? (isRing ? (i * Math.PI * 2) / count : (i / (count - 1) - 0.5) * spreadRad) : 0;
                  const rot = baseRot + off;
                  const start = evaluatePathAtFrame(tr.keyframes, 0, rot);
                  if (!start) continue;
                  this.simBullets.push({
                    x: e.x + start.dx,
                    y: e.y + start.dy,
                    vx: start.vx * 60 * this.balance.enemyBulletSpeedScale,
                    vy: start.vy * 60 * this.balance.enemyBulletSpeedScale,
                    radius: bulletRadius,
                    color: tr.color,
                    shape: tr.shape,
                    grazed: false,
                    age: 0,
                    pathMotion: {
                      originX: e.x,
                      originY: e.y,
                      rotationRad: rot,
                      localFrame: 0,
                      keyframes: tr.keyframes,
                    },
                  });
                }
              }
            }
          }
          e.patternFrame += 1;
          const simBossActive = this.simEnemies.some((en) => en.role === 'boss');
          const cadenceScale = computePressureCadenceScale(
            this.balance,
            st.stageNumber,
            this.playTime,
            simBossActive,
          );
          const effectiveLoop = Math.max(18, Math.round(Math.max(15, pat.loopFrames) / cadenceScale));
          if (e.patternFrame >= effectiveLoop) {
            e.patternFrame = 0;
            e.activePatternIdx = (e.activePatternIdx + 1) % activeList.length;
          }
        }
      }
      nextEnemies.push(e);
    }
    this.simEnemies = nextEnemies;

    const simBossActive = this.simEnemies.some((en) => en.role === 'boss');
    const pressureSpd = computePressureBulletSpeedScale(
      this.balance,
      st.stageNumber,
      this.playTime,
      simBossActive,
    );
    const velMult = pressureSpd / Math.max(0.1, this.balance.enemyBulletSpeedScale);
    const nextBullets: EnemyBullet[] = [];
    for (const b of this.simBullets) {
      if (b.pathMotion) {
        b.pathMotion.localFrame += pressureSpd;
        const pos = evaluatePathAtFrame(b.pathMotion.keyframes, b.pathMotion.localFrame, b.pathMotion.rotationRad);
        if (pos) {
          b.x = b.pathMotion.originX + pos.dx;
          b.y = b.pathMotion.originY + pos.dy;
        }
      } else {
        b.x += b.vx * dt * velMult;
        b.y += b.vy * dt * velMult;
      }
      const margin = Math.round(b.radius * 2) + 24;
      if (b.x < -margin || b.x > GAME_WIDTH + margin || b.y < -margin || b.y > GAME_HEIGHT + margin) continue;
      nextBullets.push(b);
    }
    this.simBullets = nextBullets;
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastTs) / 1000);
      this.lastTs = now;
      if (this.playing) {
        this.accum += dt * this.speed;
        const step = 1 / 60;
        while (this.accum >= step) {
          this.accum -= step;
          this.stepSimulation(step);
          if (this.playTime >= this.getStage().durationSec) {
            this.resetSimulationTo(0);
            break;
          }
        }
        this.syncTimelineReadout();
      }
      this.drawPreview();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private drawPreview(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < CANVAS_W; x += 64) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
    }
    for (let y = 0; y < CANVAS_H; y += 64) {
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
    }
    ctx.stroke();

    // Live Escalation & Final Rush Zone HUD in Level Editor Preview!
    const st = this.getStage();
    const simBossActive = this.simEnemies.some((en) => en.role === 'boss');
    const isRush = this.playTime >= this.balance.rushStartSec && !simBossActive;
    const spdScale = computePressureBulletSpeedScale(this.balance, st.stageNumber, this.playTime, simBossActive);
    const cadScale = computePressureCadenceScale(this.balance, st.stageNumber, this.playTime, simBossActive);

    if (isRush) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.09)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    ctx.save();
    ctx.fillStyle = isRush ? 'rgba(136, 19, 55, 0.85)' : 'rgba(15, 23, 42, 0.82)';
    ctx.strokeStyle = isRush ? '#fb7185' : '#334155';
    ctx.lineWidth = 1.5;
    ctx.fillRect(14, 12, isRush ? 430 : 300, 28);
    ctx.strokeRect(14, 12, isRush ? 430 : 300, 28);
    ctx.font = '700 12px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = isRush ? '#fda4af' : '#38bdf8';
    ctx.textAlign = 'left';
    const hudText = isRush
      ? `⚠ FINAL RUSH! · 탄속 ×${spdScale.toFixed(2)} · 발사주기 ×${cadScale.toFixed(2)}`
      : `PRESSURE · 탄속 ×${spdScale.toFixed(2)} · 발사주기 ×${cadScale.toFixed(2)}`;
    ctx.fillText(hudText, 24, 30);
    ctx.restore();

    // Mock player position indicator on left
    ctx.save();
    ctx.translate(180, GAME_HEIGHT / 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeStyle = COLORS.playerHull;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Draw simulated enemies
    for (const e of this.simEnemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = e.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.fillText(e.name, 0, -e.radius - 6);
      ctx.restore();
    }

    // Draw simulated bullets
    for (const b of this.simBullets) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw selected event spawn marker on right edge (draggable Y!)
    const sel = this.getSelectedEvent();
    if (sel && sel.type === 'spawn') {
      const mob = this.getMonster(sel.monsterId);
      const mx = Math.min(CANVAS_W - 24, sel.spawnX);
      ctx.save();
      ctx.strokeStyle = mob.color;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(0, sel.spawnY);
      ctx.lineTo(CANVAS_W, sel.spawnY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = mob.color;
      ctx.beginPath();
      ctx.arc(mx, sel.spawnY, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'right';
      ctx.fillText(`◀ ${sel.time.toFixed(1)}s ${mob.name} ×${sel.count} (Y:${sel.spawnY})`, mx - 18, sel.spawnY + 4);
      ctx.restore();
    }

    // Warning banner preview
    if (this.simWarningTimer > 0) {
      ctx.fillStyle = 'rgba(225, 29, 72, 0.25)';
      ctx.fillRect(0, CANVAS_H / 2 - 42, CANVAS_W, 84);
      ctx.font = '800 36px ui-monospace, monospace';
      ctx.fillStyle = '#ffe4e6';
      ctx.textAlign = 'center';
      ctx.fillText('WARNING // BOSS APPROACHING', CANVAS_W / 2, CANVAS_H / 2 + 12);
    }
  }
}
