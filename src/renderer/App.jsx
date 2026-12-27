// App.jsx — Arena OS shell. IPC and runtime behavior stay in the Electron main process.
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Item } from '@astryxdesign/core/Item';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { StackItem } from '@astryxdesign/core/Stack';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import Sidebar from './components/Sidebar.jsx';
import EditorPane from './components/EditorPane.jsx';
import KaiPanel from './components/AgentStream.jsx';
import Terminal from './components/Terminal.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { NewProblemModal, RenameModal, HrModal, ContestNameModal, ConfirmDialog } from './components/Modals.jsx';
import SettingsPage from './components/SettingsPage.jsx';
import WorkspaceHome from './components/WorkspaceHome.jsx';
import BrowserPane from './components/BrowserPane.jsx';
import HeartRateProvider, { useHeartRate } from './components/HeartRateProvider.jsx';
import {
  BrainCircuit,
  Code2,
  HeartPulse,
  Ico,
  Safari,
  Trophy,
} from './lib/ui-icons.jsx';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const SIDE_MIN = 200, SIDE_MAX = 320;
const RIGHT_MIN = 300, RIGHT_MAX = 460;

export default function App() {
  return <HeartRateProvider api={window.api}><AppBody /></HeartRateProvider>;
}

function AppBody() {
  const [problems, setProblems] = useState([]);
  const [pms, setPms] = useState([]);
  const [compiler, setCompiler] = useState(null);
  const [view, setView] = useState('problems'); // problems | postmortems | settings
  const [centerTab, setCenterTab] = useState('editor'); // editor | browser
  const [browserMounted, setBrowserMounted] = useState(false);
  const [curId, setCurId] = useState(null);
  const [cur, setCur] = useState(null);          // 当前题目完整对象
  const [curPmId, setCurPmId] = useState(null);
  // 运行日志按题隔离：每道题自己的桶，切题互不可见（agent/流程本就按题独立）
  const [logs, setLogs] = useState({});          // problemId -> lines[]
  const [bootLog, setBootLog] = useState([]);    // 未选题时的启动横幅（编译器状态等）
  const [logOpen, setLogOpen] = useState(false); // ^ 展开的 agent 日志窗
  const [showNew, setShowNew] = useState(false);
  const [renameFor, setRenameFor] = useState(null); // 重命名目标题目
  const [renameContestFor, setRenameContestFor] = useState(null); // 重命名目标赛事
  const [confirmState, setConfirmState] = useState(null);
  const [flow, setFlow] = useState(null);        // 当前题目流程状态（步骤跟踪器）
  const [contests, setContests] = useState([]);
  const [activeContest, setActiveContest] = useState(null);
  const [contestDetail, setContestDetail] = useState(null);
  const [showContestName, setShowContestName] = useState(false);
  const [settings, setSettings] = useState({});
  const [viewportW, setViewportW] = useState(() => window.innerWidth);
  // Three-column layout. Widths are persisted; the old collapse/AI columns
  // remain ignored in settings for backward compatibility.
  const [sideW, setSideW] = useState(220);
  const [rightW, setRightW] = useState(360);

  const saveTimer = useRef(null);
  const logSeq = useRef(0);
  const curIdRef = useRef(null);
  curIdRef.current = curId;
  const curRef = useRef(null);
  curRef.current = cur;
  const activeContestRef = useRef(null);
  activeContestRef.current = activeContest;
  const bootLogRef = useRef([]);
  const layoutRef = useRef({ sideW: 220, rightW: 360 });
  layoutRef.current = { sideW, rightW };
  const NO_LOG = []; // 引用稳定，避免空日志反复重渲染
  const log = logs[curId] ?? NO_LOG;

  const api = window.api;
  const heart = useHeartRate();

  // ---- 日志操作：append/replace/remove/clear，append 返回行 id（写入当前题的桶） ----
  // 未选中题目时写入启动横幅，选中题目时再种进该题日志（否则启动提示永远看不到）
  const onLog = useCallback((op) => {
    const key = curIdRef.current;
    if (key === null || key === undefined) {
      if (op.type !== 'append') return null;
      const id = ++logSeq.current;
      bootLogRef.current = [...bootLogRef.current, { ...op.line, id }].slice(-60);
      setBootLog(bootLogRef.current);
      return id;
    }
    if (op.type === 'append') { var id = ++logSeq.current; }
    setLogs(m => {
      const arr0 = m[key] || [];
      let arr;
      if (op.type === 'clear') arr = [];
      else if (op.type === 'append') arr = [...arr0, { ...op.line, id }].slice(-400);
      else if (op.type === 'replace') arr = arr0.map(x => x.id === op.id ? { ...x, ...op.line, id: op.id } : x);
      else if (op.type === 'remove') arr = arr0.filter(x => x.id !== op.id);
      else arr = arr0;
      return { ...m, [key]: arr };
    });
    return op.type === 'append' ? id : null;
  }, []);

  // ---- 初始化（逐项兜底：任一项失败不再让整个界面空白） ----
  useEffect(() => {
    (async () => {
      const [pl, pml, cp, cs] = await Promise.allSettled([
        api.listProblems(), api.listPostmortems(), api.detectCompiler(), api.contestList(),
      ]);
      const val = (r, fb) => (r.status === 'fulfilled' && r.value !== undefined ? r.value : fb);
      setProblems(val(pl, []));
      setPms(val(pml, []));
      const comp = val(cp, null);
      setCompiler(comp);
      const contestList = val(cs, []);
      setContests(contestList);
      const failed = [pl, pml, cp, cs].filter(r => r.status === 'rejected');
      // 有未结束的赛事则恢复赛事模式（重启不丢）
      const act = contestList.find(c => c.status === 'active');
      if (act) setActiveContest(act);
      onLog({ type: 'append', line: comp
        ? { t: 'ok', s: 'compiler: ' + comp.name + ' — ' + comp.version }
        : { t: 'err', s: '未检测到编译器，请安装 clang++ / g++ 后重启' } });
      if (failed.length) {
        onLog({ type: 'append', line: { t: 'warn', s: '部分初始化失败（' + failed.length + ' 项），界面已降级显示' } });
      }
    })().catch((e) => {
      onLog({ type: 'append', line: { t: 'err', s: '初始化失败：' + (e && e.message || e) } });
    });
  }, []);

  // ---- 界面布局持久化（宽度 / 折叠） ----
  useEffect(() => {
    (async () => {
      try {
        const s = await api.getSettings();
        setSettings(s || {});
        const w = Number(s.uiSidebarW), r = Number(s.uiRightW);
        if (Number.isFinite(w) && w > 0) setSideW(clamp(w, SIDE_MIN, SIDE_MAX));
        if (Number.isFinite(r) && r > 0) setRightW(clamp(r, RIGHT_MIN, RIGHT_MAX));
      } catch {}
    })();
  }, [api]);

  const persistLayout = useCallback((patch) => {
    try { api.setSettings(patch); } catch {}
  }, [api]);

  // ---- 流程事件（flow 状态 / 复盘入库 / agent 文件同步）----
  useEffect(() => {
    const off = api.onAiEvent((evt) => {
      if (evt.type === 'flow' && evt.problemId === curId) {
        setFlow(evt);
      } else if (evt.type === 'files' && evt.sessionId === curId) {
        // agent settle 后工作区 sol/brute/gen.cpp 同步回编辑器
        setCur(c => c ? {
          ...c,
          code: evt.code ?? c.code,
          brute_code: evt.brute_code ?? c.brute_code,
          gen_code: evt.gen_code ?? c.gen_code,
        } : c);
        onLog({ type: 'append', line: { t: 'ok', s: '[pi] 已将工作区 sol/brute/gen.cpp 同步回编辑器' } });
      } else if (evt.type === 'pm-saved' && evt.problemId === curId) {
        api.listPostmortems().then(setPms);
      }
    });
    return off;
  }, [curId]);

  // ---- 立即落库（切题 / 关窗前调用）：避免 debounce 窗口内的编辑被丢弃 ----
  const flushSave = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const c = curRef.current;
    if (!c || !c.id) return;
    try {
      const saved = await api.saveProblem(c);
      if (saved && saved.id === c.id) setProblems(await api.listProblems());
    } catch {}
  }, [api]);

  // 关窗兜底：beforeunload 里发一次不等待的保存
  useEffect(() => {
    const onBeforeUnload = () => {
      const c = curRef.current;
      if (c && c.id) { try { api.saveProblem(c); } catch {} }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [api]);

  // ---- 选择题目 ----
  const selectProblem = useCallback(async (id) => {
    await flushSave(); // 先把上一题未落库的编辑写进去
    const p = await api.getProblem(id);
    setCurId(id); setCur(p);
    setCurPmId(null);
    setFlow(await api.flowState(id));
    // 用 ref 读赛事 id：useCallback([]) 里的 activeContest 会永远是首帧的 null
    const contestId = activeContestRef.current && activeContestRef.current.id;
    if (contestId) await api.contestTouchProblem(contestId, id);
    // 把启动横幅种进这道题的日志（只种一次）
    if (bootLogRef.current.length) {
      setLogs(m => {
        const key = String(id);
        if (m[key] && m[key].length) return m;
        return { ...m, [key]: bootLogRef.current.map(l => ({ ...l })) };
      });
    }
    // 选题始终回到编辑器，避免从设置/复盘页点击后仍停留在旧页面。
    setCenterTab('editor');
    setView('problems');
  }, [flushSave]);

  const selectPm = useCallback(async (id) => {
    await flushSave();
    setCurPmId(id); setCurId(null); setCur(null); setFlow(null);
  }, [flushSave]);

  const changeCenterTab = useCallback(async (value) => {
    if (value === 'browser') {
      await flushSave();
      setBrowserMounted(true);
    }
    setCenterTab(value);
  }, [flushSave]);

  // ---- 自动保存（debounce）：DB ----
  // 只比较可编辑字段：updated_at 每次保存都变，直接比较会永远不相等 → save→setCur→再 save 死循环
  const EDIT_KEYS = ['title', 'source', 'statement', 'data_range', 'notes', 'code', 'brute_code', 'gen_code', 'status', 'tags'];
  useEffect(() => {
    if (!cur || !cur.id) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      let saved = null;
      try { saved = await api.saveProblem(cur); } catch { return; }
      // 在途期间已切题：丢弃这次回写，否则旧题内容会盖掉新题
      if (!saved || saved.id !== cur.id) return;
      setCur(c => {
        if (!c || c.id !== saved.id) return c;
        return EDIT_KEYS.every(k => c[k] === saved[k]) ? c : saved;
      });
      try { setProblems(await api.listProblems()); } catch {}
    }, 900);
    return () => clearTimeout(saveTimer.current);
  }, [cur]);

  const updateCur = (patch) => setCur(c => (c ? { ...c, ...patch } : c));

  // ---- 新建题目 ----
  const createProblem = async (title) => {
    const p = await api.createProblem(title.trim(), activeContest ? { contestId: activeContest.id } : {});
    // db.createProblem 现在返回 {ok, ...row} 或 {ok:false,msg}：重名时给出可见提示而不是崩
    if (!p || p.ok === false) {
      onLog({ type: 'append', line: { t: 'err', s: '[新建] ' + ((p && p.msg) || '创建失败') } });
      return;
    }
    setShowNew(false); // 创建完成即关弹窗
    setProblems(await api.listProblems());
    await selectProblem(p.id);
  };

  const deleteCurrent = async () => {
    if (!cur) return;
    deleteProblem(cur.id, cur.title);
  };

  // ---- 删除题目（右键菜单 / 编辑器共用） ----
  const deleteProblem = (id, title) => {
    setConfirmState({
      title: '删除题目',
      description: `删除「${title}」及其全部用例？这个操作不可恢复。`,
      confirmLabel: '删除题目',
      destructive: true,
      action: async () => {
        setConfirmState(null);
        clearTimeout(saveTimer.current); // 别让在途的自动保存把刚删的行又写回来
        await api.deleteProblem(id);
        if (cur?.id === id) { setCur(null); setCurId(null); }
        setProblems(await api.listProblems());
      },
    });
  };

  // ---- 重命名题目（右键菜单） ----
  const renameProblem = async (id, title) => {
    const r = await api.renameProblem(id, title);
    if (r && r.ok === false) {
      onLog({ type: 'append', line: { t: 'err', s: '[重命名] ' + (r.msg || '失败') } });
      return; // 保留弹窗让用户改名
    }
    setProblems(await api.listProblems());
    if (cur?.id === id) updateCur({ title });
    setRenameFor(null);
  };

  // ---- 手动刷新：从 pi 工作区拉取 agent 最新版代码 ----
  const refreshFromWorkdir = async () => {
    if (!cur) return;
    const r = await api.aiWorkdirFiles(cur.id);
    if (!r.ok) { onLog({ type: 'append', line: { t: 'warn', s: '[刷新] 读取工作区失败' } }); return; }
    const patch = {};
    if (r.code !== null && r.code !== (cur.code || '')) patch.code = r.code;
    if (r.brute_code !== null && r.brute_code !== (cur.brute_code || '')) patch.brute_code = r.brute_code;
    if (r.gen_code !== null && r.gen_code !== (cur.gen_code || '')) patch.gen_code = r.gen_code;
    if (Object.keys(patch).length) {
      updateCur(patch);
      onLog({ type: 'append', line: { t: 'ok', s: '[刷新] 已同步工作区最新代码' } });
    } else {
      onLog({ type: 'append', line: { t: 'dim', s: '[刷新] 工作区文件与编辑器一致' } });
    }
  };

  // ---- 解题流程（开始/停止/跳过） ----
  const startFlow = async (payload = {}) => {
    if (!cur) return;
    const r = await api.flowStart({ ...payload, problemId: cur.id });
    if (!r.ok) {
      const msg = r.reason === 'nopi' ? '未检测到内置 pi agent，请重新安装应用'
        : r.reason === 'busy' ? '当前有请求正在运行，请稍候'
        : r.msg || '启动失败';
      onLog({ type: 'append', line: { t: 'err', s: '[流程] ' + msg } });
    }
  };

  // Electron 不支持 window.prompt，赛事命名走 ContestNameModal
  const startContest = () => setShowContestName(true);

  const doStartContest = async (name) => {
    setShowContestName(false);
    const contest = await api.contestStart(name.trim());
    setActiveContest(contest);
    setContests(await api.contestList());
    setProblems(await api.listProblems());
    // connectAndRecord 返回设备对象：不要读 heart.connected（闭包里还是旧值）
    const device = await heart.connectAndRecord(name.trim());
    onLog({ type: 'append', line: device
      ? { t: 'ok', s: '[赛事] 已开始全程心率记录' }
      : { t: 'warn', s: '[赛事] 心率不可用，比赛仍继续' } });
  };

  const endContest = () => {
    if (!activeContest) return;
    setConfirmState({
      title: '结束赛事',
      description: `结束「${activeContest.name}」并归档记录？心率记录会同步停止并保存。`,
      confirmLabel: '结束并归档',
      destructive: false,
      action: async () => {
        setConfirmState(null);
        const record = await heart.stopAndSave();
        const saved = await api.contestEnd(activeContest.id, {
          source: 'usaco-aker',
        }, record?.id);
        setActiveContest(null);
        setContestDetail(saved);
        setView('contest-detail');
        setContests(await api.contestList());
        setProblems(await api.listProblems());
      },
    });
  };

  const selectContest = async (id) => {
    await flushSave();
    setContestDetail(await api.contestGet(id));
    setView('contest-detail');
  };

  // ---- 赛事条目管理（右键 / 悬停图标）----
  const renameContest = async (c, name) => {
    const r = await api.contestRename(c.id, name);
    if (r && r.ok === false) {
      onLog({ type: 'append', line: { t: 'err', s: '[重命名] ' + (r.msg || '失败') } });
      return;
    }
    setContests(await api.contestList());
    if (contestDetail?.id === c.id) setContestDetail(await api.contestGet(c.id));
    setRenameContestFor(null);
  };

  const removeContest = (c) => {
    setConfirmState({
      title: '删除赛事',
      description: `删除「${c.name}」及其区间记录？题目会保留，仅解除赛事挂靠。`,
      confirmLabel: '删除赛事',
      destructive: true,
      action: async () => {
        setConfirmState(null);
        await api.contestDelete(c.id);
        if (contestDetail?.id === c.id) { setContestDetail(null); setView('problems'); }
        setContests(await api.contestList());
        setProblems(await api.listProblems());
      },
    });
  };

  // 赛事题收纳进所属赛事：赛事激活/查看赛事详情时只显示该赛事的题；
  // 普通题目列表完全不显示赛事题（只能从对应赛事进入）
  const contestFilterId = activeContest?.id ?? contestDetail?.id ?? null;
  const visibleProblems = contestFilterId
    ? problems.filter(p => p.contest_id === contestFilterId)
    : problems.filter(p => !p.contest_id);
  const archivedContests = contests.filter(c => c.status === 'ended')
    .sort((a, b) => (b.ended_at || 0) - (a.ended_at || 0));
  const stopFlow = async () => { if (cur) return api.flowStop(cur.id); };
  // 返回结果给 AgentStream 做失败提示
  const skipFlow = async (problemId) => api.flowSkip(problemId || (cur && cur.id));

  // ---- 复盘库导入（.agent/postmortems 的题后总结）----
  const importPm = async () => {
    const r = await api.pmImport();
    setPms(await api.listPostmortems());
    onLog({ type: 'append', line: r.ok
      ? { t: 'ok', s: '[导入] 题后总结 ' + r.imported + ' 篇新增，' + r.skipped + ' 篇已存在' }
      : { t: 'err', s: '[导入] ' + (r.msg || '失败') } });
  };

  // 内嵌执行日志面板：不再悬浮，所以编辑器不需要底部内边距补偿
  const dockRef = useRef(null);

  // ---- 栏宽拖拽 ----
  const startResize = (which) => (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startVal = which === 'side' ? layoutRef.current.sideW : layoutRef.current.rightW;
    let last = startVal;
    const onMove = (ev) => {
      const dx = ev.clientX - startX;
      if (which === 'side') last = clamp(startVal + dx, SIDE_MIN, SIDE_MAX);
      else last = clamp(startVal - dx, RIGHT_MIN, RIGHT_MAX);
      if (which === 'side') setSideW(last);
      else setRightW(last);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('is-resizing');
      const key = which === 'side' ? 'uiSidebarW' : 'uiRightW';
      persistLayout({ [key]: String(last) });
    };
    document.body.classList.add('is-resizing');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showDock = view === 'problems' && cur && centerTab === 'editor';
  const showRightPanel = view === 'problems';
  const displaySideW = sideW;
  const displayRightW = viewportW < 1120 ? 300 : rightW;

  let activeModel = settings.model || '';
  try {
    const modelMap = JSON.parse(settings.providerModels || '{}') || {};
    if (settings.provider && Object.prototype.hasOwnProperty.call(modelMap, settings.provider)) {
      activeModel = modelMap[settings.provider] || '';
    }
  } catch {}
  const providerLabel = settings.provider || 'provider';

  return (
    <div className="app-shell">
      <div className="app-body">
        <Sidebar
          view={view} setView={setView}
          problems={visibleProblems} curId={curId}
          pms={pms} curPmId={curPmId}
          activeContest={activeContest} contests={archivedContests}
          contestDetail={contestDetail}
          width={displaySideW}
          onStartContest={startContest} onEndContest={endContest}
          onSelectContest={selectContest}
          onContestDetail={() => selectContest(activeContest.id)}
          onBackContest={() => {
            setContestDetail(null); setView('problems');
            if (activeContest) { setCur(null); setCurId(null); }
          }}
          onSelectProblem={selectProblem}
          onSelectPm={selectPm}
          onNew={() => setShowNew(true)}
          onHr={() => setView('hr')} onSettings={() => setView('settings')}
          onImportPm={importPm}
          onRenameContest={(contest) => setRenameContestFor(contest)}
          onDeleteContest={removeContest}
          onRenameProblem={(problem) => setRenameFor(problem)}
          onDeleteProblem={(problem) => deleteProblem(problem.id, problem.title)}
        />
        <div
          className="splitter splitter-side"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整左栏宽度"
          onPointerDown={startResize('side')}
        />
        <main className="workspace">
          {view === 'problems' && (
            <div className="workspace-tabs">
              <TabList
                value={centerTab}
                onChange={changeCenterTab}
                size="sm"
                role="tablist"
                aria-label="工作区"
              >
                <Tab value="editor" label="编辑器" icon={<Ico as={Code2} />} panelId="workspace-editor" />
                <Tab value="browser" label="浏览器" icon={<Ico as={Safari} />} panelId="workspace-browser" />
              </TabList>
            </div>
          )}
          <ErrorBoundary label="工作区">
            {view === 'settings' ? (
              <SettingsPage
                onClose={() => setView('problems')}
                api={api}
                compiler={compiler}
                onSettingsSaved={setSettings}
              />
            ) : view === 'hr' ? (
              <HrModal api={api} onClose={() => setView('problems')} />
            ) : view === 'contest-detail' && contestDetail ? (
              <ContestDetail contest={contestDetail} onBack={() => {
                setContestDetail(null); setView('problems');
              }} />
            ) : view === 'problems' ? (
              <div className="workspace-tab-panels">
                <div
                  id="workspace-editor"
                  className="workspace-tab-panel"
                  role="tabpanel"
                  aria-label="编辑器"
                  hidden={centerTab !== 'editor'}
                >
                  {activeContest && !cur ? (
                    <ContestDashboard contest={activeContest} heart={heart} onSelectProblem={selectProblem} />
                  ) : !cur ? (
                    <WorkspaceHome
                      problems={visibleProblems}
                      pms={pms}
                      onSelectProblem={selectProblem}
                      onNew={() => setShowNew(true)}
                      onStartContest={startContest}
                      onOpenPm={(id) => {
                        setView('postmortems');
                        selectPm(id);
                      }}
                      providerLabel={providerLabel}
                      activeModel={activeModel}
                      compiler={compiler}
                      heart={heart}
                    />
                  ) : (
                    <EditorPane
                      cur={cur} view={view} curPmId={curPmId} pms={pms}
                      updateCur={updateCur} api={api} onDelete={deleteCurrent}
                      onRefresh={refreshFromWorkdir} onNew={() => setShowNew(true)}
                    />
                  )}
                </div>
                <div
                  id="workspace-browser"
                  className="workspace-tab-panel"
                  role="tabpanel"
                  aria-label="浏览器"
                  hidden={centerTab !== 'browser'}
                >
                  {browserMounted && (
                    <BrowserPane
                      api={api}
                      problem={cur}
                      settings={settings}
                      setSettings={setSettings}
                      onProblemUpdated={(saved) => {
                        if (!saved) return;
                        setCur((current) => current && current.id === saved.id ? { ...current, ...saved } : current);
                        api.listProblems().then(setProblems).catch(() => {});
                      }}
                    />
                  )}
                </div>
              </div>
            ) : (
              <EditorPane
                cur={cur} view={view} curPmId={curPmId} pms={pms}
                updateCur={updateCur} api={api} onDelete={deleteCurrent}
                onRefresh={refreshFromWorkdir} onNew={() => setShowNew(true)}
              />
            )}
          </ErrorBoundary>
          {showDock && logOpen && (
            <Card padding={3} className="inline-log" ref={dockRef}>
              <VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <Ico as={BrainCircuit} size="xsm" />
                  <Text type="label" size="xsm" weight="semibold">执行日志</Text>
                  <Badge label={String(log.length)} variant="neutral" />
                  <StackItem size="fill" />
                  <Button label="清空" size="sm" variant="ghost" onClick={() => onLog({ type: 'clear' })} />
                  <Button label="收起" size="sm" variant="ghost" onClick={() => setLogOpen(false)} />
                </HStack>
                <Terminal lines={log} className="terminal" />
              </VStack>
            </Card>
          )}
        </main>
        {showRightPanel && (
          <>
            <div
              className="splitter splitter-right"
              role="separator"
              aria-orientation="vertical"
              aria-label="调整右栏宽度"
              onPointerDown={startResize('right')}
            />
            <aside className="kai-side" style={{ width: displayRightW }}>
              <ErrorBoundary label="KAI">
                <KaiPanel
                  key={cur?.id ?? 'empty'}
                  api={api}
                  problem={cur}
                  log={log}
                  compiler={compiler}
                  onLog={onLog}
                  onOpenLog={() => setLogOpen(true)}
                  flow={flow}
                  contest={!!activeContest}
                  onFlowStart={startFlow}
                  onFlowStop={stopFlow}
                  onFlowSkip={skipFlow}
                  onSettingsChanged={setSettings}
                />
              </ErrorBoundary>
            </aside>
          </>
        )}
      </div>

      {showNew && <NewProblemModal onClose={() => setShowNew(false)} onCreate={createProblem} />}
      {showContestName && <ContestNameModal onClose={() => setShowContestName(false)} onStart={doStartContest} />}
      {renameFor && (
        <RenameModal title={renameFor.title} onClose={() => setRenameFor(null)}
                     onSave={(t) => renameProblem(renameFor.id, t)} />
      )}
      {renameContestFor && (
        <RenameModal title={renameContestFor.name} onClose={() => setRenameContestFor(null)}
                     onSave={(t) => renameContest(renameContestFor, t)} />
      )}
      <ConfirmDialog
        isOpen={!!confirmState}
        title={confirmState?.title || '确认操作'}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || '确认'}
        destructive={!!confirmState?.destructive}
        onClose={() => setConfirmState(null)}
        onConfirm={() => confirmState?.action?.()}
      />
    </div>
  );
}

