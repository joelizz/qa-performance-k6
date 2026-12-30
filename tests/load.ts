// Load: does the API meet the target with the expected number of users?
import type { Options } from 'k6/options';
import { envNumber, envText } from '../lib/config.ts';
import { journey } from '../lib/flow.ts';
import { TREND_STATS, summary } from '../lib/summary.ts';
import { thresholds } from '../lib/thresholds.ts';

const users = envNumber('LOAD_VUS', 20);
const ramp = envText('LOAD_RAMP', '10s');

export const options: Options = {
  scenarios: {
    load: {
      // Closed model: the question is about a number of people using the shop at once.
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: ramp, target: users },
        { duration: envText('LOAD_DURATION', '40s'), target: users },
        { duration: ramp, target: 0 },
      ],
    },
  },
  thresholds: thresholds(500),
  summaryTrendStats: TREND_STATS,
};

export default function () {
  journey({ thinkSeconds: envNumber('THINK_SECONDS', 1) });
}

export const handleSummary = summary('load');
