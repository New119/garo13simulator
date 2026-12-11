import type { Rng } from './rng';
import type { MachineSpec, Outcome, StateId } from './types';

export interface SpinResult {
  /** 回転したときの状態 */
  state: StateId;
  shoot: 'left' | 'right';
  /** その状態で何回転目か（1 始まり） */
  spinInState: number;
  /** 当り（なければ null） */
  hit: (Outcome & { lotteryId: string }) | null;
  /** 回転後の状態 */
  nextState: StateId;
  /** 上限回転数に達して状態が終わったか */
  exhausted: boolean;
}

interface CompiledLottery {
  id: string;
  prob: number;
  outcomes: Outcome[];
  /** 累積の振り分け確率 */
  cumWeights: number[];
}

/** 状態遷移と抽選だけを扱う純粋なロジック。玉やお金の計算は Session が行う。 */
export class Machine {
  state: StateId;
  /** 今の状態での消化回転数 */
  spinInState = 0;
  private compiled: Record<StateId, CompiledLottery[]>;

  constructor(
    readonly spec: MachineSpec,
    private rng: Rng,
  ) {
    this.state = spec.initialState;
    this.compiled = {};
    for (const [id, st] of Object.entries(spec.states)) {
      this.compiled[id] = st.lotteries.map((l) => {
        const total = l.outcomes.reduce((a, o) => a + o.weight, 0);
        let acc = 0;
        const cumWeights = l.outcomes.map((o) => (acc += o.weight / total));
        cumWeights[cumWeights.length - 1] = 1;
        return { id: l.id, prob: 1 / l.odds, outcomes: l.outcomes, cumWeights };
      });
    }
  }

  get stateSpec() {
    return this.spec.states[this.state];
  }

  /** 残り回転数（無制限なら null） */
  get remaining(): number | null {
    const max = this.stateSpec.spins;
    return max === null ? null : max - this.spinInState;
  }

  spin(): SpinResult {
    const stateId = this.state;
    const st = this.spec.states[stateId];
    this.spinInState++;
    const spinInState = this.spinInState;

    let hit: SpinResult['hit'] = null;
    let u = this.rng.next();
    for (const lot of this.compiled[stateId]) {
      if (u < lot.prob) {
        const v = this.rng.next();
        const idx = lot.cumWeights.findIndex((c) => v < c);
        hit = { ...lot.outcomes[idx], lotteryId: lot.id };
        break;
      }
      u -= lot.prob;
    }

    let exhausted = false;
    if (hit) {
      this.enter(hit.next);
    } else if (st.spins !== null && spinInState >= st.spins) {
      exhausted = true;
      this.enter(st.onExhaust ?? this.spec.initialState);
    }
    return { state: stateId, shoot: st.shoot, spinInState, hit, nextState: this.state, exhausted };
  }

  private enter(state: StateId) {
    this.state = state;
    this.spinInState = 0;
  }

  reset() {
    this.enter(this.spec.initialState);
  }
}
