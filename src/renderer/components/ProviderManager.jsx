import React, { useMemo, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Ico,
  KeyRound,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  X,
} from '../lib/ui-icons.jsx';

const BUILTINS = [
  {
    id: 'opencode-go',
    label: 'OpenCode Go',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    api: 'openai-completions',
    kind: 'builtin',
    description: 'Pi 预置 · 默认入口',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    api: 'openai-completions',
    kind: 'builtin',
    description: 'Pi 预置 · OpenAI 兼容',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    api: 'anthropic',
    kind: 'builtin',
    description: 'Pi 预置 · 原生 Anthropic',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    api: 'openai-completions',
    kind: 'builtin',
    description: 'Pi 预置 · OpenAI',
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    api: 'openai-completions',
    kind: 'builtin',
    description: 'Pi 预置 · NIM',
  },
  {
    id: 'jiyuan',
    label: '基元律动',
    baseUrl: 'https://tokenrhythm.studio/v1',
    api: 'openai-completions',
    kind: 'special',
    description: '内置自定义端点 · OpenAI 兼容',
  },
];

function parseObject(raw) {
  try {
    const value = JSON.parse(raw || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function parseArray(raw) {
  try {
    const value = JSON.parse(raw || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function initialProviderState(settings) {
  const active = settings.provider || 'opencode-go';
  const keys = parseObject(settings.providerKeys);
  const models = parseObject(settings.providerModels);
  const customProviders = parseArray(settings.customProviders);

  if (!Object.keys(keys).length && settings.apiKey) keys[active] = settings.apiKey;
  if (!Object.keys(models).length && settings.model) models[active] = settings.model;

  for (const provider of customProviders) {
    if (!keys[provider.name] && provider.apiKey) keys[provider.name] = provider.apiKey;
  }

  return { active, keys, models, customProviders };
}

function keyOf(keys, customProviders, id) {
  if (Object.prototype.hasOwnProperty.call(keys, id) && keys[id]) return keys[id];
  return customProviders.find((provider) => provider.name === id)?.apiKey || '';
}

function modelOf(models, settings, id, active) {
  if (Object.prototype.hasOwnProperty.call(models, id)) return models[id] || '';
  return id === active ? (settings.model || '') : '';
}

function ProviderTile({ provider, onEdit, onActivate, onTest, onCopy, onDelete, testing }) {
  const active = provider.isActive;
  const keyReady = !!provider.apiKey;
  const modelReady = !!provider.model;

  return (
    <Card padding={3} className={`provider-card${active ? ' is-active' : ''}`} variant={active ? 'green' : 'default'}>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center">
          <span className={`provider-glyph tone-${provider.tone}`}>
            <Ico as={provider.kind === 'custom' ? PlugZap : Server} size="sm" />
          </span>
          <VStack gap={0}>
            <HStack gap={1} vAlign="center">
              <Text type="label" size="sm" weight="semibold" maxLines={1}>{provider.label}</Text>
              {active && <Badge label="ACTIVE" variant="success" />}
            </HStack>
            <Text type="supporting" size="xsm" color="secondary" maxLines={1}>
              {provider.description || provider.baseUrl}
            </Text>
          </VStack>
          <StackItem size="fill" />
          {provider.kind !== 'custom' && (
            <Badge label={provider.kind === 'special' ? 'ENDPOINT' : 'BUILT-IN'} variant="neutral" />
          )}
        </HStack>

        <div className="provider-endpoint">
          <Text type="code" size="xsm" color="secondary" maxLines={1}>{provider.baseUrl || '未设置 baseURL'}</Text>
        </div>

        <HStack gap={1} wrap>
          <Badge label={provider.model || '未选择模型'} variant={modelReady ? 'blue' : 'warning'} />
          <Badge label={keyReady ? 'KEY SET' : 'NO KEY'} variant={keyReady ? 'success' : 'error'} />
          {provider.tested?.ok === true && <Badge label="CONNECTED" variant="success" />}
          {provider.tested?.ok === false && <Badge label="CHECK FAILED" variant="error" />}
        </HStack>

        <Divider variant="subtle" />

        <HStack gap={1} vAlign="center">
          <Button
            label={active ? '已激活' : '激活'}
            size="sm"
            variant={active ? 'secondary' : 'primary'}
            isDisabled={active}
            onClick={() => onActivate(provider)}
          />
          <IconButton
            label={`编辑 ${provider.label}`}
            icon={<Ico as={Pencil} />}
            variant="ghost"
            size="sm"
            onClick={() => onEdit(provider)}
          />
          <StackItem size="fill" />
          <IconButton
            label={`测试 ${provider.label}`}
            icon={<Ico as={testing ? RefreshCw : PlugZap} />}
            variant="ghost"
            size="sm"
            isDisabled={testing || !keyReady || !modelReady}
            isLoading={testing}
            onClick={() => onTest(provider)}
            tooltip="临时切换到该供应商并测试连接"
          />
          {provider.kind === 'custom' && (
            <>
              <IconButton
                label={`复制 ${provider.label}`}
                icon={<Ico as={Copy} />}
                variant="ghost"
                size="sm"
                onClick={() => onCopy(provider)}
              />
              <IconButton
                label={`删除 ${provider.label}`}
                icon={<Ico as={Trash2} />}
                variant="ghost"
                size="sm"
                onClick={() => onDelete(provider)}
              />
            </>
          )}
        </HStack>
      </VStack>
    </Card>
  );
}

export default function ProviderManager({ api, settings, onSaved }) {
  const initial = useMemo(() => initialProviderState(settings), [settings]);
  const [keys, setKeys] = useState(initial.keys);
  const [models, setModels] = useState(initial.models);
  const [customProviders, setCustomProviders] = useState(initial.customProviders);
  const [active, setActive] = useState(initial.active);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [testResults, setTestResults] = useState({});
  const [testing, setTesting] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [error, setError] = useState(null);

  const customMap = useMemo(() => {
    const map = new Map();
    for (const provider of customProviders) map.set(provider.name, provider);
    return map;
  }, [customProviders]);

  const records = useMemo(() => {
    const builtinRecords = BUILTINS.map((provider, index) => {
      const custom = provider.id === 'jiyuan' ? customMap.get('jiyuan') : null;
      const key = keyOf(keys, customProviders, provider.id);
      const model = modelOf(models, settings, provider.id, active);
      const configured = provider.id === active
        || !!key
        || Object.prototype.hasOwnProperty.call(models, provider.id)
        || !!custom;
      return {
        ...provider,
        tone: ['green', 'blue', 'purple', 'cyan', 'orange', 'teal'][index % 6],
        apiKey: key,
        model,
        configured,
        models: custom?.models || [],
        isActive: active === provider.id,
        tested: testResults[provider.id],
        editableModels: provider.kind === 'special',
      };
    }).filter((provider) => provider.configured);

    const customRecords = customProviders.map((provider, index) => ({
      ...provider,
      id: provider.name,
      label: provider.name,
      kind: 'custom',
      tone: ['pink', 'yellow', 'purple', 'blue'][index % 4],
      description: '自定义 OpenAI-compatible 端点',
      apiKey: keyOf(keys, customProviders, provider.name),
      model: modelOf(models, settings, provider.name, active),
      models: provider.models || [],
      configured: true,
      isActive: active === provider.name,
      tested: testResults[provider.name],
      editableModels: true,
    }));

    const fallback = !BUILTINS.some((provider) => provider.id === active) && !customMap.has(active)
      ? [{
        id: active,
        label: active || '未命名供应商',
        baseUrl: '',
        api: 'pi-builtin',
        kind: 'other-pi',
        tone: 'blue',
        description: 'Pi 内置供应商 · 未在本地预设目录中',
        apiKey: keyOf(keys, customProviders, active),
        model: modelOf(models, settings, active, active),
        models: [],
        configured: true,
        isActive: true,
        tested: testResults[active],
      }]
      : [];

    return [...builtinRecords, ...customRecords, ...fallback];
  }, [active, customMap, customProviders, keys, models, settings, testResults]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return records;
    return records.filter((provider) =>
      `${provider.label} ${provider.id} ${provider.baseUrl} ${provider.model}`.toLowerCase().includes(needle));
  }, [query, records]);

  const activeRecord = records.find((provider) => provider.isActive) || records[0];

  function buildSettings(overrides = {}) {
    const nextActive = overrides.active ?? active;
    const nextKeys = { ...keys };
    const nextModels = { ...models };
    const nextCustom = customProviders.map((provider) => ({
      ...provider,
      apiKey: nextKeys[provider.name] || '',
    }));
    const activeKey = nextKeys[nextActive] || '';
    const activeModel = Object.prototype.hasOwnProperty.call(nextModels, nextActive)
      ? nextModels[nextActive]
      : (settings.model || '');

    return {
      provider: nextActive,
      apiKey: activeKey,
      providerKeys: JSON.stringify(nextKeys),
      model: activeModel,
      providerModels: JSON.stringify(nextModels),
      customProviders: JSON.stringify(nextCustom),
    };
  }

  async function persist(overrides = {}) {
    const patch = buildSettings(overrides);
    await api.setSettings(patch);
    onSaved?.({ ...settings, ...patch });
    return patch;
  }

  async function activate(provider) {
    setError(null);
    const previous = active;
    setActive(provider.id);
    if (!models[provider.id] && provider.model) {
      setModels((previous) => ({ ...previous, [provider.id]: provider.model }));
    }
    try {
      await persist({ active: provider.id });
    } catch (cause) {
      setActive(previous);
      setError(cause?.message || '切换供应商失败');
    }
  }

  async function testProvider(provider) {
    setTesting(provider.id);
    setError(null);
    const previous = active;
    try {
      await persist({ active: provider.id });
      const result = await api.aiTestProvider(provider.id);
      setTestResults((previousResults) => ({ ...previousResults, [provider.id]: result }));
      if (previous !== provider.id) await persist({ active: previous });
    } catch (cause) {
      setError(cause?.message || '连接测试失败');
      if (previous !== provider.id) {
        try { await persist({ active: previous }); } catch {}
      }
    } finally {
      setTesting(null);
    }
  }

  function openCreate() {
    setAdding(true);
  }

  function choosePreset(provider) {
    const key = provider ? keyOf(keys, customProviders, provider.id) : '';
    const model = provider ? modelOf(models, settings, provider.id, active) : '';
    setAdding(false);
    setEditing({
      mode: provider ? 'configure' : 'create',
      provider: provider ? { ...provider, kind: provider.kind, id: provider.id, label: provider.label } : undefined,
      draft: {
        name: provider?.id || '',
        baseUrl: provider?.baseUrl || '',
        api: provider?.api || 'openai-completions',
        modelsText: '',
        apiKey: key,
        model,
      },
      secretVisible: false,
      discovered: [],
    });
  }

  function openEdit(provider) {
    setEditing({
      mode: 'edit',
      provider,
      draft: {
        name: provider.id,
        baseUrl: provider.baseUrl || '',
        api: provider.api || 'openai-completions',
        modelsText: (provider.models || []).join('\n'),
        apiKey: provider.apiKey || '',
        model: provider.model || '',
      },
      secretVisible: false,
      discovered: [],
    });
  }

  function parseDraftModels(draft) {
    return String(draft.modelsText || '')
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item, index, list) => list.indexOf(item) === index);
  }

  async function saveDraft(draft, mode, provider, options = {}) {
    const id = String(draft.name || '').trim();
    const baseUrl = String(draft.baseUrl || '').trim();
    let providerModels = parseDraftModels(draft);
    const model = String(draft.model || providerModels[0] || '').trim();
    const apiKey = String(draft.apiKey || '');
    if (model && !providerModels.includes(model)) providerModels = [...providerModels, model];
    const providerKind = mode === 'create' ? 'custom' : (provider?.kind || 'custom');

    if (!id || !/^[a-z0-9][a-z0-9._-]*$/i.test(id)) {
      throw new Error('供应商标识只能包含字母、数字、点、下划线和短横线');
    }
    if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
      throw new Error('baseURL 必须以 http:// 或 https:// 开头');
    }
    if (mode === 'create' && (BUILTINS.some((item) => item.id === id) || customMap.has(id))) {
      throw new Error('该供应商标识已存在');
    }
    if (!options.allowEmptyModels && providerKind === 'custom' && !providerModels.length) {
      throw new Error('自定义供应商至少需要一个模型');
    }
    if (!options.allowEmptyModels && providerKind === 'special' && !providerModels.length) {
      throw new Error('基元律动至少需要一个模型才能写入 models.json');
    }

    const nextKeys = { ...keys, [id]: apiKey };
    const nextModels = { ...models };
    if (model) nextModels[id] = model;

    let nextCustom = customProviders.filter((item) => item.name !== id);
    if (providerKind === 'custom' || providerKind === 'special') {
      nextCustom = [
        ...nextCustom,
        {
          name: id,
          baseUrl,
          api: draft.api || 'openai-completions',
          models: providerModels,
          apiKey,
        },
      ];
    }

    setKeys(nextKeys);
    setModels(nextModels);
    setCustomProviders(nextCustom);

    const patch = {
      provider: active,
      apiKey: nextKeys[active] || '',
      providerKeys: JSON.stringify(nextKeys),
      model: Object.prototype.hasOwnProperty.call(nextModels, active) ? nextModels[active] : (settings.model || ''),
      providerModels: JSON.stringify(nextModels),
      customProviders: JSON.stringify(nextCustom.map((item) => ({
        ...item,
        apiKey: nextKeys[item.name] || '',
      }))),
    };
    await api.setSettings(patch);
    onSaved?.({ ...settings, ...patch });
    return { id, nextKeys, nextModels, nextCustom };
  }

  async function discoverModels(draft, mode, provider) {
    setError(null);
    try {
      const saved = await saveDraft(draft, mode, provider, { allowEmptyModels: true });
      const list = await api.aiModels(saved.id);
      const discovered = (list || []).map((item) => item.model).filter(Boolean);
      if (!discovered.length) {
        setError('没有查到模型。该端点可能未实现 GET /models，可手动填写模型池。');
        return;
      }
      const merged = Array.from(new Set([...parseDraftModels(draft), ...discovered]));
      setEditing((current) => current ? {
        ...current,
        mode: 'edit',
        provider: {
          ...(current.provider || {}),
          kind: current.provider?.kind === 'builtin' ? 'builtin' : 'custom',
          id: saved.id,
          label: saved.id,
        },
        draft: {
          ...current.draft,
          modelsText: merged.join('\n'),
          model: current.draft.model || merged[0] || '',
        },
        discovered,
      } : current);
      setTestResults((previous) => ({
        ...previous,
        [saved.id]: { ok: true, msg: `已发现 ${discovered.length} 个模型` },
      }));
    } catch (cause) {
      setError(cause?.message || '模型发现失败');
    }
  }

  function copyProvider(provider) {
    const base = `${provider.id}-copy`;
    let name = base;
    let index = 2;
    while (BUILTINS.some((item) => item.id === name) || customMap.has(name)) {
      name = `${base}-${index++}`;
    }
    const nextCustom = [
      ...customProviders,
      {
        name,
        baseUrl: provider.baseUrl,
        api: provider.api || 'openai-completions',
        models: provider.models || [],
        apiKey: provider.apiKey || '',
      },
    ];
    const nextKeys = { ...keys, [name]: provider.apiKey || '' };
    const nextModels = { ...models, [name]: provider.model || '' };
    setKeys(nextKeys);
    setCustomProviders(nextCustom);
    setModels(nextModels);
    const patch = {
      provider: active,
      apiKey: nextKeys[active] || '',
      providerKeys: JSON.stringify(nextKeys),
      model: nextModels[active] || '',
      providerModels: JSON.stringify(nextModels),
      customProviders: JSON.stringify(nextCustom),
    };
    api.setSettings(patch).then(() => {
      onSaved?.({ ...settings, ...patch });
      openEdit({
        ...provider,
        id: name,
        label: name,
        kind: 'custom',
        apiKey: provider.apiKey || '',
        isActive: false,
      });
    }).catch((cause) => setError(cause?.message || '复制失败'));
  }

  async function removeProvider() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    const nextCustom = customProviders.filter((provider) => provider.name !== id);
    const nextKeys = { ...keys };
    const nextModels = { ...models };
    delete nextKeys[id];
    delete nextModels[id];
    const nextActive = active === id ? 'opencode-go' : active;

    setCustomProviders(nextCustom);
    setKeys(nextKeys);
    setModels(nextModels);
    setActive(nextActive);
    setDeleteTarget(null);

    const patch = {
      provider: nextActive,
      apiKey: nextKeys[nextActive] || '',
      providerKeys: JSON.stringify(nextKeys),
      model: nextModels[nextActive] || '',
      providerModels: JSON.stringify(nextModels),
      customProviders: JSON.stringify(nextCustom.map((item) => ({
        ...item,
        apiKey: nextKeys[item.name] || '',
      }))),
    };
    try {
      await api.setSettings(patch);
      onSaved?.({ ...settings, ...patch });
    } catch (cause) {
      setError(cause?.message || '删除失败');
    }
  }

  return (
    <VStack gap={4}>
      <HStack gap={3} vAlign="center">
        <VStack gap={1}>
          <Text type="label" weight="semibold">供应商管理</Text>
          <Text type="supporting" size="sm" color="secondary">
            统一管理内置端点、自定义网关、密钥与每个供应商自己的模型池。
          </Text>
        </VStack>
        <StackItem size="fill" />
        <TextInput
          label="搜索供应商"
          isLabelHidden
          value={query}
          onChange={setQuery}
          placeholder="搜索供应商或模型…"
          startIcon={<Ico as={Search} />}
          size="sm"
          hasClear
        />
        <Button label="添加供应商" variant="primary" size="sm" icon={<Ico as={Plus} />} onClick={openCreate} />
      </HStack>

      {activeRecord && (
        <Card padding={3} className="provider-active-card">
          <HStack gap={3} vAlign="center">
            <span className="provider-live-mark"><Ico as={ShieldCheck} size="sm" /></span>
            <VStack gap={0}>
              <Text type="supporting" size="xsm" color="secondary">CURRENT PROVIDER</Text>
              <Text type="label" size="sm" weight="semibold">{activeRecord.label}</Text>
            </VStack>
            <Badge label={activeRecord.model || '未设置模型'} variant={activeRecord.model ? 'blue' : 'warning'} />
            <StackItem size="fill" />
            <Text type="code" size="xsm" color="secondary" maxLines={1}>{activeRecord.baseUrl}</Text>
            <Button label="编辑当前供应商" size="sm" variant="secondary" onClick={() => openEdit(activeRecord)} />
          </HStack>
        </Card>
      )}

      {error && (
        <Card padding={3} variant="red">
          <HStack gap={2} vAlign="center">
            <Text type="supporting" size="sm">{error}</Text>
            <StackItem size="fill" />
            <IconButton label="关闭提示" icon={<Ico as={X} />} size="sm" variant="ghost" onClick={() => setError(null)} />
          </HStack>
        </Card>
      )}

      <ScrollableArea label="供应商列表" className="provider-list">
        {filtered.length ? (
          <div className="provider-grid">
            {filtered.map((provider) => (
              <ProviderTile
                key={provider.id}
                provider={provider}
                testing={testing === provider.id}
                onActivate={activate}
                onEdit={openEdit}
                onTest={testProvider}
                onCopy={copyProvider}
                onDelete={setDeleteTarget}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="没有匹配的供应商"
            description="换一个关键词，或添加一个新的 OpenAI-compatible 端点。"
            icon={<Ico as={Server} size="lg" />}
            actions={<Button label="清除搜索" size="sm" variant="secondary" onClick={() => setQuery('')} />}
          />
        )}
      </ScrollableArea>

      <Dialog
        isOpen={adding}
        onOpenChange={(open) => { if (!open) setAdding(false); }}
        width={680}
        maxHeight="82dvh"
        purpose="form"
      >
        <Layout
          header={(
            <DialogHeader
              title="添加供应商"
              subtitle="选择 Pi 内置预设，或新增一个 OpenAI-compatible 自定义端点"
              onOpenChange={(open) => { if (!open) setAdding(false); }}
              hasDivider
            />
          )}
          content={(
            <LayoutContent padding={4}>
              <VStack gap={3}>
                <div className="provider-preset-grid">
                  {BUILTINS.map((provider) => {
                    const configured = records.some((item) => item.id === provider.id);
                    return (
                      <Card key={provider.id} padding={3} className="provider-preset-card">
                        <VStack gap={2}>
                          <HStack gap={2} vAlign="center">
                            <span className={`provider-glyph tone-${provider.kind === 'special' ? 'teal' : 'blue'}`}>
                              <Ico as={Server} size="sm" />
                            </span>
                            <VStack gap={0}>
                              <Text type="label" size="sm" weight="semibold">{provider.label}</Text>
                              <Text type="supporting" size="xsm" color="secondary">{provider.description}</Text>
                            </VStack>
                            <StackItem size="fill" />
                            <Badge label={configured ? '已配置' : '可用'} variant={configured ? 'success' : 'neutral'} />
                          </HStack>
                          <Text type="code" size="xsm" color="secondary" maxLines={1}>{provider.baseUrl}</Text>
                          <Button
                            label={configured ? '已配置' : '添加预设'}
                            size="sm"
                            variant={configured ? 'secondary' : 'primary'}
                            isDisabled={configured}
                            onClick={() => choosePreset(provider)}
                          />
                        </VStack>
                      </Card>
                    );
                  })}
                  <Card padding={3} className="provider-preset-card provider-preset-custom">
                    <VStack gap={2}>
                      <HStack gap={2} vAlign="center">
                        <span className="provider-glyph tone-pink"><Ico as={PlugZap} size="sm" /></span>
                        <VStack gap={0}>
                          <Text type="label" size="sm" weight="semibold">自定义网关</Text>
                          <Text type="supporting" size="xsm" color="secondary">OpenAI-compatible · baseURL + model pool</Text>
                        </VStack>
                        <StackItem size="fill" />
                        <Badge label="OPENAI" variant="cyan" />
                      </HStack>
                      <Text type="supporting" size="xsm" color="secondary">
                        适合 OpenRouter、团队网关和自托管推理服务。
                      </Text>
                      <Button label="新建自定义供应商" size="sm" variant="primary" icon={<Ico as={Plus} />} onClick={() => choosePreset(null)} />
                    </VStack>
                  </Card>
                </div>
                <Card padding={3} variant="muted">
                  <Text type="supporting" size="sm" color="secondary">
                    当前后端一个 Provider 只支持一组 baseURL / API Key / 模型映射。多 Key、自动 failover 和模型路由尚未在 Pi 兼容层实现。
                  </Text>
                </Card>
              </VStack>
            </LayoutContent>
          )}
          footer={(
            <LayoutFooter hasDivider>
              <HStack gap={2} hAlign="end">
                <Text type="supporting" size="xsm" color="secondary">
                  已配置的内置供应商会直接从卡片列表进入编辑。
                </Text>
                <StackItem size="fill" />
                <Button label="关闭" variant="secondary" onClick={() => setAdding(false)} />
              </HStack>
            </LayoutFooter>
          )}
        />
      </Dialog>

      {editing && (
        <Dialog
          isOpen
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          width={640}
          maxHeight="82dvh"
          purpose="form"
        >
          <Layout
            header={
              <DialogHeader
                title={editing.mode === 'create' ? '添加供应商' : `编辑 ${editing.provider?.label || editing.draft.name}`}
                subtitle="配置会写回现有 settings，并同步给 Pi 的 models.json"
                onOpenChange={(open) => { if (!open) setEditing(null); }}
                hasDivider
              />
            }
            content={
              <LayoutContent padding={4}>
                <VStack gap={3}>
                  <HStack gap={2}>
                    <StackItem size="fill">
                      <TextInput
                        label="供应商标识"
                        value={editing.draft.name}
                        onChange={(value) => setEditing((current) => current ? { ...current, draft: { ...current.draft, name: value } } : current)}
                        placeholder="例如 my-gateway"
                        description="用于 provider / API Key / 模型映射；建议使用小写字母和短横线"
                        isReadOnly={editing.mode !== 'create'}
                      />
                    </StackItem>
                    <Badge
                      label={editing.mode === 'create' ? 'CUSTOM' : editing.provider?.kind === 'builtin' ? 'BUILT-IN' : 'CUSTOM'}
                      variant={editing.mode === 'create' ? 'cyan' : 'neutral'}
                    />
                  </HStack>

                  <TextInput
                    label="baseURL"
                    value={editing.draft.baseUrl}
                    onChange={(value) => setEditing((current) => current ? { ...current, draft: { ...current.draft, baseUrl: value } } : current)}
                    placeholder="https://api.example.com/v1"
                    description="OpenAI-compatible 端点通常以 /v1 结尾"
                    isReadOnly={editing.provider?.kind === 'builtin'}
                  />

                  <HStack gap={2} vAlign="end">
                    <StackItem size="fill">
                      <TextInput
                        label="API Key"
                        type={editing.secretVisible ? 'text' : 'password'}
                        value={editing.draft.apiKey}
                        onChange={(value) => setEditing((current) => current ? { ...current, draft: { ...current.draft, apiKey: value } } : current)}
                        placeholder="sk-…"
                        startIcon={<Ico as={KeyRound} />}
                        description="密钥只保存在本机 settings，不会写入日志"
                      />
                    </StackItem>
                    <IconButton
                      label={editing.secretVisible ? '隐藏 API Key' : '显示 API Key'}
                      icon={<Ico as={editing.secretVisible ? EyeOff : Eye} />}
                      variant="ghost"
                      onClick={() => setEditing((current) => current ? { ...current, secretVisible: !current.secretVisible } : current)}
                    />
                  </HStack>

                  <HStack gap={2}>
                    <StackItem size="fill">
                      <TextInput
                        label="协议"
                        value="OpenAI-compatible"
                        onChange={() => {}}
                        isReadOnly
                        description="当前后端仅支持 pi 的 openai-completions 自定义端点"
                      />
                    </StackItem>
                    <Badge label="FIXED" variant="neutral" />
                  </HStack>

                  {(editing.mode === 'create' || editing.provider?.kind !== 'builtin') && (
                    <TextArea
                      label="模型池"
                      value={editing.draft.modelsText}
                      onChange={(value) => setEditing((current) => current ? { ...current, draft: { ...current.draft, modelsText: value } } : current)}
                      rows={4}
                      placeholder={'model-a\nmodel-b'}
                      description="每行一个模型；拉取失败时这里作为本地回退列表"
                    />
                  )}

                  <HStack gap={2} vAlign="end">
                    <StackItem size="fill">
                      <TextInput
                        label="默认模型"
                        value={editing.draft.model}
                        onChange={(value) => setEditing((current) => current ? { ...current, draft: { ...current.draft, model: value } } : current)}
                        placeholder="例如 deepseek-chat"
                        description="Pi 启动时使用的 model ID；可从拉取结果中选择或手动填写"
                      />
                    </StackItem>
                    <Button
                      label={editing.provider?.kind === 'builtin' ? '读取 Pi 模型清单' : '保存并拉取模型'}
                      size="sm"
                      variant="secondary"
                      icon={<Ico as={RefreshCw} />}
                      onClick={() => discoverModels(editing.draft, editing.mode, editing.provider)}
                    />
                  </HStack>
                  {editing.discovered?.length > 0 && (
                    <HStack gap={1} wrap>
                      {editing.discovered.map((model) => (
                        <Button
                          key={model}
                          label={model}
                          size="sm"
                          variant={editing.draft.model === model ? 'primary' : 'secondary'}
                          onClick={() => setEditing((current) => current ? { ...current, draft: { ...current.draft, model } } : current)}
                        />
                      ))}
                    </HStack>
                  )}
                </VStack>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <HStack gap={2} hAlign="end">
                  <Text type="supporting" size="xsm" color="secondary">
                    测试连接会临时切换到该供应商，完成后自动恢复当前供应商。
                  </Text>
                  <StackItem size="fill" />
                  <Button label="取消" variant="secondary" onClick={() => setEditing(null)} />
                  <Button
                    label="保存供应商"
                    variant="primary"
                    icon={<Ico as={Check} />}
                    onClick={async () => {
                      try {
                        await saveDraft(editing.draft, editing.mode, editing.provider);
                        setEditing(null);
                        setError(null);
                      } catch (cause) {
                        setError(cause?.message || '保存失败');
                      }
                    }}
                  />
                </HStack>
              </LayoutFooter>
            }
          />
        </Dialog>
      )}

      <Dialog
        isOpen={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        width={420}
        purpose="required"
      >
        <Layout
          header={(
            <DialogHeader
              title="删除供应商"
              subtitle="只删除本机配置，不会影响远端服务。"
              onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
              hasDivider
            />
          )}
          content={(
            <LayoutContent padding={4}>
              <Text type="body">
                确定删除「{deleteTarget?.label}」及其本地密钥、模型映射吗？
              </Text>
              {active === deleteTarget?.id && (
                <Text type="supporting" size="sm" color="secondary">
                  当前供应商会被切回 OpenCode Go。
                </Text>
              )}
            </LayoutContent>
          )}
          footer={(
            <LayoutFooter hasDivider>
              <HStack gap={2} hAlign="end">
                <Button label="取消" variant="secondary" onClick={() => setDeleteTarget(null)} />
                <Button label="删除供应商" variant="destructive" onClick={removeProvider} />
              </HStack>
            </LayoutFooter>
          )}
        />
      </Dialog>
    </VStack>
  );
}
