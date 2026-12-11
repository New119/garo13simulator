import spec from '../specs/e-garo13.json';
import type { MachineSpec } from '../engine/types';
import { simulate, type SimRequest } from '../stats/simulate';

self.onmessage = (e: MessageEvent<SimRequest>) => {
  const result = simulate(spec as MachineSpec, e.data, (done) => {
    self.postMessage({ type: 'progress', done });
  });
  self.postMessage({ type: 'done', result });
};
