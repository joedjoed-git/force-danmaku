import { BalanceConfig, computeBossBulletCount, computeRoleHpMultiplier } from '../game/balanceData';
import { COLORS } from '../game/constants';
import {
  cloneMonsters,
  createDefaultMonsters,
  makeCustomMonsterId,
  MONSTER_MOVE_STYLES,
  MONSTER_SHAPES,
  MonsterDef,
  MonsterMoveStyle,
  MonsterRole,
  MonsterShape,
  saveMonsters,
} from '../game/monsterData';
import {
  BulletTrack,
  clonePatternBank,
  createDefaultPatternBank,
  createPresetTrack,
  EnemyPattern,
  ensureMonsterPatterns,
  evaluatePathAtFrame,
  makeTrackId,
  MonsterPatternBank,
  PathKeyframe,
  savePatternBank,
} from '../game/patternData';
import { ensureSafeBossSpacing } from '../game/patterns';
import { BulletShape } from '../game/types';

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

const MONSTER_COLORS = ['#ec4899', '#f59e0b', '#06b6d4', '#8b5cf6', '#e11d48', '#10b981', '#3b82f6'];

export class PatternEditor {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private monsters: MonsterDef[];
  private bank: MonsterPatternBank;
  private balance: BalanceConfig;
  private onApply: (monsters: MonsterDef[], bank: MonsterPatternBank) => void;
  private onOpenBalance: () => void;
  private onClose: () => void;

