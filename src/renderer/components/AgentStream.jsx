// components/AgentStream.jsx — one unified KAI sidebar: run flow, ask, review.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import {
  ChatComposer,
  ChatComposerDrawer,
  ChatMessage,
  ChatMessageBubble,
} from '@astryxdesign/core/Chat';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { StackItem } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import { useHeartRate } from './HeartRateProvider.jsx';
import ModelPicker, { currentModelOf } from './ModelPicker.jsx';
import { THINKING_LABELS, THINKING_LEVELS } from '../lib/thinking.js';
import {
  BrainCircuit,
  Check,
  ChevronRight,
  CircleDot,
  Ico,
  MessageSquare,
  Paperclip,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  WandSparkles,
  Zap,
} from '../lib/ui-icons.jsx';

const TEXT_EXT = new Set(['txt', 'md', 'cpp', 'cc', 'c', 'h', 'hpp', 'json', 'xml', 'yaml', 'yml', 'py', 'js', 'ts']);
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const REFS = () => ({ acc: '', think: '', replyId: null, thinkId: null, toolId: null, toolOutId: null });
const TOOL_TXT = {
  write: '改写文件', edit: '改写文件', bash: '运行命令', read: '查看文件',
  grep: '搜索代码', glob: '搜索文件', ls: '查看目录',
};
const GUIDED_STEPS = [
  { key: 'read', label: '读题' },
  { key: 'recall', label: '召回复盘' },
  { key: 'think', label: '思考' },
  { key: 'code', label: '写代码' },
  { key: 'debug', label: '调试' },
  { key: 'review', label: '风格自检' },
  { key: 'postmortem', label: '总结' },
];
const CONTEST_STEPS = [
  ...GUIDED_STEPS.slice(0, 6),
  { key: 'style-unify', label: '风格统一' },
  GUIDED_STEPS[6],
];
const ULTRAFAST_STEPS = [
  { key: 'ultrafast-solve', label: '解题' },
  { key: 'review', label: '风格自检' },
];

function extensionOf(name) {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取失败'));
    reader.onload = () => resolve(reader.result);
    reader.readAsText(file);
  });
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取失败'));
    reader.onload = () => {
      const value = String(reader.result || '');
      const comma = value.indexOf(',');
      resolve({ data: comma >= 0 ? value.slice(comma + 1) : value, mimeType: file.type });
    };
    reader.readAsDataURL(file);
  });
}

function attachmentPayload(attachments) {
  return {
    attachmentText: attachments.filter((item) => item.kind === 'text').map((item) => ({ name: item.name, text: item.text })),
    images: attachments.filter((item) => item.kind === 'image').map((item) => ({ data: item.data, mimeType: item.mimeType })),
  };
}

function AttachmentStrip({ attachments, onRemove }) {
  if (!attachments.length) return null;
  return (
    <HStack gap={1} wrap>
      {attachments.map((item) => (
        <Token
          key={item.id}
          label={item.name}
          size="sm"
          color={item.kind === 'image' ? 'cyan' : 'gray'}
          onRemove={() => onRemove(item.id)}
          icon={<Ico as={Paperclip} size="xsm" />}
        />
      ))}
    </HStack>
  );
}

