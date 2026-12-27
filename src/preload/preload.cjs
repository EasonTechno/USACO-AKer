// preload.cjs — 通过 contextBridge 暴露安全 API 给渲染进程
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  // problems
  listProblems: () => invoke('problems:list'),
  getProblem: (id) => invoke('problems:get', id),
  createProblem: (title, meta) => invoke('problems:create', title, meta),
  saveProblem: (p) => invoke('problems:save', p),
  deleteProblem: (id) => invoke('problems:delete', id),
  renameProblem: (id, title) => invoke('problems:rename', id, title),
  // cases
  listCases: (pid) => invoke('cases:list', pid),
  saveCase: (c) => invoke('cases:save', c),
  deleteCase: (id) => invoke('cases:delete', id),
  // postmortems
  listPostmortems: () => invoke('pm:list'),
  getPostmortem: (id) => invoke('pm:get', id),
  savePostmortem: (p) => invoke('pm:save', p),
  deletePostmortem: (id) => invoke('pm:delete', id),
  pmCategories: () => invoke('pm:categories'),
  pmImport: () => invoke('pm:import'),
  // sessions
  listSessions: (pid) => invoke('sessions:list', pid),
  getSession: (id) => invoke('sessions:get', id),
  saveSession: (s) => invoke('sessions:save', s),
  deleteSession: (id) => invoke('sessions:delete', id),
  // settings
  getSettings: () => invoke('settings:get'),
  setSettings: (obj) => invoke('settings:set', obj),
  // search / stats
  searchAll: (q) => invoke('search:all', q),
  getStats: () => invoke('stats:get'),
  // compiler
  detectCompiler: () => invoke('compiler:detect'),
  testProblem: (arg) => invoke('compiler:test', arg),
  runStress: (arg) => invoke('compiler:stress', arg),
  // prompts
  getPrompts: () => invoke('prompts:get'),
  // AI（内嵌 pi agent）
  aiChat: (payload) => invoke('ai:chat', payload),
  aiQaChat: (payload) => invoke('ai:qa-chat', payload),
  aiQaHistory: (problemId) => invoke('ai:qa-history', problemId),
  aiSetThinkingLevel: (payload) => invoke('ai:set-thinking-level', payload),
  aiSetModel: (payload) => invoke('ai:set-model', payload),
  aiStop: (problemId, mode) => invoke('ai:stop', { problemId, mode }),
  aiHistory: (problemId) => invoke('ai:history', problemId),
  aiClear: (problemId) => invoke('ai:clear', problemId),
  aiDetect: () => invoke('ai:detect'),
  aiModels: (provider) => invoke('ai:models', provider),
  aiTestProvider: (provider) => invoke('ai:test-provider', provider),
  aiOpenWorkdir: () => invoke('ai:open-workdir'),
  aiWorkdirFiles: (problemId) => invoke('ai:workdir-files', problemId),
  aiActions: () => invoke('ai:actions'),
  // 内置比赛浏览器
  browserArmSubmit: (payload) => invoke('browser:arm-submit', payload),
  browserExtract: (payload) => invoke('browser:extract', payload),
  browserImport: (payload) => invoke('browser:import', payload),
  contestStart: (name) => invoke('contest:start', name),
  contestEnd: (id, summary, hrSessionId) => invoke('contest:end', id, summary, hrSessionId),
  contestList: () => invoke('contest:list'),
  contestGet: (id) => invoke('contest:get', id),
  contestRename: (id, name) => invoke('contest:rename', id, name),
  contestDelete: (id) => invoke('contest:delete', id),
  contestTouchProblem: (contestId, problemId) => invoke('contest:touch-problem', contestId, problemId),
  // 解题流程
  flowStart: (payload) => invoke('flow:start', typeof payload === 'object' ? payload : { problemId: payload }),
  flowStop: (problemId) => invoke('flow:stop', problemId),
  flowSkip: (problemId) => invoke('flow:skip', problemId),
  flowState: (problemId) => invoke('flow:state', problemId),
  // 心率记录
  hrList: () => invoke('hr:list'),
  hrGet: (id) => invoke('hr:get', id),
  hrSave: (s) => invoke('hr:save', s),
  hrDelete: (id) => invoke('hr:delete', id),
  onAiEvent: (cb) => {
    const l = (_e, evt) => cb(evt);
    ipcRenderer.on('ai:token', l);
    return () => ipcRenderer.removeListener('ai:token', l);
  },
});
