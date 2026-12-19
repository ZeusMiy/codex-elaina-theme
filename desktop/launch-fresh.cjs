'use strict';
// Deliberately separate entry point for the current theme build.  It loads
// launch.cjs as a new Node process so an old shortcut/launcher cannot reuse a
// previously evaluated host script.  It still keeps the same safety rules:
// do not kill an existing Codex process, do not open a debug port, and only
// mount after the user starts this entry explicitly.
const { spawn } = require('node:child_process');
const path = require('node:path');

const child = spawn(process.execPath, [path.join(__dirname, 'launch.cjs')], {
  cwd: path.resolve(__dirname, '..'),
  windowsHide: true,
  stdio: 'inherit'
});

child.once('error', error => {
  console.error('[fresh-entry] failed to start launch.cjs:', error.message);
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
