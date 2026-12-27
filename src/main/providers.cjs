// ============================================================
// providers.cjs — Provider 预置 + 自定义 provider（models.json）
// 预置：pi 内置 provider 直接用；自定义（含基元律动等 OpenAI 兼容端点）
// 写入 <userData>/pi-agent/models.json，pi 通过 PI_CODING_AGENT_DIR 读取，
// 不污染用户全局 ~/.pi/agent 配置。
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const pi = require('./pi.cjs');

// 内置预置列表（pi 原生支持，仅需 apiKey）
const BUILTIN_PRESETS = [
  { id: 'opencode-go', label: 'opencode-go（默认）' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'nvidia', label: 'NVIDIA NIM' },
];

// 基元律动：非 pi 内置，走自定义 models.json（OpenAI 兼容）
const JIYUAN_PRESET = {
  name: 'jiyuan',
  label: '基元律动',
  baseUrl: 'https://tokenrhythm.studio/v1',
  api: 'openai-completions',
};

function parseCustomProviders(settings) {
  try { return JSON.parse(settings.customProviders || '[]'); } catch { return []; }
}
function isJiyuan(name) { return name === 'jiyuan'; }

// 预置列表（UI 用）：内置 + 基元律动 + 用户自定义
function providerPresets(settings) {
  const list = [...BUILTIN_PRESETS.map(p => ({ ...p, custom: false }))];
  list.push({ id: JIYUAN_PRESET.name, label: JIYUAN_PRESET.label, custom: true, baseUrl: JIYUAN_PRESET.baseUrl });
  for (const c of parseCustomProviders(settings)) {
    list.push({ id: c.name, label: c.name, custom: true, baseUrl: c.baseUrl });
  }
  return list;
}

function findCustom(settings, name) {
  if (isJiyuan(name)) return { ...JIYUAN_PRESET, apiKey: providerKey(settings, name) };
  return parseCustomProviders(settings).find(c => c.name === name) || null;
}

// ---------- 按 provider 独立凭证：providerKeys JSON {provider: key} ----------
// 解析顺序：providerKeys[provider] → 自定义 provider 数组里的 apiKey → 旧 apiKey 字段（迁移兼容）
function parseProviderKeys(settings) {
  try { return JSON.parse(settings.providerKeys || '{}') || {}; } catch { return {}; }
}
function providerKey(settings, provider) {
  if (!provider) return settings.apiKey || '';
  const pk = parseProviderKeys(settings);
  if (pk[provider]) return pk[provider];
  const c = parseCustomProviders(settings).find(x => x.name === provider);
  if (c && c.apiKey) return c.apiKey;
  return settings.apiKey || '';
}

// ---------- 按 provider 独立模型：providerModels JSON {provider: model} ----------
function parseProviderModels(settings) {
  try { return JSON.parse(settings.providerModels || '{}') || {}; } catch { return {}; }
}
// 该 provider 有配置（即使是空串）就用它的；否则回退旧 model 字段（迁移/测试兼容）
function providerModel(settings, provider) {
  if (!provider) return settings.model || '';
  const pm = parseProviderModels(settings);
  return provider in pm ? pm[provider] : (settings.model || '');
}

// ---------- models.json：把自定义 provider 写入 pi 配置目录 ----------
function writeModelsJson(settings, dir) {
  const base = dir || pi.agentConfigDir();
  fs.mkdirSync(base, { recursive: true });
  const providers = {};
  const add = (c) => {
    if (!c || !c.name || !c.baseUrl) return;
    const key = providerKey(settings, c.name);
    providers[c.name] = {
      baseUrl: c.baseUrl,
      api: c.api || 'openai-completions',
      ...(key ? { apiKey: key } : {}),
      models: (c.models || []).map(id => ({ id })),
    };
  };
  add(JIYUAN_PRESET); // 基元律动始终预置（无模型则空列表，设置里可加）
  for (const c of parseCustomProviders(settings)) add(c);
  const file = path.join(base, 'models.json');
  fs.writeFileSync(file, JSON.stringify({ providers }, null, 2));
  return file;
}

