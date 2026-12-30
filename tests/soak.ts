// Soak: does it degrade over hours (memory, growing tables, leaked timers or connections)?
// The default duration only demonstrates the scenario. It cannot find a slow leak.
import type { Options } from 'k6/options';
import { envNumber, envText } from '../lib/config.ts';
import { journey } from '../lib/flow.ts';
import { seconds, tagPhase } from '../lib/phase.ts';
import { TREND_STATS, summary } from '../lib/summary.ts';
import { thresholds } from '../lib/thresholds.ts';

const rate = envNumber('SOAK_RATE', 5);
const duration = envText('SOAK_DURATION', '90s');
const third = seconds(duration) / 3;

export const options: Options = {
  scenarios: {
    soak: {
      // Constant traffic: any change between start and end comes from the system, not the test.
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration,
      preAllocatedVUs: 20,
      maxVUs: envNumber('MAX_VUS', 100),
    },
  },
  thresholds: {
    ...thresholds(500),
    // Same limit at both ends: a system that degrades passes the first and fails the last.
    'http_req_duration{phase:first}': [`p(95)<${envNumber('P95_MS', 500)}`],
    'http_req_duration{phase:last}': [`p(95)<${envNumber('P95_MS', 500)}`],
    dropped_iterations: ['count<1'],
  },
  summaryTrendStats: TREND_STATS,
};

export default function () {
  tagPhase([
    ['first', third],
    ['middle', 2 * third],
    ['last', Infinity],
  ]);
  journey();
}

export const handleSummary = summary('soak');
