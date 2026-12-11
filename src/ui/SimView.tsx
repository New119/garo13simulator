import { useEffect, useRef, useState } from 'react';
import type { PlayConfig } from '../engine/types';
import { histogram, summarize, type SimRequest, type SimResult } from '../stats/simulate';
import { expectedYenPerNormalSpin } from '../stats/theory';
import { ConfigForm } from './ConfigForm';
import { Histogram, SlumpChart } from './Charts';
import { num, pct, plainYen, yen } from './format';
import { theory } from './spec';

const DAY_OPTIONS = [100, 1000, 10000];

export function SimView({ config, setConfig }: { config: PlayConfig; setConfig: (c: PlayConfig) => void }) {
  const [days, setDays] = useState(1000);
  const [spinsPerDay, setSpinsPerDay] = useState(3000);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ req: SimRequest; res: SimResult } | null>(null);
  const [slumpIdx, setSlumpIdx] = useState(0);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const run = () => {
    worker.current?.terminate();
    const w = new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    const req: SimRequest = { config, days, normalSpinsPerDay: spinsPerDay, seed: (Math.random() * 2 ** 32) >>> 0, slumpDays: 10 };
    setRunning(true);
    setProgress(0);
    w.onmessage = (e) => {
      if (e.data.type === 'progress') setProgress(e.data.done);
      else if (e.data.type === 'done') {
        setResult({ req, res: e.data.result });
        setSlumpIdx(0);
        setRunning(false);
        w.terminate();
        worker.current = null;
      }
    };
    w.postMessage(req);
  };

  const cancel = () => {
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
  };

  const expected = expectedYenPerNormalSpin(theory, config) * spinsPerDay;

  return (
    <div className="sim">
      <section>
        <h3>条件</h3>
        <ConfigForm config={config} onChange={setConfig} disabled={running} />
        <fieldset className="config" disabled={running}>
          <label>
            1日あたりの通常時回転数
            <input type="number" min={100} max={20000} step={100} value={spinsPerDay} onChange={(e) => setSpinsPerDay(Math.max(100, Number(e.target.value) || 100))} />
          </label>
          <label>
            試行日数
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {DAY_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {num(d)}日
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <p className="muted small">
          1日は「通常時の回転数が規定数に達し、連チャンが終わって通常時に戻った時点」で終わりです。
          {config.budgetYen > 0 && <>予算 {plainYen(config.budgetYen)} を使い切った場合は、その時点（連チャン中でも）で終わります。</>}
          {config.stopAfterChain && <>当りの後、連チャンが終わって通常時に戻った時点でも終わります（当らなければ規定の回転数まで）。</>}
          {config.completeLimit > 0 && <>払い出しが {num(config.completeLimit)}個に達した場合も、その時点でコンプリートとして終わります。</>}
          {config.budgetYen === 0 && (
            <>
              理論上の1日の期待収支（現金投資のみ・コンプリートは考慮せず計算）：
              <strong className={expected >= 0 ? 'pos' : 'neg'}> {yen(expected)}</strong>
            </>
          )}
        </p>
        {running ? (
          <div className="run">
            <progress max={days} value={progress} />
            <button onClick={cancel}>中止</button>
          </div>
        ) : (
          <button className="primary" onClick={run}>
            シミュレーション開始
          </button>
        )}
      </section>

      {result && <SimResultView result={result} slumpIdx={slumpIdx} setSlumpIdx={setSlumpIdx} />}
    </div>
  );
}

function SimResultView({
  result: { req, res },
  slumpIdx,
  setSlumpIdx,
}: {
  result: { req: SimRequest; res: SimResult };
  slumpIdx: number;
  setSlumpIdx: (i: number) => void;
}) {
  const profits = res.days.map((d) => d.profit);
  const s = summarize(profits);
  const t = res.totals;
  const maxHamari = Math.max(...res.days.map((d) => d.maxHamari));
  const lo = Math.max(s.min, s.mean - 4 * s.stdev);
  const hi = Math.min(s.max, s.mean + 4 * s.stdev);
  const chainHist = countHistogram(res.chainCounts, 15);
  const fhSorted = [...res.firstHitSpins].sort((a, b) => a - b);
  const q = (p: number) => fhSorted[Math.min(fhSorted.length - 1, Math.floor(p * fhSorted.length))] ?? 0;

  return (
    <>
      <section>
        <h3>収支（{num(req.days)}日）</h3>
        <div className="stats">
          <Stat label="平均" value={yen(s.mean)} tone={s.mean} />
          <Stat label="中央値" value={yen(s.median)} tone={s.median} />
          <Stat label="勝率" value={pct(s.winRate)} />
          <Stat label="最大" value={yen(s.max)} tone={s.max} />
          <Stat label="最小" value={yen(s.min)} tone={s.min} />
          <Stat label="標準偏差" value={plainYen(s.stdev)} />
          <Stat label="合計" value={yen(profits.reduce((a, b) => a + b, 0))} />
          <Stat label="計算時間" value={`${(t.elapsedMs / 1000).toFixed(2)}秒`} />
        </div>
        {req.config.budgetYen > 0 && <BudgetStats req={req} res={res} />}
        {req.config.completeLimit > 0 && <CompleteStats req={req} res={res} />}
        {req.config.stopAfterChain && <ChainStopStats res={res} />}
        <Histogram bins={histogram(profits, 40, [lo, hi])} xLabel="1日の収支（円）" signColor />
      </section>

      <section>
        <h3>スランプグラフ（最初の{res.slumps.length}日）</h3>
        <div className="chips">
          {res.slumps.map((_, i) => (
            <button key={i} className={i === slumpIdx ? 'chip selected' : 'chip'} onClick={() => setSlumpIdx(i)}>
              {i + 1}日目 {yen(res.days[i].profit)}
            </button>
          ))}
        </div>
        <SlumpChart series={res.slumps} highlight={slumpIdx} />
      </section>

      <section>
        <h3>当りの実測値</h3>
        <div className="stats">
          <Stat label="初当り確率" value={`1/${num(t.normalSpins / Math.max(1, t.firstHits), 1)}`} sub={`理論 1/${num(theory.normalOdds, 1)}`} />
          <Stat
            label="初当りからのLT直行率"
            value={pct(t.ltEntriesFromFirst / Math.max(1, t.firstHits))}
            sub={`理論 ${pct(theory.firstHitNext.lt ?? 0)}`}
          />
          <Stat
            label="初当り1回の平均出玉"
            value={`${num(t.payout / Math.max(1, t.firstHits))}個`}
            sub={`理論 ${num(theory.perFirstHit.payout)}個`}
          />
          <Stat
            label="初当り1回の平均大当り数"
            value={`${num(t.hits / Math.max(1, t.firstHits), 2)}回`}
            sub={`理論 ${num(theory.perFirstHit.hits, 2)}回`}
          />
          <Stat label="最大ハマり" value={`${num(maxHamari)}回転`} />
          <Stat label="初当りまで（中央値）" value={`${num(q(0.5))}回転`} sub={`90%点 ${num(q(0.9))}回転`} />
        </div>
        <h4>初当り1回あたりの大当り回数（通常時に戻るまで）</h4>
        <Histogram bins={chainHist} xLabel="大当り回数" />
      </section>
    </>
  );
}

