// ============================================================
// pi.cjs — 内嵌 Pi Coding Agent（RPC 模式，每道题一个常驻子进程）
// 协议见 pi 包 docs/rpc.md：stdin 发 JSONL 命令，stdout 收 JSONL 响应/事件
// 二进制位置可用 PI_BIN 环境变量覆盖（测试/自定义安装用）
// ============================================================
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { StringDecoder } = require('node:string_decoder');

// 内置 pi agent（随 app 打包，不调用系统安装的 pi）
const BUNDLED_CLI = path.join(__dirname, '..', '..', 'node_modules',
  '@earendil-works', 'pi-coding-agent', 'dist', 'cli.js');
const REPO_ROOT = path.join(__dirname, '..', '..', '..'); // 原项目根目录

// ---------- pi 运行环境 ----------
// 真内置：cli.js 的 shebang 是 #!/usr/bin/env node，Finder 启动的 app PATH 里没有 node，
// 直接 spawn 脚本必然失败。统一用 Electron 自带 Node 运行（ELECTRON_RUN_AS_NODE=1），
// 零外部依赖。PI_CODING_AGENT_DIR 把 pi 的配置目录（models.json 等）隔离到 app 自己的目录。
function agentConfigDir() {
  const { app } = require('electron');
  const base = path.join(app.getPath('userData'), 'pi-agent');
  fs.mkdirSync(base, { recursive: true });
  return base;
}
// 运行器选择（避免把 pi 进程注册进程序坞）：
// - 开发模式（脚本在物理 node_modules，路径无 .asar）：用系统 node（普通 CLI，不注册 LaunchServices）
// - 打包模式（脚本在 app.asar 内，只有 Electron node 能读）：用「影子 bundle」——
//   在 userData 里建一个 bundle 外的目录：复制 34KB 的 Electron stub + 软链 Frameworks，
//   ELECTRON_RUN_AS_NODE 跑它（asar 支持完整保留）。路径不在 .app 内，macOS 不会把它
//   注册成 Foreground 应用，程序坞不会再冒出一堆 pi/exec 窗口。
let runnerCache = null;
function nodeRunner() {
  if (runnerCache) return runnerCache;
  if (process.env.PI_NODE_BIN) { runnerCache = process.env.PI_NODE_BIN; return runnerCache; }
  if (!String(piScript()).includes('.asar')) {
    try {
      const r = spawnSync('node', ['--version'], { timeout: 5000, encoding: 'utf8' });
      if (r.status === 0) { runnerCache = 'node'; return runnerCache; }
    } catch {}
  }
  runnerCache = shadowRunner();
  return runnerCache;
}
let shadowCache = null;
function shadowRunner() {
  if (shadowCache) return shadowCache;
  try {
    const base = path.join(agentConfigDir(), 'runner');
    const macos = path.join(base, 'Contents', 'MacOS');
    const runner = path.join(macos, 'pi-runner');
    const realFw = path.resolve(path.dirname(process.execPath), '..', 'Frameworks');
    fs.mkdirSync(macos, { recursive: true });
    if (!fs.existsSync(runner)) fs.copyFileSync(process.execPath, runner);
    const fwLink = path.join(base, 'Contents', 'Frameworks');
    let needLink = true;
    try { if (fs.realpathSync(fwLink) === fs.realpathSync(realFw)) needLink = false; } catch { needLink = true; }
    if (needLink) {
      fs.rmSync(fwLink, { recursive: true, force: true });
      fs.symlinkSync(realFw, fwLink, 'dir');
    }
    shadowCache = runner;
    return runner;
  } catch {
    shadowCache = process.execPath; // 兜底：直接跑（代价是程序坞会注册进程）
    return shadowCache;
  }
}
function needsElectronNode(runner) { return runner !== 'node'; }
function piEnv(extra, runner) {
  const env = { ...process.env, PI_CODING_AGENT_DIR: agentConfigDir(), ...extra };
  if (needsElectronNode(runner)) env.ELECTRON_RUN_AS_NODE = '1';
  return env;
}

function piScript() {
  if (process.env.PI_BIN) return process.env.PI_BIN; // 测试/自定义覆盖
  let p = BUNDLED_CLI;
  // 不要映射到 asar.unpacked：pi 的依赖（cross-spawn 等）在 app.asar 的 node_modules 里，
  // 从 unpacked 路径启动时 ESM 解析不到（两个目录树），会 ERR_MODULE_NOT_FOUND。
  // Electron 的 node（ELECTRON_RUN_AS_NODE）自带 asar 文件系统补丁，直接跑 asar 内脚本没问题。
  return p;
}
function piAvailable() {
  return fs.existsSync(piScript());
}

