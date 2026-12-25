import { COLORS } from '../game/constants';
import {
  ALL_ENEMY_KINDS,
  BulletTrack,
  clonePatternBank,
  createDefaultPatternBank,
  createPresetTrack,
  EnemyPattern,
  evaluatePathAtFrame,
  makeTrackId,
  MonsterPatternBank,
  PathKeyframe,
  savePatternBank,
} from '../game/patternData';
import { BulletShape, EnemyKind } from '../game/types';

const PREVIEW_W = 960;
const PREVIEW_H = 540;
const ENEMY_X = 680;
const ENEMY_Y = 270;

const BULLET_COLORS = [
  COLORS.enemyBulletMagenta,
  COLORS.enemyBulletCyan,
  COLORS.enemyBulletAmber,
  COLORS.enemyBulletLime,
  COLORS.enemyBulletViolet,
];

export class PatternEditor {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bank: MonsterPatternBank;
  private onApply: (bank: MonsterPatternBank) => void;
  private onClose: () => void;

  private activeKind: EnemyKind = 'boss';
  private activeSlot = 1; // 1..4
  private selectedTrackId: string | null = null;

  // Timeline playback state
  private playing = true;
  private currentFrame = 0;
  private speed = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private frameAccum = 0;

  // Interactive canvas drag state
  private testPlayerX = 180;
  private testPlayerY = 270;
  private draggingTarget:
    | { type: 'player' }
    | { type: 'keyframe'; trackId: string; index: number }
    | null = null;

  constructor(
    root: HTMLElement,
    initialBank: MonsterPatternBank,
    onApply: (bank: MonsterPatternBank) => void,
    onClose: () => void,
  ) {
    this.root = root;
    this.bank = clonePatternBank(initialBank);
    this.onApply = onApply;
    this.onClose = onClose;

    this.buildShell();
    this.canvas = this.root.querySelector('#editor-canvas') as HTMLCanvasElement;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get editor canvas 2D context');
    this.ctx = ctx;

    this.bindEvents();
    this.selectFirstTrack();
    this.renderSidebarUI();
  }

  public open(bank: MonsterPatternBank): void {
    this.bank = clonePatternBank(bank);
    this.root.classList.remove('hidden');
    this.selectFirstTrack();
    this.renderSidebarUI();
    this.currentFrame = 0;
    this.playing = true;
    this.lastTs = performance.now();
    this.startLoop();
  }

  public close(): void {
    this.stopLoop();
    this.root.classList.add('hidden');
    this.onClose();
  }

  private getCurrentPattern(): EnemyPattern {
    const list = this.bank[this.activeKind];
    return list.find((p) => p.slot === this.activeSlot) ?? list[0];
  }

  private getSelectedTrack(): BulletTrack | null {
    const pat = this.getCurrentPattern();
    if (!this.selectedTrackId) return null;
    return pat.tracks.find((t) => t.id === this.selectedTrackId) ?? null;
  }

