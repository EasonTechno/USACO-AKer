import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { StackItem } from '@astryxdesign/core/Stack';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import ModelPicker from './ModelPicker.jsx';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Ico,
  RefreshCw,
  Safari,
  ShieldCheck,
  WandSparkles,
} from '../lib/ui-icons.jsx';

const HOME_URL = 'https://usaco.org/';
// Cloudflare-backed contest sites reject the Electron marker in the default UA.
const BROWSER_UA = navigator.userAgent
  .replace(/\sElectron\/[^\s]+/g, '')
  .replace(/\sUSACO AKer\/[^\s]+/g, '')
  .trim();

function normalizeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('请输入网址');
  const withScheme = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(withScheme);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('只允许访问 http/https 页面');
  return parsed.toString();
}

export default function BrowserPane({ api, problem, settings, setSettings, onProblemUpdated }) {
  const webviewRef = useRef(null);
  const [urlInput, setUrlInput] = useState(HOME_URL);
  const [loading, setLoading] = useState(true);
  const [nav, setNav] = useState({ back: false, forward: false });
  const [guestId, setGuestId] = useState(null);
  const [pageEpoch, setPageEpoch] = useState(0);
  const [armState, setArmState] = useState(null);
  const [error, setError] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [draft, setDraft] = useState(null);
  const [overwrite, setOverwrite] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const syncNav = useCallback(() => {
    const view = webviewRef.current;
    if (!view) return;
    try {
      setNav({ back: view.canGoBack(), forward: view.canGoForward() });
    } catch {
      setNav({ back: false, forward: false });
    }
  }, []);

  useEffect(() => {
    const view = webviewRef.current;
    if (!view) return undefined;
    const onStart = () => setLoading(true);
    const onStop = () => { setLoading(false); syncNav(); };
    const onReady = () => {
      try {
        setGuestId(view.getWebContentsId());
        setPageEpoch((value) => value + 1);
        setUrlInput(view.getURL());
      } catch {}
      setLoading(false);
      syncNav();
    };
    const onNavigate = (event) => {
      const next = event.url || view.getURL();
      setUrlInput(next);
      syncNav();
    };
    const onFail = (event) => {
      if (!event.isMainFrame || event.errorCode === -3) return;
      setError(`页面加载失败：${event.errorDescription || event.errorCode}`);
      setLoading(false);
    };
    view.addEventListener('did-start-loading', onStart);
    view.addEventListener('did-stop-loading', onStop);
    view.addEventListener('dom-ready', onReady);
    view.addEventListener('did-navigate', onNavigate);
    view.addEventListener('did-navigate-in-page', onNavigate);
    view.addEventListener('did-fail-load', onFail);
    return () => {
      view.removeEventListener('did-start-loading', onStart);
      view.removeEventListener('did-stop-loading', onStop);
      view.removeEventListener('dom-ready', onReady);
      view.removeEventListener('did-navigate', onNavigate);
      view.removeEventListener('did-navigate-in-page', onNavigate);
      view.removeEventListener('did-fail-load', onFail);
    };
  }, [syncNav]);

  useEffect(() => {
    if (!guestId || !problem?.id) return undefined;
    let dead = false;
    const timer = setTimeout(async () => {
      try {
        await api.saveProblem(problem);
        const result = await api.browserArmSubmit({ guestId, problemId: problem.id });
        if (!dead) setArmState(result);
      } catch (cause) {
        if (!dead) setArmState({ ok: false, msg: cause?.message || 'sol.cpp 绑定失败' });
      }
    }, 260);
    return () => { dead = true; clearTimeout(timer); };
  }, [api, guestId, pageEpoch, problem?.id, problem?.code]);

  const go = () => {
    try {
      const next = normalizeUrl(urlInput);
      setError(null);
      setImportResult(null);
      webviewRef.current?.loadURL(next);
    } catch (cause) {
      setError(cause.message || '网址无效');
    }
  };

  const extract = async () => {
    if (!guestId || !problem?.id || extracting) return;
    setExtracting(true);
    setError(null);
    setImportResult(null);
    try {
      const result = await api.browserExtract({ guestId });
      if (!result?.ok) {
        setError(result?.msg || '抓取失败');
        return;
      }
      setDraft({ ...result.draft, url: result.page.url });
      setOverwrite(false);
    } catch (cause) {
      setError(cause?.message || '抓取失败');
    } finally {
      setExtracting(false);
    }
  };

  const importDraft = async () => {
    if (!draft || !problem?.id) return;
    setImporting(true);
    setError(null);
    try {
      const result = await api.browserImport({
        problemId: problem.id,
        overwrite,
        draft: {
          statement: draft.statement,
          data_range: draft.data_range,
          samples: draft.samples,
          url: draft.url,
        },
      });
      if (!result?.ok) {
        setError(result?.msg || '导入失败');
        return;
      }
      onProblemUpdated?.(result.problem);
      setImportResult(result.msg);
      setDraft(null);
    } catch (cause) {
      setError(cause?.message || '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const status = !problem
    ? { label: '未选择题目', variant: 'neutral', text: '先选一道题，提交时才能自动带入 sol.cpp' }
    : !armState
      ? { label: '准备中', variant: 'neutral', text: '正在准备工作区文件' }
      : armState.ok
        ? { label: armState.filled ? '已填入' : '已待命', variant: 'success', text: armState.msg }
        : { label: '未绑定', variant: 'warning', text: armState.msg };

  return (
    <section className="browser-page">
      <div className="browser-toolbar">
        <HStack gap={1} vAlign="center" className="browser-nav">
          <IconButton
            label="后退"
            icon={<Ico as={ChevronLeft} />}
            variant="ghost"
            size="sm"
            isDisabled={!nav.back}
            onClick={() => webviewRef.current?.goBack()}
          />
          <IconButton
            label="前进"
            icon={<Ico as={ChevronRight} />}
            variant="ghost"
            size="sm"
            isDisabled={!nav.forward}
            onClick={() => webviewRef.current?.goForward()}
          />
          <IconButton
            label="刷新页面"
            icon={<Ico as={RefreshCw} />}
            variant="ghost"
            size="sm"
            isLoading={loading}
            onClick={() => webviewRef.current?.reload()}
          />
        </HStack>
        <StackItem size="fill">
          <TextInput
            label="比赛网址"
            isLabelHidden
            value={urlInput}
            onChange={setUrlInput}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                go();
              }
            }}
            placeholder="https://usaco.org/"
            startIcon={<Ico as={Safari} />}
            size="sm"
            hasClear
          />
        </StackItem>
        <Button label="打开" variant="secondary" size="sm" onClick={go} />
      </div>

      <div className={`browser-tools${status.variant === 'warning' ? ' is-warning' : ''}`}>
        <Badge
          label={status.label}
          variant={status.variant}
          icon={<Ico as={status.variant === 'success' ? ShieldCheck : FileText} size="xsm" />}
        />
        <Text type="supporting" size="xsm" color="secondary" maxLines={1} className="browser-status-text">
          {loading ? '正在打开网页…' : `${problem ? `当前题目：${problem.title} · ` : ''}${status.text}`}
        </Text>
        <StackItem size="fill" />
        <ModelPicker
          api={api}
          settings={settings || {}}
          setSettings={setSettings}
          problemId={problem?.id}
          disabled={extracting}
          onSettingsChanged={setSettings}
          width={180}
        />
        <Button
          label={extracting ? '识别中' : 'AI 抓取'}
          variant="primary"
          size="sm"
          icon={<Ico as={WandSparkles} />}
          isLoading={extracting}
          isDisabled={!guestId || !problem || extracting || loading}
          onClick={extract}
        />
      </div>

      {(error || importResult) && (
        <Card padding={2} variant={error ? 'red' : 'green'} className="browser-message">
          <Text type="supporting" size="sm">{error || importResult}</Text>
        </Card>
      )}

      <Card padding={0} className="browser-frame">
        <webview
          ref={webviewRef}
          className="browser-webview"
          src={HOME_URL}
          useragent={BROWSER_UA}
          partition="persist:aker-browser"
          aria-label="比赛网页"
        />
      </Card>

      <Dialog
        isOpen={!!draft}
        onOpenChange={(open) => { if (!open) setDraft(null); }}
        width={760}
        maxHeight="86dvh"
        purpose="form"
      >
        {draft && (
          <Layout
            header={(
              <DialogHeader
                title="AI 抓取结果"
                subtitle="先核对题面与样例，再写入当前题目"
                onOpenChange={(open) => { if (!open) setDraft(null); }}
                hasDivider
              />
            )}
            content={(
              <LayoutContent padding={4}>
                <div className="browser-extract-scroll">
                  <VStack gap={3}>
                    <HStack gap={2} wrap>
                      <Badge label={draft.title || '未识别标题'} variant="neutral" />
                      <Badge label={`${draft.samples?.length || 0} 个样例`} variant="success" />
                      <Text type="code" size="xsm" color="secondary" maxLines={1}>{draft.url}</Text>
                    </HStack>
                    <TextArea
                      label="题面 Markdown"
                      value={draft.statement}
                      onChange={(statement) => setDraft((current) => ({ ...current, statement }))}
                      rows={12}
                      description="写入题目前可在这里修正 AI 漏掉或误识别的内容"
                    />
                    <TextArea
                      label="数据范围"
                      value={draft.data_range || ''}
                      onChange={(data_range) => setDraft((current) => ({ ...current, data_range }))}
                      rows={3}
                    />
                    {(draft.samples || []).map((sample, index) => (
                      <Card key={index} padding={3}>
                        <VStack gap={2}>
                          <HStack gap={2} vAlign="center">
                            <Badge label={`sample-${index + 1}`} variant="neutral" />
                            <Text type="supporting" size="xsm" color="secondary">样例输入 / 输出</Text>
                          </HStack>
                          <HStack gap={2} vAlign="start">
                            <StackItem size="fill">
                              <TextArea
                                label={`样例 ${index + 1} 输入`}
                                value={sample.input || ''}
                                onChange={(input) => setDraft((current) => ({
                                  ...current,
                                  samples: current.samples.map((item, i) => i === index ? { ...item, input } : item),
                                }))}
                                rows={4}
                                size="sm"
                              />
                            </StackItem>
                            <StackItem size="fill">
                              <TextArea
                                label={`样例 ${index + 1} 输出`}
                                value={sample.output || ''}
                                onChange={(output) => setDraft((current) => ({
                                  ...current,
                                  samples: current.samples.map((item, i) => i === index ? { ...item, output } : item),
                                }))}
                                rows={4}
                                size="sm"
                              />
                            </StackItem>
                          </HStack>
                        </VStack>
                      </Card>
                    ))}
                    <Switch
                      label="覆盖已有题面"
                      description={problem?.statement
                        ? '关闭时保留当前题面，只补齐空白字段并导入样例'
                        : '当前题面为空，关闭也会正常写入'}
                      value={overwrite}
                      onChange={setOverwrite}
                      size="sm"
                    />
                  </VStack>
                </div>
              </LayoutContent>
            )}
            footer={(
              <LayoutFooter hasDivider>
                <HStack gap={2} hAlign="end">
                  <Text type="supporting" size="xsm" color="secondary">
                    样例会写入 sample-1…N，已有同名样例会被更新。
                  </Text>
                  <StackItem size="fill" />
                  <Button label="取消" variant="secondary" onClick={() => setDraft(null)} />
                  <Button
                    label="导入当前题目"
                    variant="primary"
                    icon={<Ico as={FileText} />}
                    isLoading={importing}
                    onClick={importDraft}
                  />
                </HStack>
              </LayoutFooter>
            )}
          />
        )}
      </Dialog>
    </section>
  );
}