// ---------- 工作区预置 ----------
// 注意：不种 AGENTS.md！老的 AGENTS.md 是"自行跑完整 9 步流程"的入口地图，
// agent 一读就会抢跑：自己读题/建 TODO/写码/自检，绕开软件控制的流程。
// 规则全文由软件按步骤注入，这里只放参考文件。
function seedWorkspace(workDir, title) {
  fs.mkdirSync(workDir, { recursive: true });
  const cp = (src, dst) => { try { fs.copyFileSync(src, dst); } catch {} };
  const docsSrc = path.join(__dirname, '..', '..', 'prompts', 'docs');
  if (fs.existsSync(docsSrc)) {
    const dst = path.join(workDir, '.agent', 'docs');
    fs.mkdirSync(dst, { recursive: true });
    for (const f of ['agent.md', 'anti-cheat.md', 'style.md']) {
      cp(path.join(docsSrc, f), path.join(dst, f));
      // 根目录也放一份：agent 有时直接在 cwd 读 agent.md/anti-cheat.md/style.md，
      // 只放 .agent/docs 会导致 cat 失败 exit 1（日志标红）
      cp(path.join(docsSrc, f), path.join(workDir, f));
    }
  }
  const pmsSrc = path.join(REPO_ROOT, '.agent', 'postmortems');
  if (fs.existsSync(pmsSrc)) {
    const dst = path.join(workDir, '.agent', 'postmortems');
    fs.mkdirSync(dst, { recursive: true });
    const walk = (dir, rel) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const s = path.join(dir, e.name);
        const d = path.join(dst, rel, e.name);
        if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); walk(s, path.join(rel, e.name)); }
        else if (e.name.endsWith('.md')) cp(s, d);
      }
    };
    walk(pmsSrc, '');
  }
}