// ---------- 查询模型：自定义 provider 走 OpenAI 兼容 GET /models ----------
async function listModelsRemote(c, apiKey) {
  const base = (c.baseUrl || '').replace(/\/+$/, '');
  if (!base) return [];
  const url = base + '/models';
  try {
    const r = await fetch(url, {
      headers: { Authorization: 'Bearer ' + (apiKey || '') },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const j = await r.json();
    const arr = Array.isArray(j.data) ? j.data : [];
    return arr.map(m => ({ provider: c.name, model: m.id || m.name || '' })).filter(m => m.model);
  } catch {
    return [];
  }
}

async function listModels(provider, settings) {
  const c = findCustom(settings, provider);
  if (c) {
    const remote = await listModelsRemote(c, c.apiKey);
    if (remote.length) return remote;
    return (c.models || []).map(id => ({ provider: c.name, model: id }));
  }
  return pi.listModels(provider); // pi 内置 provider
}

// ---------- 连通性测试 ----------
// OpenAI 兼容：优先 POST /chat/completions（很多网关没实现 GET /models，会 404）；
// 404 时退回 /models 再探一次。anthropic 用 GET /v1/models。
const BUILTIN_BASE = {
  'opencode-go': 'https://opencode.ai/zen/go/v1', // 实测：/api 下没有 models 端点，zen/go/v1 才是
  'deepseek': 'https://api.deepseek.com/v1',
  'anthropic': 'https://api.anthropic.com/v1',
  'openai': 'https://api.openai.com/v1',
  'nvidia': 'https://integrate.api.nvidia.com/v1',
};

async function testProvider(provider, settings) {
  const key = providerKey(settings, provider);
  if (!key) return { ok: false, msg: '未填写 API Key' };
  const c = findCustom(settings, provider); // 自定义/基元律动用配置的 baseUrl
  const base = (c ? c.baseUrl : (BUILTIN_BASE[provider] || '')).replace(/\/+$/, '');
  if (!base) return { ok: false, msg: '未知 provider，无法测试' };
  const t0 = Date.now();
  const ms = () => `${Date.now() - t0}ms`;
  const headers = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  const timeout = AbortSignal.timeout(20000);
  const body = async (r) => { try { return ((await r.text()).slice(0, 200)) || r.statusText || ''; } catch { return r.statusText || ''; } };
  try {
    if (provider === 'anthropic') {
      headers['anthropic-version'] = '2023-06-01';
      const r = await fetch(base + '/models', { headers, signal: timeout });
      if (r.ok) return { ok: true, status: r.status, msg: `连接成功（${ms()}）` };
      return { ok: false, status: r.status, msg: `HTTP ${r.status}：${await body(r)}` };
    }
    const model = (settings.model || '').trim() || 'gpt-4o-mini';
    const r = await fetch(base + '/chat/completions', {
      method: 'POST', headers, signal: timeout,
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
    });
    if (r.ok) return { ok: true, status: r.status, msg: `连接成功（${ms()}）` };
    if (r.status === 401 || r.status === 403) return { ok: false, status: r.status, msg: `API Key 无效（HTTP ${r.status}）` };
    if (r.status === 404) {
      // 该网关可能没实现 chat/completions，退回 /models
      try {
        const r2 = await fetch(base + '/models', { headers, signal: timeout });
        if (r2.ok) return { ok: true, status: r2.status, msg: `连接成功（${ms()}，/models 可用）` };
      } catch {}
      return { ok: false, status: 404, msg: `端点 404：${base} 路径不存在，请确认 baseURL（一般以 /v1 结尾）` };
    }
    if (r.status === 400 || r.status === 422) {
      // 能到 400 说明地址和 Key 都对，多半是模型名不对
      return { ok: true, status: r.status, msg: `连接正常，但模型名可能不对（HTTP ${r.status}）：${await body(r)}` };
    }
    return { ok: false, status: r.status, msg: `HTTP ${r.status}：${await body(r)}` };
  } catch (e) {
    return { ok: false, msg: '连接失败：' + (e && e.message || String(e)) };
  }
}

module.exports = {
  providerPresets, parseCustomProviders, findCustom, writeModelsJson,
  listModels, testProvider, providerKey, parseProviderKeys,
  providerModel, parseProviderModels,
  JIYUAN_PRESET, BUILTIN_PRESETS, BUILTIN_BASE,
};
