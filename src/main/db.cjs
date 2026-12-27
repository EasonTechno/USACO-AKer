// ============================================================
// db.cjs — 应用内置 SQLite 数据库（node:sqlite，零依赖）
// 数据文件: userData/usaco-aker.db
// ============================================================
const { app } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

let db = null;

function init() {
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'usaco-aker.db');
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate();
}

function migrate() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS problems(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL UNIQUE,
    source TEXT DEFAULT '',
    statement TEXT DEFAULT '',
    data_range TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    todo TEXT DEFAULT '',
    code TEXT DEFAULT '',
    brute_code TEXT DEFAULT '',
    gen_code TEXT DEFAULT '',
    status TEXT DEFAULT 'todo',
    tags TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cases(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    input TEXT DEFAULT '',
    output TEXT DEFAULT '',
    is_stress INTEGER DEFAULT 0,
    UNIQUE(problem_id, name)
  );
  CREATE TABLE IF NOT EXISTS postmortems(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL UNIQUE,
    category TEXT DEFAULT 'other',
    content TEXT DEFAULT '',
    problem_ref TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    problem_id INTEGER,
    kind TEXT DEFAULT 'chat',
    messages TEXT DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings(
    key TEXT PRIMARY KEY,
    value TEXT DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS hr_sessions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT DEFAULT '',
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    samples TEXT DEFAULT '[]',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_cases_pid ON cases(problem_id);
  CREATE INDEX IF NOT EXISTS idx_pm_cat ON postmortems(category);
  `);
  for (const [table, column, ddl] of [
    ['problems', 'contest_id', 'INTEGER'], ['problems', 'contest_order', 'INTEGER'],
  ]) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some(c => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl};`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS contests(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      started_at INTEGER NOT NULL,
      ended_at INTEGER,
      hr_session_id INTEGER,
      summary TEXT DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS contest_problem_intervals(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contest_id INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
      problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
      started_at INTEGER NOT NULL,
      ended_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_contest_intervals ON contest_problem_intervals(contest_id, problem_id);
  `);
}

const now = () => Date.now();

// 事务包裹：node:sqlite 无内置事务 API，手写 BEGIN/COMMIT，异常回滚
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

// 把 SQLite 的 UNIQUE 冲突转成可读的中文原因，供 IPC 层直接返回给用户
function friendlyError(err, what) {
  const msg = String(err && err.message || err);
  if (/UNIQUE constraint failed/i.test(msg)) {
    return { ok: false, msg: what ? ('「' + what + '」已存在，请换一个名字') : '名称已存在，请换一个名字' };
  }
  return { ok: false, msg: msg };
}

// ---------------- problems ----------------
function listProblems() {
  return db.prepare(`
    SELECT p.*, (SELECT COUNT(*) FROM cases c WHERE c.problem_id=p.id) AS case_count,
           (SELECT COUNT(*) FROM cases c WHERE c.problem_id=p.id AND c.is_stress=1) AS stress_count
    FROM problems p ORDER BY p.updated_at DESC`).all();
}
function getProblem(id) {
  return db.prepare('SELECT * FROM problems WHERE id=?').get(id);
}
function createProblem(title, meta = {}) {
  const t = now();
  const name = String(title || '').trim();
  if (!name) return { ok: false, msg: '题目名不能为空' };
  try {
    const order = meta.contestId ? (db.prepare('SELECT COUNT(*) c FROM problems WHERE contest_id=?').get(meta.contestId).c + 1) : null;
    const r = db.prepare('INSERT INTO problems(title, contest_id, contest_order, created_at, updated_at) VALUES(?,?,?,?,?)')
      .run(name, meta.contestId || null, order, t, t);
    const row = db.prepare('SELECT * FROM problems WHERE id=?').get(r.lastInsertRowid);
    return row ? { ...row, ok: true } : { ok: false, msg: '创建后读取失败' };
  } catch (err) {
    return friendlyError(err, name);
  }
}
function saveProblem(p) {
  const id = Number(p.id);
  if (!Number.isFinite(id)) return null;
  db.prepare(`UPDATE problems SET title=?, source=?, statement=?, data_range=?, notes=?,
    todo=?, code=?, brute_code=?, gen_code=?, status=?, tags=?, updated_at=? WHERE id=?`)
    .run(p.title||'', p.source||'', p.statement||'', p.data_range||'', p.notes||'',
         p.todo||'', p.code||'', p.brute_code||'', p.gen_code||'', p.status||'todo',
         p.tags||'', now(), id);
  // 行已被删除时返回 null（不是 undefined）：调用方统一按"没有保存结果"处理
  return getProblem(id) ?? null;
}
function deleteProblem(id) {
  db.prepare('DELETE FROM problems WHERE id=?').run(id);
}
function renameProblem(id, title) {
  const name = String(title || '').trim();
  if (!name) return { ok: false, msg: '题目名不能为空' };
  try {
    db.prepare('UPDATE problems SET title=?, updated_at=? WHERE id=?').run(name, now(), id);
    return { ok: true };
  } catch (err) {
    return friendlyError(err, name);
  }
}

// ---------------- cases ----------------
function listCases(problemId) {
  return db.prepare('SELECT * FROM cases WHERE problem_id=? ORDER BY name').all(problemId);
}
function saveCase(c) {
  const t = now();
  // 调用方可能只传 {id,name,input,output}：problem_id 必须回查，否则绑定 undefined 会抛错且留下半写
  const resolvePid = () => {
    if (c.problem_id !== undefined && c.problem_id !== null) return c.problem_id;
    const row = db.prepare('SELECT problem_id FROM cases WHERE id=?').get(c.id);
    return row ? row.problem_id : null;
  };
  if (c.id) {
    const pid = resolvePid();
    return tx(() => {
      db.prepare(`UPDATE cases SET name=?, input=?, output=?, is_stress=? WHERE id=?`)
        .run(c.name||'', c.input||'', c.output||'', c.is_stress?1:0, c.id);
      if (pid !== null) db.prepare('UPDATE problems SET updated_at=? WHERE id=?').run(t, pid);
      return db.prepare('SELECT * FROM cases WHERE id=?').get(c.id);
    });
  }
  return tx(() => {
    const r = db.prepare(`INSERT INTO cases(problem_id, name, input, output, is_stress)
      VALUES(?,?,?,?,?)`).run(c.problem_id, c.name||'', c.input||'', c.output||'', c.is_stress?1:0);
    db.prepare('UPDATE problems SET updated_at=? WHERE id=?').run(t, c.problem_id);
    return db.prepare('SELECT * FROM cases WHERE id=?').get(r.lastInsertRowid);
  });
}
function deleteCase(id) {
  db.prepare('DELETE FROM cases WHERE id=?').run(id);
}

// ---------------- postmortems ----------------
function listPostmortems() {
  return db.prepare('SELECT * FROM postmortems ORDER BY category, title').all();
}
function getPostmortem(id) {
  return db.prepare('SELECT * FROM postmortems WHERE id=?').get(id);
}
function savePostmortem(p) {
  const t = now();
  if (p.id) {
    db.prepare('UPDATE postmortems SET title=?, category=?, content=?, problem_ref=?, updated_at=? WHERE id=?')
      .run(p.title||'', p.category||'other', p.content||'', p.problem_ref||'', t, p.id);
    return db.prepare('SELECT * FROM postmortems WHERE id=?').get(p.id);
  }
  try {
    const r = db.prepare('INSERT INTO postmortems(title, category, content, problem_ref, created_at, updated_at) VALUES(?,?,?,?,?,?)')
      .run(p.title||'', p.category||'other', p.content||'', p.problem_ref||'', t, t);
    return db.prepare('SELECT * FROM postmortems WHERE id=?').get(r.lastInsertRowid);
  } catch (err) {
    return friendlyError(err, p.title || '');
  }
}
function deletePostmortem(id) {
  db.prepare('DELETE FROM postmortems WHERE id=?').run(id);
}
function pmCategories() {
  return db.prepare('SELECT category, COUNT(*) AS cnt FROM postmortems GROUP BY category ORDER BY cnt DESC').all();
}

// ---------------- sessions ----------------
function listSessions(problemId) {
  return db.prepare('SELECT id, problem_id, kind, created_at, updated_at FROM sessions WHERE problem_id IS ? ORDER BY updated_at DESC')
    .all(problemId ?? null);
}
function getSession(id) {
  return db.prepare('SELECT * FROM sessions WHERE id=?').get(id);
}
function saveSession(s) {
  const t = now();
  if (s.id) {
    db.prepare('UPDATE sessions SET problem_id=?, kind=?, messages=?, updated_at=? WHERE id=?')
      .run(s.problem_id ?? null, s.kind||'chat', s.messages||'[]', t, s.id);
    return db.prepare('SELECT * FROM sessions WHERE id=?').get(s.id);
  }
  const r = db.prepare('INSERT INTO sessions(problem_id, kind, messages, created_at, updated_at) VALUES(?,?,?,?,?)')
    .run(s.problem_id ?? null, s.kind||'chat', s.messages||'[]', t, t);
  return db.prepare('SELECT * FROM sessions WHERE id=?').get(r.lastInsertRowid);
}
function deleteSession(id) {
  db.prepare('DELETE FROM sessions WHERE id=?').run(id);
}

// ---------------- hr_sessions（心率记录） ----------------
function listHrSessions() {
  return db.prepare('SELECT * FROM hr_sessions ORDER BY started_at DESC').all();
}
function getHrSession(id) {
  return db.prepare('SELECT * FROM hr_sessions WHERE id=?').get(id);
}
function saveHrSession(s) {
  const t = Date.now();
  if (s.id) {
    db.prepare('UPDATE hr_sessions SET name=?, started_at=?, ended_at=?, samples=? WHERE id=?')
      .run(s.name || '', s.started_at || t, s.ended_at || null, s.samples || '[]', s.id);
    return db.prepare('SELECT * FROM hr_sessions WHERE id=?').get(s.id);
  }
  const r = db.prepare('INSERT INTO hr_sessions(name, started_at, ended_at, samples, created_at) VALUES(?,?,?,?,?)')
    .run(s.name || '', s.started_at || t, s.ended_at || null, s.samples || '[]', t);
  return db.prepare('SELECT * FROM hr_sessions WHERE id=?').get(r.lastInsertRowid);
}
function deleteHrSession(id) {
  db.prepare('DELETE FROM hr_sessions WHERE id=?').run(id);
}

// ---------------- contests ----------------
function createContest(name, hrSessionId = null) {
  const t = now();
  const r = db.prepare('INSERT INTO contests(name, status, started_at, hr_session_id, summary, created_at, updated_at) VALUES(?,?,?,?,?,?,?)')
    .run(name, 'active', t, hrSessionId, '{}', t, t);
  return db.prepare('SELECT * FROM contests WHERE id=?').get(r.lastInsertRowid);
}
function listContests() {
  return db.prepare('SELECT * FROM contests ORDER BY status DESC, started_at DESC').all();
}
function getContest(id) {
  const contest = db.prepare('SELECT * FROM contests WHERE id=?').get(id);
  if (!contest) return null;
  contest.problems = db.prepare('SELECT * FROM problems WHERE contest_id=? ORDER BY contest_order, id').all(id);
  contest.intervals = db.prepare('SELECT * FROM contest_problem_intervals WHERE contest_id=? ORDER BY started_at').all(id);
  return contest;
}
function endContest(id, summary, hrSessionId) {
  const t = now();
  db.prepare("UPDATE contest_problem_intervals SET ended_at=? WHERE contest_id=? AND ended_at IS NULL").run(t, id);
  db.prepare('UPDATE contests SET status=?, ended_at=?, hr_session_id=COALESCE(?, hr_session_id), summary=?, updated_at=? WHERE id=?')
    .run('ended', t, hrSessionId, JSON.stringify(summary || {}), t, id);
  return getContest(id);
}
function activeContest() {
  return db.prepare("SELECT * FROM contests WHERE status='active' ORDER BY started_at DESC LIMIT 1").get();
}
function renameContest(id, name) {
  try {
    db.prepare('UPDATE contests SET name=?, updated_at=? WHERE id=?')
      .run(String(name || '').trim() || '未命名赛事', now(), id);
    return getContest(id);
  } catch (err) {
    return friendlyError(err);
  }
}
function deleteContest(id) {
  // 先解除该赛事题目的挂靠（防悬挂 contest_id），intervals 由外键级联删除
  db.prepare('UPDATE problems SET contest_id=NULL, contest_order=NULL WHERE contest_id=?').run(id);
  db.prepare('DELETE FROM contests WHERE id=?').run(id);
}
function touchContestProblem(contestId, problemId) {
  const t = now();
  // 两步必须原子：中途失败会既关掉旧区间又没开新区间，赛事计时出现空洞
  tx(() => {
    db.prepare('UPDATE contest_problem_intervals SET ended_at=? WHERE contest_id=? AND problem_id<>? AND ended_at IS NULL').run(t, contestId, problemId);
    const open = db.prepare('SELECT id FROM contest_problem_intervals WHERE contest_id=? AND problem_id=? AND ended_at IS NULL').get(contestId, problemId);
    if (!open) db.prepare('INSERT INTO contest_problem_intervals(contest_id, problem_id, started_at) VALUES(?,?,?)').run(contestId, problemId, t);
  });
}

// ---------------- settings ----------------
function getSetting(key) {
  const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return r ? r.value : '';
}
function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const o = {};
  for (const r of rows) o[r.key] = r.value;
  return o;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, String(value));
}
function setSettings(obj) {
  for (const [k, v] of Object.entries(obj)) setSetting(k, v);
}

// ---------------- search ----------------
function searchAll(q) {
  // 转义 LIKE 通配符：搜 "50%" 不该匹配一切
  const esc = String(q == null ? '' : q).replace(/[\\%_]/g, ch => '\\' + ch);
  const like = '%' + esc + '%';
  const probs = db.prepare(`SELECT id, title, status, tags FROM problems
    WHERE title LIKE ? ESCAPE '\\' OR statement LIKE ? ESCAPE '\\'
       OR notes LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' LIMIT 20`)
    .all(like, like, like, like);
  const pms = db.prepare(`SELECT id, title, category, problem_ref FROM postmortems
    WHERE title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' LIMIT 20`).all(like, like);
  return { problems: probs, postmortems: pms };
}

// ---------------- stats ----------------
function stats() {
  const t = db.prepare('SELECT COUNT(*) c FROM problems').get().c;
  const done = db.prepare("SELECT COUNT(*) c FROM problems WHERE status='done'").get().c;
  const byStatus = db.prepare('SELECT status, COUNT(*) c FROM problems GROUP BY status').all();
  const cases = db.prepare('SELECT COUNT(*) c FROM cases').get().c;
  const pms = db.prepare('SELECT COUNT(*) c FROM postmortems').get().c;
  return { total: t, done, byStatus, cases, postmortems: pms };
}

module.exports = {
  init, db,
  listProblems, getProblem, createProblem, saveProblem, deleteProblem, renameProblem,
  listCases, saveCase, deleteCase,
  listPostmortems, getPostmortem, savePostmortem, deletePostmortem, pmCategories,
  listSessions, getSession, saveSession, deleteSession,
  listHrSessions, getHrSession, saveHrSession, deleteHrSession,
  createContest, listContests, getContest, endContest, activeContest, deleteContest, renameContest, touchContestProblem,
  getSetting, getSettings, setSetting, setSettings,
  searchAll, stats,
};