function piBin() {
  if (process.env.PI_BIN) return process.env.PI_BIN; // 测试/自定义覆盖
  let p = BUNDLED_CLI;
  // 打包后 cli.js 在 asar 里无法直接 spawn，映射到 asar.unpacked
  if (p.includes('.asar')) {
    const up = p.replace(/\.asar\//, '.asar.unpacked/');
    if (fs.existsSync(up)) p = up;
  }
  return fs.existsSync(p) ? p : null;
}
function readWorkdirFiles(workDir) {
  const read = (f) => { try { return fs.readFileSync(path.join(workDir, f), 'utf8'); } catch { return null; } };
  return { code: read('sol.cpp'), brute_code: read('brute.cpp'), gen_code: read('gen.cpp') };
}

let piDetected = null; // 缓存成功结果，避免每条消息都 spawn --version
let piDetectedBin = null;
function detectPi() {
  const bin = piScript();
  if (!fs.existsSync(bin)) return null;
  if (piDetected && piDetectedBin === bin) return piDetected;
  try {
    const runner = nodeRunner();
    const r = spawnSync(runner, [bin, '--version'], { timeout: 8000, encoding: 'utf8', env: piEnv({}, runner) });
    if (r.status !== 0) return null;
    const ver = (r.stdout || '').split('\n')[0].trim();
    piDetected = { name: 'pi (内置)', version: ver, path: bin };
    piDetectedBin = bin;
    return piDetected;
  } catch {
    return null;
  }
}

class PiAgent {
  // opts: { problemId, title, workDir, sessionDir, sessionId(默认 problemId),
  //         settings:{provider,model,apiKey,thinkingLevel}, systemPrompt,
  //         noTools, onEvent }
  constructor(opts) {
    this.problemId = opts.problemId;
    this.onEvent = opts.onEvent;
    this.closed = false;
    this.buf = '';
    this.cmdSeq = 0;
    this.pending = new Map(); // id -> resolve
    seedWorkspace(opts.workDir, opts.title);
    fs.mkdirSync(opts.sessionDir, { recursive: true });

    const args = [
      '--mode', 'rpc',
      '--session-dir', opts.sessionDir,
      '--session-id', String(opts.sessionId !== undefined ? opts.sessionId : opts.problemId),
      '--name', opts.title || `problem-${opts.problemId}`,
      '--system-prompt', opts.systemPrompt,
      '--no-context-files', '--no-skills', '--no-extensions',
      '-a', // 信任本项目目录（app 自建的工作区/会话目录）
    ];
    if (opts.noTools) args.push('--no-tools');
    const s = opts.settings || {};
    if (s.provider) args.push('--provider', s.provider);
    if (s.model) args.push('--model', s.model);
    if (s.apiKey) args.push('--api-key', s.apiKey);
    if (s.thinkingLevel) args.push('--thinking', s.thinkingLevel);

    const runner = nodeRunner();
    this.proc = spawn(runner, [piScript(), ...args], {
      cwd: opts.workDir,
      env: piEnv({ PI_SKIP_VERSION_CHECK: '1', PI_TELEMETRY: '0' }, runner),
    });
    this.decoder = new StringDecoder('utf8');
    this.proc.stdout.on('data', d => this._onData(d));
    this.proc.stderr.on('data', d => this.onEvent({ type: 'proc-stderr', text: String(d).slice(0, 500) }));
    this.proc.on('error', err => this.onEvent({ type: 'proc-error', text: err.message }));
    // 子进程退出后必须立刻置 closed 并 reject 所有在途命令：
    // 否则后续 prompt 会写已关闭管道触发 EPIPE，把整个主进程打崩
    this.proc.on('exit', code => {
      this.closed = true;
      this._rejectPending('pi agent 进程已退出 (code=' + code + ')');
      this.onEvent({ type: 'proc-exit', code });
    });
    // stdin 的 EPIPE 必须吃掉：程序提前退出时写入会触发 error 事件
    if (this.proc.stdin) this.proc.stdin.on('error', () => {});
  }

  _onData(d) {
    // 用 StringDecoder 累积解码：多字节 UTF-8（中文）跨 chunk 时不会被截成 U+FFFD
    this.buf += this.decoder.write(d);
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '');
      this.buf = this.buf.slice(i + 1);
      if (!line.trim()) continue;
      let j;
      try { j = JSON.parse(line); } catch { continue; }
      if (j.type === 'response') {
        const p = this.pending.get(j.id);
        if (p) { this.pending.delete(j.id); p(j); }
      } else {
        this._mapEvent(j);
      }
    }
  }

  _rejectPending(reason) {
    for (const [id, fn] of this.pending) {
      this.pending.delete(id);
      try { fn({ success: false, error: reason }); } catch {}
    }
  }

  // RPC 事件 → 应用事件（delta/thinking/tool-*/done/stopped/error）
  _mapEvent(j) {
    if (j.type === 'message_update' && j.assistantMessageEvent) {
      const a = j.assistantMessageEvent;
      if (a.type === 'text_delta') return this.onEvent({ type: 'delta', text: a.delta });
      if (a.type === 'text_start') return this.onEvent({ type: 'stream', kind: 'text' });
      if (a.type === 'thinking_delta') return this.onEvent({ type: 'thinking', text: a.delta });
      if (a.type === 'thinking_start') return this.onEvent({ type: 'stream', kind: 'thinking' });
      if (a.type === 'error') return this.onEvent({ type: 'error', text: a.reason || 'agent error' });
      return; // text_end / toolcall_* / done 等无需处理
    }
    switch (j.type) {
      case 'agent_start': return this.onEvent({ type: 'agent-start' });
      case 'agent_settled': return this.onEvent({ type: 'done' });
      case 'tool_execution_start':
        return this.onEvent({ type: 'tool-start', name: j.toolName || '', args: j.args });
      case 'tool_execution_update': {
        const t = j.partialResult && j.partialResult.content
          ? j.partialResult.content.map(c => c.text || '').join('\n') : '';
        return this.onEvent({ type: 'tool-update', name: j.toolName || '', text: t.slice(0, 2000) });
      }
      case 'tool_execution_end': {
        const t = j.result && j.result.content
          ? j.result.content.map(c => c.text || '').join('\n') : '';
        return this.onEvent({ type: 'tool-end', name: j.toolName || '', text: t.slice(0, 2000), isError: !!j.isError });
      }
      default: return; // compaction / auto_retry / queue 等忽略
    }
  }

  cmd(obj) {
    if (this.closed) return Promise.resolve({ success: false, error: 'agent closed' });
    const id = 'c' + (++this.cmdSeq);
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      // RPC ack 超时放宽到 180s：长会话压缩（compaction）/ 模型加载慢时 ack 可能很晚
      // PI_RPC_TIMEOUT_MS 供测试覆盖（模拟 ack 慢）
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) resolve({ success: false, error: 'pi 命令超时' });
      }, Number(process.env.PI_RPC_TIMEOUT_MS) || 180000);
      const wrapped = (r) => { clearTimeout(timer); resolve(r); };
      this.pending.set(id, wrapped);
      try {
        if (!this.proc.stdin || this.proc.stdin.destroyed) throw new Error('pi stdin 已关闭');
        this.proc.stdin.write(JSON.stringify({ ...obj, id }) + '\n');
      } catch (err) { this.pending.delete(id); wrapped({ success: false, error: err.message }); }
    });
  }

  async prompt(text, images) {
    const r = await this.cmd({ type: 'prompt', message: text, images: images && images.length ? images : undefined });
    if (!r.success) throw new Error(r.error || 'pi prompt 被拒绝');
    return r;
  }

  async setThinkingLevel(level) {
    return this.cmd({ type: 'set_thinking_level', level });
  }

  async setModel(provider, modelId) {
    return this.cmd({ type: 'set_model', provider, modelId });
  }

  async getAvailableThinkingLevels() {
    const r = await this.cmd({ type: 'get_available_thinking_levels' });
    return (r.success && r.data && Array.isArray(r.data.levels)) ? r.data.levels : [];
  }

  async abort() {
    return this.cmd({ type: 'abort' });
  }

  async getMessages() {
    const r = await this.cmd({ type: 'get_messages' });
    return (r.success && r.data && r.data.messages) || [];
  }

  close() {
    this.closed = true;
    this._rejectPending('closed');
    // stdin.end() 只发 EOF，agent 若正在等模型响应会忽略；超时后强杀，避免残留进程继续写工作区
    try { this.proc.stdin.end(); } catch {}
    const proc = this.proc;
    const timer = setTimeout(() => {
      try { if (proc && !proc.killed) proc.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { if (proc && !proc.killed) proc.kill('SIGKILL'); } catch {} }, 1500);
    }, 800);
    if (timer.unref) timer.unref();
  }
}

