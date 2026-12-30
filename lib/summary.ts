interface Metric {
  type: string;
  values: Record<string, number>;
  thresholds?: Record<string, { ok: boolean }>;
}

interface SummaryData {
  metrics: Record<string, Metric>;
  state: { testRunDurationMs: number };
}

/** Statistics computed for every time metric; used in the options of each scenario. */
export const TREND_STATS = ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'];

const ms = (value: number) => `${value.toFixed(1)} ms`;

function toText(name: string, { metrics, state }: SummaryData): string {
  const value = (metric: string, key: string) => metrics[metric]?.values[key] ?? 0;
  const lines = [
    `Scenario: ${name}`,
    `Duration: ${(state.testRunDurationMs / 1000).toFixed(1)} s`,
    `Requests: ${value('http_reqs', 'count')} (${value('http_reqs', 'rate').toFixed(1)}/s)`,
    `Iterations: ${value('iterations', 'count')}`,
    `Dropped iterations: ${value('dropped_iterations', 'count')}`,
    `Peak virtual users: ${value('vus_max', 'max')}`,
    `Failed requests: ${(value('http_req_failed', 'rate') * 100).toFixed(2)} %`,
    `Checks passed: ${(value('checks', 'rate') * 100).toFixed(2)} %`,
    '',
    'Times (median / p95 / p99 / max)',
  ];
  const names = Object.keys(metrics).sort();
  for (const metric of names) {
    if (!/^(http_req_duration|order_confirmation_time)/.test(metric)) continue;
    const v = metrics[metric].values;
    lines.push(`  ${metric}: ${ms(v.med)} / ${ms(v['p(95)'])} / ${ms(v['p(99)'])} / ${ms(v.max)}`);
  }
  lines.push('', 'Thresholds');
  for (const metric of names) {
    for (const [expression, { ok }] of Object.entries(metrics[metric].thresholds ?? {})) {
      lines.push(`  ${ok ? 'PASS' : 'FAIL'}  ${metric}  ${expression}`);
    }
  }
  return lines.join('\n') + '\n';
}

/** Builds the handleSummary of a scenario: screen, text file and JSON file. */
export function summary(name: string) {
  return (data: SummaryData) => {
    const text = toText(name, data);
    return {
      stdout: `\n${text}`,
      [`reports/${name}.txt`]: text,
      [`reports/${name}.json`]: JSON.stringify(data, null, 2),
    };
  };
}