  private selectFirstTrack(): void {
    const pat = this.getCurrentPattern();
    this.selectedTrackId = pat.tracks.length > 0 ? pat.tracks[0].id : null;
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="pe-topbar">
        <div class="pe-top-group">
          <button id="pe-btn-back" class="pe-btn pe-btn-primary" type="button">◀ 게임으로</button>
          <span class="pe-title">PATTERN EDITOR (60fps)</span>
        </div>
        <div class="pe-top-group">
          <label class="pe-label">몬스터</label>
          <select id="pe-monster-select" class="pe-select">
            ${ALL_ENEMY_KINDS.map((m) => `<option value="${m.kind}">${m.label}</option>`).join('')}
          </select>
          <div id="pe-slot-tabs" class="pe-slot-tabs"></div>
        </div>
        <div class="pe-top-group">
          <button id="pe-btn-reset" class="pe-btn" type="button">기본값</button>
          <button id="pe-btn-export" class="pe-btn" type="button">JSON 내보내기</button>
          <button id="pe-btn-import" class="pe-btn" type="button">JSON 불러오기</button>
          <input id="pe-file-import" type="file" accept=".json" style="display:none" />
          <button id="pe-btn-save" class="pe-btn pe-btn-accent" type="button">저장 & 게임 적용</button>
        </div>
      </div>

      <div class="pe-body">
        <aside class="pe-left">
          <div class="pe-section">
            <div class="pe-section-head">
              <span>패턴 설정</span>
              <label class="pe-check"><input id="pe-pat-enabled" type="checkbox" /> 게임 활성화</label>
            </div>
            <div class="pe-row">
              <label class="pe-label">루프 프레임</label>
              <input id="pe-pat-loop" class="pe-num" type="number" min="15" max="600" step="5" />
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head">
              <span>발사체 트랙</span>
              <button id="pe-btn-add-track" class="pe-btn pe-btn-sm pe-btn-accent" type="button">+ 빈 트랙</button>
            </div>
            <div id="pe-track-list" class="pe-track-list"></div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>프리셋 추가</span></div>
            <div class="pe-preset-grid">
              <button class="pe-btn pe-btn-sm" data-preset="straight" type="button">직선</button>
              <button class="pe-btn pe-btn-sm" data-preset="fan" type="button">부채꼴</button>
              <button class="pe-btn pe-btn-sm" data-preset="ring" type="button">원형 링</button>
              <button class="pe-btn pe-btn-sm" data-preset="spiral" type="button">나선</button>
              <button class="pe-btn pe-btn-sm" data-preset="wave" type="button">S자 곡선</button>
              <button class="pe-btn pe-btn-sm" data-preset="boomerang" type="button">부메랑</button>
            </div>
          </div>
        </aside>

        <main class="pe-center">
          <div class="pe-canvas-wrap">
            <canvas id="editor-canvas" width="${PREVIEW_W}" height="${PREVIEW_H}"></canvas>
            <div class="pe-canvas-hint">
              좌클릭: 경로 점 찍기 &nbsp;|&nbsp; 드래그: 점·플레이어 이동 &nbsp;|&nbsp; 우클릭: 점 삭제 &nbsp;|&nbsp; 마지막 점 = 소멸 지점(✕)
            </div>
          </div>
          <div class="pe-timeline">
            <button id="pe-tl-play" class="pe-btn pe-btn-sm" type="button">⏸ 일시정지</button>
            <button id="pe-tl-zero" class="pe-btn pe-btn-sm" type="button">⏮ 0F</button>
            <button id="pe-tl-prev" class="pe-btn pe-btn-sm" type="button">◀ -1F</button>
            <button id="pe-tl-next" class="pe-btn pe-btn-sm" type="button">+1F ▶</button>
            <select id="pe-tl-speed" class="pe-select pe-select-sm">
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1" selected>1.0x</option>
            </select>
            <input id="pe-tl-slider" class="pe-slider" type="range" min="0" max="240" value="0" />
            <span id="pe-tl-readout" class="pe-readout">F 000 / 120 (0.00s)</span>
          </div>
        </main>

        <aside class="pe-right">
          <div id="pe-inspector" class="pe-inspector"></div>
        </aside>
      </div>
    `;
  }

  private bindEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;

    q<HTMLButtonElement>('#pe-btn-back').addEventListener('click', () => {
      this.saveAndApply();
      this.close();
    });

    q<HTMLButtonElement>('#pe-btn-save').addEventListener('click', () => {
      this.saveAndApply();
      const btn = q<HTMLButtonElement>('#pe-btn-save');
      btn.textContent = '✓ 저장 완료!';
      setTimeout(() => {
        btn.textContent = '저장 & 게임 적용';
      }, 1000);
    });

    q<HTMLButtonElement>('#pe-btn-reset').addEventListener('click', () => {
      if (confirm('모든 몬스터의 패턴을 기본값으로 초기화할까요?')) {
        this.bank = createDefaultPatternBank();
        this.selectFirstTrack();
        this.renderSidebarUI();
      }
    });

    q<HTMLButtonElement>('#pe-btn-export').addEventListener('click', () => {
      const json = JSON.stringify(this.bank, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'force-danmaku-patterns.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    const fileInput = q<HTMLInputElement>('#pe-file-import');
    q<HTMLButtonElement>('#pe-btn-import').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as MonsterPatternBank;
          if (parsed && parsed.boss && parsed.drone) {
            this.bank = parsed;
            this.selectFirstTrack();
            this.renderSidebarUI();
            this.saveAndApply();
          } else {
            alert('올바른 패턴 JSON 형식이 아닙니다.');
          }
        } catch {
          alert('JSON 파일을 읽는 데 실패했습니다.');
        }
      };
      reader.readAsText(file);
      fileInput.value = '';
    });

    const monsterSelect = q<HTMLSelectElement>('#pe-monster-select');
    monsterSelect.value = this.activeKind;
    monsterSelect.addEventListener('change', () => {
      this.activeKind = monsterSelect.value as EnemyKind;
      this.activeSlot = 1;
      this.currentFrame = 0;
      this.selectFirstTrack();
      this.renderSidebarUI();
    });

    q<HTMLInputElement>('#pe-pat-enabled').addEventListener('change', (e) => {
      this.getCurrentPattern().enabled = (e.target as HTMLInputElement).checked;
      this.renderSlotTabs();
    });

    q<HTMLInputElement>('#pe-pat-loop').addEventListener('change', (e) => {
      const val = Math.max(15, Math.min(600, Math.round(Number((e.target as HTMLInputElement).value) || 120)));
      this.getCurrentPattern().loopFrames = val;
      this.syncTimelineRange();
    });

    q<HTMLButtonElement>('#pe-btn-add-track').addEventListener('click', () => {
      const pat = this.getCurrentPattern();
      const track: BulletTrack = {
        id: makeTrackId(),
        name: `발사체 ${pat.tracks.length + 1}`,
        spawnFrame: 0,
        repeatCount: 1,
        repeatInterval: 30,
        angleStepDeg: 0,
        count: 1,
        spreadDeg: 0,
        aimAtPlayer: false,
        shape: 'orb',
        color: BULLET_COLORS[pat.tracks.length % BULLET_COLORS.length],
        radius: 6,
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 90, dx: -420, dy: 0 },
        ],
      };
      pat.tracks.push(track);
      pat.enabled = true;
      this.selectedTrackId = track.id;
      this.renderSidebarUI();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.preset as 'straight' | 'fan' | 'ring' | 'spiral' | 'wave' | 'boomerang';
        const pat = this.getCurrentPattern();
        const track = createPresetTrack(preset);
        pat.tracks.push(track);
        pat.enabled = true;
        this.selectedTrackId = track.id;
        this.renderSidebarUI();
      });
    });

    // Timeline controls
    const playBtn = q<HTMLButtonElement>('#pe-tl-play');
    playBtn.addEventListener('click', () => {
      this.playing = !this.playing;
      playBtn.textContent = this.playing ? '⏸ 일시정지' : '▶ 재생';
    });
    q<HTMLButtonElement>('#pe-tl-zero').addEventListener('click', () => {
      this.currentFrame = 0;
      this.syncTimelineReadout();
    });
    q<HTMLButtonElement>('#pe-tl-prev').addEventListener('click', () => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      this.currentFrame = Math.max(0, Math.floor(this.currentFrame) - 1);
      this.syncTimelineReadout();
    });
    q<HTMLButtonElement>('#pe-tl-next').addEventListener('click', () => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      const maxF = this.getTimelineMaxFrame();
      this.currentFrame = Math.min(maxF, Math.floor(this.currentFrame) + 1);
      this.syncTimelineReadout();
    });
    q<HTMLSelectElement>('#pe-tl-speed').addEventListener('change', (e) => {
      this.speed = Number((e.target as HTMLSelectElement).value) || 1;
    });
    q<HTMLInputElement>('#pe-tl-slider').addEventListener('input', (e) => {
      this.playing = false;
      playBtn.textContent = '▶ 재생';
      this.currentFrame = Number((e.target as HTMLInputElement).value) || 0;
      this.syncTimelineReadout();
    });

    // Canvas mouse interactions (plot / drag / delete keyframes & drag test player)
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('mousedown', (e) => this.onCanvasMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onCanvasMouseMove(e));
    window.addEventListener('mouseup', () => {
      this.draggingTarget = null;
    });
  }

  private toPreviewCoords(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * PREVIEW_W,
      y: ((e.clientY - rect.top) / rect.height) * PREVIEW_H,
    };
  }

  private onCanvasMouseDown(e: MouseEvent): void {
    const pos = this.toPreviewCoords(e);

    // 1) Hit-test draggable test player
    if (e.button === 0 && Math.hypot(pos.x - this.testPlayerX, pos.y - this.testPlayerY) <= 20) {
      this.draggingTarget = { type: 'player' };
      return;
    }

    const track = this.getSelectedTrack();
    if (!track) return;

    // 2) Hit-test existing keyframes of selected track
    for (let i = track.keyframes.length - 1; i >= 0; i--) {
      const kf = track.keyframes[i];
      const kx = ENEMY_X + kf.dx;
      const ky = ENEMY_Y + kf.dy;
      if (Math.hypot(pos.x - kx, pos.y - ky) <= 13) {
        if (e.button === 2) {
          // Right-click deletes waypoint (keep at least 1)
          if (track.keyframes.length > 1) {
            track.keyframes.splice(i, 1);
            this.renderInspector();
          }
          return;
        }
        if (e.button === 0) {
          this.draggingTarget = { type: 'keyframe', trackId: track.id, index: i };
          return;
        }
      }
    }

    // 3) Left-click empty canvas: plot new path waypoint (+30F after last keyframe)
    if (e.button === 0) {
      const last = track.keyframes[track.keyframes.length - 1];
      const nextFrame = last ? last.frame + 30 : 0;
      track.keyframes.push({
        frame: nextFrame,
        dx: Math.round(pos.x - ENEMY_X),
        dy: Math.round(pos.y - ENEMY_Y),
      });
      track.keyframes.sort((a, b) => a.frame - b.frame);
      this.syncTimelineRange();
      this.renderTrackList();
      this.renderInspector();
    }
  }

  private onCanvasMouseMove(e: MouseEvent): void {
    if (!this.draggingTarget) return;
    const pos = this.toPreviewCoords(e);
    if (this.draggingTarget.type === 'player') {
      this.testPlayerX = Math.max(20, Math.min(PREVIEW_W - 20, pos.x));
      this.testPlayerY = Math.max(20, Math.min(PREVIEW_H - 20, pos.y));
      return;
    }

    const track = this.getSelectedTrack();
    if (!track || track.id !== this.draggingTarget.trackId) return;
    const kf = track.keyframes[this.draggingTarget.index];
    if (!kf) return;
    kf.dx = Math.round(pos.x - ENEMY_X);
    kf.dy = Math.round(pos.y - ENEMY_Y);
    this.renderInspector();
  }

  private saveAndApply(): void {
    savePatternBank(this.bank);
    this.onApply(clonePatternBank(this.bank));
  }

  private getTimelineMaxFrame(): number {
    const pat = this.getCurrentPattern();
    let maxF = pat.loopFrames;
    for (const tr of pat.tracks) {
      const lastKf = tr.keyframes[tr.keyframes.length - 1]?.frame ?? 0;
      const lastSpawn = tr.spawnFrame + Math.max(0, tr.repeatCount - 1) * tr.repeatInterval;
      maxF = Math.max(maxF, lastSpawn + lastKf + 10);
    }
    return Math.min(900, Math.max(60, maxF));
  }

  private syncTimelineRange(): void {
    const slider = this.root.querySelector('#pe-tl-slider') as HTMLInputElement | null;
    if (slider) {
      slider.max = String(this.getTimelineMaxFrame());
    }
    this.syncTimelineReadout();
  }

  private syncTimelineReadout(): void {
    const slider = this.root.querySelector('#pe-tl-slider') as HTMLInputElement | null;
    const readout = this.root.querySelector('#pe-tl-readout');
    const f = Math.floor(this.currentFrame);
    const loop = this.getCurrentPattern().loopFrames;
    if (slider) slider.value = String(f);
    if (readout) {
      readout.textContent = `F ${String(f).padStart(3, '0')} / ${loop} (${(f / 60).toFixed(2)}s)`;
    }
  }

  private renderSidebarUI(): void {
    const pat = this.getCurrentPattern();
    const monsterSelect = this.root.querySelector('#pe-monster-select') as HTMLSelectElement;
    if (monsterSelect) monsterSelect.value = this.activeKind;

    const enabledCb = this.root.querySelector('#pe-pat-enabled') as HTMLInputElement;
    if (enabledCb) enabledCb.checked = pat.enabled;

    const loopInput = this.root.querySelector('#pe-pat-loop') as HTMLInputElement;
    if (loopInput) loopInput.value = String(pat.loopFrames);

    this.renderSlotTabs();
    this.renderTrackList();
    this.renderInspector();
    this.syncTimelineRange();
  }

  private renderSlotTabs(): void {
    const container = this.root.querySelector('#pe-slot-tabs');
    if (!container) return;
    const patterns = this.bank[this.activeKind];
    container.innerHTML = patterns
      .map((p) => {
        const active = p.slot === this.activeSlot ? 'active' : '';
        const dot = p.enabled && p.tracks.length > 0 ? '<span class="pe-dot"></span>' : '';
        return `<button class="pe-slot-btn ${active}" data-slot="${p.slot}" type="button">패턴 ${p.slot}${dot}</button>`;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeSlot = Number(btn.dataset.slot);
        this.currentFrame = 0;
        this.selectFirstTrack();
        this.renderSidebarUI();
      });
    });
  }

  private renderTrackList(): void {
    const container = this.root.querySelector('#pe-track-list');
    if (!container) return;
    const pat = this.getCurrentPattern();

    if (pat.tracks.length === 0) {
      container.innerHTML = `<div class="pe-empty">트랙이 없습니다.<br/>[+ 빈 트랙] 또는 프리셋을 추가하세요.</div>`;
      return;
    }

    container.innerHTML = pat.tracks
      .map((tr) => {
        const sel = tr.id === this.selectedTrackId ? 'selected' : '';
        const despawnF = tr.keyframes[tr.keyframes.length - 1]?.frame ?? 0;
        return `
          <div class="pe-track-item ${sel}" data-track-id="${tr.id}">
            <span class="pe-swatch" style="background:${tr.color}"></span>
            <div class="pe-track-meta">
              <div class="pe-track-name">${tr.name}</div>
              <div class="pe-track-sub">${tr.count}발 × ${tr.repeatCount}회 · F${tr.spawnFrame}~소멸+${despawnF}F</div>
            </div>
            <button class="pe-icon-btn" data-dup="${tr.id}" title="복제" type="button">⧉</button>
            <button class="pe-icon-btn pe-danger" data-del="${tr.id}" title="삭제" type="button">×</button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLElement>('[data-track-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        this.selectedTrackId = el.dataset.trackId ?? null;
        this.renderTrackList();
        this.renderInspector();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = pat.tracks.find((t) => t.id === btn.dataset.dup);
        if (!src) return;
        const copy = JSON.parse(JSON.stringify(src)) as BulletTrack;
        copy.id = makeTrackId();
        copy.name = `${src.name} 복사`;
        pat.tracks.push(copy);
        this.selectedTrackId = copy.id;
        this.renderSidebarUI();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pat.tracks = pat.tracks.filter((t) => t.id !== btn.dataset.del);
        if (this.selectedTrackId === btn.dataset.del) {
          this.selectFirstTrack();
        }
        this.renderSidebarUI();
      });
    });
  }

  private renderInspector(): void {
    const container = this.root.querySelector('#pe-inspector');
    if (!container) return;
    const tr = this.getSelectedTrack();
    if (!tr) {
      container.innerHTML = `<div class="pe-empty">좌측에서 발사체 트랙을 선택하거나 추가하면<br/>프레임별 경로와 소멸 지점을 편집할 수 있습니다.</div>`;
      return;
    }

    const kfRows = tr.keyframes
      .map((kf, idx) => {
        const isLast = idx === tr.keyframes.length - 1;
        const badge = idx === 0 ? '시작' : isLast ? '소멸 ✕' : `경유 ${idx}`;
        return `
          <tr class="${isLast ? 'pe-kf-despawn' : ''}">
            <td class="pe-kf-badge">${badge}</td>
            <td><input class="pe-kf-in" data-kf-idx="${idx}" data-kf-field="frame" type="number" min="0" max="600" value="${kf.frame}" /></td>
            <td><input class="pe-kf-in" data-kf-idx="${idx}" data-kf-field="dx" type="number" min="-900" max="900" value="${kf.dx}" /></td>
            <td><input class="pe-kf-in" data-kf-idx="${idx}" data-kf-field="dy" type="number" min="-500" max="500" value="${kf.dy}" /></td>
            <td>${tr.keyframes.length > 1 ? `<button class="pe-icon-btn pe-danger" data-kf-del="${idx}" type="button">×</button>` : ''}</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="pe-section">
        <div class="pe-section-head"><span>트랙 속성</span></div>
        <div class="pe-row">
          <label class="pe-label">이름</label>
          <input id="pe-in-name" class="pe-text" type="text" value="${tr.name}" />
        </div>
        <div class="pe-row">
          <label class="pe-label">모양</label>
          <select id="pe-in-shape" class="pe-select">
            <option value="orb" ${tr.shape === 'orb' ? 'selected' : ''}>원형 탄 (Orb)</option>
            <option value="needle" ${tr.shape === 'needle' ? 'selected' : ''}>침 탄 (Needle)</option>
            <option value="diamond" ${tr.shape === 'diamond' ? 'selected' : ''}>다이아몬드</option>
          </select>
        </div>
        <div class="pe-row">
          <label class="pe-label">색상</label>
          <div class="pe-colors">
            ${BULLET_COLORS.map(
              (c) =>
                `<button class="pe-color-btn ${tr.color === c ? 'active' : ''}" data-color="${c}" style="background:${c}" type="button"></button>`,
            ).join('')}
          </div>
        </div>
        <div class="pe-grid2">
          <label class="pe-field"><span>크기(px)</span><input id="pe-in-radius" class="pe-num" type="number" min="3" max="18" step="0.5" value="${tr.radius}" /></label>
          <label class="pe-field"><span>시작 프레임</span><input id="pe-in-spawn" class="pe-num" type="number" min="0" max="600" value="${tr.spawnFrame}" /></label>
          <label class="pe-field"><span>동시 발사 수</span><input id="pe-in-count" class="pe-num" type="number" min="1" max="36" value="${tr.count}" /></label>
          <label class="pe-field"><span>퍼짐 각도(°)</span><input id="pe-in-spread" class="pe-num" type="number" min="0" max="360" value="${tr.spreadDeg}" /></label>
          <label class="pe-field"><span>반복 횟수</span><input id="pe-in-repeat" class="pe-num" type="number" min="1" max="40" value="${tr.repeatCount}" /></label>
          <label class="pe-field"><span>반복 간격(F)</span><input id="pe-in-interval" class="pe-num" type="number" min="1" max="240" value="${tr.repeatInterval}" /></label>
          <label class="pe-field"><span>반복 회전(°)</span><input id="pe-in-stepdeg" class="pe-num" type="number" min="-180" max="180" value="${tr.angleStepDeg}" /></label>
          <label class="pe-check pe-field-check"><input id="pe-in-aim" type="checkbox" ${tr.aimAtPlayer ? 'checked' : ''} /> 플레이어 조준</label>
        </div>
      </div>

      <div class="pe-section pe-kf-section">
        <div class="pe-section-head">
          <span>프레임 경로 & 소멸 지점</span>
          <button id="pe-btn-add-kf" class="pe-btn pe-btn-sm pe-btn-accent" type="button">+ 지점</button>
        </div>
        <table class="pe-kf-table">
          <thead><tr><th>구분</th><th>Frame</th><th>X</th><th>Y</th><th></th></tr></thead>
          <tbody>${kfRows}</tbody>
        </table>
      </div>
    `;

    const bindNum = (sel: string, apply: (v: number) => void) => {
      const el = container.querySelector(sel) as HTMLInputElement | null;
      if (!el) return;
      el.addEventListener('change', () => {
        apply(Number(el.value));
        this.syncTimelineRange();
        this.renderTrackList();
      });
    };

    const nameEl = container.querySelector('#pe-in-name') as HTMLInputElement | null;
    nameEl?.addEventListener('input', () => {
      tr.name = nameEl.value;
      this.renderTrackList();
    });

    const shapeEl = container.querySelector('#pe-in-shape') as HTMLSelectElement | null;
    shapeEl?.addEventListener('change', () => {
      tr.shape = shapeEl.value as BulletShape;
    });

    container.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tr.color = btn.dataset.color ?? tr.color;
        this.renderTrackList();
        this.renderInspector();
      });
    });

    bindNum('#pe-in-radius', (v) => (tr.radius = Math.max(3, Math.min(18, v || 6))));
    bindNum('#pe-in-spawn', (v) => (tr.spawnFrame = Math.max(0, Math.round(v || 0))));
    bindNum('#pe-in-count', (v) => (tr.count = Math.max(1, Math.min(36, Math.round(v || 1)))));
    bindNum('#pe-in-spread', (v) => (tr.spreadDeg = Math.max(0, Math.min(360, v || 0))));
    bindNum('#pe-in-repeat', (v) => (tr.repeatCount = Math.max(1, Math.min(40, Math.round(v || 1)))));
    bindNum('#pe-in-interval', (v) => (tr.repeatInterval = Math.max(1, Math.round(v || 10))));
    bindNum('#pe-in-stepdeg', (v) => (tr.angleStepDeg = Math.max(-180, Math.min(180, v || 0))));

    const aimEl = container.querySelector('#pe-in-aim') as HTMLInputElement | null;
    aimEl?.addEventListener('change', () => {
      tr.aimAtPlayer = aimEl.checked;
    });

    container.querySelector('#pe-btn-add-kf')?.addEventListener('click', () => {
      const last = tr.keyframes[tr.keyframes.length - 1];
      const newKf: PathKeyframe = last
        ? { frame: last.frame + 30, dx: last.dx - 120, dy: last.dy }
        : { frame: 0, dx: 0, dy: 0 };
      tr.keyframes.push(newKf);
      this.syncTimelineRange();
      this.renderTrackList();
      this.renderInspector();
    });

    container.querySelectorAll<HTMLInputElement>('[data-kf-idx]').forEach((el) => {
      el.addEventListener('change', () => {
        const idx = Number(el.dataset.kfIdx);
        const field = el.dataset.kfField as keyof PathKeyframe;
        const kf = tr.keyframes[idx];
        if (!kf) return;
        const val = Math.round(Number(el.value) || 0);
        kf[field] = field === 'frame' ? Math.max(0, val) : val;
        if (field === 'frame') {
          tr.keyframes.sort((a, b) => a.frame - b.frame);
          this.renderInspector();
        }
        this.syncTimelineRange();
        this.renderTrackList();
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-kf-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.kfDel);
        if (tr.keyframes.length > 1) {
          tr.keyframes.splice(idx, 1);
          this.syncTimelineRange();
          this.renderTrackList();
          this.renderInspector();
        }
      });
    });
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastTs) / 1000);
      this.lastTs = now;

      if (this.playing) {
        this.frameAccum += dt * 60 * this.speed;
        const step = Math.floor(this.frameAccum);
        if (step > 0) {
          this.frameAccum -= step;
          const maxF = this.getTimelineMaxFrame();
          this.currentFrame = (this.currentFrame + step) % (maxF + 1);
          this.syncTimelineReadout();
        }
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
    ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

    // Coordinate grid centered on enemy origin
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ENEMY_X % 50; x < PREVIEW_W; x += 50) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, PREVIEW_H);
    }
    for (let y = ENEMY_Y % 50; y < PREVIEW_H; y += 50) {
      ctx.moveTo(0, y);
      ctx.lineTo(PREVIEW_W, y);
    }
    ctx.stroke();

    // Main axes through enemy origin
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, ENEMY_Y);
    ctx.lineTo(PREVIEW_W, ENEMY_Y);
    ctx.moveTo(ENEMY_X, 0);
    ctx.lineTo(ENEMY_X, PREVIEW_H);
    ctx.stroke();

    // Distance rings from enemy
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    for (const r of [100, 200, 300, 400]) {
      ctx.beginPath();
      ctx.arc(ENEMY_X, ENEMY_Y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw test player marker
    ctx.save();
    ctx.translate(this.testPlayerX, this.testPlayerY);
    ctx.fillStyle = COLORS.playerHull;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText('TEST PLAYER', 0, -16);
    ctx.restore();

    // Draw selected monster silhouette at origin
    this.drawMonsterOrigin(ctx);

    // Draw editable path curve & waypoints for the selected track
    const selTrack = this.getSelectedTrack();
    if (selTrack && selTrack.keyframes.length > 0) {
      ctx.save();
      ctx.strokeStyle = selTrack.color;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      selTrack.keyframes.forEach((kf, i) => {
        const px = ENEMY_X + kf.dx;
        const py = ENEMY_Y + kf.dy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      selTrack.keyframes.forEach((kf, i) => {
        const px = ENEMY_X + kf.dx;
        const py = ENEMY_Y + kf.dy;
        const isLast = i === selTrack.keyframes.length - 1;
        ctx.fillStyle = isLast ? '#f43f5e' : '#0f172a';
        ctx.strokeStyle = isLast ? '#fda4af' : selTrack.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, isLast ? 8 : 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 11px ui-monospace, monospace';
        ctx.fillStyle = isLast ? '#fda4af' : '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.fillText(isLast ? `✕ 소멸 F${kf.frame}` : `F${kf.frame}`, px, py - 12);
      });
      ctx.restore();
    }

    // Simulate and draw live bullets for ALL tracks in the current pattern at `currentFrame`
    const pat = this.getCurrentPattern();
    const fNow = Math.floor(this.currentFrame);

    for (const track of pat.tracks) {
      if (track.keyframes.length === 0) continue;
      const count = Math.max(1, Math.round(track.count));
      const spreadRad = (track.spreadDeg * Math.PI) / 180;
      const stepRad = (track.angleStepDeg * Math.PI) / 180;
      const isFullRing = track.spreadDeg >= 359;

      for (let r = 0; r < track.repeatCount; r++) {
        const startF = track.spawnFrame + r * Math.max(1, track.repeatInterval);
        const localF = fNow - startF;
        if (localF < 0) continue;

        let baseRot = r * stepRad;
        if (track.aimAtPlayer) {
          baseRot += Math.atan2(this.testPlayerY - ENEMY_Y, this.testPlayerX - ENEMY_X) - Math.PI;
        }

        for (let i = 0; i < count; i++) {
          let offsetRad = 0;
          if (count > 1) {
            offsetRad = isFullRing ? (i * Math.PI * 2) / count : (i / (count - 1) - 0.5) * spreadRad;
          }
          const evalPos = evaluatePathAtFrame(track.keyframes, localF, baseRot + offsetRad);
          if (!evalPos) continue;
          this.drawPreviewBullet(
            ctx,
            ENEMY_X + evalPos.dx,
            ENEMY_Y + evalPos.dy,
            evalPos.vx,
            evalPos.vy,
            track.radius,
            track.color,
            track.shape,
          );
        }
      }
    }
  }

  private drawMonsterOrigin(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(ENEMY_X, ENEMY_Y);
    if (this.activeKind === 'drone') {
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(12, -12);
      ctx.lineTo(6, 0);
      ctx.lineTo(12, 12);
      ctx.closePath();
      ctx.fill();
    } else if (this.activeKind === 'turret') {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(20, 0);
      ctx.lineTo(0, 20);
      ctx.lineTo(-20, 0);
      ctx.closePath();
      ctx.fill();
    } else if (this.activeKind === 'gunship') {
      ctx.fillStyle = '#06b6d4';
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(-4, -22);
      ctx.lineTo(22, -12);
      ctx.lineTo(14, 0);
      ctx.lineTo(22, 12);
      ctx.lineTo(-4, 22);
      ctx.closePath();
      ctx.fill();
    } else if (this.activeKind === 'cruiser') {
      ctx.fillStyle = '#8b5cf6';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? 34 : 22;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(-14, -40);
      ctx.lineTo(36, -28);
      ctx.lineTo(24, 0);
      ctx.lineTo(36, 28);
      ctx.lineTo(-14, 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(-6, 0, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(`${this.activeKind.toUpperCase()} (0,0)`, 0, 52);
    ctx.restore();
  }

  private drawPreviewBullet(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: string,
    shape: BulletShape,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    if (shape === 'needle') {
      ctx.rotate(Math.atan2(vy, vx));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(radius * 1.9, 0);
      ctx.lineTo(-radius * 1.2, -radius * 0.85);
      ctx.lineTo(-radius * 1.2, radius * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(radius, 0);
      ctx.lineTo(-radius * 0.6, -radius * 0.4);
      ctx.lineTo(-radius * 0.6, radius * 0.4);
      ctx.closePath();
      ctx.fill();
    } else if (shape === 'diamond') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -radius * 1.35);
      ctx.lineTo(radius * 1.1, 0);
      ctx.lineTo(0, radius * 1.35);
      ctx.lineTo(-radius * 1.1, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
