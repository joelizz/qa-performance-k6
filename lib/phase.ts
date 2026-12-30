import exec from 'k6/execution';

/**
 * Tags every metric of this iteration with the moment of the test it started in, so thresholds
 * can judge one moment alone (after the spike, or the end of a long run).
 */
export function tagPhase(phases: [name: string, untilSeconds: number][]): void {
  const elapsed = (Date.now() - exec.scenario.startTime) / 1000;
  const phase = phases.find(([, until]) => elapsed < until) ?? phases[phases.length - 1];
  exec.vu.metrics.tags.phase = phase[0];
}

/** "30s", "2m" or "1h" to seconds. */
export function seconds(duration: string): number {
  const match = /^(\d+)(s|m|h)$/.exec(duration);
  if (!match) throw new Error(`Duration must look like 30s, 2m or 1h, got "${duration}"`);
  return Number(match[1]) * { s: 1, m: 60, h: 3600 }[match[2] as 's' | 'm' | 'h'];
}
