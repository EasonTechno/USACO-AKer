// components/Sidebar.jsx — compact three-column workspace navigation.
import React, { useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { ContextMenu } from '@astryxdesign/core/ContextMenu';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Item } from '@astryxdesign/core/Item';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  BookOpen,
  BrainCircuit,
  ChevronRight,
  Code2,
  HeartPulse,
  Ico,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Trophy,
} from '../lib/ui-icons.jsx';

const PROBLEM_STATUS = {
  todo: { label: 'TODO', variant: 'warning' },
  thinking: { label: 'THINK', variant: 'info' },
  done: { label: 'AC', variant: 'success' },
  abandoned: { label: 'OFF', variant: 'neutral' },
};

function ProblemRow({ problem, active, onClick, onRename, onDelete }) {
  const status = PROBLEM_STATUS[problem.status] || PROBLEM_STATUS.todo;
  return (
    <ContextMenu
      label={`${problem.title} 操作`}
      menuWidth={164}
      items={[
        { label: '重命名', icon: <Ico as={Pencil} />, onClick: onRename },
        { type: 'divider' },
        { label: '删除题目', icon: <Ico as={Trash2} />, variant: 'destructive', onClick: onDelete },
      ]}
    >
      <Item
        className={`side-item${active ? ' is-active' : ''}`}
        label={<span className="name">{problem.title}</span>}
        description={problem.tags || (problem.case_count ? `${problem.case_count} cases` : null)}
        density="compact"
        labelLines={1}
        descriptionLines={1}
        onClick={onClick}
        endContent={
          <HStack gap={1} vAlign="center">
            <Badge label={status.label} variant={status.variant} />
            <span className="row-actions">
              <IconButton
                label={`重命名 ${problem.title}`}
                icon={<Ico as={Pencil} />}
                variant="ghost"
                size="sm"
                onClick={(event) => { event.stopPropagation(); onRename(); }}
              />
              <IconButton
                label={`删除 ${problem.title}`}
                icon={<Ico as={Trash2} />}
                variant="ghost"
                size="sm"
                onClick={(event) => { event.stopPropagation(); onDelete(); }}
              />
            </span>
          </HStack>
        }
      />
    </ContextMenu>
  );
}

function ContestRow({ contest, active, onClick, onRename, onDelete }) {
  return (
    <ContextMenu
      label={`${contest.name} 操作`}
      menuWidth={164}
      items={[
        { label: '重命名', icon: <Ico as={Pencil} />, onClick: onRename },
        { type: 'divider' },
        { label: '删除赛事', icon: <Ico as={Trash2} />, variant: 'destructive', onClick: onDelete },
      ]}
    >
      <Item
        className={`side-item side-item-contest${active ? ' is-active' : ''}`}
        label={<span className="name">{contest.name}</span>}
        description={contest.ended_at ? new Date(contest.ended_at).toLocaleDateString() : '已归档'}
        density="compact"
        labelLines={1}
        startContent={<span className="contest-mark"><Ico as={Trophy} size="xsm" /></span>}
        onClick={onClick}
        endContent={(
          <span className="row-actions">
            <IconButton
              label={`重命名 ${contest.name}`}
              icon={<Ico as={Pencil} />}
              variant="ghost"
              size="sm"
              onClick={(event) => { event.stopPropagation(); onRename(); }}
            />
            <IconButton
              label={`删除 ${contest.name}`}
              icon={<Ico as={Trash2} />}
              variant="ghost"
              size="sm"
              onClick={(event) => { event.stopPropagation(); onDelete(); }}
            />
          </span>
        )}
      />
    </ContextMenu>
  );
}

