import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Session } from '../engine/session';
import type { PlayConfig } from '../engine/types';
import type { SpinResult } from '../engine/machine';
import { ConfigForm } from './ConfigForm';
import { balls, num, plainYen, signedBalls, yen } from './format';
import { spec } from './spec';

const SPEEDS = [
  { label: 'ゆっくり', ms: 400, perTick: 1 },
  { label: '普通', ms: 80, perTick: 1 },
  { label: '高速', ms: 30, perTick: 20 },
];

/** 当りを止める位置まで一気に回すときの上限（暴走防止） */
const SKIP_LIMIT = 50_000;

export function PlayView({ config, setConfig }: { config: PlayConfig; setConfig: (c: PlayConfig) => void }) {
  const [seed, setSeed] = useState(() => (Math.random() * 2 ** 32) >>> 0);
  const session = useMemo(() => new Session(spec, config, seed), [config, seed]);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [last, setLast] = useState<SpinResult | null>(null);
  const [auto, setAuto] = useState(false);
  const [speed, setSpeed] = useState(1);
  const timer = useRef<number | null>(null);

  useEffect(() => setLast(null), [session]);

  const step = (n: number) => {
    let r: SpinResult | null = null;
    for (let i = 0; i < n; i++) {
      const x = session.spin();
      if (!x) break; // 予算終了
      r = x;
      if (r.hit) break; // 当りはまとめて流さず、その回転で止めて表示する
    }
    if (r) setLast(r);
    if (session.ended) setAuto(false);
    rerender();
  };

  const skipToHit = () => {
    let r: SpinResult | null = null;
    for (let i = 0; i < SKIP_LIMIT; i++) {
      const x = session.spin();
      if (!x) break;
      r = x;
      if (r.hit) break;
    }
    if (r) setLast(r);
    rerender();
  };

  useEffect(() => {
    if (!auto) return;
    const sp = SPEEDS[speed];
    timer.current = window.setInterval(() => step(sp.perTick), sp.ms);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, speed, session]);

  const m = session.machine;
  const st = m.stateSpec;
  const remaining = m.remaining;
  const recentHits = session.hits.slice(-30).reverse();
  const ended = session.ended;
  const budget = config.budgetYen;
  const limit = config.completeLimit;

  return (
    <div className="play">
      <section className={`machine state-${m.state}`}>
        <div className="state-badge">
          <span className="shoot">{st.shoot === 'left' ? '左打ち' : '右打ち'}</span>
          <strong>{st.label}</strong>
          {remaining !== null && <span className="remain">残り {remaining} 回転</span>}
        </div>
        {budget > 0 && (
          <div className="budget">
            <span>予算 {plainYen(budget)}</span>
            <div className="budget-bar">
              <div style={{ width: `${Math.min(100, (session.cash / budget) * 100)}%` }} />
            </div>
            <span>残り {plainYen(Math.max(0, budget - session.cash))}</span>
          </div>
        )}
        {limit > 0 && (
          <div className="budget complete">
            <span>払い出し</span>
            <div className="budget-bar">
              <div style={{ width: `${Math.min(100, (session.totalPayout / limit) * 100)}%` }} />
            </div>
            <span>
              {num(session.totalPayout)} / {num(limit)}個
            </span>
          </div>
        )}
        <div className={`reel ${session.completed ? 'completed' : ended ? 'ended' : last?.hit ? 'hit' : ''}`} aria-live="polite">
          {session.completed ? (
            <>
              <span className="complete-title">COMPLETE</span>
              <span>払い出し {num(limit)}個に到達。遊技終了です</span>
              <span className={`end-profit ${session.profit >= 0 ? 'pos' : 'neg'}`}>収支 {yen(session.profit)}</span>
              <span className="muted small">
                通常時 {num(session.normalSpins)} 回転・初当り {session.firstHits} 回・大当り {session.hits.length} 回
              </span>
            </>
          ) : session.chainDone ? (
            <>
              <span className="end-title done">終了</span>
              <span>連チャンが終わり、通常時に戻りました</span>
              <span className={`end-profit ${session.profit >= 0 ? 'pos' : 'neg'}`}>収支 {yen(session.profit)}</span>
              <span className="muted small">
                初当りまで {num(session.normalSpins)} 回転・大当り {session.hits.length} 回・払い出し {num(session.totalPayout)}個
              </span>
            </>
          ) : ended ? (
            <>
              <span className="end-title">終了</span>
              <span>予算 {plainYen(budget)} を使い切りました</span>
              <span className={`end-profit ${session.profit >= 0 ? 'pos' : 'neg'}`}>収支 {yen(session.profit)}</span>
              <span className="muted small">通常時 {num(session.normalSpins)} 回転・初当り {session.firstHits} 回</span>
            </>
          ) : last === null ? (
            <span className="idle">回して開始</span>
          ) : last.hit ? (
            <>
              <span className="hit-title">大当り</span>
              <span className="hit-label">{last.hit.label}</span>
              <span className="hit-payout">約{num(last.hit.payout)}個</span>
              <span className="hit-next">→ {spec.states[last.hit.next].label}</span>
            </>
          ) : last.exhausted ? (
            <span className="miss">{spec.states[last.state].label} 終了</span>
          ) : (
            <span className="miss">ハズレ</span>
          )}
        </div>
        <div className="buttons">
          <button className="primary" onClick={() => step(1)} disabled={auto || ended}>
            1回転
          </button>
          <button onClick={() => step(10)} disabled={auto || ended}>
            10回転
          </button>
          <button onClick={skipToHit} disabled={auto || ended}>
            当りまで
          </button>
          <button className={auto ? 'active' : ''} onClick={() => setAuto((a) => !a)} disabled={ended}>
            {auto ? '停止' : 'オート'}
          </button>
          {ended && (
            <button className="primary" onClick={() => setSeed((Math.random() * 2 ** 32) >>> 0)}>
              もう一度打つ
            </button>
          )}
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="オートの速さ">
            {SPEEDS.map((s, i) => (
              <option key={s.label} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="counters">
        <Counter label="通常時回転数" value={num(session.normalSpins)} />
        <Counter label="現在のハマり" value={`${num(session.sinceHit)}回転`} />
        <Counter label="初当り" value={`${session.firstHits}回`} sub={session.firstHits ? `1/${num(session.normalSpins / session.firstHits)}` : ''} />
        <Counter label="大当り合計" value={`${session.hits.length}回`} />
        <Counter label="投資" value={plainYen(session.cash)} />
        <Counter label="持ち玉" value={balls(session.held)} />
        <Counter label="差玉" value={signedBalls(session.diffBalls)} tone={session.diffBalls} />
        <Counter label="収支（精算時）" value={yen(session.profit)} tone={session.profit} />
      </section>

      <section className="history">
        <h3>当り履歴（新しい順・最大30件）</h3>
        {recentHits.length === 0 ? (
          <p className="muted">まだ当りはありません。</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>回転</th>
                <th>状態</th>
                <th>当り</th>
                <th>出玉</th>
                <th>次</th>
              </tr>
            </thead>
            <tbody>
              {recentHits.map((h) => (
                <tr key={h.no} className={h.first ? 'first' : ''}>
                  <td>{h.no}</td>
                  <td>{h.spinsSinceHit}</td>
                  <td>{h.stateLabel}</td>
                  <td>{h.label}</td>
                  <td>{num(h.payout)}</td>
                  <td>{h.nextLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h3>条件</h3>
        <ConfigForm config={config} onChange={setConfig} disabled={auto} />
        <button
          onClick={() => {
            setAuto(false);
            setSeed((Math.random() * 2 ** 32) >>> 0);
          }}
        >
          リセット（新しい台で打ち直す）
        </button>
        <p className="muted small">条件を変えると台がリセットされます。</p>
      </section>
    </div>
  );
}

function Counter({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: number }) {
  return (
    <div className="counter">
      <span className="c-label">{label}</span>
      <span className={`c-value ${tone === undefined ? '' : tone > 0 ? 'pos' : tone < 0 ? 'neg' : ''}`}>{value}</span>
      {sub && <span className="c-sub">{sub}</span>}
    </div>
  );
}
