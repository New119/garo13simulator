import { describe, expect, it } from 'vitest';
import specJson from '../src/specs/e-garo13.json';
import { Machine } from '../src/engine/machine';
import { Rng } from '../src/engine/rng';
import { Session } from '../src/engine/session';
import { DEFAULT_CONFIG, type MachineSpec } from '../src/engine/types';
import { computeBorder, computeTheory } from '../src/stats/theory';
import { simulate } from '../src/stats/simulate';

const spec = specJson as MachineSpec;

describe('Rng', () => {
  it('同じシードなら同じ列になる', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
  it('[0,1) に収まり平均が 0.5 付近', () => {
    const r = new Rng(1);
    let sum = 0;
    for (let i = 0; i < 100000; i++) {
      const x = r.next();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      sum += x;
    }
    expect(sum / 100000).toBeCloseTo(0.5, 2);
  });
});

describe('理論値', () => {
  const t = computeTheory(spec);
  const st = Object.fromEntries(t.states.map((s) => [s.id, s]));

  it('トータル大当り確率は約 1/349', () => {
    expect(t.normalOdds).toBeGreaterThan(348);
    expect(t.normalOdds).toBeLessThan(350);
  });
  it('LT 連チャン率 約 75%、玖千ノ宴 期待度 約 18%', () => {
    expect(st.lt.hitWithin).toBeCloseTo(0.747, 2);
    expect(st.kyusen.hitWithin).toBeCloseTo(0.1825, 3);
  });
  it('初当り 1 回あたりの期待払い出しは企画書の試算（約 6,850 個）と一致', () => {
    expect(t.perFirstHit.payout).toBeGreaterThan(6800);
    expect(t.perFirstHit.payout).toBeLessThan(6900);
  });
  it('ボーダーは交換率が下がるほど高くなる', () => {
    const b25 = computeBorder(t, DEFAULT_CONFIG, 25).spinsPer1000Yen;
    const b28 = computeBorder(t, DEFAULT_CONFIG, 28).spinsPer1000Yen;
    expect(b28).toBeGreaterThan(b25);
  });
});

describe('Machine（長期試行で理論値に収束）', () => {
  it('通常時の大当り確率・LT 継続率・玖千ノ宴の当選率', () => {
    const m = new Machine(spec, new Rng(2026));
    const count: Record<string, { spins: number; hits: number; stays: number; wins: number }> = {};
    for (const id of Object.keys(spec.states)) count[id] = { spins: 0, hits: 0, stays: 0, wins: 0 };
    for (let i = 0; i < 20_000_000; i++) {
      const r = m.spin();
      const c = count[r.state];
      c.spins++;
      if (r.hit) c.hits++;
      if (r.spinInState === 1) c.stays++;
      if (r.hit && r.state !== 'normal') c.wins++;
    }
    expect(count.normal.spins / count.normal.hits).toBeGreaterThan(349 * 0.98);
    expect(count.normal.spins / count.normal.hits).toBeLessThan(349 * 1.02);
    // 1 回の滞在で当たる割合
    expect(count.lt.wins / count.lt.stays).toBeCloseTo(0.747, 2);
    expect(count.kyusen.wins / count.kyusen.stays).toBeCloseTo(0.1825, 2);
  });
});

describe('Session / simulate', () => {
  it('同じシードなら同じ収支になる', () => {
    const a = new Session(spec, DEFAULT_CONFIG, 7);
    const b = new Session(spec, DEFAULT_CONFIG, 7);
    for (let i = 0; i < 5000; i++) {
      a.spin();
      b.spin();
    }
    expect(a.profit).toBe(b.profit);
    expect(a.hits.length).toBe(b.hits.length);
  });

  it('予算を超えて投資しない（持ち玉あり・なし）', () => {
    for (const useHeldBalls of [true, false]) {
      for (let seed = 0; seed < 50; seed++) {
        const s = new Session(spec, { ...DEFAULT_CONFIG, useHeldBalls, budgetYen: 20000 }, seed);
        for (let i = 0; i < 20000 && !s.busted; i++) s.spin();
        expect(s.cash).toBeLessThanOrEqual(20000);
        if (s.busted) expect(s.spin()).toBeNull();
      }
    }
  });

  it('払い出し合計が上限に達したらコンプリートで終了し、上限を超えない', () => {
    let completedCount = 0;
    for (let seed = 0; seed < 300; seed++) {
      const s = new Session(spec, { ...DEFAULT_CONFIG, completeLimit: 30000 }, seed);
      for (let i = 0; i < 30000 && !s.ended; i++) s.spin();
      expect(s.totalPayout).toBeLessThanOrEqual(30000);
      if (s.completed) {
        completedCount++;
        expect(s.totalPayout).toBe(30000);
        expect(s.spin()).toBeNull();
      }
    }
    expect(completedCount).toBeGreaterThan(0);
  });

  it('当り後に通常時へ戻ったら終了する', () => {
    for (let seed = 0; seed < 100; seed++) {
      const s = new Session(spec, { ...DEFAULT_CONFIG, stopAfterChain: true, completeLimit: 0 }, seed);
      for (let i = 0; i < 100000 && !s.ended; i++) s.spin();
      expect(s.chainDone).toBe(true);
      expect(s.firstHits).toBe(1);
      expect(s.machine.state).toBe('normal');
      expect(s.spin()).toBeNull();
    }
  });

  it('予算ありの1日は、予算到達で途中終了する日がある', () => {
    const r = simulate(spec, { config: { ...DEFAULT_CONFIG, budgetYen: 10000, stopAfterChain: false }, days: 200, normalSpinsPerDay: 3000, seed: 5, slumpDays: 0 });
    expect(r.days.some((d) => d.busted)).toBe(true);
    for (const d of r.days) {
      expect(d.cash).toBeLessThanOrEqual(10000);
      if (d.busted) expect(d.profit).toBeGreaterThanOrEqual(-10000);
    }
  });

  it('初当り 1 回あたりの払い出しが理論値に近い', () => {
    const t = computeTheory(spec);
    const r = simulate(spec, { config: { ...DEFAULT_CONFIG, completeLimit: 0, stopAfterChain: false }, days: 2000, normalSpinsPerDay: 3000, seed: 1, slumpDays: 0 });
    const perFirst = r.totals.payout / r.totals.firstHits;
    expect(Math.abs(perFirst / t.perFirstHit.payout - 1)).toBeLessThan(0.03);
  });

  it('現金のみ・ボーダー丁度なら平均収支はほぼ 0', () => {
    const t = computeTheory(spec);
    const cfg = { ...DEFAULT_CONFIG, useHeldBalls: false, exchangeBallsPer100Yen: 25, completeLimit: 0, stopAfterChain: false };
    const border = computeBorder(t, cfg, 25).spinsPer1000Yen;
    const r = simulate(spec, { config: { ...cfg, spinsPer1000Yen: border }, days: 4000, normalSpinsPerDay: 3000, seed: 3, slumpDays: 0 });
    const invest = r.days.reduce((a, d) => a + d.cash, 0);
    const profit = r.days.reduce((a, d) => a + d.profit, 0);
    expect(Math.abs(profit / invest)).toBeLessThan(0.03);
  });
});
