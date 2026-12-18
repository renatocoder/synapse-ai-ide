const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn, exec, execFile } = require('child_process');

const STATE_FILE = () => path.join(app.getPath('userData'), 'synapse-state.json');
const PROJECT_DIR = path.resolve(__dirname, '..');

const BRAIN_START_MARKER = '<!-- SYNAPSE_BRAIN_START -->';
const BRAIN_END_MARKER = '<!-- SYNAPSE_BRAIN_END -->';

const MAX_SHELL_OUTPUT_BYTES = 16 * 1024;
const MAX_READ_FILE_BYTES = 128 * 1024;
const MAX_HTTP_BODY_CHARS = 64 * 1024;
const MAX_VAULT_NOTE_BYTES = 256 * 1024;
const MAX_VAULT_NOTES = 120;
const MAX_SYSTEM_PROMPT_CLI_CHARS = 12000;
const MAX_ARG_PROMPT_CHARS = 16000;

const DEFAULT_HTTP_TIMEOUT_MS = 15000;
const DEFAULT_SHELL_TIMEOUT_MS = 20000;
const DEFAULT_STREAM_TIMEOUT_MS = 120000;
const DEFAULT_CLAUDE_TIMEOUT_MS = 180000;
const DEFAULT_CLI_CHAT_TIMEOUT_MS = 120000;

const OPENAI_COMPAT_PROVIDERS = {
  openai: {
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com',
    requiresKey: true,
    extraHeaders: {},
  },
  deepseek: {
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com',
    requiresKey: true,
    extraHeaders: {},
  },
  groq: {
    label: 'Groq',
    defaultBaseUrl: 'https://api.groq.com/openai',
    requiresKey: true,
    extraHeaders: {},
  },
  openrouter: {
    label: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api',
    requiresKey: true,
    extraHeaders: {
      'HTTP-Referer': 'https://synapse-ai-ide.local',
      'X-Title': 'Synapse AI IDE',
    },
  },
  xai: {
    label: 'xAI Grok',
    defaultBaseUrl: 'https://api.x.ai',
    requiresKey: true,
    extraHeaders: {},
  },
  custom: {
    label: 'Custom OpenAI-Compatible',
    defaultBaseUrl: 'http://localhost:1234',
    requiresKey: false,
    extraHeaders: {},
  },
};

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.yaml',
  '.yml',
  '.prompt',
  '.css',
  '.html',
]);

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next']);
const VAULT_SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.obsidian', '.trash']);

let mainWindow = null;
let openedFolderRoot = null;
let openedVaultRoot = null;

function inferLanguage(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.json') return 'json';
  if (ext === '.ts' || ext === '.tsx') return 'typescript';
  if (ext === '.js' || ext === '.jsx') return 'javascript';
  if (ext === '.py') return 'python';
  if (ext === '.yaml' || ext === '.yml') return 'yaml';
  return 'markdown';
}

function isPathInsideRoot(targetPath, rootPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootPath);
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  const normRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const rel = path.relative(normRoot, normTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveNearestRealPath(targetPath) {
  const resolved = path.resolve(targetPath);
  const tail = [];
  let cur = resolved;
  while (true) {
    try {
      if (fs.existsSync(cur)) {
        const realBase = fs.realpathSync(cur);
        return tail.length ? path.join(realBase, ...tail.reverse()) : realBase;
      }
    } catch {
      return resolved;
    }
    const parent = path.dirname(cur);
    if (parent === cur) return resolved;
    tail.push(path.basename(cur));
    cur = parent;
  }
}

function isRealPathInsideRoot(targetPath, rootPath) {
  if (!isPathInsideRoot(targetPath, rootPath)) return false;
  try {
    const realRoot = resolveNearestRealPath(rootPath);
    const realTarget = resolveNearestRealPath(targetPath);
    return isPathInsideRoot(realTarget, realRoot);
  } catch {
    return false;
  }
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    } catch {
      // Ignore taskkill errors
    }
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore
    }
  }
}

function resolveWorkingDir(preferredCwd) {
  if (preferredCwd && typeof preferredCwd === 'string' && preferredCwd.trim()) {
    try {
      const resolved = path.resolve(preferredCwd.trim());
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch {
      // Fall through to defaults
    }
  }
  if (openedFolderRoot) {
    try {
      if (fs.existsSync(openedFolderRoot) && fs.statSync(openedFolderRoot).isDirectory()) {
        return openedFolderRoot;
      }
    } catch {
      // Fall through to project dir
    }
  }
  return PROJECT_DIR;
}

function capString(str, maxChars) {
  if (typeof str !== 'string') return '';
  if (str.length <= maxChars) return str;
  return `${str.slice(0, maxChars)}\n... [saída truncada em ${maxChars} caracteres]`;
}

function buildOpenAICompatUrl(baseUrl, defaultBaseUrl, endpoint) {
  const cleanBase = (baseUrl || defaultBaseUrl || '').trim().replace(/\/+$/, '');
  if (!cleanBase) return '';
  if (/\/v1$/i.test(cleanBase)) {
    return `${cleanBase}/${endpoint}`;
  }
  return `${cleanBase}/v1/${endpoint}`;
}

function getCleanCliEnv() {
  const env = { ...process.env };
  // Avoid nested-session guard if Electron was launched from inside Claude Code
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  return env;
}

function isWindowsBatchFile(filePath) {
  return process.platform === 'win32' && /\.(cmd|bat)$/i.test(filePath || '');
}

function searchBinaryInCandidatesAndPath(candidates, pathNames) {
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Skip inaccessible candidate
    }
  }

  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of pathNames) {
      const full = path.join(dir, name);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return full;
        }
      } catch {
        // Ignore
      }
    }
  }

  return null;
}

function findClaudeBinary() {
  const home = os.homedir();
  const candidates = [];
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
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude'];
  return searchBinaryInCandidatesAndPath(candidates, names);
}

function findCodexBinary() {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const candidates = [];
  if (process.env.CODEX_BINARY_PATH) {
    candidates.push(process.env.CODEX_BINARY_PATH);
  }
  if (process.platform === 'win32') {
    candidates.push(path.join(localAppData, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'));
    candidates.push(path.join(home, '.local', 'bin', 'codex.exe'));
    candidates.push(path.join(home, 'AppData', 'Roaming', 'npm', 'codex.cmd'));
  } else {
    candidates.push(path.join(home, '.local', 'bin', 'codex'));
    candidates.push('/usr/local/bin/codex');
    candidates.push('/opt/homebrew/bin/codex');
  }
  const names = process.platform === 'win32' ? ['codex.exe', 'codex.cmd', 'codex'] : ['codex'];
  return searchBinaryInCandidatesAndPath(candidates, names);
}

function findGeminiCliBinary() {
  const home = os.homedir();
  const candidates = [];
  if (process.env.GEMINI_CLI_BINARY_PATH) {
    candidates.push(process.env.GEMINI_CLI_BINARY_PATH);
  }
  if (process.platform === 'win32') {
    candidates.push(path.join(home, 'AppData', 'Roaming', 'npm', 'gemini.cmd'));
    candidates.push(path.join(home, '.local', 'bin', 'gemini.exe'));
  } else {
    candidates.push(path.join(home, '.local', 'bin', 'gemini'));
    candidates.push('/usr/local/bin/gemini');
    candidates.push('/opt/homebrew/bin/gemini');
  }
  const names = process.platform === 'win32' ? ['gemini.exe', 'gemini.cmd', 'gemini'] : ['gemini'];
  return searchBinaryInCandidatesAndPath(candidates, names);
}

function execFileAsync(file, args, options = {}) {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        windowsHide: true,
        shell: isWindowsBatchFile(file),
        timeout: options.timeout ?? 8000,
        maxBuffer: options.maxBuffer ?? 512 * 1024,
        cwd: options.cwd,
        env: options.env || getCleanCliEnv(),
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: (stdout || '').toString(),
          stderr: (stderr || '').toString(),
          exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          error: err ? (err.killed ? 'Tempo limite excedido.' : err.message) : undefined,
        });
      }
    );
  });
}

