'use strict';

const fs = require('node:fs');
const path = require('node:path');

function existing(candidate) {
  if (!candidate) return;
  const full = path.resolve(candidate);
  if (fs.existsSync(full)) return full;
}

function findBrowser(explicit) {
  const programFiles = process.env.ProgramFiles;
  const programFilesX86 = process.env['ProgramFiles(x86)'];
  const localAppData = process.env.LOCALAPPDATA;
  const candidates = [
    explicit,
    process.env.CODEX_THEME_BROWSER,
    process.env.CHROME_PATH,
    process.env.EDGE_PATH,
    programFiles && path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    programFilesX86 && path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    localAppData && path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    programFiles && path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    programFilesX86 && path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    localAppData && path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ];
  for (const candidate of candidates) {
    const found = existing(candidate);
    if (found) return found;
  }
  throw new Error(
    'Chrome or Edge was not found. Pass its executable path as the first argument, ' +
    'or set CODEX_THEME_BROWSER.'
  );
}

module.exports = { findBrowser };
