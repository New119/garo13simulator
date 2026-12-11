import type { Bin } from '../stats/simulate';

const W = 640;
const H = 240;
const PAD = { l: 56, r: 12, t: 12, b: 32 };

function niceTicks(lo: number, hi: number, count = 5): number[] {
  const span = hi - lo || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

const compact = (v: number) => {
  const a = Math.abs(v);
  if (a >= 10000) return `${(v / 10000).toFixed(a >= 100000 ? 0 : 1)}万`;
  return Math.round(v).toLocaleString('ja-JP');
};

interface HistProps {
  bins: Bin[];
  xLabel: string;
  /** 0 をまたぐ場合に負の棒を色分けする */
  signColor?: boolean;
}

export function Histogram({ bins, xLabel, signColor }: HistProps) {
  if (bins.length === 0) return null;
  const maxC = Math.max(...bins.map((b) => b.count), 1);
  const lo = bins[0].from;
  const hi = bins[bins.length - 1].to;
  const x = (v: number) => PAD.l + ((v - lo) / (hi - lo || 1)) * (W - PAD.l - PAD.r);
  const y = (c: number) => H - PAD.b - (c / maxC) * (H - PAD.t - PAD.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${xLabel}のヒストグラム`}>
      {niceTicks(0, maxC, 4).map((t) => (
        <g key={`y${t}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="grid" />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" className="tick">
            {t}
          </text>
        </g>
      ))}
      {bins.map((b, i) => (
        <rect
          key={i}
          x={x(b.from) + 0.5}
          y={y(b.count)}
          width={Math.max(0, x(b.to) - x(b.from) - 1)}
          height={H - PAD.b - y(b.count)}
          className={signColor ? ((b.from + b.to) / 2 < 0 ? 'bar neg' : 'bar pos') : 'bar'}
        >
          <title>
            {compact(b.from)}〜{compact(b.to)}：{b.count}
          </title>
        </rect>
      ))}
      {niceTicks(lo, hi, 6).map((t) => (
        <text key={`x${t}`} x={x(t)} y={H - PAD.b + 16} textAnchor="middle" className="tick">
          {compact(t)}
        </text>
      ))}
      <text x={W - PAD.r} y={H - 2} textAnchor="end" className="axis-label">
        {xLabel}
      </text>
    </svg>
  );
}

interface LineProps {
  series: { spin: number; diff: number }[][];
  highlight?: number;
}

export function SlumpChart({ series, highlight = 0 }: LineProps) {
  const all = series.flat();
  if (all.length === 0) return null;
  const maxX = Math.max(...all.map((p) => p.spin), 1);
  const minY = Math.min(0, ...all.map((p) => p.diff));
  const maxY = Math.max(0, ...all.map((p) => p.diff));
  const x = (v: number) => PAD.l + (v / maxX) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - ((v - minY) / (maxY - minY || 1)) * (H - PAD.t - PAD.b);
  const path = (s: { spin: number; diff: number }[]) =>
    s.map((p, i) => `${i ? 'L' : 'M'}${x(p.spin).toFixed(1)},${y(p.diff).toFixed(1)}`).join('');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="差玉の推移">
      {niceTicks(minY, maxY, 5).map((t) => (
        <g key={`y${t}`}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'zero' : 'grid'} />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" className="tick">
            {compact(t)}
          </text>
        </g>
      ))}
      {niceTicks(0, maxX, 6).map((t) => (
        <text key={`x${t}`} x={x(t)} y={H - PAD.b + 16} textAnchor="middle" className="tick">
          {compact(t)}
        </text>
      ))}
      {series.map((s, i) => (
        <path key={i} d={path(s)} className={i === highlight ? 'line main' : 'line sub'} />
      ))}
      <text x={W - PAD.r} y={H - 2} textAnchor="end" className="axis-label">
        総回転数
      </text>
      <text x={4} y={PAD.t + 4} className="axis-label">
        差玉
      </text>
    </svg>
  );
}
