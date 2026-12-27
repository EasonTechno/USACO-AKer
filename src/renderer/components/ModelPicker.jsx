import React, { useCallback, useEffect, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { Ico, RefreshCw } from '../lib/ui-icons.jsx';

export function currentModelOf(settings) {
  let map = {};
  try { map = JSON.parse(settings.providerModels || '{}') || {}; } catch {}
  return settings.provider && Object.prototype.hasOwnProperty.call(map, settings.provider)
    ? (map[settings.provider] || '')
    : (settings.model || '');
}

export default function ModelPicker({
  api, settings, setSettings, problemId, disabled, onSettingsChanged, width = 160,
}) {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const provider = settings.provider || '';
  const current = currentModelOf(settings);

  const load = useCallback(async () => {
    if (!provider) return;
    setLoading(true);
    try { setModels((await api.aiModels(provider)) || []); } catch { setModels([]); }
    setLoading(false);
  }, [api, provider]);

  useEffect(() => { load(); }, [load]);

  const choose = async (model) => {
    if (!model || model === current) return;
    const result = api.aiSetModel
      ? await api.aiSetModel({ problemId, provider, model })
      : { ok: true };
    if (!result?.ok) return;
    if (result.settings) {
      setSettings(result.settings);
      onSettingsChanged?.(result.settings);
    }
  };

  const options = [];
  if (current) options.push({ value: current, label: current });
  for (const item of models) {
    if (item?.model && !options.some((option) => option.value === item.model)) {
      options.push({ value: item.model, label: item.model });
    }
  }

  return (
    <HStack gap={1} vAlign="center" className="model-picker-wrap">
      <Selector
        label="模型"
        isLabelHidden
        value={current}
        options={options}
        onChange={choose}
        placeholder="选择模型"
        size="sm"
        variant="ghost"
        width={width}
        isDisabled={disabled}
        isLoading={loading}
        emptyText="请先在设置中配置模型"
      />
      <IconButton
        label="刷新模型列表"
        icon={<Ico as={RefreshCw} />}
        variant="ghost"
        size="sm"
        isDisabled={disabled || loading || !provider}
        onClick={load}
      />
    </HStack>
  );
}