async function getClaudeAuthInfo(binaryPath) {
  const res = await execFileAsync(binaryPath, ['auth', 'status'], { timeout: 6000 });
  const raw = (res.stdout || res.stderr || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function buildCliConversationPrompt(messages, systemPrompt, hasResumeSession, inlineSystemPrompt = false) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  const systemParts = [];
  if (systemPrompt && typeof systemPrompt === 'string' && systemPrompt.trim()) {
    systemParts.push(systemPrompt.trim());
  }
  const nonSystem = [];
  for (const m of safeMessages) {
    if (!m || typeof m.content !== 'string') continue;
    if (m.role === 'system') {
      if (m.content.trim()) systemParts.push(m.content.trim());
    } else {
      nonSystem.push(m);
    }
  }

  const effectiveSystemPrompt = systemParts.join('\n\n');
  let prompt = '';
  if (hasResumeSession) {
    const lastUser = [...nonSystem].reverse().find((m) => m.role === 'user');
    prompt = lastUser ? lastUser.content : nonSystem[nonSystem.length - 1]?.content || '';
  } else if (nonSystem.length <= 1) {
    prompt = nonSystem[0]?.content || '';
  } else {
    const history = nonSystem.slice(0, -1);
    const latest = nonSystem[nonSystem.length - 1];
    const formattedHistory = history
      .map((m) => `[${m.role === 'assistant' ? 'Assistente' : 'Usuário'}]: ${m.content}`)
      .join('\n\n');
    prompt = `Histórico da conversa:\n${formattedHistory}\n\nSolicitação atual:\n${latest.content}`;
  }

  let finalPrompt = prompt.trim() || 'Olá';
  if (inlineSystemPrompt && effectiveSystemPrompt) {
    const trimmedSys = effectiveSystemPrompt.slice(0, MAX_SYSTEM_PROMPT_CLI_CHARS);
    finalPrompt = `Instruções de sistema:\n${trimmedSys}\n\n${finalPrompt}`;
  }

  return {
    prompt: finalPrompt,
    effectiveSystemPrompt,
  };
}

function maybeResolveClaudeModelFlag(model) {
  if (!model || typeof model !== 'string') return null;
  const trimmed = model.trim();
  if (!trimmed || trimmed === 'claude-code-session' || trimmed === 'claude-code' || trimmed === 'default') {
    return null;
  }
  if (['sonnet', 'opus', 'haiku'].includes(trimmed.toLowerCase()) || trimmed.startsWith('claude-')) {
    return trimmed;
  }
  return null;
}

function maybeResolveCodexModelFlag(model) {
  if (!model || typeof model !== 'string') return null;
  const trimmed = model.trim();
  if (
    !trimmed ||
    trimmed === 'codex-cli-local' ||
    trimmed === 'codex-cli' ||
    trimmed === 'codex-local' ||
    trimmed === 'default'
  ) {
    return null;
  }
  return trimmed;
}

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/).reverse();
    for (const line of lines) {
      const candidate = line.trim();
      if (candidate.startsWith('{') && candidate.endsWith('}')) {
        try {
          return JSON.parse(candidate);
        } catch {
          // Keep trying
        }
      }
    }
    return null;
  }
}

function extractTextFromContentField(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && item.type === 'text' && typeof item.text === 'string') return item.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function extractClaudeUsage(usage) {
  if (!usage || typeof usage !== 'object') {
    return { inputTokens: 0, outputTokens: 0 };
  }
  const inputTokens =
    (Number(usage.input_tokens) || 0) +
    (Number(usage.cache_read_input_tokens) || 0) +
    (Number(usage.cache_creation_input_tokens) || 0);
  const outputTokens = Number(usage.output_tokens) || 0;
  return { inputTokens, outputTokens };
}

function readSampleLines(filePath) {
  let fd = null;
  try {
    const stats = fs.statSync(filePath);
    fd = fs.openSync(filePath, 'r');
    const headLen = Math.min(stats.size, 32 * 1024);
    const headBuf = Buffer.alloc(headLen);
    fs.readSync(fd, headBuf, 0, headLen, 0);
    let combined = headBuf.toString('utf-8');

    if (stats.size > headLen) {
      const tailLen = Math.min(stats.size - headLen, 16 * 1024);
      const tailBuf = Buffer.alloc(tailLen);
      fs.readSync(fd, tailBuf, 0, tailLen, stats.size - tailLen);
      combined += '\n' + tailBuf.toString('utf-8');
    }
    return combined.split(/\r?\n/);
  } catch {
    return [];
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
}

function decodeClaudeProjectDirName(folderName) {
  if (!folderName) return 'Desconhecido';
  const clean = folderName.replace(/^([A-Za-z])--/, '$1:\\');
  const parts = clean.split('-').filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join('/');
}

function inspectClaudeSessionFile(filePath, stats, parentFolderName) {
  const defaultSessionId = path.basename(filePath, '.jsonl');
  const lines = readSampleLines(filePath);

  let sessionId = defaultSessionId;
  let projectCwd = '';
  let customTitle = '';
  let summaryText = '';
  let firstUserPrompt = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith('{')) continue;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue;
    }

    if (obj.sessionId && typeof obj.sessionId === 'string') {
      sessionId = obj.sessionId;
    }
    if (!projectCwd && obj.cwd && typeof obj.cwd === 'string') {
      projectCwd = obj.cwd;
    }
    if (obj.type === 'custom-title' && typeof obj.customTitle === 'string' && obj.customTitle.trim()) {
      customTitle = obj.customTitle.trim();
    }
    if (obj.type === 'summary' && typeof obj.summary === 'string' && obj.summary.trim()) {
      summaryText = obj.summary.trim();
    }
    if (!firstUserPrompt && obj.type === 'user' && obj.message) {
      const text = extractTextFromContentField(obj.message.content).trim();
      if (
        text &&
        !text.startsWith('<local-command-') &&
        !text.startsWith('<command-name>') &&
        !text.startsWith('<system-reminder>')
      ) {
        firstUserPrompt = text.replace(/\s+/g, ' ').slice(0, 120);
      }
    }
  }

  const summary =
    customTitle ||
    summaryText ||
    firstUserPrompt ||
    `Sessão Claude Code (${sessionId.slice(0, 8)})`;

  const project = projectCwd || decodeClaudeProjectDirName(parentFolderName);

  return {
    sessionId,
    project,
    summary,
    updatedAt: stats.mtime.toISOString(),
    filePath,
  };
}

function scanClaudeSessions(projectsDir, maxSessions = 15) {
  if (!projectsDir) return [];
  try {
    if (!fs.existsSync(projectsDir)) return [];
  } catch {
    return [];
  }

  const candidates = [];

  function walk(dir, depth, topProjectFolder) {
    if (depth > 2) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'subagents' || entry.name === 'memory') continue;
        walk(fullPath, depth + 1, depth === 0 ? entry.name : topProjectFolder);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.jsonl')) {
        try {
          const stats = fs.statSync(fullPath);
          if (stats.size === 0) continue;
          candidates.push({
            filePath: fullPath,
            stats,
            parentFolderName: topProjectFolder || path.basename(dir),
          });
        } catch {
          // Ignore unreadable/long-path files
        }
      }
    }
  }

  walk(projectsDir, 0, '');

  candidates.sort((a, b) => b.stats.mtimeMs - a.stats.mtimeMs);
  return candidates
    .slice(0, maxSessions)
    .map((item) => inspectClaudeSessionFile(item.filePath, item.stats, item.parentFolderName));
}

