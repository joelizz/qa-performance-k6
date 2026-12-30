// Starts the database and the API, runs the k6 scenarios given as arguments and stops both.
// Without arguments it only starts them and waits (Ctrl+C stops).
//
// The two servers are direct "node" children, with no npm or shell in between, so kill() is
// enough. Wrappers that kill a whole process tree made passing runs fail on Windows.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { appDir } from './app-dir.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const scenarios = process.argv.slice(2);
const servers = [];

const answers = (url) => fetch(url).then(() => true, () => false);

async function waitFor(url) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await answers(url)) return;
    await sleep(500);
  }
  throw new Error(`${url} did not answer in 60 s. See reports/app.log`);
}

// Otherwise the test would silently run against whatever was already there.
for (const url of ['http://localhost:8000', 'http://localhost:3333/health']) {
  if (await answers(url)) throw new Error(`Something is already listening on ${url}. Stop it first.`);
}

// The API logs every request. Under load that would flood the console and slow the test down,
// so the log goes to a file instead.
mkdirSync(resolve(root, 'reports'), { recursive: true });
const log = openSync(resolve(root, 'reports/app.log'), 'w');

function start(cwd, args) {
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', log, log] });
  servers.push(child);
}

let exitCode = 0;
try {
  start(appDir, ['node_modules/dynalite/cli.js', '--port', '8000', '--createTableMs', '0']);
  await waitFor('http://localhost:8000');
  start(resolve(appDir, 'api'), ['src/server.ts']);
  await waitFor('http://localhost:3333/health');

  if (scenarios.length === 0) {
    console.log('API on http://localhost:3333. Ctrl+C to stop.');
    await new Promise((done) => process.once('SIGINT', done));
  }
  for (const scenario of scenarios) {
    // A failed scenario does not hide the next ones; the first failure is the exit code.
    const { status, error } = spawnSync('k6', ['run', `tests/${scenario}.ts`], {
      cwd: root,
      stdio: 'inherit',
    });
    if (error) throw new Error(`Could not run k6. Is it installed and on the PATH? ${error.message}`);
    exitCode ||= status ?? 1;
  }
} finally {
  servers.forEach((server) => server.kill());
}
process.exitCode = exitCode;