export default function AgentStream({
  api, problem, log = [], compiler, onLog, onOpenLog, flow, contest,
  onFlowStart, onFlowStop, onFlowSkip, onSettingsChanged,
}) {
  const heart = useHeartRate();
  const [flowMode, setFlowMode] = useState('guided');
  const [settings, setSettings] = useState({});
  const [thinkingLevel, setThinkingLevel] = useState('medium');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [modelsError, setModelsError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [qaBusy, setQaBusy] = useState(false);
  const [qaMessages, setQaMessages] = useState([]);
  const [lite, setLite] = useState('idle');
  const [statusTxt, setStatusTxt] = useState('准备就绪');
  const [err, setErr] = useState(null);
  const refs = useRef({});
  const qaRefs = useRef({ streamId: null, thinkId: null });
  const qaUid = useRef(0);
  const fileInputRef = useRef(null);
  const liteTimer = useRef(null);
  const statusTimer = useRef(null);
  const transcriptRef = useRef(null);
  const reviewChainRef = useRef(false);

  const flowRunning = flow?.phase === 'running';
  const flowPaused = flow?.phase === 'paused';
  const flowActive = flowRunning || flowPaused;
  const currentModel = currentModelOf(settings);
  const backendSteps = Array.isArray(flow?.steps) && flow.steps.length ? flow.steps : null;
  const presetSteps = flowMode === 'ultrafast'
    ? ULTRAFAST_STEPS
    : (contest ? CONTEST_STEPS : GUIDED_STEPS);
  const steps = backendSteps && flow.mode === flowMode
    ? backendSteps
    : presetSteps;
  const doneCount = steps.filter((step) => step.state === 'done').length;
  const currentStep = flow && typeof flow.step === 'number' ? steps[flow.step] : null;
  const bpm = heart?.live?.bpm;

  const setLiteState = useCallback((value) => {
    clearTimeout(liteTimer.current);
    if (value === 'done') {
      setLite('done');
      liteTimer.current = setTimeout(() => setLite('idle'), 2000);
    } else setLite(value);
  }, []);

  const setStatus = useCallback((text, flash = false) => {
    clearTimeout(statusTimer.current);
    setStatusTxt(text);
    if (flash) statusTimer.current = setTimeout(() => setStatusTxt('准备就绪'), 2200);
  }, []);

  const runStyleUnify = useCallback(async () => {
    if (!problem) { setBusy(false); return; }
    setStatus('风格统一中');
    onLog({ type: 'append', line: { t: 'user', s: '❯ [风格统一]' } });
    const result = await api.aiChat({ problemId: problem.id, action: 'style-unify', message: '' });
    if (!result?.ok) {
      setBusy(false); setLiteState('idle'); setStatus('风格统一失败', true);
      setErr(result?.reason === 'nopi' ? '内置 pi agent 未就绪，请重新安装应用' : (result?.msg || '风格统一失败'));
    }
  }, [api, problem?.id, onLog, setLiteState, setStatus]);

  const refOf = (evt) => {
    const key = evt.tag || 'main';
    if (!refs.current[key]) refs.current[key] = REFS();
    return refs.current[key];
  };
  const clearTag = (evt) => { refs.current[evt.tag || 'main'] = REFS(); };
  const tagPre = (evt) => evt.tag ? `[${evt.tag}] ` : '';

  useEffect(() => {
    let dead = false;
    api.getSettings().then((saved) => {
      if (dead) return;
      setSettings(saved || {});
      setFlowMode(saved?.uiFlowMode === 'ultrafast' ? 'ultrafast' : 'guided');
      setThinkingLevel(THINKING_LEVELS.includes(saved?.thinkingLevel) ? saved.thinkingLevel : 'medium');
    }).catch(() => {});
    return () => { dead = true; };
  }, [api]);

  useEffect(() => {
    if (!problem || !api.aiQaHistory) return undefined;
    let dead = false;
    api.aiQaHistory(problem.id).then((result) => {
      if (dead || !result?.ok) return;
      const history = (result.messages || []).map((message) => ({
        id: ++qaUid.current,
        role: message.role,
        content: message.content,
      }));
      setQaMessages((current) => current.length ? [...history, ...current] : history);
    }).catch(() => {});
    return () => { dead = true; };
  }, [api, problem?.id]);

  useEffect(() => {
    if (!problem) { setBusy(false); setQaBusy(false); return undefined; }
    const off = api.onAiEvent((evt) => {
      if (evt.type === 'flow') {
        if (evt.problemId !== problem.id) return;
        if (evt.phase === 'done') {
          onLog({ type: 'append', line: { t: 'ok', s: '── 流程完成 ──' } });
          refs.current = {};
          setBusy(false); setLiteState('done'); setStatus('完成', true);
        } else if (evt.phase === 'error') {
          onLog({ type: 'append', line: { t: 'err', s: '── 流程出错暂停' + (evt.note ? '：' + evt.note : '') + ' ──' } });
          setBusy(false); setLiteState('idle'); setStatus('出错暂停', true);
        } else if (evt.phase === 'paused') {
          setBusy(false); setLiteState('idle'); setStatus('已暂停', true);
        } else if (typeof evt.step === 'number') {
          onLog({ type: 'append', line: { t: 'dim', s: `── 步骤 ${evt.step + 1}/${evt.total} ${evt.steps?.[evt.step]?.label || ''} ──` } });
          setStatus(`步骤 ${evt.step + 1}/${evt.total} ${evt.steps?.[evt.step]?.label || ''}`);
          refs.current = {};
        }
        return;
      }

      const isQa = (evt.mode === 'qa' || evt.sessionId === `qa-${problem.id}`)
        && (evt.problemId === undefined || Number(evt.problemId) === Number(problem.id));
      if (isQa) {
        if (evt.type === 'thinking') {
          setQaBusy(true); setLiteState('think'); setStatus('问答思考中');
          const id = qaRefs.current.thinkId;
          if (id === null) {
            const next = ++qaUid.current;
            qaRefs.current.thinkId = next;
            setQaMessages((list) => [...list, { id: next, role: 'think', content: evt.text }]);
          } else {
            setQaMessages((list) => list.map((item) => item.id === id ? { ...item, content: item.content + evt.text } : item));
          }
        } else if (evt.type === 'stream' && evt.kind === 'text') {
          if (qaRefs.current.thinkId !== null) {
            const id = qaRefs.current.thinkId;
            setQaMessages((list) => list.filter((item) => item.id !== id));
            qaRefs.current.thinkId = null;
          }
        } else if (evt.type === 'delta') {
          setQaBusy(true); setLiteState('think'); setStatus('正在回答');
          const id = qaRefs.current.streamId;
          if (id === null) {
            const next = ++qaUid.current;
            qaRefs.current.streamId = next;
            setQaMessages((list) => [...list, { id: next, role: 'assistant', content: evt.text }]);
          } else {
            setQaMessages((list) => list.map((item) => item.id === id ? { ...item, content: item.content + evt.text } : item));
          }
        } else if (evt.type === 'done' || evt.type === 'stopped') {
          setQaBusy(false); setLiteState('done'); setStatus(evt.type === 'done' ? '回答完成' : '已停止', true);
          qaRefs.current = { streamId: null, thinkId: null };
        } else if (evt.type === 'error') {
          setQaBusy(false); setErr(evt.text || '问答失败'); setStatus('问答出错', true);
          qaRefs.current = { streamId: null, thinkId: null };
        }
        return;
      }
      if (evt.sessionId !== problem.id) return;

      const pre = tagPre(evt);
      const ref = refOf(evt);
      if (evt.type === 'delta') {
        setBusy(true); setLiteState('think'); setStatus('正在回复');
        ref.acc += evt.text;
        if (ref.replyId === null) ref.replyId = onLog({ type: 'append', line: { t: 'acc', s: pre + '▶ ' + ref.acc, tag: evt.tag }, retId: true });
        else onLog({ type: 'replace', id: ref.replyId, line: { t: 'acc', s: pre + '▶ ' + ref.acc, tag: evt.tag } });
      } else if (evt.type === 'thinking') {
        setBusy(true); setLiteState('think'); setStatus('思考中');
        ref.think += evt.text;
        if (ref.thinkId === null) ref.thinkId = onLog({ type: 'append', line: { t: 'dim', s: pre + '… ' + ref.think, tag: evt.tag }, retId: true });
        else onLog({ type: 'replace', id: ref.thinkId, line: { t: 'dim', s: pre + '… ' + ref.think, tag: evt.tag } });
      } else if (evt.type === 'stream' && evt.kind === 'text') {
        setBusy(true); setLiteState('think'); setStatus('正在回复');
      } else if (evt.type === 'done') {
        onLog({ type: 'append', line: { t: 'dim', s: pre + '── 完成 ──' } });
        clearTag(evt);
        if (!evt.tag) {
          if (reviewChainRef.current) {
            reviewChainRef.current = false;
            runStyleUnify();
          } else {
            setBusy(false); setLiteState('done'); setStatus('完成', true);
          }
        }
      } else if (evt.type === 'stopped') {
        onLog({ type: 'append', line: { t: 'warn', s: pre + '── 已停止 ──' } });
        clearTag(evt);
        reviewChainRef.current = false;
        if (!evt.tag) { setBusy(false); setLiteState('done'); setStatus('已停止', true); }
      } else if (evt.type === 'error') {
        onLog({ type: 'append', line: { t: 'err', s: pre + '⚠ ' + evt.text, tag: evt.tag } });
        clearTag(evt);
        reviewChainRef.current = false;
        if (!evt.tag) { setBusy(false); setLiteState('idle'); setStatus('出错', true); }
      } else if (evt.type === 'tool-start') {
        setBusy(true); setLiteState('think'); setStatus(TOOL_TXT[evt.name] || '执行工具');
        ref.toolId = onLog({ type: 'append', line: { t: 'cmd', s: pre + `$ ${evt.name}${evt.args?.command ? ' ' + evt.args.command : ''}`, tool: true, tag: evt.tag }, retId: true });
        ref.toolOutId = null;
      } else if (evt.type === 'tool-update') {
        setLiteState('think'); setStatus('执行中');
        if (!evt.text) return;
        if (ref.toolOutId === null) ref.toolOutId = onLog({ type: 'append', line: { t: 'dim', s: pre + evt.text.slice(0, 2000), tool: true, tag: evt.tag }, retId: true });
        else onLog({ type: 'replace', id: ref.toolOutId, line: { t: 'dim', s: pre + evt.text.slice(0, 2000), tool: true, tag: evt.tag } });
      } else if (evt.type === 'tool-end') {
        if (evt.isError) setStatus('命令失败', true);
        if (ref.toolOutId === null && evt.text) {
          ref.toolOutId = onLog({ type: 'append', line: { t: evt.isError ? 'err' : 'dim', s: pre + evt.text.slice(0, 2000), tool: true, tag: evt.tag }, retId: true });
        } else if (ref.toolOutId !== null && evt.text) {
          onLog({ type: 'replace', id: ref.toolOutId, line: { t: evt.isError ? 'err' : 'dim', s: pre + evt.text.slice(0, 2000), tool: true, tag: evt.tag } });
        }
        ref.toolId = null; ref.toolOutId = null;
      } else if (evt.type === 'proc-stderr') {
        const text = String(evt.text || '').trim();
        if (text) onLog({ type: 'append', line: { t: 'dim', s: '[stderr] ' + text.slice(0, 500) } });
      } else if (evt.type === 'proc-error') {
        onLog({ type: 'append', line: { t: 'err', s: pre + '⚠ pi agent 进程异常: ' + (evt.text || evt.code), tag: evt.tag } });
        clearTag(evt);
        reviewChainRef.current = false;
        if (!evt.tag) { setBusy(false); setLiteState('idle'); setStatus('出错', true); }
      } else if (evt.type === 'proc-exit') {
        clearTag(evt);
        if (evt.code !== 0) onLog({ type: 'append', line: { t: 'err', s: pre + '⚠ pi agent 进程异常退出: ' + evt.code, tag: evt.tag } });
        reviewChainRef.current = false;
        if (!evt.tag) { setBusy(false); setLiteState('idle'); }
      }
    });
    return off;
  }, [api, problem?.id, onLog, setLiteState, setStatus, runStyleUnify]);

  useEffect(() => {
    const element = transcriptRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [log, qaMessages, qaBusy, busy]);

  useEffect(() => () => {
    clearTimeout(liteTimer.current);
    clearTimeout(statusTimer.current);
  }, []);

  const changeThinking = useCallback(async (level) => {
    if (!THINKING_LEVELS.includes(level)) return;
    setThinkingLevel(level);
    setModelsError(null);
    if (!api.aiSetThinkingLevel || !problem) return;
    const result = await api.aiSetThinkingLevel({ problemId: problem.id, level });
    if (!result?.ok) {
      setModelsError(result?.msg || '思考强度切换失败');
      return;
    }
    const actual = THINKING_LEVELS.includes(result.thinkingLevel) ? result.thinkingLevel : level;
    setThinkingLevel(actual);
    setSettings((saved) => ({ ...saved, thinkingLevel: actual }));
  }, [api, problem?.id]);

  const changeFlowMode = async (next) => {
    if (flowActive || next === flowMode) return;
    setFlowMode(next);
    await api.setSettings({ uiFlowMode: next });
  };

  const addFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    for (const file of files) {
      const ext = extensionOf(file.name);
      const isText = TEXT_EXT.has(ext) || file.type.startsWith('text/');
      const isImage = IMAGE_TYPES.has(file.type);
      if (!isText && !isImage) { setErr(`不支持的附件：${file.name}`); continue; }
      if (isText && file.size > 256 * 1024) { setErr(`文本附件过大：${file.name}`); continue; }
      if (isImage && file.size > 8 * 1024 * 1024) { setErr(`图片附件过大：${file.name}`); continue; }
      try {
        if (isImage) {
          const image = await readImage(file);
          setAttachments((list) => [...list, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name}`, name: file.name, kind: 'image', ...image }]);
        } else {
          const text = await readFile(file);
          setAttachments((list) => [...list, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${file.name}`, name: file.name, kind: 'text', text: String(text || '') }]);
        }
        setErr(null);
      } catch {
        setErr(`读取附件失败：${file.name}`);
      }
    }
  };

  const removeAttachment = (id) => setAttachments((list) => list.filter((item) => item.id !== id));

  const sendQa = async () => {
    const text = input.trim();
    if (!problem || busy || qaBusy || flowRunning || (!text && !attachments.length)) return;
    const payload = attachmentPayload(attachments);
    const shown = text || '请分析这些附件';
    const userId = ++qaUid.current;
    setQaMessages((list) => [...list, { id: userId, role: 'user', content: shown }]);
    setInput('');
    setErr(null); setQaBusy(true); setLiteState('think'); setStatus('等待回答');
    qaRefs.current = { streamId: null, thinkId: null };
    const result = await api.aiQaChat({ problemId: problem.id, message: text, ...payload });
    if (!result?.ok) {
      setQaBusy(false);
      setErr(result?.reason === 'nopi' ? '内置 pi agent 未就绪，请重新安装应用' : (result?.msg || '问答失败'));
      setStatus('问答出错', true);
      return;
    }
    setAttachments([]);
  };

  const runReview = async () => {
    if (!problem || busy || flowRunning || qaBusy) return;
    const payload = attachmentPayload(attachments);
    setErr(null); setBusy(true); setLiteState('think'); setStatus('风格自检中');
    reviewChainRef.current = !!contest;
    onLog({ type: 'append', line: { t: 'user', s: '❯ [风格自检]' } });
    const result = await api.aiChat({ problemId: problem.id, action: 'review', message: '', ...payload });
    if (!result?.ok) {
      reviewChainRef.current = false;
      setBusy(false); setLiteState('idle'); setStatus('风格自检失败', true);
      setErr(result?.reason === 'nopi' ? '内置 pi agent 未就绪，请重新安装应用' : (result?.msg || '风格自检失败'));
      return;
    }
    setAttachments([]);
  };

  const runFlow = () => {
    if (!problem || busy || qaBusy) return;
    const payload = attachmentPayload(attachments);
    onFlowStart?.({ problemId: problem.id, ...payload, thinkingLevel, flowMode });
    setAttachments([]);
  };

  const stopQa = async () => {
    if (!problem) return;
    await api.aiStop(problem.id, 'qa');
  };

  const skip = async () => {
    if (!problem) return;
    const result = await onFlowSkip?.(problem.id);
    if (result && result.ok === false) setStatus('当前没有可跳过的步骤', true);
  };

  const startLabel = flowRunning ? '停止'
    : (flowPaused || flow?.phase === 'error') ? '继续'
      : flow?.phase === 'done' ? '重新运行'
        : flowMode === 'ultrafast' ? '开始 Ultrafast' : '开始 Guided';
  const modelDisabled = busy || qaBusy || flowRunning;
  const modeLabel = flowMode === 'ultrafast' ? 'Ultrafast · 2-step' : (contest ? 'Guided · 8-step' : 'Guided · 7-step');

  const attachmentButton = (
    <>
      <IconButton
        label="添加附件"
        icon={<Ico as={Paperclip} />}
        variant="ghost"
        size="sm"
        isDisabled={qaBusy || flowRunning}
        onClick={() => fileInputRef.current?.click()}
      />
      <input
        ref={fileInputRef}
        className="hidden-file-input"
        type="file"
        multiple
        accept=".txt,.md,.cpp,.cc,.c,.h,.hpp,.json,.xml,.yaml,.yml,.py,.js,.ts,image/png,image/jpeg,image/webp,image/gif"
        onChange={addFiles}
      />
    </>
  );

  const runtimeControls = (
    <HStack gap={1} vAlign="center" className="kai-composer-actions">
      {attachmentButton}
      <ModelPicker
        api={api}
        settings={settings}
        setSettings={setSettings}
        problemId={problem?.id}
        disabled={modelDisabled}
        onSettingsChanged={onSettingsChanged}
      />
      {currentModel && <span className="model-sr-only">{currentModel}</span>}
    </HStack>
  );

  const activity = log.filter((line) => (
    !line.tool
    && ['acc', 'user', 'ok', 'err', 'warn'].includes(line.t)
    && !/^(compiler:|未检测到编译器|部分初始化失败)/.test(String(line.s || ''))
  ));

  return (
    <div className="kai-panel">
      <header className="kai-head">
        <Avatar name="KAI" size="md" />
        <VStack gap={0} className="kai-title">
          <HStack gap={2} vAlign="center">
            <Text type="label" size="md" weight="semibold">KAI</Text>
            <Badge
              label={flowRunning || busy || qaBusy ? 'WORKING' : flow?.phase === 'done' ? 'DONE' : 'READY'}
              variant={flowRunning || busy || qaBusy ? 'info' : flow?.phase === 'done' ? 'success' : 'neutral'}
            />
          </HStack>
          <HStack gap={2} vAlign="center">
            <Text type="supporting" size="xsm" color="secondary">Competition copilot</Text>
            <span className="kai-meta-dot" />
            <StatusDot variant={compiler ? 'success' : 'error'} label={compiler ? '编译器就绪' : '编译器未就绪'} />
            {bpm && <Text type="code" size="xsm" color="secondary">{bpm} bpm</Text>}
          </HStack>
        </VStack>
        <StackItem size="fill" />
        <IconButton
          label="打开执行日志"
          icon={<Ico as={Terminal} />}
          variant="ghost"
          size="sm"
          isDisabled={!problem}
          onClick={onOpenLog}
        />
      </header>

      <Card padding={3} className="kai-run-card">
        <VStack gap={3}>
          <HStack gap={2} vAlign="center">
            <StackItem size="fill">
              <SegmentedControl
                label="运行模式"
                value={flowMode}
                onChange={changeFlowMode}
                size="sm"
                layout="fill"
                isDisabled={flowActive}
              >
                <SegmentedControlItem value="ultrafast" label="Ultrafast" icon={<Ico as={Zap} size="xsm" />} />
                <SegmentedControlItem value="guided" label="Guided" icon={<Ico as={BrainCircuit} size="xsm" />} />
              </SegmentedControl>
            </StackItem>
          </HStack>

          <HStack gap={2} vAlign="center">
            <StackItem size="fill">
              <Button
                label={startLabel}
                variant={flowRunning ? 'secondary' : 'primary'}
                size="md"
                icon={<Ico as={flowRunning ? Square : Play} />}
                isDisabled={!problem || (!flowRunning && (busy || qaBusy))}
                onClick={flowRunning ? onFlowStop : runFlow}
                width="100%"
              />
            </StackItem>
            {flowRunning && (
              <IconButton
                label="跳过当前步骤"
                icon={<Ico as={ChevronRight} />}
                variant="ghost"
                size="md"
                onClick={skip}
                tooltip="跳过当前步骤"
              />
            )}
            <IconButton
              label="只做风格自检"
              icon={<Ico as={WandSparkles} />}
              variant="ghost"
              size="md"
              isDisabled={!problem || busy || flowRunning || qaBusy}
              onClick={runReview}
              tooltip="只做风格自检"
            />
          </HStack>

          <VStack gap={1}>
            <HStack gap={2} vAlign="center">
              <Text type="label" size="xsm" weight="semibold">{modeLabel}</Text>
              <StackItem size="fill" />
              <Text type="supporting" size="xsm" color="secondary" maxLines={1}>
                {currentStep?.label || (flow?.phase === 'done' ? '已完成' : '未开始')}
              </Text>
              <Text type="code" size="xsm" color="secondary">{doneCount}/{steps.length}</Text>
            </HStack>
            <ProgressBar
              label="流程进度"
              isLabelHidden
              value={doneCount}
              max={Math.max(1, steps.length)}
              variant={flow?.phase === 'error' ? 'error' : flow?.phase === 'done' ? 'success' : 'accent'}
            />
            <div className="kai-step-dots" aria-hidden="true">
              {steps.map((step, index) => (
                <span
                  key={step.key || index}
                  className={`kai-step-dot ${step.state || 'pending'}`}
                  title={step.label}
                />
              ))}
            </div>
          </VStack>

          <HStack gap={1} vAlign="center" className="kai-run-hint">
            <Ico as={ShieldCheck} size="xsm" color="success" />
            <Text type="supporting" size="xsm" color="secondary" maxLines={1}>
              {flowMode === 'ultrafast'
                ? '一次完成解题，再做风格自检'
                : '可暂停、继续和跳过'}
            </Text>
            <StackItem size="fill" />
            <HStack gap={1} vAlign="center" className="kai-thinking-select">
              <Text type="supporting" size="xsm" color="secondary">深度</Text>
              <Selector
                label="思考强度"
                isLabelHidden
                value={thinkingLevel}
                options={THINKING_LEVELS.map((level) => ({ value: level, label: THINKING_LABELS[level] }))}
                onChange={changeThinking}
                size="sm"
                variant="ghost"
                width={88}
                isDisabled={busy || flowRunning}
              />
            </HStack>
          </HStack>
        </VStack>
      </Card>

      <ScrollableArea
        label="KAI 对话与流程输出"
        className="kai-transcript"
        ref={transcriptRef}
        paddingInline={3}
        paddingBlock={2}
      >
        {activity.map((line, index) => {
          const key = line.id ?? index;
          if (line.t === 'user') {
            return (
              <HStack key={key} gap={1} vAlign="center" className="kai-action-line">
                <Ico as={Sparkles} size="xsm" color="accent" />
                <Text type="code" size="xsm" color="secondary">{line.s}</Text>
              </HStack>
            );
          }
          if (line.t === 'acc') {
            const text = String(line.s || '').replace(/^(\[[^\]]+\]\s*)?▶\s*/, '');
            if (!text.trim()) return null;
            return (
              <div key={key} className="kai-reply">
                <Markdown contentWidth="100%" onLinkClick={(_href, event) => event.preventDefault()}>
                  {text}
                </Markdown>
              </div>
            );
          }
          return (
            <HStack key={key} gap={1} vAlign="center" className={`kai-notice ${line.t}`}>
              <Ico as={line.t === 'ok' ? Check : line.t === 'err' ? CircleDot : CircleDot} size="xsm" />
              <Text type="supporting" size="xsm" color={line.t === 'err' ? 'error' : 'secondary'}>{line.s}</Text>
            </HStack>
          );
        })}

        {qaMessages.map((item) => {
          if (item.role === 'user') {
            return (
              <ChatMessage key={`qa-${item.id}`} sender="user" name="你">
                <ChatMessageBubble>{item.content}</ChatMessageBubble>
              </ChatMessage>
            );
          }
          if (item.role === 'think') {
            return (
              <ChatMessage key={`qa-${item.id}`} sender="assistant" name="KAI · 思考">
                <ChatMessageBubble variant="ghost">
                  <Text type="supporting" size="sm" color="secondary">{item.content || '思考中…'}</Text>
                </ChatMessageBubble>
              </ChatMessage>
            );
          }
          return (
            <ChatMessage key={`qa-${item.id}`} sender="assistant" name="KAI">
              <ChatMessageBubble width="100%">
                {item.content ? (
                  <Markdown contentWidth="100%" onLinkClick={(_href, event) => event.preventDefault()}>
                    {item.content}
                  </Markdown>
                ) : (
                  <Text type="supporting" size="sm" color="secondary">正在检索上下文…</Text>
                )}
              </ChatMessageBubble>
            </ChatMessage>
          );
        })}

        {(flowRunning || qaBusy) && activity.length === 0 && qaMessages.length === 0 && (
          <HStack gap={2} vAlign="center" className="kai-working">
            <span className={`lite-dot ${lite}`} />
            <Text type="supporting" size="sm" color="secondary">{statusTxt}</Text>
          </HStack>
        )}

        {!flow && qaMessages.length === 0 && activity.length === 0 && (
          <EmptyState
            isCompact
            title={problem ? '准备开始' : '选择一道题'}
            description={problem
              ? '选择 Ultrafast 一次完成解题，或 Guided 分步推进；也可以直接在下方提问。'
              : 'KAI 会绑定当前题目、代码、笔记和复盘上下文。'}
            icon={<Ico as={problem ? BrainCircuit : MessageSquare} size="lg" />}
          />
        )}
      </ScrollableArea>

      {(err || modelsError) && (
        <Card padding={2} variant="red" className="kai-error">
          <Text type="supporting" size="sm">{err || modelsError}</Text>
        </Card>
      )}

      <div className="kai-composer">
        <ChatComposer
          value={input}
          onChange={setInput}
          onSubmit={sendQa}
          onStop={stopQa}
          isStopShown={qaBusy}
          isDisabled={!problem || flowRunning || busy}
          placeholder={problem ? '问 KAI，或让它解释当前代码…' : '先选择一道题'}
          density="compact"
          elevation="low"
          drawer={attachments.length ? (
            <ChatComposerDrawer count={attachments.length} label="附件">
              <AttachmentStrip attachments={attachments} onRemove={removeAttachment} />
            </ChatComposerDrawer>
          ) : undefined}
          footerActions={runtimeControls}
          status={flowRunning ? { type: 'warning', message: '流程运行中，问答会在暂停或完成后开放' } : undefined}
        />
      </div>
    </div>
  );
}
