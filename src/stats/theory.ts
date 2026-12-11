import type { MachineSpec, PlayConfig, StateId } from '../engine/types';
import { BALLS_PER_1000_YEN, LEND_YEN_PER_BALL } from '../engine/types';

/** 状態に入ってから通常時に戻るまでの期待値 */
export interface StateValue {
  /** 期待払い出し（個） */
  payout: number;
  /** 期待大当り回数 */
  hits: number;
  /** 期待左打ち回転数（通常時以外） */
  leftSpins: number;
  /** 期待右打ち回転数 */
  rightSpins: number;
}

export interface StateSummary {
  id: StateId;
  label: string;
  /** 1 回転あたりの当選確率 */
  prob: number;
  /** 上限回転数内に当たる確率（無制限なら 1） */
  hitWithin: number;
  /** 1 回の滞在での期待回転数 */
  expectedSpins: number | null;
  value: StateValue;
}

export interface Theory {
  states: StateSummary[];
  /** 通常時のトータル大当り確率（1/x） */
  normalOdds: number;
  /** 初当り 1 回あたりの期待値（その後の連チャンを含む） */
  perFirstHit: StateValue;
  /** 初当りでの次状態ごとの割合 */
  firstHitNext: Record<StateId, number>;
}

function stateProb(spec: MachineSpec, id: StateId): number {
  return spec.states[id].lotteries.reduce((a, l) => a + 1 / l.odds, 0);
}

/** 当りが来たときの「払い出し＋次状態の期待値」の平均 */
function onHit(spec: MachineSpec, id: StateId, V: Record<StateId, StateValue>): StateValue {
  const st = spec.states[id];
  const p = stateProb(spec, id);
  const acc: StateValue = { payout: 0, hits: 0, leftSpins: 0, rightSpins: 0 };
  for (const l of st.lotteries) {
    const lp = 1 / l.odds / p;
    const total = l.outcomes.reduce((a, o) => a + o.weight, 0);
    for (const o of l.outcomes) {
      const w = (lp * o.weight) / total;
      const n = V[o.next];
      acc.payout += w * (o.payout + n.payout);
      acc.hits += w * (1 + n.hits);
      acc.leftSpins += w * n.leftSpins;
      acc.rightSpins += w * n.rightSpins;
    }
  }
  return acc;
}

/**
 * 各状態の期待値を不動点反復で求める。通常時に戻った時点で 0 とする。
 */
export function computeTheory(spec: MachineSpec): Theory {
  const ids = Object.keys(spec.states);
  const normal = spec.initialState;
  const zero = (): StateValue => ({ payout: 0, hits: 0, leftSpins: 0, rightSpins: 0 });
  let V: Record<StateId, StateValue> = Object.fromEntries(ids.map((id) => [id, zero()]));

  for (let iter = 0; iter < 10000; iter++) {
    const next: Record<StateId, StateValue> = { [normal]: zero() };
    let delta = 0;
    for (const id of ids) {
      if (id === normal) continue;
      const st = spec.states[id];
      const p = stateProb(spec, id);
      const n = st.spins ?? Infinity;
      const hitWithin = 1 - Math.pow(1 - p, n);
      const eSpins = p > 0 ? hitWithin / p : n;
      const h = onHit(spec, id, V);
      const ex = V[st.onExhaust ?? normal];
      const left = st.shoot === 'left' ? eSpins : 0;
      const right = st.shoot === 'right' ? eSpins : 0;
      next[id] = {
        payout: hitWithin * h.payout + (1 - hitWithin) * ex.payout,
        hits: hitWithin * h.hits + (1 - hitWithin) * ex.hits,
        leftSpins: left + hitWithin * h.leftSpins + (1 - hitWithin) * ex.leftSpins,
        rightSpins: right + hitWithin * h.rightSpins + (1 - hitWithin) * ex.rightSpins,
      };
      delta = Math.max(delta, Math.abs(next[id].payout - V[id].payout));
    }
    V = next;
    if (delta < 1e-9) break;
  }

  const states: StateSummary[] = ids.map((id) => {
    const st = spec.states[id];
    const p = stateProb(spec, id);
    const hitWithin = st.spins === null ? 1 : 1 - Math.pow(1 - p, st.spins);
    return {
      id,
      label: st.label,
      prob: p,
      hitWithin,
      expectedSpins: st.spins === null ? 1 / p : hitWithin / p,
      value: V[id],
    };
  });

  const perFirstHit = onHit(spec, normal, V);
  const firstHitNext: Record<StateId, number> = {};
  const pN = stateProb(spec, normal);
  for (const l of spec.states[normal].lotteries) {
    const total = l.outcomes.reduce((a, o) => a + o.weight, 0);
    for (const o of l.outcomes) {
      firstHitNext[o.next] = (firstHitNext[o.next] ?? 0) + ((1 / l.odds / pN) * o.weight) / total;
    }
  }

  return { states, normalOdds: 1 / pN, perFirstHit, firstHitNext };
}

export interface Border {
  exchangeBallsPer100Yen: number;
  /** ボーダー（1,000 円あたり回転数） */
  spinsPer1000Yen: number;
}

/**
 * 現金投資のみ（持ち玉を使わない）とした場合のボーダーライン。
 * 通常時 1 回転あたり：
 *   獲得 = (初当り期待払い出し × 純増率 + 右打ち中の増減) / 初当り確率分母
 *   消費 = (1 + 通常時以外の左打ち回転数 / 初当り確率分母) × 1回転の玉数
 */
export function computeBorder(theory: Theory, config: PlayConfig, exchangeBallsPer100Yen: number): Border {
  const v = theory.perFirstHit;
  const gainBalls = (v.payout * config.netPayoutRatio + v.rightSpins * config.rightBallsPerSpin) / theory.normalOdds;
  const leftFactor = 1 + v.leftSpins / theory.normalOdds;
  const yenPerBall = 100 / exchangeBallsPer100Yen;
  // 1 回転の投資(円) = 1000/R × leftFactor、回収(円) = gainBalls × yenPerBall
  const spins = (1000 * leftFactor) / (gainBalls * yenPerBall);
  return { exchangeBallsPer100Yen, spinsPer1000Yen: spins };
}

/** 回転率と交換率から、通常時 1 回転あたりの期待収支（円）を求める（現金投資のみ）。 */
export function expectedYenPerNormalSpin(theory: Theory, config: PlayConfig): number {
  const v = theory.perFirstHit;
  const gainBalls = (v.payout * config.netPayoutRatio + v.rightSpins * config.rightBallsPerSpin) / theory.normalOdds;
  const leftFactor = 1 + v.leftSpins / theory.normalOdds;
  const costYen = (BALLS_PER_1000_YEN / config.spinsPer1000Yen) * leftFactor * LEND_YEN_PER_BALL;
  return gainBalls * (100 / config.exchangeBallsPer100Yen) - costYen;
}

export const EXCHANGE_OPTIONS = [
  { label: '等価（25玉）', value: 25 },
  { label: '27.5玉', value: 27.5 },
  { label: '28玉', value: 28 },
  { label: '30玉', value: 30 },
  { label: '33玉', value: 33 },
  { label: '40玉', value: 40 },
];
