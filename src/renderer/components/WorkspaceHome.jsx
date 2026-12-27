import React from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Item } from '@astryxdesign/core/Item';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { StackItem } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import {
  BookOpen,
  BrainCircuit,
  Code2,
  Crosshair,
  HeartPulse,
  Ico,
  Plus,
  ShieldCheck,
  Sparkles,
  Trophy,
  WandSparkles,
} from '../lib/ui-icons.jsx';

const STATUS = {
  todo: { label: 'TODO', variant: 'warning' },
  thinking: { label: 'THINKING', variant: 'info' },
  done: { label: 'AC', variant: 'success' },
  abandoned: { label: 'ARCHIVED', variant: 'neutral' },
};

const LOOP = [
  { icon: Crosshair, title: 'Read', copy: '先固定题意、边界与数据范围' },
  { icon: BrainCircuit, title: 'Think', copy: '用题目笔记保留判断和反例' },
  { icon: Code2, title: 'Build', copy: 'C++17 编辑、编译与对拍' },
  { icon: WandSparkles, title: 'Humanize', copy: '拟人校验与风格一致性检查' },
  { icon: BookOpen, title: 'Recall', copy: '复盘自动回流到下一道题' },
];

export default function WorkspaceHome({
  problems, pms, stats, onSelectProblem, onNew, onStartContest,
  onOpenPm, providerLabel, activeModel, compiler, heart,
}) {
  const recent = problems.slice(0, 5);
  const total = stats?.total ?? problems.length;
  const done = stats?.done ?? problems.filter((problem) => problem.status === 'done').length;
  const cases = stats?.cases ?? problems.reduce((sum, problem) => sum + (problem.case_count || 0), 0);
  const reviews = stats?.postmortems ?? pms.length;

  return (
    <section className="page-surface home-page">
      <ScrollableArea label="学习工作区" className="home-scroll" paddingBlock={4}>
        <header className="home-head">
          <VStack gap={1}>
            <HStack gap={2} vAlign="center">
              <Badge label="READY" variant="success" />
              <Text type="supporting" size="xsm" color="secondary">LOCAL · AUTOSAVE</Text>
            </HStack>
            <Heading level={1} type="display-3">今天从哪道题开始？</Heading>
            <Text type="body" color="secondary">
              题目、代码、学习笔记、Agent 轨迹与复盘共享同一条上下文。
            </Text>
          </VStack>
          <HStack gap={2}>
            <Button label="新建题目" variant="primary" icon={<Ico as={Plus} />} onClick={onNew} />
            <Button label="赛事模式" variant="secondary" icon={<Ico as={Trophy} />} onClick={onStartContest} />
          </HStack>
        </header>

        <VStack gap={3}>
          <Card padding={4} className="home-hero">
            <HStack gap={4} vAlign="center" className="home-hero-row">
              <span className="home-orbit large"><Ico as={BrainCircuit} size="lg" /></span>
              <VStack gap={1}>
                <HStack gap={2} vAlign="center">
                  <Text type="label" size="sm" weight="semibold">KAI · Competition Copilot</Text>
                  <Badge label="READY" variant="green" />
                </HStack>
                <Text type="supporting" size="sm" color="secondary">
                  先选一道题，KAI 会沿 Flow 陪同读题、思考、写代码、调试与复盘。
                </Text>
                <HStack gap={2} wrap>
                  <Badge label={`${providerLabel} / ${activeModel || 'no model'}`} variant="cyan" />
                  <Badge label={compiler ? compiler.name : 'NO COMPILER'} variant={compiler ? 'neutral' : 'error'} />
                  <Badge label={`${heart?.live?.bpm || '--'} bpm`} variant="red" icon={<Ico as={HeartPulse} size="xsm" />} />
                </HStack>
              </VStack>
              <StackItem size="fill" />
              <span className="home-orbit-ring" aria-hidden="true" />
            </HStack>
          </Card>

          <div className="home-stats-grid">
            {[
              ['题目总数', String(total), 'Problem library'],
              ['已 AC', String(done), `${total ? Math.round((done / total) * 100) : 0}% completion`],
              ['测试用例', String(cases), 'Local cases'],
              ['复盘沉淀', String(reviews), 'Learning loop'],
            ].map(([label, value, caption]) => (
              <Card key={label} padding={3}>
                <VStack gap={1}>
                  <Text type="supporting" size="xsm" color="secondary">{label}</Text>
                  <Text type="display-3" weight="semibold">{value}</Text>
                  <Text type="supporting" size="xsm" color="secondary">{caption}</Text>
                </VStack>
              </Card>
            ))}
          </div>

          <div className="home-grid">
            <Card padding={3} className="home-recent">
              <VStack gap={2} hAlign="stretch">
                <HStack gap={2} vAlign="center">
                  <Ico as={Code2} />
                  <StackItem size="fill">
                    <Text type="label" size="sm" weight="semibold">继续工作</Text>
                  </StackItem>
                  <Badge label={String(recent.length)} variant="neutral" />
                </HStack>
                {recent.length ? recent.map((problem) => {
                  const status = STATUS[problem.status] || STATUS.todo;
                  return (
                    <Item
                      key={problem.id}
                      label={problem.title}
                      description={problem.tags || '未设置标签'}
                      density="compact"
                      onClick={() => onSelectProblem(problem.id)}
                      endContent={<Badge label={status.label} variant={status.variant} />}
                    />
                  );
                }) : (
                  <EmptyState
                    isCompact
                    title="题目库还是空的"
                    description="创建第一道题，开始积累自己的学习轨迹。"
                    icon={<Ico as={Code2} size="lg" />}
                    actions={<Button label="新建题目" size="sm" variant="primary" onClick={onNew} />}
                  />
                )}
              </VStack>
            </Card>

            <Card padding={3} className="home-loop-card">
              <VStack gap={2} hAlign="stretch">
                <HStack gap={2} vAlign="center">
                  <Ico as={Sparkles} />
                  <StackItem size="fill">
                    <Text type="label" size="sm" weight="semibold">Learning loop</Text>
                  </StackItem>
                  <Badge label="FLOW" variant="green" />
                </HStack>
                <div className="home-loop">
                  {LOOP.map(({ icon, title, copy }, index) => (
                    <div key={title} className="home-loop-row">
                      <span className="home-loop-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="home-loop-icon"><Ico as={icon} size="xsm" /></span>
                      <VStack gap={0}>
                        <Text type="label" size="sm" weight="semibold">{title}</Text>
                        <Text type="supporting" size="xsm" color="secondary">{copy}</Text>
                      </VStack>
                    </div>
                  ))}
                </div>
                {pms.length > 0 && (
                  <Button
                    label="打开最新复盘"
                    variant="secondary"
                    size="sm"
                    icon={<Ico as={BookOpen} />}
                    onClick={() => onOpenPm?.(pms[0].id)}
                  />
                )}
              </VStack>
            </Card>
          </div>

          <Card padding={3} className="home-local-card">
            <HStack gap={2} vAlign="center">
              <Ico as={ShieldCheck} color="success" />
              <Text type="supporting" size="sm" color="secondary">
                SQLite、Pi session、任务日志与供应商密钥都只保存在本机；运行时不会上传题面或代码。
              </Text>
              <StackItem size="fill" />
              <StatusDot variant="success" label="本地运行环境正常" />
              <Text type="code" size="xsm" color="secondary">LOCAL RUNTIME</Text>
            </HStack>
          </Card>
        </VStack>
      </ScrollableArea>
    </section>
  );
}