function ChainStopStats({ res }: { res: SimResult }) {
  const done = res.days.filter((d) => d.chainDone);
  const won = done.filter((d) => d.profit > 0);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const avgProfit = avg(done.map((d) => d.profit));
  return (
    <>
      <h4>当り → 連チャン終了で終了した回</h4>
      <div className="stats">
        <Stat label="連チャン終了で終わった回" value={pct(done.length / res.days.length)} sub={`${num(done.length)}回 / ${num(res.days.length)}回`} />
        <Stat label="その回の勝率" value={done.length ? pct(won.length / done.length) : '—'} />
        <Stat label="その回の平均収支" value={done.length ? yen(avgProfit) : '—'} tone={avgProfit} />
        <Stat label="その回の平均投資" value={done.length ? plainYen(avg(done.map((d) => d.cash))) : '—'} />
      </div>
    </>
  );
}

function CompleteStats({ req, res }: { req: SimRequest; res: SimResult }) {
  const done = res.days.filter((d) => d.completed);
  const avgSpins = done.length ? done.reduce((a, d) => a + d.normalSpins, 0) / done.length : 0;
  const avgProfit = done.length ? done.reduce((a, d) => a + d.profit, 0) / done.length : 0;
  return (
    <>
      <h4>コンプリート（払い出し {num(req.config.completeLimit)}個）で終了した日</h4>
      <div className="stats">
        <Stat label="コンプリートした日" value={pct(done.length / res.days.length, 2)} sub={`${num(done.length)}日 / ${num(res.days.length)}日`} />
        <Stat label="到達までの平均回転数" value={done.length ? `${num(avgSpins)}回転` : '—'} sub="通常時回転数" />
        <Stat label="コンプリート日の平均収支" value={done.length ? yen(avgProfit) : '—'} tone={avgProfit} />
      </div>
    </>
  );
}

function BudgetStats({ req, res }: { req: SimRequest; res: SimResult }) {
  const busted = res.days.filter((d) => d.busted);
  const finished = res.days.filter((d) => !d.busted);
  const avgSpins = busted.length ? busted.reduce((a, d) => a + d.normalSpins, 0) / busted.length : 0;
  return (
    <>
      <h4>予算 {plainYen(req.config.budgetYen)} で終了した日</h4>
      <div className="stats">
        <Stat label="予算を使い切った日" value={pct(busted.length / res.days.length)} sub={`${num(busted.length)}日 / ${num(res.days.length)}日`} />
        <Stat label="終了までの平均回転数" value={`${num(avgSpins)}回転`} sub="使い切った日の通常時回転数" />
        <Stat label="最後まで打てた日の勝率" value={finished.length ? pct(finished.filter((d) => d.profit > 0).length / finished.length) : '—'} sub={`${num(finished.length)}日`} />
        <Stat
          label="最後まで打てた日の平均収支"
          value={finished.length ? yen(finished.reduce((a, d) => a + d.profit, 0) / finished.length) : '—'}
          tone={finished.reduce((a, d) => a + d.profit, 0)}
        />
      </div>
    </>
  );
}

function countHistogram(values: number[], cap: number) {
  const counts = new Array(cap).fill(0);
  for (const v of values) counts[Math.min(cap, v) - 1]++;
  return counts.map((c, i) => ({ from: i + 0.5, to: i + 1.5, count: c }));
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: number }) {
  return (
    <div className="stat">
      <span className="c-label">{label}</span>
      <span className={`c-value ${tone === undefined ? '' : tone > 0 ? 'pos' : tone < 0 ? 'neg' : ''}`}>{value}</span>
      {sub && <span className="c-sub">{sub}</span>}
    </div>
  );
}
