/** Everything that can be changed from outside, through environment variables. */

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3333';

// Demo user of the app under test: an example value, not a secret.
export const USER = {
  email: __ENV.USER_EMAIL || 'demo@qalab.dev',
  password: __ENV.USER_PASSWORD || 'demo123',
};

export function envNumber(name: string, fallback: number): number {
  const value = __ENV[name];
  if (!value) return fallback;
  const number = Number(value);
  // A typo must stop the test, not turn into a threshold that never fails.
  if (!Number.isFinite(number)) throw new Error(`${name} must be a number, got "${value}"`);
  return number;
}

export function envText(name: string, fallback: string): string {
  return __ENV[name] || fallback;
}
