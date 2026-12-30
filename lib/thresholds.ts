import { envNumber } from './config.ts';

export const ROUTES = ['login', 'list_products', 'create_order', 'get_order'] as const;

/**
 * The acceptance criteria of a scenario. If any of them fails, k6 exits with code 99.
 * P95_MS replaces the latency limit, to prove that the criterion really fails a run.
 */
export function thresholds(p95Ms: number): Record<string, string[]> {
  const latency = [`p(95)<${envNumber('P95_MS', p95Ms)}`];
  const result: Record<string, string[]> = {
    http_req_duration: latency,
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    // Time the customer waits for the order; the app takes 1.5 s on purpose.
    order_confirmation_time: [`p(95)<${envNumber('CONFIRM_P95_MS', 4000)}`],
  };
  // One line per route: k6 only prints a sub-metric in the summary if it has a threshold.
  for (const route of ROUTES) result[`http_req_duration{name:${route}}`] = latency;
  return result;
}
