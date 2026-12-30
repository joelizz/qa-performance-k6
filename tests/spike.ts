// Spike: does it survive a sudden jump, and does it come back to normal afterwards?
import type { Options } from 'k6/options';
import { envNumber, envText } from '../lib/config.ts';
import { journey } from '../lib/flow.ts';
import { seconds, tagPhase } from '../lib/phase.ts';
import { TREND_STATS, summary } from '../lib/summary.ts';
import { thresholds } from '../lib/thresholds.ts';

const base = envNumber('SPIKE_BASE_RATE', 5);
const peak = envNumber('SPIKE_PEAK_RATE', 30);
const before = envText('SPIKE_BEFORE', '10s');
const hold = envText('SPIKE_HOLD', '15s');
const after = envText('SPIKE_AFTER', '20s');
const JUMP = '2s';

const peakEnds = seconds(before) + 2 * seconds(JUMP) + seconds(hold);
// The first seconds after the fall still carry visits that started during the peak.
const SETTLE_SECONDS = 5;

export const options: Options = {
  scenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: base,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: envNumber('MAX_VUS', 400),
      stages: [
        { duration: before, target: base },
        { duration: JUMP, target: peak },
        { duration: hold, target: peak },
        { duration: JUMP, target: base },
        { duration: after, target: base },
      ],
    },
  },
  thresholds: {
    ...thresholds(1500),
    // The real question of a spike: after it, is the latency back to normal?
    'http_req_duration{phase:recovery}': [`p(95)<${envNumber('RECOVERY_P95_MS', 500)}`],
    'http_req_duration{phase:peak}': [`p(95)<${envNumber('P95_MS', 1500)}`],
    dropped_iterations: ['count<50'],
  },
  summaryTrendStats: TREND_STATS,
};

export default function () {
  tagPhase([
    ['before', seconds(before)],
    ['peak', peakEnds],
    ['settling', peakEnds + SETTLE_SECONDS],
    ['recovery', Infinity],
  ]);
  journey();
}

export const handleSummary = summary('spike');
