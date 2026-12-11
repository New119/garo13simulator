import specJson from '../specs/e-garo13.json';
import type { MachineSpec } from '../engine/types';
import { computeTheory } from '../stats/theory';

export const spec = specJson as MachineSpec;
export const theory = computeTheory(spec);
