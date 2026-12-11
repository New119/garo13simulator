import type { PlayConfig } from '../engine/types';
import { EXCHANGE_OPTIONS } from '../stats/theory';

export const COMPLETE_LIMIT = 95000;

const BUDGETS = [0, 10000, 20000, 30000, 50000, 70000, 100000, 150000, 200000];

interface Props {
  config: PlayConfig;
  onChange: (c: PlayConfig) => void;
  disabled?: boolean;
}

export function ConfigForm({ config, onChange, disabled }: Props) {
  const set = <K extends keyof PlayConfig>(k: K, v: PlayConfig[K]) => onChange({ ...config, [k]: v });
  return (
    <fieldset className="config" disabled={disabled}>
      <label>
        回転率（1,000円あたり）
        <input
          type="number"
          min={5}
          max={40}
          step={0.1}
          value={config.spinsPer1000Yen}
          onChange={(e) => set('spinsPer1000Yen', Math.max(1, Number(e.target.value) || 1))}
        />
      </label>
      <label>
        交換率
        <select value={config.exchangeBallsPer100Yen} onChange={(e) => set('exchangeBallsPer100Yen', Number(e.target.value))}>
          {EXCHANGE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        予算（投資の上限）
        <select value={BUDGETS.includes(config.budgetYen) ? config.budgetYen : -1} onChange={(e) => set('budgetYen', Number(e.target.value))}>
          {BUDGETS.map((b) => (
            <option key={b} value={b}>
              {b === 0 ? '無制限' : `${(b / 10000).toLocaleString('ja-JP')}万円で終了`}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={config.useHeldBalls} onChange={(e) => set('useHeldBalls', e.target.checked)} />
        持ち玉で遊技する
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={config.completeLimit > 0}
          onChange={(e) => set('completeLimit', e.target.checked ? COMPLETE_LIMIT : 0)}
        />
        コンプリート（払い出し {COMPLETE_LIMIT.toLocaleString('ja-JP')}個で遊技終了）
      </label>
      <label className="check">
        <input type="checkbox" checked={config.stopAfterChain} onChange={(e) => set('stopAfterChain', e.target.checked)} />
        当りの後、連チャンが終わって通常時に戻ったら終了
      </label>
      <details>
        <summary>詳細設定</summary>
        <label>
          払い出しの純増率（大当り中の打ち出しを差し引く）
          <input
            type="number"
            min={0.5}
            max={1}
            step={0.01}
            value={Number(config.netPayoutRatio.toFixed(3))}
            onChange={(e) => set('netPayoutRatio', Math.min(1, Math.max(0, Number(e.target.value))))}
          />
        </label>
        <label>
          右打ち中 1回転あたりの玉の増減
          <input
            type="number"
            min={-5}
            max={5}
            step={0.1}
            value={config.rightBallsPerSpin}
            onChange={(e) => set('rightBallsPerSpin', Number(e.target.value))}
          />
        </label>
      </details>
    </fieldset>
  );
}
