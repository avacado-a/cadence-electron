import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');

const isDev = process.argv.includes('--dev');
const env = { ...process.env };

if (isDev) {
  env.ELECTRON_START_URL = env.ELECTRON_START_URL || 'http://localhost:3000';
} else {
  delete env.ELECTRON_START_URL;
}

const child = spawn(electronBinary, ['.'], {
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
