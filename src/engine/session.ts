import { Machine, type SpinResult } from './machine';
import { Rng } from './rng';
import { BALLS_PER_1000_YEN, LEND_YEN_PER_BALL, type MachineSpec, type PlayConfig } from './types';

export interface HitRecord {
  /** 通し番号 */
  no: number;
  /** 当りまでの通常時回転数（通常時以外の当りは 0 からの回転数） */
  spinsSinceHit: number;
  state: string;
  stateLabel: string;
  label: string;
  payout: number;
  nextLabel: string;
  /** 初当り（通常時の当り）か */
  first: boolean;
}

/**
 * 1 台を打つ遊技セッション。抽選は Machine、玉とお金の出入りをここで計算する。
 * 持ち玉が足りなければ 4 円/玉 で現金から借りる。
 */
export class Session {
  readonly machine: Machine;
  /** 現金投資（円） */
  cash = 0;
  /** 持ち玉（個。端数あり） */
  held = 0;
  /** 現金で借りた玉の合計 */
  lentBalls = 0;
  /** 総払い出し（個） */
  totalPayout = 0;
  /** 打ち出しなども含めた差玉（個） */
  diffBalls = 0;
  /** 通常時の総回転数 */
  normalSpins = 0;
  /** 全状態の総回転数 */
  totalSpins = 0;
  /** 前回の当りからの通常時回転数 */
  sinceHit = 0;
  maxSinceHit = 0;
  hits: HitRecord[] = [];
  firstHits = 0;
  /** 通常時から LT に入った回数（初当りからの LT 突入） */
  ltEntries = 0;
  /** 予算を使い切って終了したか */
  busted = false;
  /** コンプリート（上限出玉に到達）して終了したか */
  completed = false;
  /** 当り → 連チャン終了 → 通常時に戻って終了したか */
  chainDone = false;

  private ballsPerLeftSpin: number;

  constructor(
    readonly spec: MachineSpec,
    readonly config: PlayConfig,
    seed?: number,
  ) {
    this.machine = new Machine(spec, new Rng(seed));
    this.ballsPerLeftSpin = BALLS_PER_1000_YEN / config.spinsPer1000Yen;
  }

  /** 1 玉あたりの換金額（円） */
  get yenPerBall(): number {
    return 100 / this.config.exchangeBallsPer100Yen;
  }

  /** 現時点で精算したときの収支（円） */
  get profit(): number {
    return this.held * this.yenPerBall - this.cash;
  }

  /**
   * 1 回転する。予算を使い切って次の玉を借りられないときは終了扱いにして null を返す。
   */
  spin(): SpinResult | null {
    if (this.ended) return null;
    if (this.machine.stateSpec.shoot === 'left' && !this.canAfford(this.ballsPerLeftSpin)) {
      this.busted = true;
      return null;
    }
    const r = this.machine.spin();
    this.totalSpins++;

    // 玉の消費
    if (r.shoot === 'left') {
      this.consume(this.ballsPerLeftSpin);
    } else {
      this.held += this.config.rightBallsPerSpin;
      this.diffBalls += this.config.rightBallsPerSpin;
      if (this.held < 0) this.consume(0);
    }

    const isNormal = r.state === this.spec.initialState;
    if (isNormal) {
      this.normalSpins++;
      this.sinceHit++;
    }

    if (r.hit) {
      // コンプリート：上限に達したら、その大当りの途中でも打ち止め
      const limit = this.config.completeLimit;
      if (limit > 0 && this.totalPayout + r.hit.payout >= limit) {
        r.hit.payout = limit - this.totalPayout;
        this.completed = true;
      }
      const net = r.hit.payout * this.config.netPayoutRatio;
      this.held += net;
      this.diffBalls += net;
      this.totalPayout += r.hit.payout;
      const first = isNormal;
      if (first) {
        this.firstHits++;
        if (r.hit.next === 'lt') this.ltEntries++;
        this.maxSinceHit = Math.max(this.maxSinceHit, this.sinceHit);
      }
      this.hits.push({
        no: this.hits.length + 1,
        spinsSinceHit: isNormal ? this.sinceHit : r.spinInState,
        state: r.state,
        stateLabel: this.spec.states[r.state].label,
        label: r.hit.label,
        payout: r.hit.payout,
        nextLabel: this.spec.states[r.hit.next].label,
        first,
      });
      if (first) this.sinceHit = 0;
    }

    // 当り後の状態（玖千ノ宴・LT など）が終わって通常時に戻ったら終了
    const normal = this.spec.initialState;
    if (this.config.stopAfterChain && r.state !== normal && r.nextState === normal) {
      this.chainDone = true;
    }
    return r;
  }

  /** 予算切れ・コンプリートのどちらかで遊技が終わったか */
  get ended(): boolean {
    return this.busted || this.completed || this.chainDone;
  }

  /** 予算内で次の回転分の玉を用意できるか */
  private canAfford(balls: number): boolean {
    const budget = this.config.budgetYen;
    if (!budget) return true;
    if (this.config.useHeldBalls) {
      if (this.held >= balls) return true;
      const unit = 500 / LEND_YEN_PER_BALL;
      const need = Math.ceil((balls - this.held) / unit);
      return this.cash + need * 500 <= budget;
    }
    return this.cash + balls * LEND_YEN_PER_BALL <= budget + 1e-9;
  }

  /** 玉を使う。持ち玉が足りなければ現金で借りる。 */
  private consume(balls: number) {
    this.diffBalls -= balls;
    if (this.config.useHeldBalls) {
      this.held -= balls;
      if (this.held < 0) {
        // 500 円単位で借りる
        const unit = 500 / LEND_YEN_PER_BALL;
        const need = Math.ceil(-this.held / unit);
        this.held += need * unit;
        this.lentBalls += need * unit;
        this.cash += need * 500;
      }
    } else {
      this.cash += balls * LEND_YEN_PER_BALL;
      this.lentBalls += balls;
    }
  }

  /** 最大ハマり（現在進行中のハマりも含む） */
  get maxHamari(): number {
    return Math.max(this.maxSinceHit, this.sinceHit);
  }
}
