// ============================================================
// main.cjs — Electron 主进程：窗口 + IPC + 数据库 + 编译引擎
// ============================================================
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const db = require('./db.cjs');
const compiler = require('./compiler.cjs');
const ai = require('./ai.cjs');
const pi = require('./pi.cjs');
const providers = require('./providers.cjs');
const browser = require('./browser.cjs');
const { FlowRunner } = require('./flow.cjs');

let win = null;
const agents = new Map(); // problemId -> PiAgent（每道题一个常驻 RPC 子进程）
const qaAgents = new Map(); // problemId -> 只读问答 PiAgent
const busy = new Map();   // problemId -> true（该题当前有请求在跑）
const qaBusy = new Map();  // problemId -> true（该题问答请求）
const flows = new Map();  // problemId -> FlowRunner（解题流程）
const solveModes = new Map(); // problemId -> solve | review

// Finder/LaunchServices 启动的 app PATH 只有 /usr/bin:/bin，补常见工具目录
// （node/clang++ 等可能在 /usr/local/bin、/opt/homebrew/bin）
process.env.PATH = [
  '/usr/local/bin', '/opt/homebrew/bin', '/opt/local/bin', '/usr/bin', '/bin',
  '/usr/sbin', '/sbin', process.env.PATH,
].filter(Boolean).join(':');

function workspaceDir(problemId) {
  return path.join(app.getPath('userData'), 'pi-workspace', String(problemId));
}

// 单实例锁：两个进程共用同一 SQLite(WAL) 和同一 pi-workspace/<id>，
// 各自的 pi 子进程会互相覆盖 sol.cpp，必须禁止双开
let singleInstanceLock = true;
if (app.requestSingleInstanceLock) {
  singleInstanceLock = app.requestSingleInstanceLock();
} else {
  singleInstanceLock = true;
}
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

// 全局兜底：任何未捕获异常只记日志，不让主进程直接退出
process.on('uncaughtException', (err) => {
  console.log('[uncaughtException]', err && err.stack || err);
});
process.on('unhandledRejection', (reason) => {
  console.log('[unhandledRejection]', reason && reason.stack || reason);
});

