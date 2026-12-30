// Installs the dependencies of the app under test.
import { execSync } from 'node:child_process';
import { appDir } from './app-dir.mjs';

execSync('npm install', { cwd: appDir, stdio: 'inherit' });
