// ============================================================
// flow.cjs — 解题流程引擎（M5）
// 普通模式 7 步；赛事模式 8 步（追加风格统一）。
// 每一步把 prompts/flow/<key>.md 全文注入同一会话（保留历史）。
// ============================================================
const fs = require('node:fs');
const path = require('node:path');
const ai = require('./ai.cjs');

function stepState(i, cur, phase) {
  if (phase === 'done') return 'done';
  if (i < cur) return 'done';
  if (i === cur) return 'current';
  return 'pending';
}

class FlowRunner {
  // opts: { problemId, send, getAgent, db, prompts, workspaceDir, attachmentText, images, contest, mode }
  constructor(opts) {
    Object.assign(this, opts);
    this.phase = 'idle';       // idle | running | paused | done | error
    this.stepIdx = -1;
    this.prevReplies = {};     // stepKey -> 上一步回复文本
    this.stepInFlight = false;
    this.runToken = 0;      // 每次 prompt 自增；onSettled 只认匹配 token，避免旧 run 的 settle 推进新步
    this.activeToken = 0;
    this.pendingSkip = false; // 跳过进行中：等旧 run 的 settle 到达再推进
    this.abortPromise = null;
    this.note = '';
    this.attachmentText = Array.isArray(opts.attachmentText) ? opts.attachmentText : [];
    this.images = Array.isArray(opts.images) ? opts.images : [];
    this.flowMode = opts.mode === 'ultrafast' ? 'ultrafast' : 'guided';
    this.steps = this.flowMode === 'ultrafast'
      ? ai.ULTRAFAST_FLOW_STEPS
      : (opts.contest ? ai.CONTEST_FLOW_STEPS : ai.FLOW_STEPS);
  }

  state() {
    return {
      phase: this.phase, mode: this.flowMode, step: Math.max(0, this.stepIdx),
      total: this.steps.length, note: this.note,
      steps: this.steps.map((s, i) => ({ key: s.key, label: s.label, state: stepState(i, this.stepIdx, this.phase) })),
    };
  }
  emit() { this.send({ type: 'flow', problemId: this.problemId, ...this.state() }); }
  step() { return this.steps[this.stepIdx]; }

  async start() {
    this.note = '';
    // 暂停/跳过时 agent.abort() 可能还没返回；等它 idle 后再注入新步骤，
    // 否则 abort 迟到的 settle 会被当成新步骤完成。
    if (this.abortPromise) { try { await this.abortPromise; } catch {} }
    if ((this.phase === 'paused' || this.phase === 'error') && this.stepIdx >= 0 && this.stepIdx < this.steps.length) {
      // 从暂停/出错处继续：重新注入当前步
      this.phase = 'running';
      this.emit();
      this.promptStep(this.stepIdx);
      return;
    }
    this.stepIdx = 0;
    this.prevReplies = {};
    this.readAttempts = 0;
    this.phase = 'running';
    this.emit();
    this.promptStep(0);
  }

  async stop() {
    this.note = '已暂停';
    this.runToken++;
    this.pendingSkip = false;
    this.phase = 'paused';
    this.emit();
    const p = this.abortPromise || (this.stepInFlight ? this._abortCurrent() : null);
    if (p) { try { await p; } catch {} }
  }

  skip() {
    // 第二次点跳过：abort 没回包时强制推进，避免卡死
    if (this.pendingSkip) {
      this.pendingSkip = false;
      if (this.phase === 'running') this.advance();
      return;
    }
    if (!this.stepInFlight) { this.advance(); return; }
    // 有 run 在飞：不能立刻 advance。abort 之后旧 run 的 agent_settled 会迟到，
    // 若此时新步已经在飞，那个 settle 会被误判成"新步完成"→ 一次点跳过走两步。
    // 做法：作废旧 run 的推进，把 advance 挂到那个迟到的 settle 上；
    // abort 返回后若仍没有 settle，再补一次推进。
    this.runToken++;
    this.pendingSkip = true;
    this._abortCurrent().then(() => {
      if (!this.pendingSkip) return;
      this.pendingSkip = false;
      if (this.phase === 'running') this.advance();
    });
  }

  _abortCurrent() {
    const ag = this.agent;
    this.stepInFlight = false;
    if (!ag || typeof ag.abort !== 'function') return Promise.resolve();
    let p;
    try { p = Promise.resolve(ag.abort()); } catch { return Promise.resolve(); }
    const settled = p.catch(() => {}).finally(() => {
      if (this.abortPromise === settled) this.abortPromise = null;
    });
    this.abortPromise = settled;
    return settled;
  }

  // 主 agent 每轮 settle 后由 main.cjs 回调
  onSettled() {
    // 跳过中：这个 settle 属于被 abort 的旧 run，正好用来触发唯一一次推进
    if (this.pendingSkip) {
      this.pendingSkip = false;
      this.stepInFlight = false;
      if (this.phase === 'running') this.advance();
      return;
    }
    if (!this.stepInFlight || this.phase !== 'running') return;
    if (this.activeToken !== this.runToken) return; // 旧 run 的 settle：丢弃
    this.stepInFlight = false;
    const token = this.runToken;
    this._captureReply()
      .then(() => { if (token === this.runToken) this.advance(); })
      .catch(() => { if (token === this.runToken) this.advance(); });
  }