  private activeMonsterId = 'boss';
  private activeSlot = 1; // 1..4
  private previewStage = 1; // Stage 1..10 preview for Boss bullet volume & HP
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
    initialMonsters: MonsterDef[],
    initialBank: MonsterPatternBank,
    initialBalance: BalanceConfig,
    onApply: (monsters: MonsterDef[], bank: MonsterPatternBank) => void,
    onOpenBalance: () => void,
    onClose: () => void,
  ) {
    this.root = root;
    this.monsters = cloneMonsters(initialMonsters);
    this.bank = clonePatternBank(initialBank);
    this.balance = initialBalance;
    this.onApply = onApply;
    this.onOpenBalance = onOpenBalance;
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

  public setBalance(balance: BalanceConfig): void {
    this.balance = balance;
    this.renderMonsterSpecPanel();
  }

  public open(monsters: MonsterDef[], bank: MonsterPatternBank, balance: BalanceConfig): void {
    this.monsters = cloneMonsters(monsters);
    this.bank = clonePatternBank(bank);
    this.balance = balance;
    if (!this.monsters.some((m) => m.id === this.activeMonsterId)) {
      this.activeMonsterId = this.monsters[0]?.id ?? 'boss';
    }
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

  private getCurrentMonster(): MonsterDef {
    return this.monsters.find((m) => m.id === this.activeMonsterId) ?? this.monsters[0];
  }

  private getCurrentPattern(): EnemyPattern {
    const list = ensureMonsterPatterns(this.bank, this.activeMonsterId);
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
          <button id="pe-btn-back" class="pe-btn pe-btn-primary" type="button">◀ 타이틀로</button>
          <span class="pe-title">MONSTER &amp; PATTERN EDITOR</span>
        </div>
        <div class="pe-top-group">
          <label class="pe-label">몬스터</label>
          <select id="pe-monster-select" class="pe-select"></select>
          <button id="pe-btn-new-monster" class="pe-btn pe-btn-sm pe-btn-accent" type="button">+ 몬스터 추가</button>
          <button id="pe-btn-del-monster" class="pe-btn pe-btn-sm" type="button" title="현재 몬스터 삭제">삭제</button>
          <div id="pe-slot-tabs" class="pe-slot-tabs"></div>
        </div>
        <div class="pe-top-group">
          <label class="pe-label">프리뷰</label>
          <select id="pe-stage-preview" class="pe-select pe-select-sm">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}">Stage ${n}</option>`).join('')}
          </select>
          <button id="pe-btn-balance" class="pe-btn" type="button">⚙ 밸런스</button>
          <button id="pe-btn-reset" class="pe-btn" type="button">기본값</button>
          <button id="pe-btn-export" class="pe-btn" type="button">JSON 내보내기</button>
          <button id="pe-btn-import" class="pe-btn" type="button">JSON 불러오기</button>
          <input id="pe-file-import" type="file" accept=".json" style="display:none" />
          <button id="pe-btn-save" class="pe-btn pe-btn-accent" type="button">저장 &amp; 게임 적용</button>
        </div>
      </div>

      <div class="pe-body">
        <aside class="pe-left">
          <div class="pe-section">
            <div class="pe-section-head"><span>몬스터 유형 스펙</span></div>
            <div class="pe-row">
              <label class="pe-label">이름</label>
              <input id="pe-mob-name" class="pe-text" type="text" />
            </div>
            <div class="pe-grid2">
              <label class="pe-field">
                <span>역할</span>
                <select id="pe-mob-role" class="pe-select">
                  <option value="normal">일반 (Normal)</option>
                  <option value="elite">정예 (Elite)</option>
                  <option value="boss">보스 (Boss)</option>
                </select>
              </label>
              <label class="pe-field">
                <span>외형</span>
                <select id="pe-mob-shape" class="pe-select">
                  ${MONSTER_SHAPES.map((s) => `<option value="${s.value}">${s.label}</option>`).join('')}
                </select>
              </label>
              <label class="pe-field">
                <span>기본 HP</span>
                <input id="pe-mob-hp" class="pe-num" type="number" min="1" max="50000" step="10" />
              </label>
              <label class="pe-field">
                <span>크기(px)</span>
                <input id="pe-mob-radius" class="pe-num" type="number" min="10" max="140" />
              </label>
              <label class="pe-field">
                <span>이동 속도</span>
                <input id="pe-mob-speed" class="pe-num" type="number" min="20" max="600" step="10" />
              </label>
              <label class="pe-field">
                <span>보스 페이즈</span>
                <input id="pe-mob-phases" class="pe-num" type="number" min="1" max="5" />
              </label>
            </div>
            <label class="pe-field">
              <span>이동 AI</span>
              <select id="pe-mob-move" class="pe-select">
                ${MONSTER_MOVE_STYLES.map((m) => `<option value="${m.value}">${m.label}</option>`).join('')}
              </select>
            </label>
            <div class="pe-row">
              <label class="pe-label">색상</label>
              <div id="pe-mob-colors" class="pe-colors"></div>
            </div>
            <div id="pe-mob-hp-preview" class="pe-track-sub"></div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head">
              <span>패턴 설정</span>
              <label class="pe-check"><input id="pe-pat-enabled" type="checkbox" /> 활성화</label>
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

    q<HTMLButtonElement>('#pe-btn-balance').addEventListener('click', () => {
      this.onOpenBalance();
    });

    q<HTMLSelectElement>('#pe-stage-preview').addEventListener('change', (e) => {
      this.previewStage = Number((e.target as HTMLSelectElement).value) || 1;
      this.renderMonsterSpecPanel();
    });

    q<HTMLButtonElement>('#pe-btn-reset').addEventListener('click', () => {
      if (confirm('모든 몬스터와 패턴을 기본값으로 초기화할까요?')) {
        this.monsters = createDefaultMonsters();
        this.bank = createDefaultPatternBank();
        this.activeMonsterId = this.monsters[0].id;
        this.activeSlot = 1;
        this.selectFirstTrack();
        this.renderSidebarUI();
      }
    });

    q<HTMLButtonElement>('#pe-btn-export').addEventListener('click', () => {
      const payload = { monsters: this.monsters, patterns: this.bank };
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'force-danmaku-monsters-patterns.json';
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
          const parsed = JSON.parse(String(reader.result)) as {
            monsters?: MonsterDef[];
            patterns?: MonsterPatternBank;
          } & MonsterPatternBank;
          if (parsed.monsters && parsed.patterns) {
            this.monsters = parsed.monsters;
            this.bank = parsed.patterns;
          } else if (parsed.boss && parsed.drone) {
            this.bank = parsed;
          } else {
            alert('올바른 JSON 형식이 아닙니다.');
            return;
          }
          this.activeMonsterId = this.monsters[0]?.id ?? 'boss';
          this.selectFirstTrack();
          this.renderSidebarUI();
          this.saveAndApply();
        } catch {
          alert('JSON 파일을 읽는 데 실패했습니다.');
        }
      };
      reader.readAsText(file);
      fileInput.value = '';
    });

    const monsterSelect = q<HTMLSelectElement>('#pe-monster-select');
    monsterSelect.addEventListener('change', () => {
      this.activeMonsterId = monsterSelect.value;
      this.activeSlot = 1;
      this.currentFrame = 0;
      this.selectFirstTrack();
      this.renderSidebarUI();
    });

    q<HTMLButtonElement>('#pe-btn-new-monster').addEventListener('click', () => {
      const id = makeCustomMonsterId();
      const idx = this.monsters.length + 1;
      const newMob: MonsterDef = {
        id,
        name: `신규 몬스터 ${idx}`,
        role: 'normal',
        shape: 'triangle',
        color: MONSTER_COLORS[idx % MONSTER_COLORS.length],
        radius: 22,
        hp: 90,
        score: 900,
        moveStyle: 'sine',
        speed: 180,
        bossPhases: 1,
      };
      this.monsters.push(newMob);
      ensureMonsterPatterns(this.bank, id);
      this.activeMonsterId = id;
      this.activeSlot = 1;
      this.selectFirstTrack();
      this.renderSidebarUI();
    });

    q<HTMLButtonElement>('#pe-btn-del-monster').addEventListener('click', () => {
      if (this.monsters.length <= 1) {
        alert('최소 1개 이상의 몬스터 유형이 필요합니다.');
        return;
      }
      const cur = this.getCurrentMonster();
      if (!confirm(`"${cur.name}" 몬스터 유형을 삭제할까요?`)) return;
      this.monsters = this.monsters.filter((m) => m.id !== cur.id);
      delete this.bank[cur.id];
      this.activeMonsterId = this.monsters[0].id;
      this.activeSlot = 1;
      this.selectFirstTrack();
      this.renderSidebarUI();
    });

    // Monster spec bindings
    q<HTMLInputElement>('#pe-mob-name').addEventListener('input', (e) => {
      this.getCurrentMonster().name = (e.target as HTMLInputElement).value;
      this.renderMonsterDropdown();
    });
    q<HTMLSelectElement>('#pe-mob-role').addEventListener('change', (e) => {
      this.getCurrentMonster().role = (e.target as HTMLSelectElement).value as MonsterRole;
    });
    q<HTMLSelectElement>('#pe-mob-shape').addEventListener('change', (e) => {
      this.getCurrentMonster().shape = (e.target as HTMLSelectElement).value as MonsterShape;
    });
    q<HTMLSelectElement>('#pe-mob-move').addEventListener('change', (e) => {
      this.getCurrentMonster().moveStyle = (e.target as HTMLSelectElement).value as MonsterMoveStyle;
    });
    q<HTMLInputElement>('#pe-mob-hp').addEventListener('change', (e) => {
      this.getCurrentMonster().hp = Math.max(1, Math.round(Number((e.target as HTMLInputElement).value) || 50));
    });
    q<HTMLInputElement>('#pe-mob-radius').addEventListener('change', (e) => {
      this.getCurrentMonster().radius = Math.max(10, Math.min(140, Math.round(Number((e.target as HTMLInputElement).value) || 20)));
    });
    q<HTMLInputElement>('#pe-mob-speed').addEventListener('change', (e) => {
      this.getCurrentMonster().speed = Math.max(20, Math.min(600, Math.round(Number((e.target as HTMLInputElement).value) || 140)));
    });
    q<HTMLInputElement>('#pe-mob-phases').addEventListener('change', (e) => {
      this.getCurrentMonster().bossPhases = Math.max(1, Math.min(5, Math.round(Number((e.target as HTMLInputElement).value) || 1)));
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
        radius: 11,
        keyframes: [
          { frame: 0, dx: 0, dy: 0 },
          { frame: 180, dx: -420, dy: 0 },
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

    if (e.button === 0 && Math.hypot(pos.x - this.testPlayerX, pos.y - this.testPlayerY) <= 20) {
      this.draggingTarget = { type: 'player' };
      return;
    }

    const track = this.getSelectedTrack();
    if (!track) return;

    for (let i = track.keyframes.length - 1; i >= 0; i--) {
      const kf = track.keyframes[i];
      const kx = ENEMY_X + kf.dx;
      const ky = ENEMY_Y + kf.dy;
      if (Math.hypot(pos.x - kx, pos.y - ky) <= 13) {
        if (e.button === 2) {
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
    saveMonsters(this.monsters);
    savePatternBank(this.bank);
    this.onApply(cloneMonsters(this.monsters), clonePatternBank(this.bank));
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

  private renderMonsterDropdown(): void {
    const select = this.root.querySelector('#pe-monster-select') as HTMLSelectElement | null;
    if (!select) return;
    select.innerHTML = this.monsters
      .map((m) => `<option value="${m.id}" ${m.id === this.activeMonsterId ? 'selected' : ''}>${m.name}</option>`)
      .join('');
  }

  private renderMonsterSpecPanel(): void {
    const mob = this.getCurrentMonster();
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;
    q<HTMLInputElement>('#pe-mob-name').value = mob.name;
    q<HTMLSelectElement>('#pe-mob-role').value = mob.role;
    q<HTMLSelectElement>('#pe-mob-shape').value = mob.shape;
    q<HTMLSelectElement>('#pe-mob-move').value = mob.moveStyle;
    q<HTMLInputElement>('#pe-mob-hp').value = String(mob.hp);
    q<HTMLInputElement>('#pe-mob-radius').value = String(mob.radius);
    q<HTMLInputElement>('#pe-mob-speed').value = String(mob.speed);
    q<HTMLInputElement>('#pe-mob-phases').value = String(mob.bossPhases);

    const colorsWrap = q<HTMLElement>('#pe-mob-colors');
    colorsWrap.innerHTML = MONSTER_COLORS.map(
      (c) =>
        `<button class="pe-color-btn ${mob.color === c ? 'active' : ''}" data-mcolor="${c}" style="background:${c}" type="button"></button>`,
    ).join('');
    colorsWrap.querySelectorAll<HTMLButtonElement>('[data-mcolor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mob.color = btn.dataset.mcolor ?? mob.color;
        this.renderMonsterSpecPanel();
      });
    });

    const hpPreview = this.root.querySelector('#pe-mob-hp-preview');
    if (hpPreview) {
      const m1 = computeRoleHpMultiplier(mob.role, 1, this.balance);
      const mCur = computeRoleHpMultiplier(mob.role, this.previewStage, this.balance);
      const mMax = computeRoleHpMultiplier(mob.role, this.balance.maxStages, this.balance);
      hpPreview.textContent = `실체력 S${this.previewStage}: ${Math.round(mob.hp * mCur)} (S1: ${Math.round(mob.hp * m1)} ~ S${this.balance.maxStages}: ${Math.round(mob.hp * mMax)})`;
    }
  }

  private renderSidebarUI(): void {
    this.renderMonsterDropdown();
    this.renderMonsterSpecPanel();

    const pat = this.getCurrentPattern();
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
    const patterns = ensureMonsterPatterns(this.bank, this.activeMonsterId);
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
          <label class="pe-field"><span>크기(px)</span><input id="pe-in-radius" class="pe-num" type="number" min="4" max="36" step="1" value="${Math.round(tr.radius)}" /></label>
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
          <span>프레임 경로 &amp; 소멸 지점</span>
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

    bindNum('#pe-in-radius', (v) => (tr.radius = Math.max(4, Math.min(36, Math.round(v || 11)))));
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

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, ENEMY_Y);
    ctx.lineTo(PREVIEW_W, ENEMY_Y);
    ctx.moveTo(ENEMY_X, 0);
    ctx.lineTo(ENEMY_X, PREVIEW_H);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    for (const r of [100, 200, 300, 400]) {
      ctx.beginPath();
      ctx.arc(ENEMY_X, ENEMY_Y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Test player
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

    this.drawMonsterOrigin(ctx, this.getCurrentMonster());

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

    const pat = this.getCurrentPattern();
    const fNow = Math.floor(this.currentFrame);
    const curMob = this.getCurrentMonster();

    for (const track of pat.tracks) {
      if (track.keyframes.length === 0) continue;
      let count = Math.max(1, Math.round(track.count));
      let effSpread = track.spreadDeg;
      const bulletRadius = Math.max(3, Math.round(track.radius * this.balance.enemyBulletSizeScale));
      if (curMob.role === 'boss') {
        const boosted = computeBossBulletCount(count, this.previewStage, this.balance);
        const safe = ensureSafeBossSpacing(boosted, effSpread, bulletRadius);
        count = safe.count;
        effSpread = safe.spreadDeg;
      }
      const spreadRad = (effSpread * Math.PI) / 180;
      const stepRad = (track.angleStepDeg * Math.PI) / 180;
      const isFullRing = effSpread >= 359;

      for (let r = 0; r < track.repeatCount; r++) {
        const startF = track.spawnFrame + r * Math.max(1, track.repeatInterval);
        const localF = (fNow - startF) * this.balance.enemyBulletSpeedScale;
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
          const bx = ENEMY_X + evalPos.dx;
          const by = ENEMY_Y + evalPos.dy;
          if (bx < -30 || bx > PREVIEW_W + 30 || by < -30 || by > PREVIEW_H + 30) continue;
          this.drawPreviewBullet(
            ctx,
            bx,
            by,
            evalPos.vx,
            evalPos.vy,
            bulletRadius,
            track.color,
            track.shape,
          );
        }
      }
    }
  }

  private drawMonsterOrigin(ctx: CanvasRenderingContext2D, mob: MonsterDef): void {
    ctx.save();
    ctx.translate(ENEMY_X, ENEMY_Y);
    const r = Math.min(44, mob.radius);
    ctx.fillStyle = mob.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;

    if (mob.shape === 'chevron') {
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r * 0.75, -r * 0.75);
      ctx.lineTo(r * 0.35, 0);
      ctx.lineTo(r * 0.75, r * 0.75);
      ctx.closePath();
      ctx.fill();
    } else if (mob.shape === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
    } else if (mob.shape === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r * 0.9, -r * 0.85);
      ctx.lineTo(r * 0.9, r * 0.85);
      ctx.closePath();
      ctx.fill();
    } else if (mob.shape === 'hexagon') {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else if (mob.shape === 'gunship') {
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(-r * 0.2, -r * 0.85);
      ctx.lineTo(r * 0.85, -r * 0.5);
      ctx.lineTo(r * 0.55, 0);
      ctx.lineTo(r * 0.85, r * 0.5);
      ctx.lineTo(-r * 0.2, r * 0.85);
      ctx.closePath();
      ctx.fill();
    } else if (mob.shape === 'octastar') {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rr = i % 2 === 0 ? r : r * 0.65;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = mob.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(-r * 0.3, -r * 0.86);
      ctx.lineTo(r * 0.8, -r * 0.6);
      ctx.lineTo(r * 0.55, 0);
      ctx.lineTo(r * 0.8, r * 0.6);
      ctx.lineTo(-r * 0.3, r * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = mob.color;
      ctx.beginPath();
      ctx.arc(-r * 0.12, 0, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(`${mob.name} (0,0)`, 0, r + 16);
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
