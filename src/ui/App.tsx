import { useState } from 'react';
import { DEFAULT_CONFIG, type PlayConfig } from '../engine/types';
import { PlayView } from './PlayView';
import { SimView } from './SimView';
import { SpecView } from './SpecView';
import { spec } from './spec';

const TABS = [
  { id: 'play', label: '遊技' },
  { id: 'sim', label: 'シミュレーション' },
  { id: 'spec', label: 'スペック・理論値' },
] as const;

type Tab = (typeof TABS)[number]['id'];

export function App() {
  const [tab, setTab] = useState<Tab>('play');
  const [config, setConfig] = useState<PlayConfig>(DEFAULT_CONFIG);

  return (
    <div className="app">
      <header>
        <h1>
          {spec.name}
          <span>確率シミュレーター（非公式）</span>
        </h1>
        <nav>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab selected' : 'tab'} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'play' && <PlayView config={config} setConfig={setConfig} />}
        {tab === 'sim' && <SimView config={config} setConfig={setConfig} />}
        {tab === 'spec' && <SpecView config={config} />}
      </main>
      <footer>
        <p>
          本ツールは非公式のファン制作ツールで、メーカー・版権元とは関係ありません。公開スペック値をもとにした確率上の試算であり、実際の遊技結果や収支を保証するものではありません。
        </p>
        <p>パチンコは適度に楽しむ遊びです。のめり込みに注意しましょう。</p>
      </footer>
    </div>
  );
}
