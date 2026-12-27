import React, { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { VStack } from '@astryxdesign/core/VStack';
import CodeEditor from '../lib/editor.jsx';
import { BookOpen, Check, Code2, FileText, FlaskConical, Ico, Plus, RefreshCw, Trash2 } from '../lib/ui-icons.jsx';

const STATUS_OPTIONS = [
  { value: 'todo', label: '待办' },
  { value: 'thinking', label: '思考中' },
  { value: 'done', label: '已 AC' },
  { value: 'abandoned', label: '放弃' },
];

const STATUS_BADGE = {
  todo: { label: 'TODO', variant: 'warning' },
  thinking: { label: 'THINKING', variant: 'info' },
  done: { label: 'AC', variant: 'success' },
  abandoned: { label: 'ARCHIVED', variant: 'neutral' },
};

export default function EditorPane({
  cur, view, curPmId, pms, updateCur, api, onDelete, onRefresh, onNew,
}) {
  const [doc, setDoc] = useState('code');
  const [statementPreview, setStatementPreview] = useState(false);
  const [notesPreview, setNotesPreview] = useState(false);
  const [cases, setCases] = useState([]);

  useEffect(() => {
    if (doc !== 'cases' || !cur?.id) return;
    let dead = false;
    api.listCases(cur.id).then((rows) => {
      if (!dead) setCases(Array.isArray(rows) ? rows : []);
    }).catch(() => {
      if (!dead) setCases([]);
    });
    return () => { dead = true; };
  }, [api, cur?.id, doc]);

  const updateCase = (id, patch) => {
    setCases((list) => list.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const saveCase = async (item) => {
    const saved = await api.saveCase(item);
    if (saved) setCases((list) => list.map((current) => current.id === item.id ? saved : current));
  };

  const addCase = async () => {
    let n = 1;
    while (cases.some((item) => item.name === `sample-${n}`)) n++;
    const saved = await api.saveCase({
      problem_id: cur.id,
      name: `sample-${n}`,
      input: '',
      output: '',
      is_stress: 0,
    });
    if (saved) setCases((list) => [...list, saved].sort((a, b) => a.name.localeCompare(b.name)));
  };

  const removeCase = async (item) => {
    await api.deleteCase(item.id);
    setCases((list) => list.filter((current) => current.id !== item.id));
  };

  if (view === 'postmortems') {
    const pm = pms.find((item) => item.id === curPmId);
    if (!pm) {
      return (
        <div className="page-surface">
          <EmptyState
            title="选择一条复盘"
            description="复盘是把一次卡点变成下一次的判断力。左侧复盘库已经按算法分类整理。"
            icon={<Ico as={BookOpen} size="lg" />}
          />
        </div>
      );
    }

    return (
      <section className="page-surface pm-reader">
        <header className="workspace-head">
          <VStack gap={1}>
            <HStack gap={2} vAlign="center">
              <Badge label={pm.category || 'other'} variant="purple" />
              <Text type="supporting" size="xsm" color="secondary">
                {pm.problem_ref || '独立复盘'}
              </Text>
            </HStack>
            <Heading level={2} type="display-3">{pm.title}</Heading>
          </VStack>
        </header>
        <ScrollableArea label="复盘内容" className="reader-scroll" paddingInline={10} paddingBlock={6}>
          <div className="markdown-shell">
            <Markdown contentWidth="100%" onLinkClick={(_href, event) => { event.preventDefault(); }}>
              {pm.content || ''}
            </Markdown>
          </div>
        </ScrollableArea>
      </section>
    );
  }

  if (view === 'settings') return null;

  if (!cur) {
    return (
      <div className="page-surface">
        <EmptyState
          title="选择或新建一道题"
          description="Arena OS 会把题目、代码、Agent 轨迹和复盘放在同一个题目的上下文里。"
          icon={<Ico as={Code2} size="lg" />}
          actions={onNew ? <Button label="新建题目" icon={<Ico as={Plus} />} variant="primary" onClick={onNew} /> : undefined}
        />
      </div>
    );
  }

  const status = STATUS_BADGE[cur.status] || STATUS_BADGE.todo;
  const statusOption = STATUS_OPTIONS.find((option) => option.value === (cur.status || 'todo')) || STATUS_OPTIONS[0];
  const isStatement = doc === 'statement';
  const isNotes = doc === 'notes';
  const isPreview = isStatement ? statementPreview : isNotes ? notesPreview : false;
  const setPreview = isStatement ? setStatementPreview : setNotesPreview;

  return (
    <section className="editor-pane">
      <header className="workspace-head">
        <div className="workspace-title">
          <HStack gap={2} vAlign="center">
            <Badge label={status.label} variant={status.variant} />
            <Heading level={2} maxLines={1}>{cur.title}</Heading>
          </HStack>
          <HStack gap={2} vAlign="center">
            <Text type="supporting" size="xsm" color="secondary">
              PROBLEM #{String(cur.id).padStart(3, '0')}
            </Text>
            {cur.tags ? <Text type="supporting" size="xsm" color="secondary">/ {cur.tags}</Text> : null}
          </HStack>
        </div>
        <HStack gap={2} vAlign="center">
          <DropdownMenu
            button={{ label: statusOption.label, variant: 'secondary', size: 'sm' }}
            menuWidth={168}
            items={STATUS_OPTIONS.map((option) => ({
              label: option.label,
              endContent: option.value === statusOption.value ? <Ico as={Check} size="xsm" /> : null,
              onClick: () => updateCur({ status: option.value }),
            }))}
          />
          <IconButton
            label="从 Agent 工作区刷新代码"
            icon={<Ico as={RefreshCw} />}
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            tooltip="同步 Agent 工作区中的 sol / brute / gen"
          />
          <IconButton
            label="删除题目"
            icon={<Ico as={Trash2} />}
            variant="ghost"
            size="sm"
            onClick={onDelete}
            tooltip="删除题目及其用例"
          />
        </HStack>
      </header>

      <div className="editor-toolbar">
        <SegmentedControl
          label="文档视图"
          value={doc}
          onChange={(value) => {
            setDoc(value);
            if (value === 'statement') setStatementPreview(false);
            if (value === 'notes') setNotesPreview(false);
          }}
          size="sm"
        >
          <SegmentedControlItem value="code" label="sol.cpp" icon={<Ico as={Code2} />} />
          <SegmentedControlItem value="statement" label="题目" icon={<Ico as={FileText} />} />
          <SegmentedControlItem value="cases" label="样例" icon={<Ico as={FlaskConical} />} />
          <SegmentedControlItem value="notes" label="笔记" icon={<Ico as={BookOpen} />} />
        </SegmentedControl>

        <HStack gap={2} vAlign="center">
          <StackItem size="fill" />
          {(isStatement || isNotes) && (
            <SegmentedControl
              label="编辑或预览"
              value={isPreview ? 'preview' : 'edit'}
              onChange={(value) => setPreview(value === 'preview')}
              size="sm"
            >
              <SegmentedControlItem value="edit" label="编辑" />
              <SegmentedControlItem value="preview" label="预览" />
            </SegmentedControl>
          )}
          <Text type="code" size="xsm" color="secondary">C++17</Text>
          <span className="save-indicator" title="编辑内容会在 900ms 后自动保存">
            <span className="save-indicator-dot" />
            自动保存
          </span>
        </HStack>
      </div>

      <div className={`editor-body doc-${doc}`}>
        {doc === 'code' ? (
          <div className="code-surface">
            <CodeEditor value={cur.code || ''} onChange={(value) => updateCur({ code: value })} lang="cpp" />
          </div>
        ) : doc === 'cases' ? (
          <ScrollableArea label="样例列表" className="reader-scroll" paddingInline={8} paddingBlock={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center">
                <VStack gap={0}>
                  <Text type="label" size="sm" weight="semibold">本地样例</Text>
                  <Text type="supporting" size="xsm" color="secondary">AI 抓取的样例会写入 sample-1…N，也可以在这里手动修正。</Text>
                </VStack>
                <StackItem size="fill" />
                <Badge label={String(cases.length)} variant="neutral" />
                <Button label="添加样例" size="sm" variant="secondary" icon={<Ico as={Plus} />} onClick={addCase} />
              </HStack>
              {cases.length ? cases.map((item, index) => (
                <Card key={item.id} padding={3}>
                  <VStack gap={2}>
                    <HStack gap={2} vAlign="center">
                      <Badge label={`#${index + 1}`} variant="neutral" />
                      <Text type="code" size="xsm" color="secondary">{item.name}</Text>
                      <StackItem size="fill" />
                      <Button label="保存" size="sm" variant="secondary" onClick={() => saveCase(item)} />
                      <IconButton
                        label={`删除 ${item.name}`}
                        icon={<Ico as={Trash2} />}
                        variant="ghost"
                        size="sm"
                        onClick={() => removeCase(item)}
                      />
                    </HStack>
                    <HStack gap={2} vAlign="start">
                      <StackItem size="fill">
                        <TextArea
                          label={`${item.name} 输入`}
                          value={item.input || ''}
                          onChange={(input) => updateCase(item.id, { input })}
                          rows={5}
                          size="sm"
                        />
                      </StackItem>
                      <StackItem size="fill">
                        <TextArea
                          label={`${item.name} 输出`}
                          value={item.output || ''}
                          onChange={(output) => updateCase(item.id, { output })}
                          rows={5}
                          size="sm"
                        />
                      </StackItem>
                    </HStack>
                  </VStack>
                </Card>
              )) : (
                <EmptyState
                  isCompact
                  title="还没有样例"
                  description="用内置浏览器抓取题目，或在本地添加一条输入/输出。"
                  icon={<Ico as={FlaskConical} size="lg" />}
                  actions={<Button label="添加样例" size="sm" variant="primary" icon={<Ico as={Plus} />} onClick={addCase} />}
                />
              )}
            </VStack>
          </ScrollableArea>
        ) : isPreview ? (
          <ScrollableArea label={isStatement ? '题目预览' : '笔记预览'} className="reader-scroll" paddingInline={10} paddingBlock={6}>
            <div className="markdown-shell">
              <Markdown contentWidth="100%" onLinkClick={(_href, event) => { event.preventDefault(); }}>
                {isStatement ? (cur.statement || '') : (cur.notes || '')}
              </Markdown>
            </div>
          </ScrollableArea>
        ) : (
          <div className="statement-editor">
            <Card padding={4} variant="transparent">
              <TextArea
                label={isStatement ? '题面' : '学习笔记'}
                isLabelHidden
                rows={isStatement ? 22 : 18}
                value={isStatement ? (cur.statement || '') : (cur.notes || '')}
                onChange={(value) => updateCur(isStatement ? { statement: value } : { notes: value })}
                placeholder={
                  isStatement
                    ? '粘贴题目：包含输入输出、数据范围、样例与特殊限制。发送消息时会自动带给 Agent。'
                    : '记录读题时的直觉、错误尝试、关键判断和下次提醒。学习模式会持续复用这些笔记。'
                }
              />
            </Card>
          </div>
        )}
      </div>

      <footer className="editor-statusbar">
        <HStack gap={3} vAlign="center">
          <Text type="code" size="xsm" color="secondary">
            {doc === 'code' ? 'sol.cpp'
              : doc === 'statement' ? 'statement.md'
                : doc === 'cases' ? 'cases.db' : 'notes.md'}
          </Text>
          <Text type="code" size="xsm" color="secondary">UTF-8</Text>
          <Text type="code" size="xsm" color="secondary">LF</Text>
          <Text type="code" size="xsm" color="secondary">
            {doc === 'code'
              ? `${(cur.code || '').split('\n').length} lines`
              : doc === 'cases' ? `${cases.length} cases` : 'auto-save · 900ms'}
          </Text>
        </HStack>
        <HStack gap={2} vAlign="center">
          <Text type="code" size="xsm" color="secondary">USACO / C++17</Text>
          <span className="statusbar-led" />
        </HStack>
      </footer>
    </section>
  );
}
