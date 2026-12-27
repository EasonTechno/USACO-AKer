import React, { useEffect, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StackItem } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import ProviderManager from './ProviderManager.jsx';
import {
  BookOpen,
  BrainCircuit,
  Cpu,
  FolderOpen,
  Ico,
  ShieldCheck,
  Sparkles,
  X,
} from '../lib/ui-icons.jsx';

export default function SettingsPage({ onClose, api, compiler, onSettingsSaved }) {
  const [tab, setTab] = useState('providers');
  const [settings, setSettings] = useState(null);
  const [piInfo, setPiInfo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let dead = false;
    Promise.allSettled([api.getSettings(), api.aiDetect()]).then(([settingsResult, piResult]) => {
      if (dead) return;
      if (settingsResult.status === 'fulfilled') setSettings(settingsResult.value || {});
      else setError('设置读取失败');
      if (piResult.status === 'fulfilled') setPiInfo(piResult.value || null);
    });
    return () => { dead = true; };
  }, [api]);

  const activeModel = (() => {
    if (!settings) return '';
    try {
      const map = JSON.parse(settings.providerModels || '{}') || {};
      return map[settings.provider] !== undefined ? map[settings.provider] : (settings.model || '');
    } catch {
      return settings.model || '';
    }
  })();

  return (
    <section className="settings-page">
      <header className="workspace-head settings-head">
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <Badge label="CONTROL PLANE" variant="green" />
            <Text type="supporting" size="xsm" color="secondary">LOCAL CONFIG · NO TELEMETRY</Text>
          </HStack>
          <Heading level={2} type="display-3">设置</Heading>
        </VStack>
        <HStack gap={2} vAlign="center">
          <Badge label={settings?.provider || 'provider'} variant="cyan" />
          <Badge label={activeModel || 'model'} variant="neutral" />
          <IconButton label="返回工作区" icon={<Ico as={X} />} variant="ghost" onClick={onClose} />
        </HStack>
      </header>

      <div className="settings-tabs">
        <SegmentedControl label="设置页面" value={tab} onChange={setTab} size="sm">
          <SegmentedControlItem value="providers" label="供应商" icon={<Ico as={BrainCircuit} />} />
          <SegmentedControlItem value="runtime" label="运行时" icon={<Ico as={Cpu} />} />
          <SegmentedControlItem value="about" label="关于" icon={<Ico as={BookOpen} />} />
        </SegmentedControl>
      </div>

      <ScrollableArea label="设置内容" className="settings-scroll" paddingBlock={4}>
        {error && (
          <Card padding={3} variant="red">
            <Text type="supporting" size="sm">{error}</Text>
          </Card>
        )}

        {tab === 'providers' && settings && (
          <ProviderManager
            api={api}
            settings={settings}
            onSaved={(next) => {
              setSettings(next);
              onSettingsSaved?.(next);
            }}
          />
        )}

        {tab === 'providers' && !settings && !error && (
          <Card padding={4} variant="muted">
            <Text type="supporting" size="sm" color="secondary">正在读取本机配置…</Text>
          </Card>
        )}

        {tab === 'runtime' && (
          <VStack gap={3}>
            <div className="runtime-grid">
              <Card padding={4} className="runtime-card">
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <StatusDot
                      variant={compiler ? 'success' : 'error'}
                      label={compiler ? '编译器在线' : '编译器离线'}
                    />
                    <Text type="label" size="sm" weight="semibold">C++ 编译器</Text>
                    <StackItem size="fill" />
                    <Badge label={compiler ? 'READY' : 'MISSING'} variant={compiler ? 'success' : 'error'} />
                  </HStack>
                  <Text type="body" size="sm">{compiler?.name || '未检测到 clang++ / g++'}</Text>
                  <Text type="code" size="xsm" color="secondary" maxLines={2}>{compiler?.path || '安装 Xcode Command Line Tools 后重启应用'}</Text>
                  <Text type="supporting" size="xsm" color="secondary">{compiler?.version || ''}</Text>
                </VStack>
              </Card>

              <Card padding={4} className="runtime-card">
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <StatusDot
                      variant={piInfo ? 'success' : 'warning'}
                      label={piInfo ? 'Pi Agent 在线' : 'Pi Agent 未就绪'}
                    />
                    <Text type="label" size="sm" weight="semibold">Pi Coding Agent</Text>
                    <StackItem size="fill" />
                    <Badge label={piInfo ? 'READY' : 'CHECK'} variant={piInfo ? 'success' : 'warning'} />
                  </HStack>
                  <Text type="body" size="sm">
                    {piInfo ? `${piInfo.name || 'pi'} @ ${piInfo.version || 'unknown'}` : '未检测到内置 pi'}
                  </Text>
                  <Text type="supporting" size="xsm" color="secondary">
                    解题、问答、工具执行和复盘都通过现有 pi 会话运行。
                  </Text>
                  <Button
                    label="打开 Pi 工作目录"
                    size="sm"
                    variant="secondary"
                    icon={<Ico as={FolderOpen} />}
                    onClick={() => api.aiOpenWorkdir()}
                  />
                </VStack>
              </Card>
            </div>

            <Card padding={4}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center">
                  <Ico as={ShieldCheck} />
                  <Text type="label" size="sm" weight="semibold">本地运行边界</Text>
                </HStack>
                <Divider variant="subtle" />
                <HStack gap={4} wrap>
                  <VStack gap={0}>
                    <Text type="supporting" size="xsm" color="secondary">DATABASE</Text>
                    <Text type="body" size="sm">本机 SQLite</Text>
                  </VStack>
                  <VStack gap={0}>
                    <Text type="supporting" size="xsm" color="secondary">AGENT SESSION</Text>
                    <Text type="body" size="sm">本机 Pi session 目录</Text>
                  </VStack>
                  <VStack gap={0}>
                    <Text type="supporting" size="xsm" color="secondary">SECRETS</Text>
                    <Text type="body" size="sm">只存于 settings，不写日志</Text>
                  </VStack>
                  <VStack gap={0}>
                    <Text type="supporting" size="xsm" color="secondary">HEARTBEAT</Text>
                    <Text type="body" size="sm">Web Bluetooth · 本机记录</Text>
                  </VStack>
                </HStack>
              </VStack>
            </Card>
          </VStack>
        )}

        {tab === 'about' && (
          <VStack gap={3}>
            <Card padding={4} className="about-hero">
              <VStack gap={3}>
                <HStack gap={2} vAlign="center">
                  <span className="brand-mark large" aria-hidden="true"><span className="brand-mark-core">A</span></span>
                  <VStack gap={0}>
                    <HStack gap={2} vAlign="center">
                      <Text type="label" weight="bold">AKER</Text>
                      <Badge label="ARENA OS" variant="green" />
                    </HStack>
                    <Text type="supporting" size="xsm" color="secondary">NEURAL COMPETITION IDE</Text>
                  </VStack>
                </HStack>
                <Heading level={3}>为学习、拟人与痕迹校验而生的竞赛工作台</Heading>
                <Text type="body" color="secondary">
                  UI 使用 Astryx + React 全量重写。判题、Pi Agent、赛事、心率、SQLite 和 IPC 运行逻辑保持原样。
                </Text>
                <HStack gap={2} wrap>
                  <Badge label="React 19" variant="cyan" />
                  <Badge label="Astryx 0.7.16" variant="green" />
                  <Badge label="CodeMirror 6" variant="blue" />
                  <Badge label="Electron 43" variant="neutral" />
                </HStack>
              </VStack>
            </Card>

            <div className="about-grid">
              <Card padding={4}>
                <VStack gap={2}>
                  <Ico as={BookOpen} size="md" color="accent" />
                  <Text type="label" size="sm" weight="semibold">Learning loop</Text>
                  <Text type="supporting" size="sm" color="secondary">
                    流程、笔记、复盘库和每题上下文共享同一条学习轨迹。
                  </Text>
                </VStack>
              </Card>
              <Card padding={4}>
                <VStack gap={2}>
                  <Ico as={Sparkles} size="md" color="accent" />
                  <Text type="label" size="sm" weight="semibold">Persona engine</Text>
                  <Text type="supporting" size="sm" color="secondary">
                    KAI 以拟人陪伴形态呈现流程状态，并复用现有风格校验动作。
                  </Text>
                </VStack>
              </Card>
              <Card padding={4}>
                <VStack gap={2}>
                  <Ico as={ShieldCheck} size="md" color="accent" />
                  <Text type="label" size="sm" weight="semibold">Trace audit</Text>
                  <Text type="supporting" size="sm" color="secondary">
                    执行日志、工具调用和风格自检集中可见，便于检查自己的提交痕迹。
                  </Text>
                </VStack>
              </Card>
            </div>
          </VStack>
        )}
      </ScrollableArea>
    </section>
  );
}
