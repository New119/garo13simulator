export const yen = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(Math.round(v)).toLocaleString('ja-JP')}円`;
export const plainYen = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}円`;
export const balls = (v: number) => `${Math.round(v).toLocaleString('ja-JP')}個`;
export const signedBalls = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(Math.round(v)).toLocaleString('ja-JP')}個`;
export const num = (v: number, digits = 0) =>
  v.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`;