// ---------- 从工作区同步文件回 DB（agent 完成后调用） ----------
function syncFilesFromWorkdir(db, problemId, workDir) {
  const p = db.getProblem(problemId);
  if (!p) return null;
  const read = (f) => { try { return fs.readFileSync(path.join(workDir, f), 'utf8'); } catch { return null; } };
  const patch = {};
  const map = { code: 'sol.cpp', brute_code: 'brute.cpp', gen_code: 'gen.cpp' };
  for (const [key, file] of Object.entries(map)) {
    const c = read(file);
    if (c !== null && c !== (p[key] || '')) patch[key] = c;
  }
  if (!Object.keys(patch).length) return null;
  return db.saveProblem({ ...p, ...patch });
}

// ---------- 把 DB 里的代码写进工作区（prompt 前调用，保证 agent 编辑的是编辑器当前版本） ----------
function syncFilesToWorkdir(db, problemId, workDir) {
  const p = db.getProblem(problemId);
  if (!p) return;
  fs.mkdirSync(workDir, { recursive: true });
  const map = { code: 'sol.cpp', brute_code: 'brute.cpp', gen_code: 'gen.cpp' };
  for (const [key, file] of Object.entries(map)) {
    const c = p[key] || '';
    const full = path.join(workDir, file);
    let cur = null;
    try { cur = fs.readFileSync(full, 'utf8'); } catch {}
    if (c && c !== cur) fs.writeFileSync(full, c);
  }
}

// ---------- 查询某 provider 可用模型（pi --list-models，表输出在 stderr） ----------
function listModels(provider) {
  const bin = piScript();
  if (!fs.existsSync(bin)) return [];
  try {
    const runner = nodeRunner();
    const r = spawnSync(runner, [bin, '-p', '--mode', 'json', '--no-session', '--offline', '--list-models', provider || ''],
      { timeout: 20000, encoding: 'utf8', env: piEnv({}, runner) });
    if (r.status !== 0) return [];
    const text = (r.stdout || '') + (r.stderr || '');
    const out = [];
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('provider') || t.startsWith('---')) continue;
      const p = t.split(/\s+/);
      if (p.length >= 2) out.push({ provider: p[0], model: p[1] });
    }
    return out;
  } catch {
    return [];
  }
}

module.exports = { detectPi, PiAgent, syncFilesFromWorkdir, syncFilesToWorkdir, listModels, readWorkdirFiles, agentConfigDir, piScript };