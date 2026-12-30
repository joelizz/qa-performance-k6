// Smoke: does the flow work at all? One user, a few visits. Run it before any heavier test.
import type { Options } from 'k6/options';
import { envNumber } from '../lib/config.ts';
import { journey } from '../lib/flow.ts';
import { TREND_STATS, summary } from '../lib/summary.ts';
import { thresholds } from '../lib/thresholds.ts';

export const options: Options = {
  scenarios: {
    smoke: {
      // A fixed number of visits, not a duration: the same work on any machine.
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: envNumber('SMOKE_ITERATIONS', 3),
    },
  },
  thresholds: { ...thresholds(500), checks: ['rate==1'], http_req_failed: ['rate==0'] },
  summaryTrendStats: TREND_STATS,
};

export default function () {
  journey({ replay: true });
}

export const handleSummary = summary('smoke');