export default function Sidebar({
  view, setView, problems, curId, pms, curPmId,
  activeContest, contests, contestDetail, width,
  onSelectProblem, onSelectPm, onNew, onHr, onSettings, onImportPm,
  onStartContest, onEndContest, onSelectContest, onBackContest, onContestDetail,
  onRenameContest, onDeleteContest, onRenameProblem, onDeleteProblem,
}) {
  const [query, setQuery] = useState('');
  const inContest = !!activeContest;
  const isPm = view === 'postmortems';
  const tabValue = isPm ? 'postmortems' : 'problems';

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = isPm ? pms : problems;
    if (!needle) return list;
    return list.filter((item) =>
      (item.title || '').toLowerCase().includes(needle) ||
      (item.tags || '').toLowerCase().includes(needle) ||
      (item.statement || '').toLowerCase().includes(needle) ||
      (item.content || '').toLowerCase().includes(needle));
  }, [problems, pms, query, isPm]);

  return (
    <aside className="sidebar" style={{ width }}>
      <header className="sidebar-head">
        <span className="sidebar-symbol"><Ico as={BrainCircuit} size="sm" /></span>
        <VStack gap={0}>
          <Text type="label" size="md" weight="bold" className="side-brand-text">AKER</Text>
          <Text type="supporting" size="xsm" color="secondary">Arena OS</Text>
        </VStack>
        <StackItem size="fill" />
        <IconButton
          label="新建题目"
          icon={<Ico as={Plus} />}
          variant="primary"
          size="sm"
          onClick={onNew}
        />
      </header>

      {contestDetail && (
        <div className="sidebar-back">
          <Button
            label="返回题目列表"
            variant="ghost"
            size="sm"
            width="100%"
            icon={<Ico as={ChevronRight} size="xsm" />}
            onClick={onBackContest}
          />
        </div>
      )}

      <div className="sidebar-tabs">
        <SegmentedControl
          label="资料库"
          value={tabValue}
          onChange={(value) => setView(value)}
          size="sm"
          layout="fill"
        >
          <SegmentedControlItem value="problems" label="题目" icon={<Ico as={Code2} />} />
          <SegmentedControlItem value="postmortems" label="复盘" icon={<Ico as={BookOpen} />} />
        </SegmentedControl>
      </div>

      {inContest && (
        <div className="sidebar-live">
          <HStack gap={2} vAlign="center">
            <span className="live-dot" />
            <Text type="label" size="sm" weight="semibold" maxLines={1}>{activeContest.name}</Text>
          </HStack>
          <HStack gap={1}>
            <Button label="详情" size="sm" variant="ghost" onClick={onContestDetail} width="100%" />
            <Button label="结束" size="sm" variant="ghost" onClick={onEndContest} />
          </HStack>
        </div>
      )}

      <div className="sidebar-search">
        <TextInput
          label="搜索"
          isLabelHidden
          value={query}
          onChange={setQuery}
          placeholder={isPm ? '搜索复盘…' : '搜索题目…'}
          startIcon={<Ico as={Search} />}
          size="sm"
          hasClear
        />
      </div>

      <ScrollableArea label={isPm ? '复盘列表' : '题目列表'} className="side-list" paddingBlock={1}>
        {!isPm && !inContest && contests.length > 0 && (
          <div className="side-group">
            <Text type="supporting" size="xsm" color="secondary" className="side-group-label">ARCHIVED CONTESTS</Text>
            {contests.map((contest) => (
              <ContestRow
                key={contest.id}
                contest={contest}
                active={contestDetail?.id === contest.id}
                onClick={() => onSelectContest(contest.id)}
                onRename={() => onRenameContest(contest)}
                onDelete={() => onDeleteContest(contest)}
              />
            ))}
          </div>
        )}

        {!isPm && filtered.length > 0 && (
          <Text type="supporting" size="xsm" color="secondary" className="side-group-label">
            {inContest ? 'CONTEST PROBLEMS' : 'PROBLEM LIBRARY'}
          </Text>
        )}

        {filtered.map((item) => isPm ? (
          <Item
            key={item.id}
            className={`side-item side-item-pm${curPmId === item.id ? ' is-active' : ''}`}
            label={<span className="name">{item.title}</span>}
            description={item.category || 'other'}
            density="compact"
            labelLines={1}
            startContent={<Ico as={BookOpen} size="xsm" />}
            onClick={() => onSelectPm(item.id)}
          />
        ) : (
          <ProblemRow
            key={item.id}
            problem={item}
            active={curId === item.id}
            onClick={() => onSelectProblem(item.id)}
            onRename={() => onRenameProblem(item)}
            onDelete={() => onDeleteProblem(item)}
          />
        ))}

        {filtered.length === 0 && (
          <div className="side-empty">
            <Text type="supporting" size="sm" color="secondary">
              {query ? '没有匹配结果' : isPm ? '还没有复盘' : inContest ? '本场还没有题目' : '还没有题目'}
            </Text>
            {!query && !isPm && !inContest && (
              <Button label="新建题目" size="sm" variant="secondary" icon={<Ico as={Plus} />} onClick={onNew} />
            )}
          </div>
        )}
      </ScrollableArea>

      <footer className="sidebar-foot">
        {isPm ? (
          <VStack gap={1}>
            <Button
              label="导入复盘"
              variant="ghost"
              size="sm"
              width="100%"
              icon={<Ico as={BookOpen} />}
              onClick={onImportPm}
            />
            <HStack gap={1} vAlign="center">
              <StackItem size="fill" />
              <IconButton
                label="心率设备"
                icon={<Ico as={HeartPulse} />}
                variant="ghost"
                size="sm"
                onClick={onHr}
              />
              <IconButton
                label="设置"
                icon={<Ico as={Settings2} />}
                variant="ghost"
                size="sm"
                onClick={onSettings}
              />
            </HStack>
          </VStack>
        ) : (
          <>
            <HStack gap={1} vAlign="center">
              {!inContest && (
                <IconButton
                  label="开启赛事模式"
                  icon={<Ico as={Trophy} />}
                  variant="ghost"
                  size="sm"
                  onClick={onStartContest}
                />
              )}
              <IconButton
                label="心率设备"
                icon={<Ico as={HeartPulse} />}
                variant={view === 'hr' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={onHr}
              />
              <IconButton
                label="设置"
                icon={<Ico as={Settings2} />}
                variant={view === 'settings' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={onSettings}
              />
              <StackItem size="fill" />
              <Badge label={String(filtered.length)} variant="neutral" />
            </HStack>
            <HStack gap={1} vAlign="center" className="sidebar-local">
              <span className="local-led" />
              <Text type="supporting" size="xsm" color="secondary">LOCAL</Text>
            </HStack>
          </>
        )}
      </footer>
    </aside>
  );
}
