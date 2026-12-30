// Stress: how far can it go, and what breaks first? Traffic grows in steps above the expected.
import type { Options } from 'k6/options';
import { envNumber, envText } from '../lib/config.ts';
import { journey } from '../lib/flow.ts';
import { seconds, tagPhase } from '../lib/phase.ts';
import { TREND_STATS, summary } from '../lib/summary.ts';
import { ROUTES } from '../lib/thresholds.ts';

const peak = envNumber('STRESS_PEAK_RATE', 80);
const step = envText('STRESS_STEP', '20s');
// Visits per second of each step.
const steps = [0.25, 0.5, 0.75, 1].map((share) => Math.round(peak * share));
// Steps the API must handle. The ones above only show where and how it breaks.
const required = envNumber('STRESS_REQUIRED_STEPS', 1);
const RAMP_SECONDS = 3;

const limits: Record<string, string[]> = {
  // Valid for every step: it may get slow, but it must not answer with errors.
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
};
steps.forEach((_, index) => {
  const tag = `{phase:step_${index + 1}}`;
  const gate = index < required;
  // A limit nobody reaches: it is there only so the summary prints that step.
  limits[`http_req_duration${tag}`] = [`p(95)<${gate ? envNumber('P95_MS', 1000) : 600000}`];
  limits[`order_confirmation_time${tag}`] = [`p(95)<${gate ? 4000 : 600000}`];
});
for (const route of ROUTES) limits[`http_req_duration{name:${route}}`] = ['p(95)<600000'];

export const options: Options = {
  scenarios: {
    stress: {
      // Open model: new visits keep arriving even if the API gets slow, as real customers do.
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: envNumber('MAX_VUS', 400),
      stages: [
        // Each step goes up fast and then holds, so the summary reflects stable levels.
        ...steps.flatMap((target) => [
          { duration: `${RAMP_SECONDS}s`, target },
          { duration: step, target },
        ]),
        { duration: '5s', target: 0 },
      ],
    },
  },
  thresholds: limits,
  summaryTrendStats: TREND_STATS,
};

export default function () {
  const stepSeconds = RAMP_SECONDS + seconds(step);
  tagPhase(steps.map((_, index) => [`step_${index + 1}`, (index + 1) * stepSeconds]));
  journey();
}

export const handleSummary = summary('stress');
