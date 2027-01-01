import { BalanceConfig, cloneBalance, createDefaultBalance, saveBalance } from '../game/balanceData';

export class BalanceModal {
  private el: HTMLElement;
  private config: BalanceConfig;
  private onApply: (cfg: BalanceConfig) => void;

  constructor(initial: BalanceConfig, onApply: (cfg: BalanceConfig) => void) {
    this.config = cloneBalance(initial);
    this.onApply = onApply;

    this.el = document.createElement('div');
    this.el.className = 'bal-modal hidden';
    document.body.appendChild(this.el);
    this.build();
  }

  public open(current: BalanceConfig): void {
    this.config = cloneBalance(current);
    this.syncInputs();
    this.el.classList.remove('hidden');
  }

  public close(): void {
    this.el.classList.add('hidden');
  }

  private build(): void {
    this.el.innerHTML = `
      <div class="bal-card">
        <div class="bal-head">
          <span class="pe-title">⚙ GAME BALANCE &amp; SCALING CONFIG</span>
          <button id="bal-close" class="pe-btn pe-btn-sm" type="button">닫기 ×</button>
        </div>

        <div class="bal-grid">
          <div class="pe-section">
            <div class="pe-section-head"><span>체력 배수 스케일링 (Stage 1 → 최종 스테이지)</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>최종(엔딩) 스테이지</span><input id="bal-max-stages" class="pe-num" type="number" min="2" max="30" step="1" /></label>
              <div></div>
              <label class="pe-field"><span>일반몹 Stage 1 배수</span><input id="bal-n-min" class="pe-num" type="number" min="0.5" max="10" step="0.05" /></label>
              <label class="pe-field"><span>일반몹 최대 상한</span><input id="bal-n-max" class="pe-num" type="number" min="0.5" max="10" step="0.05" /></label>
              <label class="pe-field"><span>엘리트 Stage 1 배수</span><input id="bal-e-min" class="pe-num" type="number" min="1" max="20" step="0.1" /></label>
              <label class="pe-field"><span>엘리트 최대 상한</span><input id="bal-e-max" class="pe-num" type="number" min="1" max="20" step="0.1" /></label>
              <label class="pe-field"><span>보스 Stage 1 배수</span><input id="bal-b-min" class="pe-num" type="number" min="1" max="50" step="0.5" /></label>
              <label class="pe-field"><span>보스 최대 상한</span><input id="bal-b-max" class="pe-num" type="number" min="1" max="50" step="0.5" /></label>
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>적 발사체 &amp; 보스 탄막 스케일링</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>보스 스테이지당 탄 증가율</span><input id="bal-boss-boost" class="pe-num" type="number" min="0" max="2" step="0.05" /></label>
              <label class="pe-field"><span>전역 적 탄속 배율</span><input id="bal-spd-scale" class="pe-num" type="number" min="0.2" max="3" step="0.05" /></label>
              <label class="pe-field"><span>전역 적 탄 크기 배율</span><input id="bal-size-scale" class="pe-num" type="number" min="0.5" max="3" step="0.05" /></label>
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>PC 성장 &amp; 봄(Bomb) 충전 규칙</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>PC 최대 발사체 수량</span><input id="bal-max-shot" class="pe-num" type="number" min="1" max="30" step="1" /></label>
              <label class="pe-check pe-field-check"><input id="bal-elite-drop" type="checkbox" /> 엘리트 처치 시 +S/SHD 드롭</label>
              <label class="pe-field"><span>쉴드 내구도(피격 횟수)</span><input id="bal-shield-hp" class="pe-num" type="number" min="0" max="100" step="1" /></label>
              <label class="pe-field"><span>쉴드 드롭 확률(%)</span><input id="bal-shield-rate" class="pe-num" type="number" min="0" max="100" step="1" /></label>
              <label class="pe-field"><span>보석(GEM) 점수</span><input id="bal-gem-score" class="pe-num" type="number" min="500" max="100000" step="500" /></label>
              <label class="pe-field"><span>봄 자연 충전 (%/초)</span><input id="bal-bomb-passive" class="pe-num" type="number" min="0" max="10" step="0.1" /></label>
              <label class="pe-field"><span>일반몹 처치 봄 충전(%)</span><input id="bal-bomb-n" class="pe-num" type="number" min="0" max="100" step="1" /></label>
              <label class="pe-field"><span>엘리트 처치 봄 충전(%)</span><input id="bal-bomb-e" class="pe-num" type="number" min="0" max="100" step="1" /></label>
              <label class="pe-field"><span>보스 페이즈/처치 봄(%)</span><input id="bal-bomb-b" class="pe-num" type="number" min="0" max="100" step="1" /></label>
            </div>
          </div>
        </div>

        <div class="bal-footer">
          <button id="bal-reset" class="pe-btn" type="button">기본값 복원</button>
          <button id="bal-save" class="pe-btn pe-btn-accent" type="button">저장 &amp; 즉시 적용</button>
        </div>
      </div>
    `;

    this.el.querySelector('#bal-close')?.addEventListener('click', () => this.close());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });

    this.el.querySelector('#bal-reset')?.addEventListener('click', () => {
      this.config = createDefaultBalance();
      this.syncInputs();
    });

    this.el.querySelector('#bal-save')?.addEventListener('click', () => {
      this.readInputs();
      saveBalance(this.config);
      this.onApply(cloneBalance(this.config));
      this.close();
    });
  }

  private q<T extends HTMLInputElement>(sel: string): T {
    return this.el.querySelector(sel) as T;
  }

  private syncInputs(): void {
    const c = this.config;
    this.q('#bal-max-stages').value = String(c.maxStages);
    this.q('#bal-n-min').value = String(c.normalHpMin);
    this.q('#bal-n-max').value = String(c.normalHpMax);
    this.q('#bal-e-min').value = String(c.eliteHpMin);
    this.q('#bal-e-max').value = String(c.eliteHpMax);
    this.q('#bal-b-min').value = String(c.bossHpMin);
    this.q('#bal-b-max').value = String(c.bossHpMax);
    this.q('#bal-boss-boost').value = String(c.bossBulletBoostPerStage);
    this.q('#bal-spd-scale').value = String(c.enemyBulletSpeedScale);
    this.q('#bal-size-scale').value = String(c.enemyBulletSizeScale);
    this.q('#bal-max-shot').value = String(c.maxMultishot);
    this.q('#bal-elite-drop').checked = c.eliteDropsShotItem;
    this.q('#bal-shield-hp').value = String(c.shieldMaxHp);
    this.q('#bal-shield-rate').value = String(c.shieldDropChance);
    this.q('#bal-gem-score').value = String(c.gemBonusScore);
    this.q('#bal-bomb-passive').value = String(c.bombPassiveRate);
    this.q('#bal-bomb-n').value = String(c.bombGainNormal);
    this.q('#bal-bomb-e').value = String(c.bombGainElite);
    this.q('#bal-bomb-b').value = String(c.bombGainBoss);
  }

  private readInputs(): void {
    const num = (sel: string, fallback: number, min: number, max: number) => {
      const v = Number(this.q(sel).value);
      return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
    };
    this.config = {
      ...this.config,
      maxStages: Math.round(num('#bal-max-stages', 10, 2, 30)),
      normalHpMin: num('#bal-n-min', 1.5, 0.5, 10),
      normalHpMax: num('#bal-n-max', 1.95, 0.5, 10),
      eliteHpMin: num('#bal-e-min', 3.0, 1, 20),
      eliteHpMax: num('#bal-e-max', 4.8, 1, 20),
      bossHpMin: num('#bal-b-min', 5.0, 1, 50),
      bossHpMax: num('#bal-b-max', 19.5, 1, 50),
      bossBulletBoostPerStage: num('#bal-boss-boost', 0.3, 0, 2),
      enemyBulletSpeedScale: num('#bal-spd-scale', 1.0, 0.2, 3),
      enemyBulletSizeScale: num('#bal-size-scale', 1.0, 0.5, 3),
      maxMultishot: Math.round(num('#bal-max-shot', 20, 1, 30)),
      eliteDropsShotItem: this.q('#bal-elite-drop').checked,
      shieldMaxHp: Math.round(num('#bal-shield-hp', 3, 0, 100)),
      shieldDropChance: Math.round(num('#bal-shield-rate', 10, 0, 100)),
      gemBonusScore: Math.round(num('#bal-gem-score', 10000, 500, 100000)),
      bombPassiveRate: num('#bal-bomb-passive', 2.8, 0, 10),
      bombGainNormal: Math.round(num('#bal-bomb-n', 12, 0, 100)),
      bombGainElite: Math.round(num('#bal-bomb-e', 26, 0, 100)),
      bombGainBoss: Math.round(num('#bal-bomb-b', 45, 0, 100)),
    };
  }
}
