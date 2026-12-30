# qa-performance-k6

[![CI](https://github.com/joelizz/qa-performance-k6/actions/workflows/ci.yml/badge.svg)](https://github.com/joelizz/qa-performance-k6/actions/workflows/ci.yml)

A study project: five kinds of performance test with [k6](https://k6.io), each answering a different question, with thresholds as the acceptance criteria. The API under test is [qa-lab-app](https://github.com/joelizz/qa-lab-app), a small fictional order shop.

## Install k6

| System | Command |
|---|---|
| Windows | `winget install k6 --source winget` |
| macOS | `brew install k6` |
| Linux and others | [official instructions](https://grafana.com/docs/k6/latest/set-up/install-k6/) |

`k6` must be on the `PATH` (check with `k6 version`; reopen the terminal after installing). Tested with k6 2.4.0.

## Run it

Needs Node 24 and k6. Clone both repositories side by side, then install and test:

```sh
git clone https://github.com/joelizz/qa-lab-app && git clone https://github.com/joelizz/qa-performance-k6 && cd qa-performance-k6
npm run setup   # dependencies of both repositories
npm test        # starts the API, runs the five scenarios (about 6 minutes) and stops it
```

Ports 3333 and 8000 must be free. If the app lives elsewhere, set `APP_DIR`.

## Scenarios

Each visit logs in, lists the products, creates an order with an `Idempotency-Key` and queries it every second until it leaves `PROCESSING`.

| Script | Question | Load by default | Acceptance |
|---|---|---|---|
| `npm run test:smoke` | Does the flow work at all? | 1 user, 3 visits | every check passes, no failed request, p95 < 500 ms |
| `npm run test:load` | Is the expected traffic fine? | 20 users for about 1 minute | p95 < 500 ms, errors < 1 % |
| `npm run test:stress` | Where does it break? | 20, 40, 60 and 80 visits/s | p95 < 1 s on the first step, errors < 1 % on all |
| `npm run test:spike` | Does a sudden jump pass, and does it recover? | 5 → 30 → 5 visits/s | p95 < 1.5 s at the peak, < 500 ms after it |
| `npm run test:soak` | Does it degrade over time? | 5 visits/s for 90 s | p95 < 500 ms at the start and at the end |

**The 90-second soak only demonstrates the scenario. It is far too short to find a leak.**

All scenarios also check that the order is confirmed in time (custom metric `order_confirmation_time`). If a threshold fails, k6 exits with code 99 and the npm script fails.

## Longer runs and other limits

Everything is set by environment variables:

| Variable | Default | A realistic value |
|---|---|---|
| `SMOKE_ITERATIONS` | 3 | 3 |
| `LOAD_VUS`, `LOAD_RAMP`, `LOAD_DURATION` | 20, 10s, 40s | from real traffic, 2m, 10m |
| `STRESS_PEAK_RATE`, `STRESS_STEP`, `STRESS_REQUIRED_STEPS` | 80, 20s, 1 | above the known peak, 5m |
| `SPIKE_BASE_RATE`, `SPIKE_PEAK_RATE` | 5, 30 | from real traffic |
| `SPIKE_BEFORE`, `SPIKE_HOLD`, `SPIKE_AFTER` | 10s, 15s, 20s | 2m, 3m, 5m |
| `SOAK_RATE`, `SOAK_DURATION` | 5, 90s | expected traffic, 4h |
| `P95_MS` | per scenario | replaces the latency limit |
| `BASE_URL` | `http://localhost:3333` | another environment |

Durations are written as `30s`, `5m` or `2h`. PowerShell: `$env:SOAK_DURATION='4h'; npm run test:soak`. Bash: `SOAK_DURATION=4h npm run test:soak`.

## Reports

`reports/<scenario>.txt` (readable) and `.json` (every metric), ignored by git. The API log goes to `reports/app.log`.

`npm run app` only starts the database and the API; then `npm run k6:smoke` (or `load`, `stress`, `spike`, `soak`) runs against it. `npm run typecheck` checks the TypeScript.

The numbers come from one developer machine and a local database: they compare runs, they do not describe a production system.

Design notes, in Portuguese: [`docs/EXPLICA.md`](docs/EXPLICA.md).