function fmtDuration(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  return Math.floor(min / 60) + 'h ' + (min % 60) + 'm';
}

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh + ':' + mm + ':' + ss;
}

const STATUS_TXT = { todo: '待办', thinking: '思考中', done: 'AC', abandoned: '放弃' };

// 心率样本 → polyline 点串（viewBox 560x112）
function hrCurvePoints(samples, w = 560, h = 112) {
  const values = (samples || []).map(s => s.bpm).filter(Boolean);
  if (values.length < 2) return '';
  const lo = Math.max(40, Math.min(...values) - 8);
  const hi = Math.min(200, Math.max(...values) + 8);
  return samples.map((s, i) => {
    const x = 8 + i / (samples.length - 1) * (w - 16);
    const y = (h - 8) - ((s.bpm - lo) / Math.max(1, hi - lo)) * (h - 24);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
}

function ContestDetail({ contest, onBack }) {
  const [samples, setSamples] = useState([]);
  useEffect(() => {
    if (!contest?.hr_session_id) return;
    window.api.hrGet(contest.hr_session_id).then(r => {
      try {
        const value = JSON.parse(r?.samples || '[]');
        setSamples(Array.isArray(value) ? value : []);
      } catch {
        setSamples([]);
      }
    }).catch(() => setSamples([]));
  }, [contest?.hr_session_id]);

  const values = samples.map(s => s.bpm).filter(Boolean);
  const high = values.length ? Math.max(...values) : null;
  const highSample = high ? samples.find(s => s.bpm === high) : null;
  const highInterval = highSample && contest.intervals?.find(i =>
    highSample.t >= i.started_at && highSample.t <= (i.ended_at || Date.now()));
  const highProblem = contest.problems?.find(p => p.id === highInterval?.problem_id);
  const green = samples.filter(s => s.bpm <= 120).length;
  const yellow = samples.filter(s => s.bpm > 120 && s.bpm <= 150).length;
  const red = samples.filter(s => s.bpm > 150).length;
  const sampleStep = samples.length > 1 ? samples[1].t - samples[0].t : 1000;
  const zoneText = sec => Math.round(sec / 60000) + 'm';

  const perProblem = (contest.problems || []).map(problem => {
    const intervals = (contest.intervals || []).filter(i => i.problem_id === problem.id);
    const ms = intervals.reduce((sum, i) => sum + ((i.ended_at || contest.ended_at || Date.now()) - i.started_at), 0);
    const points = samples.filter(s => intervals.some(i => s.t >= i.started_at && s.t <= (i.ended_at || contest.ended_at || Date.now())));
    const bpm = points.map(s => s.bpm);
    return {
      problem,
      duration: ms,
      max: bpm.length ? Math.max(...bpm) : '--',
      avg: bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : '--',
      min: bpm.length ? Math.min(...bpm) : '--',
    };
  });

  const pts = hrCurvePoints(samples);

  return (
    <section className="page-surface contest-page">
      <header className="workspace-head">
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <Badge label="CONTEST ARCHIVE" variant="purple" icon={<Ico as={Trophy} size="xsm" />} />
            <Text type="supporting" size="xsm" color="secondary">
              {new Date(contest.started_at).toLocaleString()}
            </Text>
          </HStack>
          <Heading level={2} type="display-3">{contest.name}</Heading>
        </VStack>
        <Button label="返回题目列表" variant="secondary" size="sm" onClick={onBack} />
      </header>

      <ScrollableArea label="赛事详情" className="contest-scroll" paddingBlock={4}>
        <VStack gap={3}>
          <div className="contest-summary-grid">
            {[
              ['总时长', fmtDuration((contest.ended_at || Date.now()) - contest.started_at)],
              ['题目数', String(contest.problems?.length || 0)],
              ['最高心率', high ? `${high} bpm` : '--'],
              ['最高点', highProblem ? highProblem.title : highSample ? new Date(highSample.t).toLocaleTimeString() : '--'],
            ].map(([label, value]) => (
              <Card key={label} padding={3}>
                <VStack gap={1}>
                  <Text type="supporting" size="xsm" color="secondary">{label.toUpperCase()}</Text>
                  <Text type="large" maxLines={1}>{value}</Text>
                </VStack>
              </Card>
            ))}
          </div>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center">
                <Ico as={HeartPulse} color="red" />
                <Text type="label" size="sm" weight="semibold">全程心率曲线</Text>
                <StackItem size="fill" />
                <Badge label={`绿 ${zoneText(green * sampleStep)}`} variant="success" />
                <Badge label={`黄 ${zoneText(yellow * sampleStep)}`} variant="warning" />
                <Badge label={`红 ${zoneText(red * sampleStep)}`} variant="error" />
              </HStack>
              {pts ? (
                <svg className="contest-heart-curve" viewBox="0 0 560 112" role="img" aria-label="全程心率曲线">
                  <polyline points={pts} />
                </svg>
              ) : (
                <div className="contest-chart-empty">
                  <Text type="supporting" size="sm" color="secondary">本次赛事没有可用的心率样本</Text>
                </div>
              )}
            </VStack>
          </Card>

          <Card padding={3}>
            <VStack gap={1}>
              <HStack gap={2} vAlign="center" className="contest-list-head">
                <Text type="label" size="sm" weight="semibold">每题耗时与心态</Text>
                <Badge label={String(perProblem.length)} variant="neutral" />
              </HStack>
              {perProblem.length ? perProblem.map((row) => (
                <Item
                  key={row.problem.id}
                  label={row.problem.title}
                  description={`${fmtDuration(row.duration)} · ${row.max}/${row.avg}/${row.min} bpm`}
                  density="compact"
                  endContent={<Badge label={STATUS_TXT[row.problem.status] || row.problem.status || '待办'} variant="neutral" />}
                />
              )) : (
                <EmptyState
                  isCompact
                  title="没有题目区间"
                  description="赛事期间切换题目后，这里会记录每题耗时和心率统计。"
                />
              )}
            </VStack>
          </Card>
        </VStack>
      </ScrollableArea>
    </section>
  );
}

// ---------- 赛事 Dashboard：赛事激活且未选题时的中栏主面板（实时） ----------
function ContestDashboard({ contest, heart, onSelectProblem }) {
  const api = window.api;
  const [, setTick] = useState(0);
  const [detail, setDetail] = useState(null);   // contestGet 轮询（题目/区间）
  const [samples, setSamples] = useState([]);   // 全程心率样本
  const now = Date.now();

  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), 1000); // 走表
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let dead = false;
    const load = async () => {
      try {
        const d = await api.contestGet(contest.id);
        if (!dead && d) setDetail(d);
        if (d?.hr_session_id) {
          const hr = await api.hrGet(d.hr_session_id);
          if (!dead) {
            try {
              const value = JSON.parse(hr?.samples || '[]');
              setSamples(Array.isArray(value) ? value : []);
            } catch {
              setSamples([]);
            }
          }
        }
      } catch {}
    };
    load();
    const iv = setInterval(load, 30000);
    return () => { dead = true; clearInterval(iv); };
  }, [api, contest.id]);

  const cd = detail || contest;
  const elapsed = now - cd.started_at;
  const bpm = heart?.live?.bpm;
  const values = samples.map(s => s.bpm).filter(Boolean);
  const maxBpm = bpm ? Math.max(...values, bpm) : (values.length ? Math.max(...values) : null);
  const intervals = cd.intervals || [];
  const perProblem = (cd.problems || []).map(p => {
    const ivs = intervals.filter(i => i.problem_id === p.id);
    const ms = ivs.reduce((sum, i) => sum + ((i.ended_at || now) - i.started_at), 0);
    const ongoing = ivs.some(i => !i.ended_at);
    return { p, ms, ongoing };
  });
  const doneCount = perProblem.filter((item) => item.p.status === 'done').length;

  return (
    <section className="page-surface contest-page">
      <header className="workspace-head">
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <Badge label="LIVE CONTEST" variant="success" icon={<Ico as={Trophy} size="xsm" />} />
            <span className="live-dot" />
          </HStack>
          <Heading level={2} type="display-3">{cd.name}</Heading>
        </VStack>
        <Text type="code" size="2xl" weight="bold">{fmtClock(elapsed)}</Text>
      </header>

      <ScrollableArea label="赛事实时面板" className="contest-scroll" paddingBlock={4}>
        <VStack gap={3}>
          <div className="contest-dash-grid">
            {[
              ['已进行', fmtClock(elapsed)],
              ['题目进度', `${doneCount}/${perProblem.length}`],
              ['实时心率', bpm ? `${bpm} bpm` : '--'],
              ['本场最高', maxBpm ? `${maxBpm} bpm` : '--'],
            ].map(([label, value]) => (
              <Card key={label} padding={3}>
                <VStack gap={1}>
                  <Text type="supporting" size="xsm" color="secondary">{label.toUpperCase()}</Text>
                  <Text type="large">{value}</Text>
                </VStack>
              </Card>
            ))}
          </div>

          <Card padding={3}>
            <VStack gap={2}>
              <HStack gap={2} vAlign="center">
                <Text type="label" size="sm" weight="semibold">题目进度</Text>
                <Badge label="点击进入" variant="cyan" />
                <StackItem size="fill" />
                <Text type="supporting" size="xsm" color="secondary">AUTO REFRESH · 30s</Text>
              </HStack>
              <ProgressBar
                label="已 AC 题目"
                isLabelHidden
                value={doneCount}
                max={Math.max(1, perProblem.length)}
                variant="success"
              />
              {perProblem.length ? perProblem.map(({ p, ms, ongoing }) => (
                <Item
                  key={p.id}
                  label={p.title}
                  description={`${fmtClock(ms)}${ongoing ? ' · 进行中' : ''}`}
                  density="compact"
                  onClick={() => onSelectProblem(p.id)}
                  endContent={
                    <HStack gap={1} vAlign="center">
                      {ongoing && <span className="live-dot" />}
                      <Badge label={STATUS_TXT[p.status] || p.status || '待办'} variant={p.status === 'done' ? 'success' : p.status === 'thinking' ? 'info' : 'neutral'} />
                    </HStack>
                  }
                />
              )) : (
                <EmptyState
                  isCompact
                  title="本场还没有题目"
                  description="点左栏「新建题目」开始，题目会自动挂到当前赛事。"
                />
              )}
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={2}>
              <HStack gap={2} vAlign="center">
                <Ico as={HeartPulse} color="red" />
                <Text type="label" size="sm" weight="semibold">实时心率曲线</Text>
                <StackItem size="fill" />
                <Badge label={values.length ? `${values.length} samples` : 'WAITING'} variant={values.length ? 'red' : 'neutral'} />
              </HStack>
              {values.length >= 2 ? (
                <svg className="contest-dash-curve" viewBox="0 0 560 112" preserveAspectRatio="none" role="img" aria-label="实时心率曲线">
                  <polyline points={hrCurvePoints(samples)} />
                </svg>
              ) : (
                <div className="contest-chart-empty">
                  <Text type="supporting" size="sm" color="secondary">
                    {heart?.connected ? '正在积累心率样本…' : '未连接手环，可在左栏「心率」接入'}
                  </Text>
                </div>
              )}
            </VStack>
          </Card>
        </VStack>
      </ScrollableArea>
    </section>
  );
}