function createWindow() {
  win = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 860,
    minHeight: 560,
    title: 'USACO AKer · Arena OS',
    backgroundColor: '#F3EFE6',
    // macOS Liquid Glass：Apple 原生 NSVisualEffectView 材质（vibrancy），26+ 自动渲染为玻璃
    vibrancy: 'under-window',
    visualEffectState: 'followWindow',
    // 窗口控制器用系统默认位置（左栏已下调，红绿灯自然浮在卡片上方玻璃区）
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });
  const dist = path.join(__dirname, '../../dist/index.html');
  if (fs.existsSync(dist)) {
    win.loadFile(dist);
  } else {
    win.loadURL('http://localhost:5173');
  }
  win.on('closed', () => { win = null; });

  // The contest browser is a separate untrusted guest. It gets no app preload,
  // Node access, extra permissions, or non-web protocols.
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.nodeIntegrationInSubFrames = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    prefs.webSecurity = true;
    prefs.allowRunningInsecureContent = false;
    let url;
    try { url = new URL(params.src); } catch { url = null; }
    if (!url || !['http:', 'https:'].includes(url.protocol)) event.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_event, guest) => {
    guest.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    guest.on('will-navigate', (event, url) => {
      if (!/^https?:/i.test(url)) event.preventDefault();
    });
    guest.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) guest.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
  });

  // 蓝牙设备选择：自动选中小米手环（名称含 Mi/Smart Band/Band 等），供心率记录用
  // 没有匹配时不要传空字符串，空字符串会直接取消 requestDevice 请求
  win.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    const target = deviceList.find(d => /mi|smart.?band|手环|xiaomi|redmi/i.test(d.deviceName || ''));
    if (target) {
      event.preventDefault();
      callback(target.deviceId);
    }
  });

  // 诊断：窗口生命周期（排查"窗口没打开"问题）
  win.on('ready-to-show', () => console.log('[main] ready-to-show visible=' + win.isVisible()));
  win.once('show', () => console.log('[main] window shown'));
  win.on('closed', () => console.log('[main] window closed'));
  win.on('unresponsive', () => console.log('[main] window unresponsive'));

  // 诊断/自动化钩子：AKER_AUTOSHOT=<path> 启动后自动截图；AKER_VERBOSE=1 打印渲染日志
  win.webContents.on('console-message', (event) => {
    const msg = typeof event === 'object' && event !== null ? event.message : event;
    if (process.env.AKER_VERBOSE && msg) console.log('[renderer]', msg);
  });
  win.webContents.on('render-process-gone', (e, d) => console.log('[renderer-gone]', JSON.stringify(d)));
  if (process.env.AKER_AUTOSHOT) {
    win.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 3000));
      try {
        if (process.env.AKER_CLICK) {
          await win.webContents.executeJavaScript(
            `document.querySelectorAll('.side-item')[0].click()`);
          await new Promise(r => setTimeout(r, 2000));
        }
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.AKER_AUTOSHOT, img.toPNG());
        console.log('autoshot saved:', process.env.AKER_AUTOSHOT);
        if (process.env.AKER_DUMP) {
          const info = await win.webContents.executeJavaScript(`(() => {
            const g = s => document.querySelectorAll(s).length;
            const first = sel => { const el = document.querySelector(sel); return el ? (el.textContent||'').trim().slice(0, 60) : null; };
            return { problems: g('.side-item'),
                     firstProblem: first('.side-item .name'),
                     tabs: g('.doc-tab'), cases: g('.case-item'),
                     cm: g('.cm-editor'), term: g('.term-line') };
          })()`);
          fs.writeFileSync(process.env.AKER_DUMP, JSON.stringify(info, null, 2));
          console.log('dump:', JSON.stringify(info));
        }
      } catch (err) { console.log('autoshot failed:', err.message); }
    });
  }
}

