import { Session } from '../engine/session';
import type { MachineSpec, PlayConfig } from '../engine/types';

export interface SimRequest {
  config: PlayConfig;
  /** 試行日数 */
  days: number;
  /** 1 日あたりの通常時回転数 */
  normalSpinsPerDay: number;
  seed: number;
  /** スランプグラフを記録する日数 */
  slumpDays: number;
}

export interface DayResult {
  profit: number;
  cash: number;
  diffBalls: number;
  firstHits: number;
  hits: number;
  maxHamari: number;
  /** 予算を使い切って終了した日か */
  busted: boolean;
  /** コンプリートで終了した日か */
  completed: boolean;
  /** 連チャン終了で通常時に戻って終了した日か */
  chainDone: boolean;
  normalSpins: number;
}

export interface SimResult {
  days: DayResult[];
  /** 記録した日のスランプ（差玉の推移。間引き済み） */
  slumps: { spin: number; diff: number }[][];
  /** 初当り 1 回あたり（通常時に戻るまで）の大当り回数の分布 */
  chainCounts: number[];
  /** 初当り 1 回あたり（通常時に戻るまで）の払い出しの合計 */
  chainPayouts: number[];
  /** 初当りまでの通常時回転数 */
  firstHitSpins: number[];
  totals: {
    normalSpins: number;
    totalSpins: number;
    firstHits: number;
    ltEntriesFromFirst: number;
    hits: number;
    payout: number;
    elapsedMs: number;
  };
}

const SLUMP_POINTS = 400;

/**
 * 1 日 = 通常時回転数が規定数に達し、通常時に戻った時点で終了（連チャン中はやめない）。
 * 日ごとに台をリセットする。
 */
export function simulate(spec: MachineSpec, req: SimRequest, onProgress?: (done: number) => void): SimResult {
  const t0 = performance.now();
  const days: DayResult[] = [];
  const slumps: SimResult['slumps'] = [];
  const chainCounts: number[] = [];
  const chainPayouts: number[] = [];
  const firstHitSpins: number[] = [];
  const totals = { normalSpins: 0, totalSpins: 0, firstHits: 0, ltEntriesFromFirst: 0, hits: 0, payout: 0, elapsedMs: 0 };
  const normal = spec.initialState;

  for (let d = 0; d < req.days; d++) {
    const s = new Session(spec, req.config, (req.seed + Math.imul(d, 0x9e3779b1)) >>> 0);
    const record = d < req.slumpDays;
    const slump: { spin: number; diff: number }[] = [];
    const step = Math.max(1, Math.floor(req.normalSpinsPerDay / SLUMP_POINTS));
    let chainHits = 0;
    let chainPayout = 0;
    let inChain = false;

    while (s.normalSpins < req.normalSpinsPerDay || s.machine.state !== normal) {
      const before = s.sinceHit;
      const r = s.spin();
      if (!r) break; // 予算を使い切った
      if (r.hit) {
        if (r.state === normal) {
          firstHitSpins.push(before + 1);
          if (inChain) {
            chainCounts.push(chainHits);
            chainPayouts.push(chainPayout);
          }
          inChain = true;
          chainHits = 0;
          chainPayout = 0;
        }
        chainHits++;
        chainPayout += r.hit.payout;
      }
      if (s.completed) break; // コンプリート
      if (inChain && r.nextState === normal) {
        chainCounts.push(chainHits);
        chainPayouts.push(chainPayout);
        inChain = false;
      }
      if (record && (s.totalSpins % step === 0 || r.hit)) {
        slump.push({ spin: s.totalSpins, diff: s.diffBalls });
      }
    }
    if (inChain) {
      // 予算切れ・コンプリートで連チャン途中に終わった場合
      chainCounts.push(chainHits);
      chainPayouts.push(chainPayout);
    }
    if (record) {
      slump.push({ spin: s.totalSpins, diff: s.diffBalls });
      slumps.push(slump);
    }

    days.push({
      profit: s.profit,
      cash: s.cash,
      diffBalls: s.diffBalls,
      firstHits: s.firstHits,
      hits: s.hits.length,
      maxHamari: s.maxHamari,
      busted: s.busted,
      completed: s.completed,
      chainDone: s.chainDone,
      normalSpins: s.normalSpins,
    });
    totals.normalSpins += s.normalSpins;
    totals.totalSpins += s.totalSpins;
    totals.firstHits += s.firstHits;
    totals.ltEntriesFromFirst += s.ltEntries;
    totals.hits += s.hits.length;
    totals.payout += s.totalPayout;
    if (onProgress && (d + 1) % 50 === 0) onProgress(d + 1);
  }
  totals.elapsedMs = performance.now() - t0;
  return { days, slumps, chainCounts, chainPayouts, firstHitSpins, totals };
}

export interface Summary {
  mean: number;
  median: number;
  min: number;
  max: number;
  stdev: number;
  winRate: number;
}

export function summarize(values: number[]): Summary {
  if (values.length === 0) return { mean: 0, median: 0, min: 0, max: 0, stdev: 0, winRate: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = sorted.reduce((a, b) => a + b, 0) / n;
  const variance = sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return {
    mean,
    median,
    min: sorted[0],
    max: sorted[n - 1],
    stdev: Math.sqrt(variance),
    winRate: sorted.filter((v) => v > 0).length / n,
  };
}

export interface Bin {
  from: number;
  to: number;
  count: number;
}

export function histogram(values: number[], bins = 30, range?: [number, number]): Bin[] {
  if (values.length === 0) return [];
  const lo = range?.[0] ?? Math.min(...values);
  const hi = range?.[1] ?? Math.max(...values);
  const width = (hi - lo) / bins || 1;
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, count: 0 }));
  for (const v of values) {
    const i = Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / width)));
    out[i].count++;
  }
  return out;
}
