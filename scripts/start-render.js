import { spawn } from 'node:child_process';

const services = [
  ['api', 'apps/api/src/server.js'],
  ['worker', 'apps/worker/src/worker.js'],
];

const children = new Set();
let stopping = false;
let exitCode = 0;
let forceTimer;

function finishIfStopped() {
  if (stopping && children.size === 0) {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
}

function stopServices(signal = 'SIGTERM', code = 0) {
  if (!stopping) {
    stopping = true;
    exitCode = code;
    forceTimer = setTimeout(() => {
      for (const child of children) child.kill('SIGKILL');
      process.exit(exitCode || 1);
    }, 10000);
    forceTimer.unref();

    for (const child of children) child.kill(signal);
  }

  finishIfStopped();
}

for (const [name, entrypoint] of services) {
  const child = spawn(process.execPath, [entrypoint], {
    env: process.env,
    stdio: 'inherit',
  });

  children.add(child);

  child.once('error', (error) => {
    console.error(`[render] Failed to start ${name}: ${error.message}`);
    children.delete(child);
    stopServices('SIGTERM', 1);
  });

  child.once('exit', (code, signal) => {
    children.delete(child);
    if (!stopping) {
      console.error(`[render] ${name} exited unexpectedly (code=${code}, signal=${signal})`);
      stopServices('SIGTERM', 1);
    }
    finishIfStopped();
  });
}

process.once('SIGTERM', () => stopServices('SIGTERM'));
process.once('SIGINT', () => stopServices('SIGINT'));
