import type { PlayConfig } from '../engine/types';
import { computeBorder, EXCHANGE_OPTIONS } from '../stats/theory';
import { num, pct } from './format';
import { spec, theory } from './spec';

export function SpecView({ config }: { config: PlayConfig }) {
  const byId = Object.fromEntries(theory.states.map((s) => [s.id, s]));
  return (
    <div className="spec">
      <section>
        <h3>状態ごとの性能</h3>
        <table>
          <thead>
            <tr>
              <th>状態</th>
              <th>打ち方</th>
              <th>回数</th>
              <th>大当り確率</th>
              <th>回数内に当たる確率</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(spec.states).map(([id, st]) => (
              <tr key={id}>
                <td>{st.label}</td>
                <td>{st.shoot === 'left' ? '左打ち' : '右打ち'}</td>
                <td>{st.spins === null ? '—' : `${st.spins}回転`}</td>
                <td>1/{num(1 / byId[id].prob, 1)}</td>
                <td>{st.spins === null ? '—' : pct(byId[id].hitWithin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>大当り振り分け（払い出し出玉）</h3>
        {Object.entries(spec.states).map(([id, st]) => (
          <div key={id}>
            <h4>{st.label}</h4>
            <table>
              <thead>
                <tr>
                  <th>当り</th>
                  <th>確率</th>
                  <th>出玉</th>
                  <th>割合</th>
                  <th>次の状態</th>
                </tr>
              </thead>
              <tbody>
                {st.lotteries.flatMap((l) => {
                  const total = l.outcomes.reduce((a, o) => a + o.weight, 0);
                  return l.outcomes.map((o, i) => (
                    <tr key={`${l.id}-${i}`}>
                      <td>{o.label}</td>
                      <td className="nw">{i === 0 ? `1/${num(l.odds, 1)}` : ''}</td>
                      <td className="nw">約{num(o.payout)}個</td>
                      <td>{pct(o.weight / total)}</td>
                      <td>{spec.states[o.next].label}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <section>
        <h3>理論値（計算値）</h3>
        <table>
          <tbody>
            <tr>
              <th>トータル大当り確率</th>
              <td>1/{num(theory.normalOdds, 1)}</td>
            </tr>
            <tr>
              <th>初当りから LT に直行する割合</th>
              <td>{pct(theory.firstHitNext.lt ?? 0)}</td>
            </tr>
            <tr>
              <th>初当り1回あたりの期待出玉（払い出し）</th>
              <td>約{num(theory.perFirstHit.payout)}個</td>
            </tr>
            <tr>
              <th>初当り1回あたりの期待大当り回数</th>
              <td>{num(theory.perFirstHit.hits, 2)}回</td>
            </tr>
            <tr>
              <th>玖千ノ宴に入ったときの期待出玉</th>
              <td>約{num(byId.kyusen.value.payout)}個</td>
            </tr>
            <tr>
              <th>LTに入ったときの期待出玉（その後の玖千ノ宴を含む）</th>
              <td>約{num(byId.lt.value.payout)}個</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>ボーダーライン（1,000円あたり回転数・現金投資のみ）</h3>
        <table>
          <thead>
            <tr>
              <th>交換率</th>
              <th>ボーダー</th>
            </tr>
          </thead>
          <tbody>
            {EXCHANGE_OPTIONS.map((o) => (
              <tr key={o.value}>
                <td>{o.label}</td>
                <td>{num(computeBorder(theory, config, o.value).spinsPer1000Yen, 1)}回転</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          純増率 {pct(config.netPayoutRatio)}、右打ち中の増減 {config.rightBallsPerSpin}個/回転 で計算しています（「詳細設定」で変更できます）。
          保留や電サポ中の細かな玉の増減は簡略化しているため、実際のボーダーとは差が出ます。
        </p>
      </section>

      <section>
        <h3>データについて</h3>
        <p className="small">出典：{spec.source}</p>
        <ul className="small">
          {spec.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