// ============ IPC 注册 ============
function registerIpc() {
  // ---- problems ----
  ipcMain.handle('problems:list', () => db.listProblems());
  ipcMain.handle('problems:get', (e, id) => db.getProblem(id));
  ipcMain.handle('problems:create', (e, title, meta) => db.createProblem(title, meta));
  ipcMain.handle('problems:save', (e, p) => db.saveProblem(p));
  ipcMain.handle('problems:delete', (e, id) => db.deleteProblem(id));
  ipcMain.handle('problems:rename', (e, id, title) => db.renameProblem(id, title));

  // ---- cases ----
  ipcMain.handle('cases:list', (e, pid) => db.listCases(pid));
  ipcMain.handle('cases:save', (e, c) => db.saveCase(c));
  ipcMain.handle('cases:delete', (e, id) => db.deleteCase(id));

  // ---- postmortems ----
  ipcMain.handle('pm:list', () => db.listPostmortems());
  ipcMain.handle('pm:get', (e, id) => db.getPostmortem(id));
  ipcMain.handle('pm:save', (e, p) => db.savePostmortem(p));
  ipcMain.handle('pm:delete', (e, id) => db.deletePostmortem(id));
  ipcMain.handle('pm:categories', () => db.pmCategories());
  ipcMain.handle('pm:import', () => importPostmortems());

  // ---- contests ----
  ipcMain.handle('contest:start', (e, name) => {
    const hr = db.saveHrSession({
      name: (name || '竞赛') + ' · 全程心率',
      started_at: Date.now(),
      samples: '[]',
    });
    const contest = db.createContest(name || `竞赛 ${new Date().toLocaleString()}`, hr.id);
    fs.mkdirSync(path.join(app.getPath('userData'), 'contests', String(contest.id)), { recursive: true });
    return contest;
  });
  ipcMain.handle('contest:end', (e, id, summary, hrSessionId) => {
    const before = db.getContest(Number(id));
    const saved = db.endContest(Number(id), summary || {}, hrSessionId || null);
    // contest:start 会预建一条空的全程心率会话；结束时若传入了新的记录 id，
    // 那条预建的就成了孤儿（samples='[]'），在这里顺手清掉
    if (before && before.hr_session_id && hrSessionId && before.hr_session_id !== hrSessionId) {
      try {
        const orphan = db.getHrSession(before.hr_session_id);
        if (orphan && (!orphan.samples || orphan.samples === '[]')) db.deleteHrSession(before.hr_session_id);
      } catch {}
    }
    return saved;
  });
  ipcMain.handle('contest:list', () => db.listContests());
  ipcMain.handle('contest:get', (e, id) => db.getContest(Number(id)));
  ipcMain.handle('contest:rename', (e, id, name) => db.renameContest(Number(id), String(name || '')));
  ipcMain.handle('contest:delete', (e, id) => {
    const contest = db.getContest(Number(id));
    db.deleteContest(Number(id));
    // 赛事自建的心率会话随之删除，避免孤儿记录堆在心率列表里
    if (contest && contest.hr_session_id) {
      try { db.deleteHrSession(contest.hr_session_id); } catch {}
    }
    return { ok: true };
  });
  ipcMain.handle('contest:touch-problem', (e, contestId, problemId) => {
    db.touchContestProblem(Number(contestId), Number(problemId));
    return { ok: true };
  });

  // ---- sessions ----
  ipcMain.handle('sessions:list', (e, pid) => db.listSessions(pid));
  ipcMain.handle('sessions:get', (e, id) => db.getSession(id));
  ipcMain.handle('sessions:save', (e, s) => db.saveSession(s));
  ipcMain.handle('sessions:delete', (e, id) => db.deleteSession(id));

  // ---- settings ----
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:set', (e, obj) => {
    db.setSettings(obj);
    try { providers.writeModelsJson(db.getSettings()); } catch {}
    return { ok: true };
  });

  // ---- 搜索/统计 ----
  ipcMain.handle('search:all', (e, q) => db.searchAll(q));
  ipcMain.handle('stats:get', () => db.stats());

  // ---- 编译器 ----
  ipcMain.handle('compiler:detect', () => compiler.detectCompiler());
  ipcMain.handle('compiler:test', (e, arg) => compiler.testProblem(arg));
  ipcMain.handle('compiler:stress', (e, arg) => compiler.runStress(arg));

  // ---- 提示词包（内置资源）----
  ipcMain.handle('prompts:get', () => getPromptBundle());
  const send = evt => { if (win && !win.isDestroyed()) win.webContents.send('ai:token', evt); };
  const getAgent = (problemId, title) => {
    let ag = agents.get(problemId);
    if (!ag || ag.closed) {
      const s = effSettings();
      try {
        ag = new pi.PiAgent({
          problemId,
          title,
          workDir: workspaceDir(problemId),
          sessionDir: path.join(app.getPath('userData'), 'pi-sessions'),
          settings: s,
          systemPrompt: ai.buildSystemPrompt({
            prompts: getPromptBundle(),
            problem: db.getProblem(problemId),
            pms: ai.relatedPostmortems(db.getProblem(problemId), db.listPostmortems()),
          }),
          onEvent: (evt) => {
            if (evt.type === 'done') onSettled(problemId);
            if (evt.type === 'error' || evt.type === 'stopped' || evt.type === 'proc-exit') busy.delete(problemId);
            if (evt.type === 'proc-exit') agents.delete(problemId);
            send({ ...evt, problemId, mode: solveModes.get(problemId) || 'solve', sessionId: problemId });
          },
        });
      } catch (err) {
        console.log('[pi-agent] SPAWN FAILED', problemId, err && err.stack || err);
        return null;
      }
      agents.set(problemId, ag);
    }
    return ag;
  };

  // 生效设置：apiKey/model 按当前 provider 单独解析（providerKeys/providerModels → 旧字段兜底）
  const effSettings = () => {
    const s = db.getSettings();
    const thinkingLevel = ai.THINKING_LEVELS.includes(s.thinkingLevel)
      ? s.thinkingLevel : ai.DEFAULT_THINKING_LEVEL;
    return {
      ...s,
      apiKey: providers.providerKey(s, s.provider),
      model: providers.providerModel(s, s.provider),
      thinkingLevel,
    };
  };

  const getQaAgent = (problemId, title) => {
    let ag = qaAgents.get(problemId);
    if (!ag || ag.closed) {
      try {
        ag = new pi.PiAgent({
          problemId,
          title: `${title || `problem-${problemId}`} · 问答`,
          workDir: workspaceDir(problemId),
          sessionDir: path.join(app.getPath('userData'), 'pi-qa-sessions'),
          sessionId: `qa-${problemId}`,
          settings: effSettings(),
          // 有工具（read/edit），可按用户要求微调工作区代码；约束靠系统提示词
          systemPrompt: ai.buildQuestionSystemPrompt(),
          onEvent: (evt) => {
            if (evt.type === 'done') {
              qaBusy.delete(problemId);
              // 问答里 edit 过代码：同步回 DB + 通知编辑器（files 事件渲染层已消费）
              const saved = pi.syncFilesFromWorkdir(db, problemId, workspaceDir(problemId));
              if (saved) send({ type: 'files', code: saved.code, brute_code: saved.brute_code, gen_code: saved.gen_code, sessionId: problemId });
            }
            if (evt.type === 'error' || evt.type === 'stopped' || evt.type === 'proc-exit') qaBusy.delete(problemId);
            if (evt.type === 'proc-exit') qaAgents.delete(problemId);
            send({ ...evt, problemId, mode: 'qa', sessionId: `qa-${problemId}` });
          },
        });
      } catch (err) {
        console.log('[qa-agent] SPAWN FAILED', problemId, err && err.stack || err);
        return null;
      }
      qaAgents.set(problemId, ag);
    }
    return ag;
  };

  const chooseThinkingLevel = (available, requested) => {
    if (!Array.isArray(available) || !available.length || available.includes(requested)) return requested;
    const target = ai.THINKING_LEVELS.indexOf(requested);
    const ordered = available
      .filter(level => ai.THINKING_LEVELS.includes(level))
      .sort((a, b) => ai.THINKING_LEVELS.indexOf(b) - ai.THINKING_LEVELS.indexOf(a));
    const lower = ordered.find(level => ai.THINKING_LEVELS.indexOf(level) <= target);
    return lower || ordered[ordered.length - 1] || requested;
  };

  const normalizeAttachmentText = (items) => Array.isArray(items)
    ? items.filter(item => item && item.name && typeof item.text === 'string')
      .map(item => ({ name: String(item.name).slice(0, 160), text: item.text.slice(0, 256000) }))
    : [];
  const normalizeImages = (items) => Array.isArray(items)
    ? items.filter(item => item && item.data && item.mimeType)
      .map(item => ({ type: 'image', data: String(item.data), mimeType: String(item.mimeType) }))
    : [];

  const setThinkingLevel = async (problemId, requested) => {
    if (!ai.THINKING_LEVELS.includes(requested)) {
      return { ok: false, msg: '思考强度无效' };
    }
    const targets = [];
    if (problemId !== undefined && problemId !== null) {
      targets.push(agents.get(Number(problemId)), qaAgents.get(Number(problemId)));
    } else {
      targets.push(...agents.values(), ...qaAgents.values());
    }
    let effective = requested;
    for (const ag of targets) {
      if (!ag || ag.closed) continue;
      const actual = chooseThinkingLevel(await ag.getAvailableThinkingLevels(), requested);
      const result = await ag.setThinkingLevel(actual);
      if (result && result.success) effective = actual;
    }
    db.setSettings({ thinkingLevel: effective });
    return { ok: true, thinkingLevel: effective };
  };

  const setModel = async (problemId, provider, model) => {
    if (!provider || !model) return { ok: false, msg: '模型信息无效' };
    const map = providers.parseProviderModels(db.getSettings());
    map[provider] = model;
    db.setSettings({
      provider,
      model,
      providerModels: JSON.stringify(map),
    });
    const targets = problemId === undefined || problemId === null
      ? [...agents.values(), ...qaAgents.values()]
      : [agents.get(Number(problemId)), qaAgents.get(Number(problemId))];
    for (const ag of targets) {
      if (!ag || ag.closed) continue;
      await ag.setModel(provider, model);
    }
    return { ok: true, provider, model, settings: db.getSettings() };
  };

  // agent 一轮结束：同步工作区文件回编辑器（sol/brute/gen.cpp）+ 通知流程引擎
  const onSettled = (problemId) => {
    busy.delete(problemId);
    const saved = pi.syncFilesFromWorkdir(db, problemId, workspaceDir(problemId));
    if (saved) send({ type: 'files', code: saved.code, brute_code: saved.brute_code, gen_code: saved.gen_code, sessionId: problemId });
    const flow = flows.get(problemId);
    if (flow) flow.onSettled();
  };

  // ---------- 解题流程（M5，软件驱动 7 步） ----------
  const newFlow = (problemId, flowOptions = {}) => {
    const flow = new FlowRunner({
      problemId,
      send: (evt) => {
        if (evt.type === 'flow' && (evt.phase === 'done' || evt.phase === 'error')) busy.delete(problemId);
        // flow 事件自带 guided/ultrafast；只有非 flow 事件沿用旧的 solve 标记
        send(evt.type === 'flow' ? evt : { ...evt, mode: 'solve' });
      },
      db,
      prompts: getPromptBundle(),
      workspaceDir: workspaceDir(problemId),
      getAgent,
      syncToWorkdir: pi.syncFilesToWorkdir,
      attachmentText: normalizeAttachmentText(flowOptions.attachmentText),
      images: normalizeImages(flowOptions.images),
      contest: !!db.getProblem(problemId)?.contest_id,
      mode: flowOptions.flowMode === 'ultrafast' ? 'ultrafast' : 'guided',
    });
    flows.set(problemId, flow);
    return flow;
  };
  ipcMain.handle('flow:state', (e, problemId) => {
    const flow = flows.get(Number(problemId));
    return flow ? flow.state() : null;
  });
  ipcMain.handle('flow:start', async (e, arg) => {
    const problemId = Number(arg && arg.problemId);
    const problem = db.getProblem(problemId);
    if (!problem) return { ok: false, msg: '题目不存在' };
    if (busy.get(problemId) || qaBusy.get(problemId)) return { ok: false, reason: 'busy' };
    if (!pi.detectPi()) return { ok: false, reason: 'nopi' };
    let flow = flows.get(problemId);
    if (flow && flow.phase === 'running') return { ok: false, reason: 'busy' };
    // 只有显式传入时才覆盖 mode；暂停恢复沿用原 flow，冷启动沿用 uiFlowMode
    const argMode = arg && (arg.flowMode === 'ultrafast' || arg.flowMode === 'guided')
      ? arg.flowMode : null;
    const savedMode = db.getSettings().uiFlowMode === 'ultrafast' ? 'ultrafast' : 'guided';
    const requestedMode = argMode || (flow ? flow.flowMode : savedMode);
    if (argMode) db.setSettings({ uiFlowMode: requestedMode });
    if (!flow || flow.flowMode !== requestedMode) flow = newFlow(problemId, { ...(arg || {}), flowMode: requestedMode });
    if (flow.phase === 'running') return { ok: false, reason: 'busy' };
    if (flow.phase === 'done') flow = newFlow(problemId, { ...(arg || {}), flowMode: requestedMode }); // 完成后重新开始
    // busy 必须在任何 await 之前同步置位：否则 await setThinkingLevel 期间
    // 连点两次「开始解题」都能通过忙检查，启动两个流程
    busy.set(problemId, true);
    solveModes.set(problemId, 'solve');
    try {
      if (arg && arg.thinkingLevel) await setThinkingLevel(problemId, arg.thinkingLevel);
      flow.attachmentText = normalizeAttachmentText(arg && arg.attachmentText);
      flow.images = normalizeImages(arg && arg.images);
      await flow.start();
      return { ok: true };
    } catch (err) {
      // start() 抛错时 busy / phase 都不回滚，该题此后永远返回 busy，只能重启
      busy.delete(problemId);
      try { flow._fail('启动失败: ' + (err && err.message || err)); } catch {}
      return { ok: false, msg: err && err.message || String(err) };
    }
  });
  ipcMain.handle('flow:stop', async (e, problemId) => {
    const flow = flows.get(Number(problemId));
    if (!flow) return { ok: false };
    await flow.stop();
    busy.delete(Number(problemId));
    return { ok: true };
  });
  ipcMain.handle('flow:skip', async (e, problemId) => {
    const flow = flows.get(Number(problemId));
    if (!flow) return { ok: false, msg: '该题没有进行中的流程' };
    if (flow.phase !== 'running') return { ok: false, msg: '流程当前不在运行中' };
    flow.skip();
    return { ok: true };
  });

  ipcMain.handle('ai:detect', () => pi.detectPi());
  ipcMain.handle('ai:actions', () => ai.ACTION_LABEL);
  ipcMain.handle('ai:chat', async (e, arg) => {
    if (busy.get(arg.problemId) || qaBusy.get(arg.problemId)) return { ok: false, reason: 'busy' };
    const flow = flows.get(arg.problemId);
    if (flow && flow.phase === 'running') return { ok: false, reason: 'flow' };
    if (!pi.detectPi()) return { ok: false, reason: 'nopi' };
    const problem = db.getProblem(arg.problemId);
    if (!problem) return { ok: false, msg: '题目不存在' };
    // style-unify 需要对照本场其它题目的代码
    const contestSiblings = arg.action === 'style-unify'
      ? ai.contestSiblings(db, problem)
      : [];
    const userContent = ai.buildUserContent({
      action: arg.action || null,
      message: arg.message || '',
      problem,
      cases: db.listCases(problem.id).filter(c => !c.is_stress).slice(0, ai.MAX_CASE),
      prompts: getPromptBundle(),
      attachmentText: normalizeAttachmentText(arg.attachmentText),
      contestSiblings,
    });
    if (!userContent.trim()) return { ok: false, msg: '消息为空' };
    let ag = agents.get(problem.id);
    if (!ag) {
      // 有历史时先建 agent 读 session，但无需预热：chat 本身就会恢复上下文
      ag = getAgent(problem.id, problem.title);
    }
    if (!ag) { busy.delete(problem.id); return { ok: false, msg: 'AI agent 启动失败，请检查设置或重启应用' }; }
    solveModes.set(problem.id, arg.action === 'review' ? 'review' : 'solve');
    busy.set(problem.id, true);
    try {
      await ag.prompt(userContent, normalizeImages(arg.images));
      return { ok: true };
    } catch (err) {
      busy.delete(problem.id);
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('ai:history', async (e, problemId) => {
    if (!pi.detectPi()) return { ok: false, reason: 'nopi' };
    const problem = db.getProblem(problemId);
    if (!problem) return { ok: false, msg: '题目不存在' };
    const ag = getAgent(problemId, problem.title);
    if (!ag) return { ok: false, msg: 'agent 启动失败' };
    const msgs = await ag.getMessages();
    return { ok: true, messages: ai.messagesToHistory(msgs) };
  });
  ipcMain.handle('ai:qa-history', async (e, problemId) => {
    if (!pi.detectPi()) return { ok: false, reason: 'nopi' };
    const problem = db.getProblem(problemId);
    if (!problem) return { ok: false, msg: '题目不存在' };
    const ag = getQaAgent(problemId, problem.title);
    if (!ag) return { ok: false, msg: '问答 agent 启动失败' };
    const msgs = await ag.getMessages();
    return { ok: true, messages: ai.messagesToHistory(msgs) };
  });
  ipcMain.handle('ai:qa-chat', async (e, arg) => {
    const problemId = Number(arg && arg.problemId);
    if (busy.get(problemId) || qaBusy.get(problemId)) return { ok: false, reason: 'busy' };
    if (!pi.detectPi()) return { ok: false, reason: 'nopi' };
    const problem = db.getProblem(problemId);
    if (!problem) return { ok: false, msg: '题目不存在' };
    const userContent = ai.buildQuestionPrompt({
      problem,
      message: arg.message || '',
      attachmentText: normalizeAttachmentText(arg.attachmentText),
    });
    if (!userContent.trim()) return { ok: false, msg: '问题为空' };
    const ag = getQaAgent(problemId, problem.title);
    if (!ag) return { ok: false, msg: '问答 agent 启动失败' };
    // 先把编辑器当前代码写进工作区，QA 的 edit 才不会改到过期文件
    pi.syncFilesToWorkdir(db, problemId, workspaceDir(problemId));
    qaBusy.set(problemId, true);
    try {
      await ag.prompt(userContent, normalizeImages(arg.images));
      return { ok: true };
    } catch (err) {
      qaBusy.delete(problemId);
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('ai:set-thinking-level', async (e, arg) => {
    try {
      return await setThinkingLevel(arg && arg.problemId, arg && arg.level);
    } catch (err) {
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('ai:set-model', async (e, arg) => {
    try {
      return await setModel(arg && arg.problemId, arg && arg.provider, arg && arg.model);
    } catch (err) {
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('ai:stop', async (e, arg) => {
    const problemId = Number(arg && typeof arg === 'object' ? arg.problemId : arg);
    const mode = arg && typeof arg === 'object' ? arg.mode : 'solve';
    const ag = mode === 'qa' ? qaAgents.get(problemId) : agents.get(problemId);
    if (!ag) return { ok: false };
    await ag.abort();
    return { ok: true };
  });
  ipcMain.handle('ai:clear', async (e, problemId) => {
    const ag = agents.get(problemId);
    if (!ag) return { ok: true };
    const r = await ag.cmd({ type: 'new_session' });
    return { ok: !!r.success };
  });
  ipcMain.handle('ai:models', async (e, provider) => providers.listModels(provider, db.getSettings()));
  ipcMain.handle('ai:test-provider', async (e, provider) => providers.testProvider(provider, db.getSettings()));
  ipcMain.handle('ai:open-workdir', async () => {
    const dir = path.join(app.getPath('userData'), 'pi-workspace');
    fs.mkdirSync(dir, { recursive: true });
    const r = await shell.openPath(dir);
    return { ok: !r };
  });
  // 从 pi 工作区刷新代码到编辑器（只读）
  ipcMain.handle('ai:workdir-files', (e, problemId) => {
    const problem = db.getProblem(problemId);
    if (!problem) return { ok: false };
    return { ok: true, ...pi.readWorkdirFiles(workspaceDir(problemId)) };
  });

  // ---- 心率记录（小米手环 BLE）----
  ipcMain.handle('hr:list', () => db.listHrSessions());
  ipcMain.handle('hr:get', (e, id) => db.getHrSession(id));
  ipcMain.handle('hr:save', (e, s) => db.saveHrSession(s));
  ipcMain.handle('hr:delete', (e, id) => db.deleteHrSession(id));

  // ---- 内置比赛浏览器（guest 页面能力只在主进程暴露）----
  ipcMain.handle('browser:arm-submit', async (e, arg) => {
    try {
      const problemId = Number(arg && arg.problemId);
      const problem = db.getProblem(problemId);
      if (!problem) return { ok: false, msg: '请先选择当前题目' };
      return await browser.armSubmit({
        host: win,
        guestId: arg && arg.guestId,
        db,
        problemId,
        workDir: workspaceDir(problemId),
        syncToWorkdir: pi.syncFilesToWorkdir,
      });
    } catch (err) {
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('browser:extract', async (e, arg) => {
    try {
      const page = await browser.capturePage({ host: win, guestId: arg && arg.guestId });
      const draft = await browser.extractWithAi({
        settings: effSettings(),
        baseDir: app.getPath('userData'),
        page,
      });
      return { ok: true, page: { url: page.url, title: page.title }, draft };
    } catch (err) {
      return { ok: false, msg: err.message || String(err) };
    }
  });
  ipcMain.handle('browser:import', (e, arg) => {
    try {
      return browser.saveExtraction(db, arg && arg.problemId, arg && arg.draft, !!(arg && arg.overwrite));
    } catch (err) {
      return { ok: false, msg: err.message || String(err) };
    }
  });
}

function getPromptBundle() {
  const base = path.join(__dirname, '../../prompts');
  const read = (f) => { try { return fs.readFileSync(path.join(base, f), 'utf8'); } catch { return ''; } };
  const flow = {};
  for (const f of ['read', 'recall', 'think', 'code', 'debug', 'review', 'style-unify', 'postmortem', 'ultrafast-solve', 'chat']) {
    flow[f] = read(path.join('flow', f + '.md'));
  }
  return {
    agents: read('AGENTS.md'),
    agent: read('docs/agent.md'),
    antiCheat: read('docs/anti-cheat.md'),
    style: read('docs/style.md'),
    flow,
  };
}

// ============ 复盘库导入：.agent/postmortems/ 下的题后总结（按子目录分类） ============
function importPostmortems() {
  const root = path.join(__dirname, '..', '..', '..', '.agent', 'postmortems');
  if (!fs.existsSync(root)) return { ok: false, msg: '未找到 .agent/postmortems 文件夹' };
  let imported = 0, skipped = 0;
  const walk = (dir, cat) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'example.md') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full, e.name); continue; }
      if (!e.name.endsWith('.md')) continue;
      const title = e.name.replace(/\.md$/, '');
      const exists = db.listPostmortems().some(p => p.title === title);
      if (exists) { skipped++; continue; }
      db.savePostmortem({ title, category: cat || 'other', content: fs.readFileSync(full, 'utf8'), problem_ref: '' });
      imported++;
    }
  };
  walk(root, '');
  return { ok: true, imported, skipped };
}

// ============ 启动 ============
function startApp() {
  // Arena OS keeps the native title bar aligned with the light product surface.
  if (process.platform === 'darwin' && app.setAppearance) app.setAppearance('light');
  db.init();
  try { providers.writeModelsJson(db.getSettings()); } catch {}
  registerIpc();
  createWindow();
  try { importPostmortems(); } catch (err) { console.log('[pm-import]', err && err.message); }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}

function stopAllAgents() {
  for (const ag of agents.values()) ag.close();
  for (const ag of qaAgents.values()) ag.close();
  agents.clear();
  qaAgents.clear();
}

// 入口判断：打包版（app.isPackaged）必定是入口；开发模式下 electron .（app 目录）或
// 直接指定 main.cjs 时自动启动；测试脚本（scripts/*.cjs）作为入口时不自动启动。
// 注意：打包版经 Finder/LaunchServices 启动时 process.argv 里没有 argv[1]，不能依赖它判断。
const appRoot = path.join(__dirname, '..', '..');
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isAppEntry = app.isPackaged || entryFile === appRoot || entryFile === __filename;
if (isAppEntry && singleInstanceLock) {
  app.whenReady().then(startApp);
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  stopAllAgents();
});

module.exports = { startApp, registerIpc, createWindow, setWin: (w) => { win = w; }, stopAllAgents };