  async _captureReply() {
    try {
      const ag = this.agent;
      const key = this.step() && this.step().key;
      if (!ag || !key) return;
      const msgs = await ag.getMessages();
      const last = ai.messagesToHistory(msgs).reverse().find(m => m.role === 'assistant');
      if (last && last.content) this.prevReplies[key] = last.content;
    } catch {}
  }

  // ---------- 步骤推进 ----------
  promptStep(i) {
    // 分段上下文：后续步骤依赖读题步的建模；缺失（跳过读题/重启丢内存）则重跑一次读题
    if (this.flowMode !== 'ultrafast' && i > 0 && !this.prevReplies.read) {
      this.readAttempts = (this.readAttempts || 0) + 1;
      if (this.readAttempts <= 1) {
        this.note = '读题建模缺失，重新执行读题';
        this.emit();
        this.promptStep(0);
        return;
      }
      // 重跑仍拿不到建模：buildFlowPrompt 会回退注入原文并带警告头
    }
    this.stepIdx = i;
    this.phase = 'running';
    this.emit();
    const step = this.steps[i];
    // prompt 前把编辑器当前代码写进工作区，否则 agent 读到的是旧 sol.cpp
    try {
      if (this.syncToWorkdir) this.syncToWorkdir(this.problemId, this.workspaceDir);
    } catch {}
    const problem = this.db.getProblem(this.problemId);
    if (!problem) { this._fail('题目不存在'); return; }
    // 风格统一需要对照本场其它题目的代码（每题工作区独立，agent 自己看不到）
    const contestSiblings = (step.key === 'style-unify')
      ? ai.contestSiblings(this.db, problem)
      : [];
    const text = ai.buildFlowPrompt(step, {
      problem,
      steps: this.steps,
      contestSiblings,
      cases: this.db.listCases(problem.id).filter(c => !c.is_stress).slice(0, ai.MAX_CASE),
      prevReplies: this.prevReplies,
      prompts: this.prompts,
      flowMode: this.flowMode,
      attachmentText: this.stepIdx === 0 ? this.attachmentText : [],
    });
    this._promptMain(text, this.stepIdx === 0 ? this.images : []);
  }

  async _promptMain(text, images = []) {
    const problem = this.db.getProblem(this.problemId);
    let ag = this.agent;
    if (!ag) {
      ag = this.getAgent(this.problemId, problem && problem.title);
      this.agent = ag;
    }
    if (!ag) { this._fail('agent 启动失败'); return; }
    this.stepInFlight = true;
    const token = ++this.runToken;
    this.activeToken = token;
    try {
      await ag.prompt(text, images);
    } catch (err) {
      if (!this.stepInFlight || token !== this.runToken) return; // 已 settle/已跳过：忽略这次失败
      const timedOut = /超时/.test(err.message || '');
      if (timedOut) {
        // RPC ack 超时：agent 可能仍在处理（ack 慢）。pi 按顺序处理命令，
        // 重发一次无副作用；期间若已推进则不再重试
        try {
          await ag.prompt(text, images);
          return;
        } catch (err2) {
          if (!this.stepInFlight || token !== this.runToken) return;
          this.stepInFlight = false;
          this._fail('prompt 失败（重试后仍超时）: ' + (err2.message || err2));
          return;
        }
      }
      this.stepInFlight = false;
      this._fail('prompt 失败: ' + (err.message || err));
    }
  }

  advance() {
    // 只允许 running：paused 状态下被异步回调推进会让"停止"形同虚设
    if (this.phase !== 'running') return;
    const step = this.step();
    if (!step) { this._finish(); return; }
    if (step.key === 'postmortem') {
      this._finalizePostmortems();
      this._finish();
      return;
    }
    const next = this.stepIdx + 1;
    if (next >= this.steps.length) { this._finish(); return; }
    this.promptStep(next);
  }

  _finish() {
    this.phase = 'done';
    this.stepInFlight = false;
    this.pendingSkip = false;
    this.agent = null;
    this.emit();
  }

  _fail(msg) {
    this.note = msg;
    this.phase = 'error';
    this.stepInFlight = false;
    this.pendingSkip = false;
    this.emit();
  }

  // ---------- 题后总结入库：工作区 .agent/postmortems/**/*.md → DB ----------
  _finalizePostmortems() {
    try {
      const root = path.join(this.workspaceDir, '.agent', 'postmortems');
      if (!fs.existsSync(root)) return;
      const found = [];
      const walk = (dir, cat) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) { walk(full, e.name); continue; }
          if (!e.name.endsWith('.md') || e.name === 'example.md') continue;
          found.push({ title: e.name.replace(/\.md$/, ''), category: cat || 'other', content: fs.readFileSync(full, 'utf8') });
        }
      };
      walk(root, '');
      let saved = 0;
      for (const p of found) {
        const exists = this.db.listPostmortems().some(x => x.title === p.title);
        if (exists) continue; // 标题唯一，重复跳过
        this.db.savePostmortem({ ...p, problem_ref: String(this.problemId) });
        saved++;
      }
      if (saved) this.send({ type: 'pm-saved', problemId: this.problemId, count: saved });
    } catch {}
  }
}

module.exports = { FlowRunner };
