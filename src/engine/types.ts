/** 機種スペック定義（src/specs/*.json の型） */
export type StateId = string;

export interface Outcome {
  /** 表示名 */
  label: string;
  /** 払い出し出玉（個） */
  payout: number;
  /** 振り分けの重み（合計で割って確率にする） */
  weight: number;
  /** 大当り後の行き先 */
  next: StateId;
}

export interface Lottery {
  id: string;
  /** 1 回転あたりの当選確率の分母（1/x の x） */
  odds: number;
  outcomes: Outcome[];
}

export interface StateSpec {
  label: string;
  /** 左打ち（ヘソ・回転率で玉を消費）か右打ち（電サポ）か */
  shoot: 'left' | 'right';
  /** 回転数の上限（null = 無制限） */
  spins: number | null;
  /** 上限まで当たらなかったときの行き先 */
  onExhaust?: StateId;
  lotteries: Lottery[];
}

export interface MachineSpec {
  name: string;
  source: string;
  notes: string[];
  initialState: StateId;
  states: Record<StateId, StateSpec>;
}

/** 遊技条件 */
export interface PlayConfig {
  /** 1,000 円あたりの回転数（左打ち） */
  spinsPer1000Yen: number;
  /** 交換率：100 円あたりの玉数（25 = 等価） */
  exchangeBallsPer100Yen: number;
  /** 持ち玉で遊技するか（false なら常に現金で玉を借りる） */
  useHeldBalls: boolean;
  /** 払い出しのうち純増になる割合（大当り中の打ち出し分を差し引く） */
  netPayoutRatio: number;
  /** 右打ち中 1 回転あたりの玉の増減（電サポ中の増減） */
  rightBallsPerSpin: number;
  /** 予算（現金投資の上限・円）。使い切ったらその時点で終了。0 = 無制限 */
  budgetYen: number;
  /** コンプリート：大当りの払い出し合計がこの数に達したら遊技終了。0 = なし */
  completeLimit: number;
  /** 当りの後、連チャンが終わって通常時に戻った時点で終了する */
  stopAfterChain: boolean;
}

export const LEND_YEN_PER_BALL = 4;
export const BALLS_PER_1000_YEN = 1000 / LEND_YEN_PER_BALL;

export const DEFAULT_CONFIG: PlayConfig = {
  spinsPer1000Yen: 17,
  exchangeBallsPer100Yen: 28,
  useHeldBalls: true,
  netPayoutRatio: 14 / 15,
  rightBallsPerSpin: 0,
  budgetYen: 0,
  completeLimit: 95000,
  stopAfterChain: true,
};
