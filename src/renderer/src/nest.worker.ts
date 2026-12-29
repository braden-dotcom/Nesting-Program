import { nestGroup } from '../../core/nest';
import type { Group, Settings, StockLength } from '../../core/types';

export interface NestRequest {
  jobs: { group: Group; stock: StockLength[] }[];
  settings: Settings;
}

self.onmessage = (e: MessageEvent<NestRequest>) => {
  const { jobs, settings } = e.data;
  for (const { group, stock } of jobs) {
    // Big groups have more to gain from a longer search.
    const budget = Math.min(1500, 60 + group.qty * 6);
    self.postMessage({ key: group.key, nest: nestGroup(group, stock, settings, budget) });
  }
  self.postMessage({ done: true });
};
