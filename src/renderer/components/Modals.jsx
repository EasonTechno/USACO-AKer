import React, { useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Item } from '@astryxdesign/core/Item';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { StackItem } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useHeartRate } from './HeartRateProvider.jsx';
import {
  HeartPulse,
  Ico,
  Plus,
  Trash2,
  Trophy,
  WifiOff,
  X,
} from '../lib/ui-icons.jsx';

function safeSamples(raw) {
  try {
    const value = JSON.parse(raw || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function FormDialog({ isOpen, onClose, title, subtitle, children, footer, width = 460 }) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} width={width} purpose="form">
      <Layout
        header={<DialogHeader title={title} subtitle={subtitle} onOpenChange={(open) => { if (!open) onClose(); }} hasDivider />}
        content={<LayoutContent padding={4}>{children}</LayoutContent>}
        footer={<LayoutFooter hasDivider>{footer}</LayoutFooter>}
      />
    </Dialog>
  );
}

export function NewProblemModal({ onClose, onCreate }) {
  const [title, setTitle] = useState('');

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="新建题目"
      subtitle="题目名会同时作为工作区目录名与源文件名"
      footer={
        <HStack gap={2} hAlign="end">
          <Button label="取消" variant="secondary" onClick={onClose} />
          <Button
            label="创建题目"
            variant="primary"
            icon={<Ico as={Plus} />}
            isDisabled={!title.trim()}
            onClick={() => onCreate(title)}
          />
        </HStack>
      }
    >
      <TextInput
        label="题目名"
        value={title}
        onChange={setTitle}
        placeholder="例如 lexsubseq"
        description="建议与源文件名一致，避免多题之间混放"
        hasAutoFocus
        onEnter={() => title.trim() && onCreate(title)}
      />
    </FormDialog>
  );
}

export function RenameModal({ title, onClose, onSave }) {
  const [name, setName] = useState(title || '');

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="重命名"
      subtitle="名称会同步到题目库、赛事和 Agent 会话标题"
      footer={
        <HStack gap={2} hAlign="end">
          <Button label="取消" variant="secondary" onClick={onClose} />
          <Button label="保存名称" variant="primary" isDisabled={!name.trim()} onClick={() => onSave(name.trim())} />
        </HStack>
      }
    >
      <TextInput
        label="新名称"
        value={name}
        onChange={setName}
        hasAutoFocus
        onEnter={() => name.trim() && onSave(name.trim())}
      />
    </FormDialog>
  );
}

export function ContestNameModal({ onClose, onStart }) {
  const [name, setName] = useState(`赛事 ${new Date().toLocaleDateString()}`);

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="开启赛事模式"
      subtitle="赛事期间自动记录题目切换区间，并尝试连接手环记录全程心率"
      width={520}
      footer={
        <HStack gap={2} hAlign="end">
          <Button label="取消" variant="secondary" onClick={onClose} />
          <Button label="开始赛事" variant="primary" icon={<Ico as={Trophy} />} isDisabled={!name.trim()} onClick={() => onStart(name.trim())} />
        </HStack>
      }
    >
      <VStack gap={3}>
        <TextInput
          label="赛事名称"
          value={name}
          onChange={setName}
          placeholder="例如 USACO 2026 Open"
          hasAutoFocus
          onEnter={() => name.trim() && onStart(name.trim())}
        />
        <Card padding={3} variant="green">
          <HStack gap={2} vAlign="center">
            <Ico as={HeartPulse} color="success" />
            <Text type="supporting" size="sm">
              心率不可用时比赛仍会正常开始，不会阻塞赛事流程。
            </Text>
          </HStack>
        </Card>
      </VStack>
    </FormDialog>
  );
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = '确认',
  onClose,
  onConfirm,
  destructive = false,
}) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} width={440} purpose="required">
      <Layout
        header={<DialogHeader title={title} onOpenChange={(open) => { if (!open) onClose(); }} hasDivider />}
        content={
          <LayoutContent padding={4}>
            <Text type="body">{description}</Text>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} hAlign="end">
              <Button label="取消" variant="secondary" onClick={onClose} />
              <Button
                label={confirmLabel}
                variant={destructive ? 'destructive' : 'primary'}
                onClick={onConfirm}
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

function HrCurve({ samples, width = 560, height = 150 }) {
  if (!samples || samples.length < 2) {
    return (
      <div className="hr-curve-empty">
        <Text type="supporting" size="sm" color="secondary">等待心率数据…</Text>
      </div>
    );
  }

  const first = samples[0].t;
  const duration = Math.max(1, (samples[samples.length - 1].t - first) / 1000);
  const values = samples.map((sample) => sample.bpm);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const low = Math.max(40, min - 10);
  const high = Math.min(200, max + 10);
  const x = (index) => 8 + (index / (samples.length - 1)) * (width - 16);
  const y = (bpm) => height - 10 - ((bpm - low) / Math.max(1, high - low)) * (height - 20);
  const points = samples.map((sample, index) => `${x(index).toFixed(1)},${y(sample.bpm).toFixed(1)}`).join(' ');

  return (
    <div className="hr-curve">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`心率曲线，${min} 到 ${max} bpm`}>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <line
            key={ratio}
            x1={8}
            x2={width - 8}
            y1={height - 10 - ratio * (height - 20)}
            y2={height - 10 - ratio * (height - 20)}
            className="hr-grid"
          />
        ))}
        <polyline points={points} className="hr-line" />
      </svg>
      <HStack gap={2}>
        <Badge label={`${min}–${max} bpm`} variant="red" />
        <Text type="supporting" size="xsm" color="secondary">{Math.round(duration)}s</Text>
      </HStack>
    </div>
  );
}