function syncBrainMarkdownToFile(markdown, cwd, fileName = 'CLAUDE.md', defaultHeader = '# CLAUDE.md') {
  try {
    const targetDir = resolveWorkingDir(cwd);
    const filePath = path.join(targetDir, fileName);
    const cleanMd = (markdown || '').trim();
    const fencedBlock = [
      BRAIN_START_MARKER,
      '## Synapse Brain — Memória Persistente',
      '',
      `_Sincronizado pelo Synapse AI IDE em ${new Date().toISOString()}_`,
      '',
      cleanMd || '_Nenhuma memória ativa no Cérebro Synapse ainda._',
      BRAIN_END_MARKER,
    ].join('\n');

    let nextContent;
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath, 'utf-8');
      const startIdx = existing.indexOf(BRAIN_START_MARKER);
      const endIdx = existing.indexOf(BRAIN_END_MARKER);
      if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        nextContent =
          existing.slice(0, startIdx) +
          fencedBlock +
          existing.slice(endIdx + BRAIN_END_MARKER.length);
      } else {
        const trimmedExisting = existing.replace(/\s+$/, '');
        nextContent = `${trimmedExisting}\n\n${fencedBlock}\n`;
      }
    } else {
      nextContent = `${defaultHeader}\n\n${fencedBlock}\n`;
    }

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, nextContent, 'utf-8');
    return { ok: true, filePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function syncBrainMarkdownToClaudeMd(markdown, cwd) {
  return syncBrainMarkdownToFile(markdown, cwd, 'CLAUDE.md', '# CLAUDE.md');
}

function runCliProcess({
  binaryPath,
  args,
  cwd,
  stdinPrompt,
  timeoutMs = DEFAULT_CLI_CHAT_TIMEOUT_MS,
  onStdoutLine,
  onStdoutChunk,
}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let lineBuffer = '';
    let timedOut = false;
    let settled = false;

    const child = spawn(binaryPath, args, {
      cwd,
      shell: isWindowsBatchFile(binaryPath),
      windowsHide: true,
      env: getCleanCliEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    // Properly decode multi-byte UTF-8 characters (e.g. PT-BR accents) across chunk boundaries
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    let killTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) {
        clearTimeout(killTimer);
        killTimer = null;
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
      killTimer = setTimeout(() => {
        if (process.platform !== 'win32') {
          try {
            child.kill('SIGKILL');
          } catch {
            // Ignore
          }
        }
        finish({
          ok: false,
          exitCode: 1,
          stdout,
          stderr,
          timedOut: true,
          error: `CLI excedeu o tempo limite (${Math.round(timeoutMs / 1000)}s).`,
        });
      }, 2000);
    }, timeoutMs);

    child.stdout.on('data', (text) => {
      stdout += text;
      if (onStdoutChunk) {
        onStdoutChunk(text);
      }
      if (onStdoutLine) {
        lineBuffer += text;
        const lines = lineBuffer.split(/\r?\n/);
        lineBuffer = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) onStdoutLine(line);
        }
      }
    });

    child.stderr.on('data', (text) => {
      stderr += text;
    });

    child.on('error', (err) => {
      finish({
        ok: false,
        exitCode: 1,
        stdout,
        stderr,
        timedOut,
        error: err instanceof Error ? err.message : String(err),
      });
    });

    child.on('close', (code) => {
      if (onStdoutLine && lineBuffer.trim()) {
        onStdoutLine(lineBuffer);
      }
      const exitCode = typeof code === 'number' ? code : 1;
      finish({
        ok: !timedOut && exitCode === 0,
        exitCode,
        stdout,
        stderr,
        timedOut,
        error: timedOut
          ? `CLI excedeu o tempo limite (${Math.round(timeoutMs / 1000)}s).`
          : exitCode !== 0
          ? stderr.trim() || stdout.trim() || `CLI encerrou com código ${exitCode}`
          : undefined,
      });
    });

    if (child.stdin) {
      child.stdin.on('error', () => {
        // Prevent uncaught EPIPE if process exits before consuming stdin
      });
      try {
        if (stdinPrompt) {
          child.stdin.write(stdinPrompt, 'utf-8');
        }
        child.stdin.end();
      } catch {
        // Ignore broken stdin pipe
      }
    }
  });
}

async function consumeLineStream(responseBody, onLine) {
  if (!responseBody || typeof responseBody.getReader !== 'function') {
    return;
  }
  const reader = responseBody.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        onLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        if (line.trim()) onLine(line);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }
}

function sendStreamEvent(sender, payload) {
  try {
    if (sender && !sender.isDestroyed()) {
      sender.send('ai:streamEvent', payload);
    }
  } catch {
    // Ignore if renderer closed mid-stream
  }
}

