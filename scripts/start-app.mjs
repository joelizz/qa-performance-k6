// Starts the database and the API. The web page is not needed here, so it is not built.
import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { appDir } from './app-dir.mjs';

// The API logs every request. Under load that would flood the console and slow the test down,
// so the log goes to a file instead.
mkdirSync(new URL('../reports', import.meta.url), { recursive: true });
const log = openSync(new URL('../reports/app.log', import.meta.url), 'w');

const app = spawn('npx concurrently --kill-others -n db,api "npm:db" "npm:api"', {
  cwd: appDir,
  stdio: ['ignore', log, log],
  shell: true,
});
app.on('exit', (code) => process.exit(code ?? 1));
