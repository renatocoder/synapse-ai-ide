#!/usr/bin/env node
'use strict';

/**
 * Synapse AI IDE — Standalone Electron IPC & Claude Code Bridge Smoke Test
 *
 * Verifies:
 *   1. electron/main.cjs and electron/preload.cjs parse cleanly (`node --check`).
 *   2. All ipcRenderer.invoke() channels in preload.cjs have matching ipcMain.handle() registrations in main.cjs.
 *   3. CLAUDE.md exists and contains ordered SYNAPSE_BRAIN_START / SYNAPSE_BRAIN_END markers.
 *   4. claude.exe binary detection succeeds and `claude --version` exits cleanly.
 *   5. Electron binary (`require('electron')`) resolves to an existing executable (electron.exe on Windows).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MAIN_PATH = path.join(PROJECT_ROOT, 'electron', 'main.cjs');
const PRELOAD_PATH = path.join(PROJECT_ROOT, 'electron', 'preload.cjs');
const CLAUDE_MD_PATH = path.join(PROJECT_ROOT, 'CLAUDE.md');

const BRAIN_START_MARKER = '<!-- SYNAPSE_BRAIN_START -->';
const BRAIN_END_MARKER = '<!-- SYNAPSE_BRAIN_END -->';

const results = [];

function runCheck(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || 'ok' });
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail: message });
    console.error(`[FAIL] ${name} — ${message}`);
  }
}

function getCleanClaudeEnv() {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  return env;
}

function findClaudeBinary() {
  const candidates = [];
  const home = os.homedir();

  if (process.env.CLAUDE_BINARY_PATH) {
    candidates.push(process.env.CLAUDE_BINARY_PATH);
  }

  if (process.platform === 'win32') {
    candidates.push(path.join(home, '.local', 'bin', 'claude.exe'));
    candidates.push(path.join(home, 'AppData', 'Local', 'Programs', 'claude', 'claude.exe'));
    candidates.push(path.join(home, 'AppData', 'Roaming', 'npm', 'claude.cmd'));
  } else {
    candidates.push(path.join(home, '.local', 'bin', 'claude'));
    candidates.push('/usr/local/bin/claude');
    candidates.push('/opt/homebrew/bin/claude');
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude'];

  for (const dir of dirs) {
    for (const binName of names) {
      const fullPath = path.join(dir, binName);
      if (fs.existsSync(fullPath)) {
        return fullPath;
      }
    }
  }

  return null;
}

function checkNodeSyntax(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const proc = spawnSync(process.execPath, ['--check', filePath], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (proc.error) {
    throw proc.error;
  }
  if (proc.status !== 0) {
    const errText = (proc.stderr || proc.stdout || '').trim() || `exit code ${proc.status}`;
    throw new Error(errText);
  }
  return path.relative(PROJECT_ROOT, filePath);
}

function extractChannels(source, pattern) {
  const channels = new Set();
  let match;
  while ((match = pattern.exec(source)) !== null) {
    channels.add(match[1]);
  }
  return channels;
}

console.log(`Synapse AI IDE IPC Smoke Test (root: ${PROJECT_ROOT})`);
console.log('------------------------------------------------------------');

// 1. electron/main.cjs syntax check
runCheck('electron/main.cjs syntax (node --check)', () => checkNodeSyntax(MAIN_PATH));

// 2. electron/preload.cjs syntax check
runCheck('electron/preload.cjs syntax (node --check)', () => checkNodeSyntax(PRELOAD_PATH));

// 3. IPC channel parity between preload.cjs and main.cjs
runCheck('IPC channel parity (preload -> main)', () => {
  const preloadSrc = fs.readFileSync(PRELOAD_PATH, 'utf8');
  const mainSrc = fs.readFileSync(MAIN_PATH, 'utf8');

  const invoked = extractChannels(preloadSrc, /ipcRenderer\.invoke\(\s*['"]([^'"]+)['"]/g);
  const handled = extractChannels(mainSrc, /ipcMain\.handle\(\s*['"]([^'"]+)['"]/g);

  if (invoked.size === 0) {
    throw new Error('No ipcRenderer.invoke() channels found in electron/preload.cjs');
  }

  const missing = [...invoked].filter((ch) => !handled.has(ch));
  if (missing.length > 0) {
    throw new Error(`Missing ipcMain.handle() for: ${missing.join(', ')}`);
  }

  const requiredBridgeChannels = ['claude:status', 'claude:sendToSession', 'claude:syncBrainMd'];
  const missingBridge = requiredBridgeChannels.filter((ch) => !invoked.has(ch) || !handled.has(ch));
  if (missingBridge.length > 0) {
    throw new Error(`Missing Claude bridge IPC channels: ${missingBridge.join(', ')}`);
  }

  return `${invoked.size} channels matched (incl. claude:status, claude:sendToSession, claude:syncBrainMd)`;
});

// 4. CLAUDE.md existence and Brain markers
runCheck('CLAUDE.md exists with SYNAPSE_BRAIN markers', () => {
  if (!fs.existsSync(CLAUDE_MD_PATH)) {
    throw new Error(`Missing ${CLAUDE_MD_PATH}`);
  }
  const content = fs.readFileSync(CLAUDE_MD_PATH, 'utf8');
  const startIdx = content.indexOf(BRAIN_START_MARKER);
  const endIdx = content.indexOf(BRAIN_END_MARKER);

  if (startIdx === -1) {
    throw new Error(`Missing start marker: ${BRAIN_START_MARKER}`);
  }
  if (endIdx === -1) {
    throw new Error(`Missing end marker: ${BRAIN_END_MARKER}`);
  }
  if (endIdx <= startIdx) {
    throw new Error('SYNAPSE_BRAIN_END appears before SYNAPSE_BRAIN_START');
  }

  return `${content.length} chars, markers at offsets ${startIdx}..${endIdx}`;
});

// 5. claude.exe binary detection + --version
runCheck('claude.exe detection & --version', () => {
  const claudeBin = findClaudeBinary();
  if (!claudeBin) {
    throw new Error('claude.exe not found in CLAUDE_BINARY_PATH, ~/.local/bin, or PATH');
  }

  const isCmd = claudeBin.toLowerCase().endsWith('.cmd');
  const proc = spawnSync(claudeBin, ['--version'], {
    encoding: 'utf8',
    env: getCleanClaudeEnv(),
    shell: isCmd,
    timeout: 15000,
    windowsHide: true,
  });

  if (proc.error) {
    throw proc.error;
  }
  if (proc.status !== 0) {
    const errText = (proc.stderr || proc.stdout || '').trim() || `exit code ${proc.status}`;
    throw new Error(`claude --version failed: ${errText}`);
  }

  const version = (proc.stdout || proc.stderr || '').trim().split(/\r?\n/)[0];
  if (!version) {
    throw new Error('claude --version returned empty output');
  }

  return `${version} (${claudeBin})`;
});

// 6. Electron binary resolution
runCheck('Electron binary resolution (require("electron"))', () => {
  const electronPath = require('electron');
  if (typeof electronPath !== 'string' || !electronPath) {
    throw new Error(`require('electron') did not return a binary path string (got ${typeof electronPath})`);
  }
  if (!fs.existsSync(electronPath)) {
    throw new Error(`Resolved Electron binary does not exist: ${electronPath}`);
  }
  const baseName = path.basename(electronPath).toLowerCase();
  if (process.platform === 'win32' && baseName !== 'electron.exe') {
    throw new Error(`Expected electron.exe on Windows, got: ${electronPath}`);
  }
  const stat = fs.statSync(electronPath);
  if (!stat.isFile()) {
    throw new Error(`Resolved Electron path is not a file: ${electronPath}`);
  }

  return `${electronPath} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`;
});

console.log('------------------------------------------------------------');
const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`Summary: ${passed}/${results.length} passed, ${failed} failed.`);

process.exit(failed === 0 ? 0 : 1);
