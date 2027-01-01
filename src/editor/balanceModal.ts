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
          <span class="pe-title">⚙ GAME BALANCE &amp; ESCALATION CONFIG</span>
          <button id="bal-close" class="pe-btn pe-btn-sm" type="button">닫기 ×</button>
        </div>

        <div class="bal-grid">
          <div class="pe-section">
            <div class="pe-section-head"><span>체력 배수 스케일링 (PHASE I → 최종 PHASE)</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>최종(엔딩) 페이즈</span><input id="bal-max-stages" class="pe-num" type="number" min="2" max="30" step="1" /></label>
              <label class="pe-field"><span>전역 적 출현 배율</span><input id="bal-spawn-scale" class="pe-num" type="number" min="0.5" max="5" step="0.05" /></label>
              <label class="pe-field"><span>일반몹 Phase I 배수</span><input id="bal-n-min" class="pe-num" type="number" min="0.5" max="10" step="0.05" /></label>
              <label class="pe-field"><span>일반몹 최대 상한</span><input id="bal-n-max" class="pe-num" type="number" min="0.5" max="15" step="0.05" /></label>
              <label class="pe-field"><span>엘리트 Phase I 배수</span><input id="bal-e-min" class="pe-num" type="number" min="1" max="20" step="0.1" /></label>
              <label class="pe-field"><span>엘리트 최대 상한</span><input id="bal-e-max" class="pe-num" type="number" min="1" max="30" step="0.1" /></label>
              <label class="pe-field"><span>보스 Phase I 배수</span><input id="bal-b-min" class="pe-num" type="number" min="1" max="50" step="0.5" /></label>
              <label class="pe-field"><span>보스 최대 상한</span><input id="bal-b-max" class="pe-num" type="number" min="1" max="60" step="0.5" /></label>
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>🔥 점진적 압박 (Escalation) &amp; 막판 러시</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>막판 러시 시작(초)</span><input id="bal-rush-sec" class="pe-num" type="number" min="20" max="280" step="2" /></label>
              <label class="pe-field"><span>전역 적 탄속 배율</span><input id="bal-spd-scale" class="pe-num" type="number" min="0.2" max="3" step="0.05" /></label>
              <label class="pe-field"><span>페이즈 내 탄속 가속</span><input id="bal-phase-spd" class="pe-num" type="number" min="0" max="1" step="0.02" /></label>
              <label class="pe-field"><span>페이즈당 탄속 가속</span><input id="bal-stage-spd" class="pe-num" type="number" min="0" max="0.5" step="0.01" /></label>
              <label class="pe-field"><span>러시 구간 탄속 부스트</span><input id="bal-rush-spd" class="pe-num" type="number" min="0" max="1" step="0.02" /></label>
              <label class="pe-field"><span>페이즈 내 발사주기 가속</span><input id="bal-phase-cad" class="pe-num" type="number" min="0" max="1" step="0.02" /></label>
              <label class="pe-field"><span>페이즈당 발사주기 가속</span><input id="bal-stage-cad" class="pe-num" type="number" min="0" max="0.5" step="0.01" /></label>
              <label class="pe-field"><span>러시 구간 발사 부스트</span><input id="bal-rush-cad" class="pe-num" type="number" min="0" max="1" step="0.02" /></label>
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>적 발사체 &amp; 보스 탄막 스케일링</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>보스 페이즈당 탄 증가율</span><input id="bal-boss-boost" class="pe-num" type="number" min="0" max="2" step="0.05" /></label>
              <label class="pe-field"><span>적 탄막 밀도 배율</span><input id="bal-density-scale" class="pe-num" type="number" min="0.2" max="2" step="0.05" /></label>
              <label class="pe-field"><span>전역 적 탄 크기 배율</span><input id="bal-size-scale" class="pe-num" type="number" min="0.5" max="3" step="0.05" /></label>
            </div>
          </div>

          <div class="pe-section">
            <div class="pe-section-head"><span>PC 성장 &amp; 크로노 슬롯 충전 규칙</span></div>
            <div class="pe-grid2">
              <label class="pe-field"><span>PC 최대 발사체 수량</span><input id="bal-max-shot" class="pe-num" type="number" min="1" max="30" step="1" /></label>
              <label class="pe-check pe-field-check"><input id="bal-elite-drop" type="checkbox" /> 엘리트 처치 시 +SHOT/GEM 드롭</label>
              <label class="pe-field"><span>+SHOT 드랍 확률(%)</span><input id="bal-shot-rate" class="pe-num" type="number" min="0" max="100" step="1" /></label>
              <label class="pe-field"><span>보석(GEM) 점수</span><input id="bal-gem-score" class="pe-num" type="number" min="500" max="100000" step="500" /></label>
              <label class="pe-field"><span>슬롯 자연 충전 (%/초)</span><input id="bal-bomb-passive" class="pe-num" type="number" min="0" max="10" step="0.05" /></label>
              <label class="pe-field"><span>일반몹 처치 충전(%)</span><input id="bal-bomb-n" class="pe-num" type="number" min="0" max="100" step="0.2" /></label>
              <label class="pe-field"><span>엘리트 처치 충전(%)</span><input id="bal-bomb-e" class="pe-num" type="number" min="0" max="100" step="0.5" /></label>
              <label class="pe-field"><span>보스 페이즈/처치(%)</span><input id="bal-bomb-b" class="pe-num" type="number" min="0" max="100" step="1" /></label>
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
    this.q('#bal-spawn-scale').value = String(c.enemySpawnCountScale);
    this.q('#bal-n-min').value = String(c.normalHpMin);
    this.q('#bal-n-max').value = String(c.normalHpMax);
    this.q('#bal-e-min').value = String(c.eliteHpMin);
    this.q('#bal-e-max').value = String(c.eliteHpMax);
    this.q('#bal-b-min').value = String(c.bossHpMin);
    this.q('#bal-b-max').value = String(c.bossHpMax);
    this.q('#bal-rush-sec').value = String(c.rushStartSec);
    this.q('#bal-spd-scale').value = String(c.enemyBulletSpeedScale);
    this.q('#bal-phase-spd').value = String(c.phaseBulletSpeedRamp);
    this.q('#bal-stage-spd').value = String(c.stageBulletSpeedRamp);
    this.q('#bal-rush-spd').value = String(c.rushSpeedBoost);
    this.q('#bal-phase-cad').value = String(c.phaseCadenceRamp);
    this.q('#bal-stage-cad').value = String(c.stageCadenceRamp);
    this.q('#bal-rush-cad').value = String(c.rushCadenceBoost);
    this.q('#bal-boss-boost').value = String(c.bossBulletBoostPerStage);
    this.q('#bal-density-scale').value = String(c.enemyBulletDensityScale);
    this.q('#bal-size-scale').value = String(c.enemyBulletSizeScale);
    this.q('#bal-max-shot').value = String(c.maxMultishot);
    this.q('#bal-elite-drop').checked = c.eliteDropsShotItem;
    this.q('#bal-shot-rate').value = String(c.shotDropChance);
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
      enemySpawnCountScale: num('#bal-spawn-scale', 2.0, 0.5, 5),
      normalHpMin: num('#bal-n-min', 1.2, 0.5, 10),
      normalHpMax: num('#bal-n-max', 3.6, 0.5, 15),
      eliteHpMin: num('#bal-e-min', 2.4, 1, 20),
      eliteHpMax: num('#bal-e-max', 7.8, 1, 30),
      bossHpMin: num('#bal-b-min', 5.0, 1, 50),
      bossHpMax: num('#bal-b-max', 23.0, 1, 60),
      rushStartSec: Math.round(num('#bal-rush-sec', 108, 20, 280)),
      enemyBulletSpeedScale: num('#bal-spd-scale', 0.98, 0.2, 3),
      phaseBulletSpeedRamp: num('#bal-phase-spd', 0.18, 0, 1),
      stageBulletSpeedRamp: num('#bal-stage-spd', 0.08, 0, 0.5),
      rushSpeedBoost: num('#bal-rush-spd', 0.14, 0, 1),
      phaseCadenceRamp: num('#bal-phase-cad', 0.22, 0, 1),
      stageCadenceRamp: num('#bal-stage-cad', 0.07, 0, 0.5),
      rushCadenceBoost: num('#bal-rush-cad', 0.14, 0, 1),
      bossBulletBoostPerStage: num('#bal-boss-boost', 0.32, 0, 2),
      enemyBulletDensityScale: num('#bal-density-scale', 0.78, 0.2, 2),
      enemyBulletSizeScale: num('#bal-size-scale', 1.0, 0.5, 3),
      maxMultishot: Math.round(num('#bal-max-shot', 20, 1, 30)),
      eliteDropsShotItem: this.q('#bal-elite-drop').checked,
      shotDropChance: num('#bal-shot-rate', 18, 0, 100),
      gemBonusScore: Math.round(num('#bal-gem-score', 10000, 500, 100000)),
      bombPassiveRate: num('#bal-bomb-passive', 0.75, 0, 10),
      bombGainNormal: num('#bal-bomb-n', 2.4, 0, 100),
      bombGainElite: num('#bal-bomb-e', 6.0, 0, 100),
      bombGainBoss: num('#bal-bomb-b', 14.0, 0, 100),
    };
  }
}