export function HrModal({ api, onClose }) {
  const heart = useHeartRate();
  const [name, setName] = useState('');
  const [viewId, setViewId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const sessions = heart.sessions || [];
  const view = viewId ? sessions.find((session) => session.id === viewId) : null;
  const viewSamples = view ? safeSamples(view.samples) : [];

  return (
    <section className="settings-page hr-page">
      <header className="workspace-head settings-head">
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <Badge label="VITALS" variant="red" />
            <Text type="supporting" size="xsm" color="secondary">WEB BLUETOOTH · LOCAL RECORDING</Text>
          </HStack>
          <Heading level={2} type="display-3">心率设备</Heading>
        </VStack>
        <HStack gap={2}>
          <Badge
            label={heart.dev ? heart.dev.name : '未连接'}
            variant={heart.dev ? 'success' : 'neutral'}
          />
          <IconButton label="返回工作区" icon={<Ico as={X} />} variant="ghost" onClick={onClose} />
        </HStack>
      </header>

      <ScrollableArea label="心率设备与记录" className="settings-scroll" paddingBlock={4}>
        <VStack gap={3}>
          <Card padding={4}>
            <VStack gap={4}>
              <HStack gap={3} vAlign="center">
                <StatusDot variant={heart.dev ? 'success' : 'warning'} label={heart.dev ? '手环已连接' : '未连接手环'} />
                <VStack gap={0}>
                  <Text type="label" size="sm" weight="semibold">{heart.dev ? heart.dev.name : '连接小米手环'}</Text>
                  <Text type="supporting" size="xsm" color="secondary">
                    {heart.dev ? '心率广播已开启' : '需要开启手环的心率广播'}
                  </Text>
                </VStack>
                <StackItem size="fill" />
                {heart.live && (
                  <HStack gap={1} vAlign="baseline">
                    <Text type="display-3" weight="bold">{heart.live.bpm}</Text>
                    <Text type="supporting" size="sm" color="secondary">bpm</Text>
                  </HStack>
                )}
                {heart.dev ? (
                  <Button label="断开" size="sm" variant="secondary" onClick={heart.disconnect} />
                ) : (
                  <Button
                    label={heart.connecting ? '选择中…' : '连接手环'}
                    size="sm"
                    variant="primary"
                    isLoading={heart.connecting}
                    onClick={() => heart.connect()}
                  />
                )}
              </HStack>

              <HrCurve samples={heart.rec ? heart.chart : viewSamples} />

              <HStack gap={2} vAlign="end">
                <StackItem size="fill">
                  <TextInput
                    label="记录名称"
                    value={name}
                    onChange={setName}
                    placeholder="例如 模拟赛 2026-08-02"
                    size="sm"
                  />
                </StackItem>
                {heart.rec ? (
                  <Button
                    label={`结束并保存（${heart.rec.samples.length} 点）`}
                    variant="destructive"
                    size="sm"
                    onClick={heart.stopAndSave}
                  />
                ) : (
                  <Button
                    label="开始记录"
                    variant="primary"
                    size="sm"
                    isDisabled={!heart.dev}
                    onClick={() => heart.startRecord(name.trim())}
                  />
                )}
              </HStack>
              {heart.err && (
                <Card padding={2} variant="red">
                  <Text type="supporting" size="sm">{heart.err}</Text>
                </Card>
              )}
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center">
                <Text type="label" size="sm" weight="semibold">历史记录</Text>
                <Badge label={String(sessions.length)} variant="neutral" />
                <StackItem size="fill" />
                <Button label="刷新" size="sm" variant="ghost" onClick={heart.loadSessions} />
              </HStack>
              {sessions.length === 0 ? (
                <EmptyState
                  isCompact
                  title="还没有心率记录"
                  description="连接手环后开始记录，赛事模式会自动创建一条记录。"
                  icon={<Ico as={WifiOff} size="lg" />}
                />
              ) : (
                <VStack gap={1}>
                  {sessions.map((session) => {
                    const samples = safeSamples(session.samples);
                    const values = samples.map((sample) => sample.bpm);
                    const average = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
                    const duration = session.ended_at ? Math.round((session.ended_at - session.started_at) / 60000) : null;
                    return (
                      <Item
                        key={session.id}
                        className={`hr-session-card${viewId === session.id ? ' is-active' : ''}`}
                        label={session.name}
                        description={`${new Date(session.started_at).toLocaleString()} · ${duration == null ? '进行中' : `${duration} min`} · ${average ? `${average} bpm` : '无数据'}`}
                        startContent={<Ico as={HeartPulse} color="red" />}
                        onClick={() => setViewId(viewId === session.id ? null : session.id)}
                        endContent={(
                          <HStack gap={1} vAlign="center">
                            {viewId === session.id && <Badge label="VIEWING" variant="cyan" />}
                            <IconButton
                              label={`删除 ${session.name}`}
                              icon={<Ico as={Trash2} />}
                              variant="ghost"
                              size="sm"
                              onClick={(event) => { event.stopPropagation(); setDeleteId(session.id); }}
                            />
                          </HStack>
                        )}
                      />
                    );
                  })}
                </VStack>
              )}
            </VStack>
          </Card>
        </VStack>
      </ScrollableArea>

      <ConfirmDialog
        isOpen={!!deleteId}
        title="删除心率记录"
        description="该记录会从本机 SQLite 中移除，关联赛事的心率曲线也会失去数据。"
        confirmLabel="删除记录"
        destructive
        onClose={() => setDeleteId(null)}
        onConfirm={async () => {
          await api.hrDelete(deleteId);
          setDeleteId(null);
          setViewId(null);
          await heart.loadSessions();
        }}
      />
    </section>
  );
}