function checkDevServer(url) {
  return new Promise((resolve) => {
    const req = http.get(url, () => {
      req.destroy();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    frame: false,
    backgroundColor: '#0B0E14',
    title: 'Synapse AI IDE',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const distIndex = path.join(__dirname, '../dist/index.html');
  const devReachable = !app.isPackaged ? await checkDevServer(devUrl) : false;

  if (devReachable) {
    await mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(distIndex)) {
    await mainWindow.loadFile(distIndex);
  } else {
    await mainWindow.loadURL(devUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function readWorkspaceFiles(dirPath, rootPath, depth = 0, acc = []) {
  if (depth > 2 || acc.length >= 60) return acc;
  let entries = [];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (acc.length >= 60) break;
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      readWorkspaceFiles(fullPath, rootPath, depth + 1, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      try {
        const stats = fs.statSync(fullPath);
        if (stats.size > 256 * 1024) continue;
        const content = fs.readFileSync(fullPath, 'utf-8');
        const relPath = path.relative(rootPath, fullPath).replace(/\\/g, '/');
        acc.push({
          id: `disk-${relPath}`,
          name: entry.name,
          path: relPath,
          language: inferLanguage(entry.name),
          content,
          diskPath: fullPath,
          dirty: false,
        });
      } catch {
        // Ignore unreadable file
      }
    }
  }
  return acc;
}

function readVaultNotes(dirPath, rootPath, depth = 0, acc = []) {
  if (depth > 3 || acc.length >= MAX_VAULT_NOTES) return acc;
  let entries = [];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (acc.length >= MAX_VAULT_NOTES) break;
    if (VAULT_SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      readVaultNotes(fullPath, rootPath, depth + 1, acc);
    } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.md') {
      try {
        const stats = fs.statSync(fullPath);
        if (stats.size > MAX_VAULT_NOTE_BYTES) continue;
        const content = fs.readFileSync(fullPath, 'utf-8');
        const relPath = path.relative(rootPath, fullPath).replace(/\\/g, '/');
        const relDir = path.dirname(relPath).replace(/\\/g, '/');
        const folder = !relDir || relDir === '.' ? 'geral' : relDir;
        const title = path.basename(entry.name, path.extname(entry.name));
        acc.push({
          id: `vault-disk-${relPath}`,
          title,
          folder,
          path: relPath,
          content,
          diskPath: fullPath,
          updatedAt: stats.mtime.toISOString(),
        });
      } catch {
        // Ignore unreadable note
      }
    }
  }
  return acc;
}

// ============================================================================
// Window controls
// ============================================================================
ipcMain.handle('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle('window:close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window:isMaximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

// ============================================================================
// Persistent storage
// ============================================================================
ipcMain.handle('storage:load', async () => {
  try {
    const file = STATE_FILE();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

ipcMain.handle('storage:save', async (_event, payload) => {
  try {
    const file = STATE_FILE();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf-8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

// ============================================================================
// File system access for Prompt/Code Editor
// ============================================================================
ipcMain.handle('fs:openFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Abrir pasta no Synapse AI IDE',
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true, folderPath: null, files: [] };
  }
  const folderPath = result.filePaths[0];
  openedFolderRoot = folderPath;
  const files = readWorkspaceFiles(folderPath, folderPath);
  return { canceled: false, folderPath, files };
});

ipcMain.handle('fs:saveFile', async (_event, req) => {
  try {
    const { diskPath, content } = req || {};
    if (!diskPath || typeof diskPath !== 'string') {
      return { ok: false, error: 'Caminho de arquivo inválido.' };
    }
    const resolved = path.resolve(diskPath);
    const rootDir = openedFolderRoot || PROJECT_DIR;
    if (!isRealPathInsideRoot(resolved, rootDir)) {
      return { ok: false, error: `Acesso negado fora do workspace (${rootDir}).` };
    }
    fs.writeFileSync(resolved, content ?? '', 'utf-8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

// ============================================================================
// Obsidian-Compatible Vault Disk IPC
// ============================================================================
ipcMain.handle('vault:openFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Abrir Vault Obsidian (.md) no Synapse AI IDE',
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true, folderPath: null, notes: [] };
  }
  const folderPath = result.filePaths[0];
  openedVaultRoot = folderPath;
  const notes = readVaultNotes(folderPath, folderPath);
  return { canceled: false, folderPath, notes };
});

ipcMain.handle('vault:saveNote', async (_event, req) => {
  try {
    const { folderPath, relativePath, content = '' } = req || {};
    if (!relativePath || typeof relativePath !== 'string' || !relativePath.trim()) {
      return { ok: false, error: 'Caminho relativo da nota não informado.' };
    }

    let vaultRoot;
    if (folderPath && typeof folderPath === 'string' && folderPath.trim()) {
      const candidateRoot = path.resolve(folderPath.trim());
      if (
        (openedVaultRoot && isPathInsideRoot(candidateRoot, openedVaultRoot)) ||
        isPathInsideRoot(candidateRoot, openedFolderRoot || PROJECT_DIR) ||
        (fs.existsSync(candidateRoot) && fs.statSync(candidateRoot).isDirectory())
      ) {
        vaultRoot = candidateRoot;
      } else {
        return { ok: false, error: `Pasta de Vault inválida ou inacessível: ${candidateRoot}` };
      }
    } else {
      vaultRoot = openedVaultRoot || path.join(openedFolderRoot || PROJECT_DIR, 'vault');
    }

    const cleanRel = relativePath
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    const normalizedRel = cleanRel.toLowerCase().endsWith('.md') ? cleanRel : `${cleanRel}.md`;
    const targetPath = path.resolve(vaultRoot, normalizedRel);

    if (!isRealPathInsideRoot(targetPath, vaultRoot)) {
      return { ok: false, error: `Acesso negado: a nota deve permanecer dentro de ${vaultRoot}.` };
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, content ?? '', 'utf-8');
    return {
      ok: true,
      diskPath: targetPath,
      relativePath: path.relative(vaultRoot, targetPath).replace(/\\/g, '/'),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

// ============================================================================
// Server-side AI HTTP & CLI Proxy (non-streaming)
// ============================================================================
ipcMain.handle('ai:chat', async (_event, req) => {
  const started = Date.now();
  const {
    providerId,
    apiKey,
    baseUrl,
    model,
    messages,
    systemPrompt,
    temperature = 0.4,
    claudeSessionId,
    cwd,
  } = req || {};

  try {
    if (OPENAI_COMPAT_PROVIDERS[providerId]) {
      const compat = OPENAI_COMPAT_PROVIDERS[providerId];
      const url = buildOpenAICompatUrl(baseUrl, compat.defaultBaseUrl, 'chat/completions');
      if (!url) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: `URL base inválida para ${compat.label}.`,
        };
      }
      const payloadMessages = systemPrompt
        ? [{ role: 'system', content: systemPrompt }, ...(messages || [])]
        : messages || [];
      const headers = {
        'Content-Type': 'application/json',
        ...compat.extraHeaders,
        ...(apiKey && apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      };
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          temperature,
        }),
      });
      const rawText = await res.text();
      const data = parseJsonSafe(rawText);
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: data?.error?.message || data?.message || `${compat.label} HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        content: data?.choices?.[0]?.message?.content || '',
        inputTokens: data?.usage?.prompt_tokens || 0,
        outputTokens: data?.usage?.completion_tokens || 0,
        latencyMs: Date.now() - started,
      };
    }

    if (providerId === 'anthropic') {
      const url = `${(baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`;
      const filtered = (messages || [])
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          temperature,
          ...(systemPrompt ? { system: systemPrompt } : {}),
          messages: filtered,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: data?.error?.message || `Anthropic HTTP ${res.status}`,
        };
      }
      const text = Array.isArray(data?.content)
        ? data.content.map((c) => c.text || '').join('\n')
        : '';
      return {
        ok: true,
        content: text,
        inputTokens: data?.usage?.input_tokens || 0,
        outputTokens: data?.usage?.output_tokens || 0,
        latencyMs: Date.now() - started,
      };
    }

    if (providerId === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const contents = (messages || []).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
      const body = {
        contents,
        generationConfig: { temperature },
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: data?.error?.message || `Gemini HTTP ${res.status}`,
        };
      }
      const text =
        data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      return {
        ok: true,
        content: text,
        inputTokens: data?.usageMetadata?.promptTokenCount || 0,
        outputTokens: data?.usageMetadata?.candidatesTokenCount || 0,
        latencyMs: Date.now() - started,
      };
    }

    if (providerId === 'ollama') {
      const url = `${(baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/chat`;
      const payloadMessages = systemPrompt
        ? [{ role: 'system', content: systemPrompt }, ...(messages || [])]
        : messages || [];
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          stream: false,
          options: { temperature },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: data?.error || `Ollama HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        content: data?.message?.content || '',
        inputTokens: data?.prompt_eval_count || 0,
        outputTokens: data?.eval_count || 0,
        latencyMs: Date.now() - started,
      };
    }

    if (providerId === 'claude-code') {
      const binaryPath = findClaudeBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: 'Claude Code CLI (claude.exe) não encontrado em ~/.local/bin ou PATH.',
        };
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt, effectiveSystemPrompt } = buildCliConversationPrompt(
        messages,
        systemPrompt,
        Boolean(claudeSessionId),
        false
      );
      const args = ['-p', '--output-format', 'json'];
      if (claudeSessionId) args.push('--resume', String(claudeSessionId));
      const modelFlag = maybeResolveClaudeModelFlag(model);
      if (modelFlag) args.push('--model', modelFlag);
      if (effectiveSystemPrompt) {
        args.push('--append-system-prompt', effectiveSystemPrompt.slice(0, MAX_SYSTEM_PROMPT_CLI_CHARS));
      }

      let stdinPrompt = '';
      if (prompt.length <= MAX_ARG_PROMPT_CHARS) {
        args.push('--', prompt);
      } else {
        stdinPrompt = prompt;
      }

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLAUDE_TIMEOUT_MS,
      });

      const parsed = parseJsonSafe(run.stdout);
      if (!run.ok || parsed?.is_error) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          sessionId: parsed?.session_id,
          error:
            (parsed?.is_error && typeof parsed?.result === 'string' ? parsed.result : '') ||
            run.error ||
            'Falha ao executar Claude Code CLI.',
        };
      }

      const usage = extractClaudeUsage(parsed?.usage);
      const content = typeof parsed?.result === 'string' ? parsed.result : run.stdout.trim();

      return {
        ok: true,
        content,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        latencyMs: Date.now() - started,
        sessionId: parsed?.session_id,
      };
    }

    if (providerId === 'codex-cli') {
      const binaryPath = findCodexBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: 'OpenAI Codex CLI (codex.exe) não encontrado no PATH ou AppData.',
        };
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt } = buildCliConversationPrompt(messages, systemPrompt, false, true);
      const args = ['exec', '--skip-git-repo-check'];
      const modelFlag = maybeResolveCodexModelFlag(model);
      if (modelFlag) args.push('-m', modelFlag);

      let stdinPrompt = '';
      if (prompt.length <= MAX_ARG_PROMPT_CHARS && !prompt.startsWith('-')) {
        args.push('--', prompt);
      } else {
        stdinPrompt = prompt;
      }

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLI_CHAT_TIMEOUT_MS,
      });

      if (!run.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: run.error || 'Falha ao executar OpenAI Codex CLI.',
        };
      }

      return {
        ok: true,
        content: (run.stdout || '').trim(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - started,
      };
    }

    if (providerId === 'gemini-cli') {
      const binaryPath = findGeminiCliBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: 'Gemini CLI (gemini) não encontrado no PATH.',
        };
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt } = buildCliConversationPrompt(messages, systemPrompt, false, true);
      const args = [];
      let stdinPrompt = '';

      if (prompt.length <= MAX_ARG_PROMPT_CHARS) {
        if (prompt.startsWith('-')) {
          args.push(`--prompt=${prompt}`);
        } else {
          args.push('-p', prompt);
        }
      } else {
        args.push('-p', 'Responda às instruções fornecidas via stdin.');
        stdinPrompt = prompt;
      }

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLI_CHAT_TIMEOUT_MS,
      });

      if (!run.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error: run.error || 'Falha ao executar Gemini CLI.',
        };
      }

      return {
        ok: true,
        content: (run.stdout || '').trim(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - started,
      };
    }

    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: `Provedor desconhecido: ${providerId}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
});

// ============================================================================
// Server-side Real SSE / NDJSON / CLI Streaming
// ============================================================================
ipcMain.handle('ai:chatStream', async (event, req) => {
  const started = Date.now();
  const {
    requestId = `stream-${started}`,
    providerId,
    apiKey,
    baseUrl,
    model,
    messages,
    systemPrompt,
    temperature = 0.4,
    claudeSessionId,
    cwd,
  } = req || {};

  const sender = event.sender;
  let fullContent = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let sessionId = claudeSessionId || undefined;

  const emitChunk = (delta) => {
    if (!delta) return;
    fullContent += delta;
    sendStreamEvent(sender, {
      requestId,
      type: 'chunk',
      delta,
    });
  };

  const emitDone = () => {
    const latencyMs = Date.now() - started;
    sendStreamEvent(sender, {
      requestId,
      type: 'done',
      content: fullContent,
      inputTokens,
      outputTokens,
      latencyMs,
      ...(sessionId ? { sessionId } : {}),
    });
    return {
      ok: true,
      content: fullContent,
      inputTokens,
      outputTokens,
      latencyMs,
      ...(sessionId ? { sessionId } : {}),
    };
  };

  const emitError = (errorMessage) => {
    const latencyMs = Date.now() - started;
    const msg = errorMessage || 'Erro desconhecido no streaming.';
    sendStreamEvent(sender, {
      requestId,
      type: 'error',
      error: msg,
      content: fullContent || undefined,
      latencyMs,
      ...(sessionId ? { sessionId } : {}),
    });
    return {
      ok: false,
      content: fullContent || undefined,
      inputTokens,
      outputTokens,
      latencyMs,
      ...(sessionId ? { sessionId } : {}),
      error: msg,
    };
  };

  const controller = new AbortController();
  const streamTimer = setTimeout(() => controller.abort(), DEFAULT_STREAM_TIMEOUT_MS);

  try {
    if (OPENAI_COMPAT_PROVIDERS[providerId]) {
      const compat = OPENAI_COMPAT_PROVIDERS[providerId];
      const url = buildOpenAICompatUrl(baseUrl, compat.defaultBaseUrl, 'chat/completions');
      if (!url) {
        return emitError(`URL base inválida para ${compat.label}.`);
      }
      const payloadMessages = systemPrompt
        ? [{ role: 'system', content: systemPrompt }, ...(messages || [])]
        : messages || [];
      const headers = {
        'Content-Type': 'application/json',
        ...compat.extraHeaders,
        ...(apiKey && apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      };

      const doStreamFetch = (includeStreamOptions) =>
        fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            messages: payloadMessages,
            temperature,
            stream: true,
            ...(includeStreamOptions ? { stream_options: { include_usage: true } } : {}),
          }),
          signal: controller.signal,
        });

      let res = await doStreamFetch(true);
      // Graceful fallback for custom local servers that reject stream_options
      if (!res.ok && providerId === 'custom' && res.status === 400) {
        res = await doStreamFetch(false);
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const parsedErr = parseJsonSafe(errText);
        return emitError(
          parsedErr?.error?.message || parsedErr?.message || `${compat.label} HTTP ${res.status}`
        );
      }

      await consumeLineStream(res.body, (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            emitChunk(delta);
          }
          if (parsed?.usage) {
            if (typeof parsed.usage.prompt_tokens === 'number') {
              inputTokens = parsed.usage.prompt_tokens;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              outputTokens = parsed.usage.completion_tokens;
            }
          }
        } catch {
          // Ignore malformed SSE chunk
        }
      });

      return emitDone();
    }

    if (providerId === 'anthropic') {
      const url = `${(baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`;
      const filtered = (messages || [])
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          temperature,
          stream: true,
          ...(systemPrompt ? { system: systemPrompt } : {}),
          messages: filtered,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const parsedErr = parseJsonSafe(errText);
        return emitError(parsedErr?.error?.message || `Anthropic HTTP ${res.status}`);
      }

      let streamErr = null;
      await consumeLineStream(res.body, (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload);
          if (parsed.type === 'message_start') {
            const u = parsed?.message?.usage;
            if (u && typeof u.input_tokens === 'number') {
              inputTokens = u.input_tokens;
            }
          } else if (parsed.type === 'content_block_delta') {
            if (parsed?.delta?.type === 'text_delta' && typeof parsed.delta.text === 'string') {
              emitChunk(parsed.delta.text);
            }
          } else if (parsed.type === 'message_delta') {
            if (typeof parsed?.usage?.output_tokens === 'number') {
              outputTokens = parsed.usage.output_tokens;
            }
            if (typeof parsed?.usage?.input_tokens === 'number') {
              inputTokens = parsed.usage.input_tokens;
            }
          } else if (parsed.type === 'error') {
            streamErr = parsed?.error?.message || 'Erro no stream Anthropic.';
          }
        } catch {
          // Ignore non-JSON SSE line
        }
      });

      if (streamErr) return emitError(streamErr);
      return emitDone();
    }

    if (providerId === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
      const contents = (messages || []).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          generationConfig: { temperature },
          ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const parsedErr = parseJsonSafe(errText);
        return emitError(parsedErr?.error?.message || `Gemini HTTP ${res.status}`);
      }

      await consumeLineStream(res.body, (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload);
          const parts = parsed?.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts)) {
            const delta = parts.map((p) => p?.text || '').join('');
            if (delta) emitChunk(delta);
          }
          if (parsed?.usageMetadata) {
            if (typeof parsed.usageMetadata.promptTokenCount === 'number') {
              inputTokens = parsed.usageMetadata.promptTokenCount;
            }
            if (typeof parsed.usageMetadata.candidatesTokenCount === 'number') {
              outputTokens = parsed.usageMetadata.candidatesTokenCount;
            }
          }
        } catch {
          // Ignore partial SSE JSON
        }
      });

      return emitDone();
    }

    if (providerId === 'ollama') {
      const url = `${(baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/chat`;
      const payloadMessages = systemPrompt
        ? [{ role: 'system', content: systemPrompt }, ...(messages || [])]
        : messages || [];

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          stream: true,
          options: { temperature },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const parsedErr = parseJsonSafe(errText);
        return emitError(parsedErr?.error || `Ollama HTTP ${res.status}`);
      }

      let streamErr = null;
      await consumeLineStream(res.body, (rawLine) => {
        const line = rawLine.trim();
        if (!line) return;
        try {
          const parsed = JSON.parse(line);
          if (parsed.error) {
            streamErr = String(parsed.error);
            return;
          }
          const delta = parsed?.message?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            emitChunk(delta);
          }
          if (parsed.done) {
            if (typeof parsed.prompt_eval_count === 'number') {
              inputTokens = parsed.prompt_eval_count;
            }
            if (typeof parsed.eval_count === 'number') {
              outputTokens = parsed.eval_count;
            }
          }
        } catch {
          // Ignore malformed NDJSON line
        }
      });

      if (streamErr) return emitError(streamErr);
      return emitDone();
    }

    if (providerId === 'claude-code') {
      clearTimeout(streamTimer);
      const binaryPath = findClaudeBinary();
      if (!binaryPath) {
        return emitError('Claude Code CLI (claude.exe) não encontrado em ~/.local/bin ou PATH.');
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt, effectiveSystemPrompt } = buildCliConversationPrompt(
        messages,
        systemPrompt,
        Boolean(claudeSessionId),
        false
      );

      const args = [
        '-p',
        '--output-format',
        'stream-json',
        '--include-partial-messages',
        '--verbose',
      ];
      if (claudeSessionId) {
        args.push('--resume', String(claudeSessionId));
      }
      const modelFlag = maybeResolveClaudeModelFlag(model);
      if (modelFlag) {
        args.push('--model', modelFlag);
      }
      if (effectiveSystemPrompt) {
        args.push('--append-system-prompt', effectiveSystemPrompt.slice(0, MAX_SYSTEM_PROMPT_CLI_CHARS));
      }

      let stdinPrompt = '';
      if (prompt.length <= MAX_ARG_PROMPT_CHARS) {
        args.push('--', prompt);
      } else {
        stdinPrompt = prompt;
      }

      let sawStreamDeltas = false;
      let resultError = null;

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLAUDE_TIMEOUT_MS,
        onStdoutLine: (rawLine) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('{')) return;
          let parsed;
          try {
            parsed = JSON.parse(trimmed);
          } catch {
            return;
          }

          if (parsed.session_id && typeof parsed.session_id === 'string') {
            sessionId = parsed.session_id;
          }

          if (parsed.type === 'stream_event' && parsed.event) {
            const ev = parsed.event;
            if (
              ev.type === 'content_block_delta' &&
              ev.delta?.type === 'text_delta' &&
              typeof ev.delta.text === 'string' &&
              ev.delta.text.length > 0
            ) {
              sawStreamDeltas = true;
              emitChunk(ev.delta.text);
            } else if (ev.type === 'message_start' && ev.message?.usage) {
              const u = extractClaudeUsage(ev.message.usage);
              if (u.inputTokens > 0) inputTokens = u.inputTokens;
            } else if (ev.type === 'message_delta' && ev.usage) {
              if (typeof ev.usage.output_tokens === 'number' && ev.usage.output_tokens > 0) {
                outputTokens = ev.usage.output_tokens;
              }
            }
          } else if (parsed.type === 'assistant' && parsed.message) {
            const text = extractTextFromContentField(parsed.message.content);
            if (!sawStreamDeltas && text) {
              if (fullContent && text.startsWith(fullContent)) {
                const suffix = text.slice(fullContent.length);
                if (suffix) emitChunk(suffix);
              } else if (text !== fullContent) {
                emitChunk(fullContent && !fullContent.endsWith('\n') ? `\n${text}` : text);
              }
            }
            if (parsed.message.usage) {
              const u = extractClaudeUsage(parsed.message.usage);
              if (u.inputTokens > 0) inputTokens = u.inputTokens;
              if (u.outputTokens > 0) outputTokens = u.outputTokens;
            }
          } else if (parsed.type === 'result') {
            if (parsed.usage) {
              const u = extractClaudeUsage(parsed.usage);
              if (u.inputTokens > 0) inputTokens = u.inputTokens;
              if (u.outputTokens > 0) outputTokens = u.outputTokens;
            }
            if (parsed.is_error) {
              resultError =
                (typeof parsed.result === 'string' && parsed.result) ||
                parsed.error ||
                'Erro na execução do Claude Code.';
            } else if (!fullContent && typeof parsed.result === 'string' && parsed.result) {
              emitChunk(parsed.result);
            }
          }
        },
      });

      if (resultError) {
        return emitError(resultError);
      }
      if (!run.ok) {
        return emitError(run.error || 'Falha ao executar streaming via Claude Code.');
      }

      return emitDone();
    }

    if (providerId === 'codex-cli') {
      clearTimeout(streamTimer);
      const binaryPath = findCodexBinary();
      if (!binaryPath) {
        return emitError('OpenAI Codex CLI (codex.exe) não encontrado no PATH ou AppData.');
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt } = buildCliConversationPrompt(messages, systemPrompt, false, true);
      const args = ['exec', '--skip-git-repo-check'];
      const modelFlag = maybeResolveCodexModelFlag(model);
      if (modelFlag) args.push('-m', modelFlag);

      let stdinPrompt = '';
      if (prompt.length <= MAX_ARG_PROMPT_CHARS && !prompt.startsWith('-')) {
        args.push('--', prompt);
      } else {
        stdinPrompt = prompt;
      }

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLI_CHAT_TIMEOUT_MS,
        onStdoutChunk: (chunk) => {
          if (chunk) emitChunk(chunk);
        },
      });

      if (!run.ok) {
        return emitError(run.error || 'Falha ao executar streaming via OpenAI Codex CLI.');
      }

      return emitDone();
    }

    if (providerId === 'gemini-cli') {
      clearTimeout(streamTimer);
      const binaryPath = findGeminiCliBinary();
      if (!binaryPath) {
        return emitError('Gemini CLI (gemini) não encontrado no PATH.');
      }

      const workingDir = resolveWorkingDir(cwd);
      const { prompt } = buildCliConversationPrompt(messages, systemPrompt, false, true);
      const args = [];
      let stdinPrompt = '';

      if (prompt.length <= MAX_ARG_PROMPT_CHARS) {
        if (prompt.startsWith('-')) {
          args.push(`--prompt=${prompt}`);
        } else {
          args.push('-p', prompt);
        }
      } else {
        args.push('-p', 'Responda às instruções fornecidas via stdin.');
        stdinPrompt = prompt;
      }

      const run = await runCliProcess({
        binaryPath,
        args,
        cwd: workingDir,
        stdinPrompt,
        timeoutMs: DEFAULT_CLI_CHAT_TIMEOUT_MS,
        onStdoutChunk: (chunk) => {
          if (chunk) emitChunk(chunk);
        },
      });

      if (!run.ok) {
        return emitError(run.error || 'Falha ao executar streaming via Gemini CLI.');
      }

      return emitDone();
    }

    return emitError(`Provedor desconhecido: ${providerId}`);
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    return emitError(
      isAbort
        ? 'Tempo limite excedido durante o streaming da IA.'
        : err instanceof Error
        ? err.message
        : String(err)
    );
  } finally {
    clearTimeout(streamTimer);
  }
});

// ============================================================================
// AI Provider Connection Test
// ============================================================================
ipcMain.handle('ai:testProvider', async (_event, req) => {
  const started = Date.now();
  const { providerId, apiKey, baseUrl } = req || {};

  try {
    if (OPENAI_COMPAT_PROVIDERS[providerId]) {
      const compat = OPENAI_COMPAT_PROVIDERS[providerId];
      if (compat.requiresKey && !(apiKey || '').trim()) {
        return { ok: false, latencyMs: 0, message: 'API Key não informada.' };
      }
      if (providerId === 'custom' && !(baseUrl || '').trim()) {
        return { ok: false, latencyMs: 0, message: 'URL base do endpoint customizado não informada.' };
      }

      const url = buildOpenAICompatUrl(baseUrl, compat.defaultBaseUrl, 'models');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(url, {
          headers: {
            ...compat.extraHeaders,
            ...(apiKey && apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
          },
          signal: controller.signal,
        });
        return {
          ok: res.ok,
          latencyMs: Date.now() - started,
          message: res.ok
            ? `Conexão ${compat.label} verificada.`
            : `${compat.label} HTTP ${res.status}`,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    if (providerId === 'anthropic') {
      if (!apiKey) return { ok: false, latencyMs: 0, message: 'API Key não informada.' };
      const url = `${(baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/models`;
      const res = await fetch(url, {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
      return {
        ok: res.ok,
        latencyMs: Date.now() - started,
        message: res.ok ? 'Conexão Anthropic verificada.' : `Erro HTTP ${res.status}`,
      };
    }

    if (providerId === 'gemini') {
      if (!apiKey) return { ok: false, latencyMs: 0, message: 'API Key não informada.' };
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
        apiKey
      )}`;
      const res = await fetch(url);
      return {
        ok: res.ok,
        latencyMs: Date.now() - started,
        message: res.ok ? 'Conexão Google Gemini verificada.' : `Erro HTTP ${res.status}`,
      };
    }

    if (providerId === 'ollama') {
      const url = `${(baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/tags`;
      const res = await fetch(url);
      if (!res.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: `Ollama HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      const count = Array.isArray(data?.models) ? data.models.length : 0;
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `Ollama local ativo (${count} modelo(s) detectado(s)).`,
      };
    }

    if (providerId === 'claude-code') {
      const binaryPath = findClaudeBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: 'Claude Code CLI (claude.exe) não encontrado em ~/.local/bin ou PATH.',
        };
      }

      const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 6000 });
      if (!verRes.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: verRes.error || 'Falha ao consultar versão do Claude Code CLI.',
        };
      }
      const version = (verRes.stdout || verRes.stderr).trim();
      const auth = await getClaudeAuthInfo(binaryPath);

      if (auth && auth.loggedIn === false) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: `Claude Code ${version} detectado, mas não autenticado. Execute "claude login".`,
        };
      }

      const plan = auth?.subscriptionType || auth?.planTier;
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `Claude Code ${version}${plan ? ` (${plan})` : ''} autenticado e pronto.`,
      };
    }

    if (providerId === 'codex-cli') {
      const binaryPath = findCodexBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: 'OpenAI Codex CLI (codex.exe) não encontrado no PATH ou AppData.',
        };
      }
      const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 6000 });
      if (!verRes.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: verRes.error || 'Falha ao consultar versão do Codex CLI.',
        };
      }
      const version = (verRes.stdout || verRes.stderr).trim();
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `OpenAI Codex CLI (${version}) pronto.`,
      };
    }

    if (providerId === 'gemini-cli') {
      const binaryPath = findGeminiCliBinary();
      if (!binaryPath) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: 'Gemini CLI (gemini) não encontrado no PATH.',
        };
      }
      const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 6000 });
      if (!verRes.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: verRes.error || 'Falha ao consultar versão do Gemini CLI.',
        };
      }
      const version = (verRes.stdout || verRes.stderr).trim();
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `Gemini CLI (${version}) pronto.`,
      };
    }

    return { ok: false, latencyMs: 0, message: 'Provedor não suportado.' };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : String(err),
    };
  }
});

// ============================================================================
// Universal Local Bridge Detection & Multi-AI Brain Sync
// ============================================================================
ipcMain.handle('bridges:detectAll', async () => {
  const detectClaude = async () => {
    const binaryPath = findClaudeBinary();
    if (!binaryPath) return { available: false, sessionsCount: 0 };
    const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 5000 });
    const version = verRes.ok ? (verRes.stdout || verRes.stderr).trim() : undefined;
    const sessions = scanClaudeSessions(path.join(os.homedir(), '.claude', 'projects'), 15);
    return {
      available: Boolean(version),
      ...(binaryPath ? { binaryPath } : {}),
      ...(version ? { version } : {}),
      sessionsCount: sessions.length,
    };
  };

  const detectCodex = async () => {
    const binaryPath = findCodexBinary();
    if (!binaryPath) return { available: false };
    const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 5000 });
    const version = verRes.ok ? (verRes.stdout || verRes.stderr).trim() : undefined;
    return {
      available: Boolean(version),
      ...(binaryPath ? { binaryPath } : {}),
      ...(version ? { version } : {}),
    };
  };

  const detectGeminiCli = async () => {
    const binaryPath = findGeminiCliBinary();
    if (!binaryPath) return { available: false };
    const verRes = await execFileAsync(binaryPath, ['--version'], { timeout: 5000 });
    const version = verRes.ok ? (verRes.stdout || verRes.stderr).trim() : undefined;
    return {
      available: Boolean(version),
      ...(binaryPath ? { binaryPath } : {}),
      ...(version ? { version } : {}),
    };
  };

  const detectOllama = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch('http://localhost:11434/api/tags', { signal: controller.signal });
      if (!res.ok) return { available: false, models: [] };
      const data = await res.json();
      const models = Array.isArray(data?.models)
        ? data.models.map((m) => String(m?.name || m?.model || '')).filter(Boolean)
        : [];
      return { available: true, models };
    } catch {
      return { available: false, models: [] };
    } finally {
      clearTimeout(timer);
    }
  };

  const [claude, codex, geminiCli, ollama] = await Promise.all([
    detectClaude(),
    detectCodex(),
    detectGeminiCli(),
    detectOllama(),
  ]);

  return { claude, codex, geminiCli, ollama };
});

ipcMain.handle('ai:syncBrainAll', async (_event, req) => {
  const { markdown = '', cwd } = req || {};
  const targets = [
    { name: 'CLAUDE.md', header: '# CLAUDE.md — Synapse AI IDE' },
    { name: 'AGENTS.md', header: '# AGENTS.md — Instruções Compartilhadas (OpenAI Codex / Agentes)' },
    { name: 'GEMINI.md', header: '# GEMINI.md — Contexto Compartilhado (Gemini CLI)' },
  ];

  const files = targets.map((t) => {
    const res = syncBrainMarkdownToFile(markdown, cwd, t.name, t.header);
    return {
      name: t.name,
      filePath: res.filePath || path.join(resolveWorkingDir(cwd), t.name),
      ok: res.ok,
      ...(res.error ? { error: res.error } : {}),
    };
  });

  const allOk = files.every((f) => f.ok);
  const firstError = files.find((f) => !f.ok)?.error;
  return {
    ok: allOk,
    files,
    ...(firstError ? { error: firstError } : {}),
  };
});

// ============================================================================
// Real Workflow Tools IPC (Zero Fake Tools)
// ============================================================================
ipcMain.handle('tool:http', async (_event, req) => {
  const started = Date.now();
  const {
    method = 'GET',
    url,
    headers = {},
    body,
    timeoutMs = DEFAULT_HTTP_TIMEOUT_MS,
  } = req || {};

  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
    return {
      ok: false,
      status: 0,
      statusText: '',
      body: '',
      latencyMs: Date.now() - started,
      error: 'URL inválida. Utilize http:// ou https://.',
    };
  }

  const normalizedMethod = String(method || 'GET').toUpperCase();
  const clampedTimeout = Math.min(Math.max(Number(timeoutMs) || DEFAULT_HTTP_TIMEOUT_MS, 1000), 60000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), clampedTimeout);

  try {
    const reqHeaders = { ...(headers && typeof headers === 'object' ? headers : {}) };
    const canHaveBody = !['GET', 'HEAD'].includes(normalizedMethod);
    let payloadBody;
    if (canHaveBody && body !== undefined && body !== null && body !== '') {
      payloadBody = typeof body === 'string' ? body : JSON.stringify(body);
      const hasContentType = Object.keys(reqHeaders).some(
        (k) => k.toLowerCase() === 'content-type'
      );
      if (!hasContentType && (payloadBody.trim().startsWith('{') || payloadBody.trim().startsWith('['))) {
        reqHeaders['Content-Type'] = 'application/json';
      }
    }

    const res = await fetch(url.trim(), {
      method: normalizedMethod,
      headers: reqHeaders,
      ...(payloadBody !== undefined ? { body: payloadBody } : {}),
      signal: controller.signal,
    });

    const rawText = await res.text();
    const cappedBody = capString(rawText, MAX_HTTP_BODY_CHARS);
    const latencyMs = Date.now() - started;

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText || '',
      body: cappedBody,
      latencyMs,
      ...(res.ok ? {} : { error: `HTTP ${res.status} ${res.statusText || ''}`.trim() }),
    };
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      statusText: '',
      body: '',
      latencyMs: Date.now() - started,
      error: isAbort
        ? `Requisição HTTP excedeu o tempo limite (${Math.round(clampedTimeout / 1000)}s).`
        : err instanceof Error
        ? err.message
        : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('tool:shell', async (_event, req) => {
  const started = Date.now();
  const { command, cwd, timeoutMs = DEFAULT_SHELL_TIMEOUT_MS } = req || {};

  if (!command || typeof command !== 'string' || !command.trim()) {
    return {
      ok: false,
      stdout: '',
      stderr: '',
      exitCode: -1,
      latencyMs: Date.now() - started,
      error: 'Comando shell vazio.',
    };
  }

  const workingDir = resolveWorkingDir(cwd);
  const clampedTimeout = Math.min(Math.max(Number(timeoutMs) || DEFAULT_SHELL_TIMEOUT_MS, 1000), 120000);

  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let killTimer = null;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutGuard);
      if (killTimer) {
        clearTimeout(killTimer);
        killTimer = null;
      }
      resolve(payload);
    };

    const child = exec(
      command.trim(),
      {
        cwd: workingDir,
        maxBuffer: 256 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const latencyMs = Date.now() - started;
        const safeStdout = capString((stdout || '').toString(), MAX_SHELL_OUTPUT_BYTES);
        const safeStderr = capString((stderr || '').toString(), MAX_SHELL_OUTPUT_BYTES);
        const exitCode = timedOut ? 1 : err ? (typeof err.code === 'number' ? err.code : 1) : 0;

        finish({
          ok: !timedOut && !err,
          stdout: safeStdout,
          stderr: safeStderr,
          exitCode,
          latencyMs,
          ...(timedOut || err
            ? {
                error:
                  timedOut || err?.killed
                    ? `Comando excedeu o tempo limite (${Math.round(clampedTimeout / 1000)}s).`
                    : err.message,
              }
            : {}),
        });
      }
    );

    const timeoutGuard = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
      killTimer = setTimeout(() => {
        finish({
          ok: false,
          stdout: '',
          stderr: '',
          exitCode: 1,
          latencyMs: Date.now() - started,
          error: `Comando excedeu o tempo limite (${Math.round(clampedTimeout / 1000)}s).`,
        });
      }, 2000);
    }, clampedTimeout);
  });
});

ipcMain.handle('tool:readFile', async (_event, req) => {
  const { filePath } = req || {};
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    return {
      ok: false,
      content: '',
      bytes: 0,
      error: 'Caminho do arquivo não informado.',
    };
  }

  const rootDir = openedFolderRoot || PROJECT_DIR;
  const trimmed = filePath.trim();
  const targetPath = path.isAbsolute(trimmed)
    ? path.resolve(trimmed)
    : path.resolve(rootDir, trimmed);

  if (!isRealPathInsideRoot(targetPath, rootDir)) {
    return {
      ok: false,
      content: '',
      bytes: 0,
      error: `Acesso negado: o arquivo precisa estar dentro de ${rootDir}.`,
    };
  }

  let fd = null;
  try {
    if (!fs.existsSync(targetPath)) {
      return {
        ok: false,
        content: '',
        bytes: 0,
        error: `Arquivo não encontrado: ${trimmed}`,
      };
    }

    const stats = fs.statSync(targetPath);
    if (!stats.isFile()) {
      return {
        ok: false,
        content: '',
        bytes: 0,
        error: 'O caminho informado não é um arquivo regular.',
      };
    }

    const bytesToRead = Math.min(stats.size, MAX_READ_FILE_BYTES);
    const buffer = Buffer.alloc(bytesToRead);
    fd = fs.openSync(targetPath, 'r');
    const bytesRead = fs.readSync(fd, buffer, 0, bytesToRead, 0);
    let content = buffer.subarray(0, bytesRead).toString('utf-8');

    if (stats.size > MAX_READ_FILE_BYTES) {
      content += `\n\n... [arquivo truncado em 128KB de ${stats.size} bytes totais]`;
    }

    return {
      ok: true,
      content,
      bytes: bytesRead,
    };
  } catch (err) {
    return {
      ok: false,
      content: '',
      bytes: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore
      }
    }
  }
});

// ============================================================================
// Claude Code Session Bridge IPC
// ============================================================================
ipcMain.handle('claude:status', async () => {
  const binaryPath = findClaudeBinary();
  let version;
  let authInfo = null;

  if (binaryPath) {
    const [verRes, auth] = await Promise.all([
      execFileAsync(binaryPath, ['--version'], { timeout: 5000 }),
      getClaudeAuthInfo(binaryPath),
    ]);
    if (verRes.ok) {
      version = (verRes.stdout || verRes.stderr).trim();
    }
    authInfo = auth;
  }

  const projectsDir =
    (authInfo && typeof authInfo.projectsDirectory === 'string' && authInfo.projectsDirectory) ||
    path.join(os.homedir(), '.claude', 'projects');

  const sessions = scanClaudeSessions(projectsDir, 15);

  return {
    available: Boolean(binaryPath && version),
    ...(binaryPath ? { binaryPath } : {}),
    ...(version ? { version } : {}),
    ...(authInfo && typeof authInfo.loggedIn === 'boolean' ? { loggedIn: authInfo.loggedIn } : {}),
    ...(authInfo?.subscriptionType || authInfo?.planTier
      ? { subscriptionType: authInfo.subscriptionType || authInfo.planTier }
      : {}),
    sessions,
  };
});

ipcMain.handle('claude:syncBrainMd', async (_event, req) => {
  const { markdown = '', cwd } = req || {};
  return syncBrainMarkdownToClaudeMd(markdown, cwd);
});

ipcMain.handle('claude:sendToSession', async (_event, req) => {
  const {
    prompt,
    sessionId,
    sessionName,
    cwd,
    background = false,
    brainMarkdown,
  } = req || {};

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return {
      ok: false,
      error: 'Prompt vazio para envio ao Claude Code.',
    };
  }

  const binaryPath = findClaudeBinary();
  if (!binaryPath) {
    return {
      ok: false,
      error: 'Claude Code CLI (claude.exe) não encontrado em ~/.local/bin ou PATH.',
    };
  }

  const workingDir = resolveWorkingDir(cwd);

  if (brainMarkdown && typeof brainMarkdown === 'string' && brainMarkdown.trim()) {
    const syncRes = syncBrainMarkdownToClaudeMd(brainMarkdown, workingDir);
    if (!syncRes.ok) {
      return {
        ok: false,
        error: `Falha ao sincronizar CLAUDE.md: ${syncRes.error}`,
      };
    }
  }

  const cleanPrompt = prompt.trim();
  const cleanSessionId = sessionId && typeof sessionId === 'string' ? sessionId.trim() : '';
  const cleanSessionName =
    sessionName && typeof sessionName === 'string'
      ? sessionName.replace(/[^\w.\-\s]/g, '').trim().slice(0, 60)
      : '';

  if (background) {
    const args = ['--bg'];
    if (cleanSessionName) args.push('--name', cleanSessionName);
    if (cleanSessionId) args.push('--resume', cleanSessionId);

    let stdinPrompt = '';
    if (cleanPrompt.length <= MAX_ARG_PROMPT_CHARS) {
      args.push('--', cleanPrompt);
    } else {
      stdinPrompt = cleanPrompt;
    }

    const run = await runCliProcess({
      binaryPath,
      args,
      cwd: workingDir,
      stdinPrompt,
      timeoutMs: 30000,
    });

    const combinedOut = (run.stdout || run.stderr || '').trim();
    const uuidMatch = combinedOut.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );
    const shortIdMatch = combinedOut.match(/\b([a-z0-9]{6,16})\b/i);
    const detectedId =
      (uuidMatch && uuidMatch[0]) ||
      cleanSessionId ||
      cleanSessionName ||
      (shortIdMatch && shortIdMatch[1]) ||
      undefined;

    const command = detectedId ? `claude attach ${detectedId}` : 'claude agents';

    return {
      ok: run.ok,
      sessionId: detectedId,
      output: combinedOut || 'Sessão background iniciada no Claude Code.',
      command,
      ...(run.ok ? {} : { error: run.error || 'Falha ao iniciar sessão background no Claude Code.' }),
    };
  }

  // Headless print mode (-p --output-format json)
  const args = ['-p', '--output-format', 'json'];
  if (cleanSessionName && !cleanSessionId) {
    args.push('--name', cleanSessionName);
  }
  if (cleanSessionId) {
    args.push('--resume', cleanSessionId);
  }

  let stdinPrompt = '';
  if (cleanPrompt.length <= MAX_ARG_PROMPT_CHARS) {
    args.push('--', cleanPrompt);
  } else {
    stdinPrompt = cleanPrompt;
  }

  const run = await runCliProcess({
    binaryPath,
    args,
    cwd: workingDir,
    stdinPrompt,
    timeoutMs: DEFAULT_CLAUDE_TIMEOUT_MS,
  });

  const parsed = parseJsonSafe(run.stdout);
  const resolvedSessionId = parsed?.session_id || cleanSessionId || cleanSessionName || undefined;
  const outputText =
    typeof parsed?.result === 'string'
      ? parsed.result
      : (run.stdout || run.stderr || '').trim();
  const isError = !run.ok || Boolean(parsed?.is_error);
  const resumeTarget = resolvedSessionId || cleanSessionName;
  const command = resumeTarget ? `claude --resume ${resumeTarget}` : 'claude --continue';

  return {
    ok: !isError,
    sessionId: resolvedSessionId,
    output: outputText,
    command,
    ...(isError
      ? {
          error:
            (parsed?.is_error && typeof parsed?.result === 'string' ? parsed.result : '') ||
            run.error ||
            'Falha ao enviar prompt para a sessão do Claude Code.',
        }
      : {}),
  };
});

// ============================================================================
// App Lifecycle
// ============================================================================
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
