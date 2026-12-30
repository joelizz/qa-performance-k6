import { check, group, sleep } from 'k6';
import exec from 'k6/execution';
import http, { type RefinedResponse } from 'k6/http';
import { Trend } from 'k6/metrics';
import { BASE_URL, USER, envNumber } from './config.ts';

/** From "order sent" to "order no longer PROCESSING", as the customer sees it. */
const confirmationTime = new Trend('order_confirmation_time', true);

// Same interval as the web page of the app: polling faster would add load no customer adds.
const POLL_SECONDS = 1;
const POLL_LIMIT_MS = envNumber('POLL_LIMIT_MS', 8000);

type Response = RefinedResponse<'text'>;

/** The "name" tag groups the requests of a route, even when the URL carries an order id. */
function params(name: string, headers: Record<string, string> = {}) {
  return {
    headers: { 'Content-Type': 'application/json', ...headers },
    tags: { name },
    responseType: 'text' as const,
  };
}

/** Returns a field of the JSON body, or undefined when the body is not JSON (a failed request). */
function field(response: Response, selector: string): string | undefined {
  try {
    const value = response.json(selector);
    return value === null || value === undefined ? undefined : String(value);
  } catch {
    return undefined;
  }
}

function login(): string | undefined {
  const response = http.post(`${BASE_URL}/auth/login`, JSON.stringify(USER), params('login'));
  const token = field(response, 'token');
  check(response, { 'login: 200 with a token': (r) => r.status === 200 && token !== undefined });
  return token;
}

function listProducts(): string[] {
  const response = http.get(`${BASE_URL}/products`, params('list_products'));
  let ids: string[] = [];
  if (response.status === 200) ids = (response.json() as { id: string }[]).map((p) => p.id);
  check(response, { 'products: 200 with a list': () => ids.length > 0 });
  return ids;
}

/** Creates one order with an Idempotency-Key and follows it until the app finishes it. */
function orderAndFollow(token: string, productId: string, replay: boolean): void {
  const auth = { Authorization: `Bearer ${token}` };
  // Unique per virtual user and iteration, and across runs against the same database.
  const key = `k6-${Date.now()}-${exec.vu.idInTest}-${exec.vu.iterationInScenario}`;
  const body = JSON.stringify({ items: [{ productId, quantity: 1 }] });
  const create = () =>
    http.post(`${BASE_URL}/orders`, body, params('create_order', { ...auth, 'Idempotency-Key': key }));

  const sentAt = Date.now();
  const created = create();
  const orderId = field(created, 'orderId');
  check(created, { 'create order: 201': (r) => r.status === 201 && orderId !== undefined });
  if (!orderId) return;

  if (replay) {
    const again = create();
    check(again, {
      'same key: 200 with the same order': (r) => r.status === 200 && field(r, 'orderId') === orderId,
    });
  }

  let status: string | undefined = 'PROCESSING';
  while (status === 'PROCESSING' && Date.now() - sentAt < POLL_LIMIT_MS) {
    sleep(POLL_SECONDS);
    const response = http.get(`${BASE_URL}/orders/${orderId}`, params('get_order', auth));
    check(response, { 'get order: 200': (r) => r.status === 200 });
    status = field(response, 'status');
  }
  // Recorded even when the limit is hit, so a stuck order cannot make the percentile look better.
  confirmationTime.add(Date.now() - sentAt);
  check(status, { 'order: CONFIRMED in time': (s) => s === 'CONFIRMED' });
}

export interface JourneyOptions {
  /** Sends the same order twice to check idempotency. */
  replay?: boolean;
  /** Pause between steps, as a person reading the screen. */
  thinkSeconds?: number;
}

/** One visit of a customer: log in, look at the products, order one and wait for it. */
export function journey({ replay = false, thinkSeconds = 0 }: JourneyOptions = {}): void {
  const token = group('login', login);
  if (!token) return pause();
  sleep(thinkSeconds);

  const ids = group('list products', listProducts);
  if (ids.length === 0) return pause();
  sleep(thinkSeconds);

  const productId = ids[exec.scenario.iterationInTest % ids.length];
  group('order', () => orderAndFollow(token, productId, replay));
}

// Without it, a dead API would make each virtual user retry in a tight loop.
function pause(): void {
  sleep(1);
}
