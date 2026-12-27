// ============================================================
// compiler.cjs — 编译测试引擎
// 使用系统 clang++/g++，-std=c++17 -O2 -lm
// 支持 freopen 文件 I/O 的 USACO 题目
// ============================================================
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const STDLIB = '-std=c++17 -O2 -lm';

// ---------- bits/stdc++.h 垫片（Apple clang 无 GNU 头）----------
const BITS_SHIMM = `// bits/stdc++.h shim for libc++ (Apple clang / MSVC)
#include <algorithm>
#include <array>
#include <atomic>
#include <bitset>
#include <cassert>
#include <cctype>
#include <cerrno>
#include <cfenv>
#include <cfloat>
#include <chrono>
#include <cinttypes>
#include <climits>
#include <cmath>
#include <complex>
#include <csetjmp>
#include <csignal>
#include <cstdarg>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <cwchar>
#include <cwctype>
#include <deque>
#include <exception>
#include <fstream>
#include <functional>
#include <iomanip>
#include <ios>
#include <iosfwd>
#include <iostream>
#include <istream>
#include <iterator>
#include <limits>
#include <list>
#include <locale>
#include <map>
#include <memory>
#include <new>
#include <numeric>
#include <ostream>
#include <queue>
#include <random>
#include <regex>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <streambuf>
#include <string>
#include <tuple>
#include <typeinfo>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <valarray>
#include <vector>
#include <any>
#include <charconv>
#include <filesystem>
#include <optional>
#include <string_view>
#include <variant>
#include <memory_resource>
#include <shared_mutex>
#if __cplusplus >= 202002L
#include <bit>
#include <concepts>
#include <numbers>
#include <ranges>
#include <span>
#endif
`;

let bitsState = null;      // 'sys' | 'shim'
let bitsCompiler = null;   // 缓存对应的编译器名
let bitsPending = null;    // 单飞：并发首次调用共用同一次探测
async function probeBits() {
  const comp = detectCompiler();
  if (!comp) return 'shim';
  if (bitsState && bitsCompiler === comp.name) return bitsState;
  if (bitsPending && bitsCompiler === comp.name) return bitsPending;
  bitsCompiler = comp.name;
  bitsPending = (async () => {
    const d = tmpDir();
    const src = path.join(d, 'probe.cpp');
    fs.writeFileSync(src, '#include <bits/stdc++.h>\nint main(){return 0;}\n');
    const exe = path.join(d, 'probe');
    const r = await run(comp.name, [STDLIB.split(' '), '-o', exe, src].flat(), { timeout: 15000 });
    cleanup(d);
    bitsState = r.ok ? 'sys' : 'shim';
    bitsPending = null;
    return bitsState;
  })();
  return bitsPending;
}

// ---------- 工具 ----------
function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const posix = process.platform !== 'win32';
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...(opts.env || {}) },
      // detached 让子进程自成一个进程组，超时可以整组杀掉：
      // 否则用户程序 fork 出的孙子进程继续持着 stdout 管道，close 永不触发，Promise 永久挂起
      detached: posix,
    });
    let out = '', err = '';
    let settled = false;
    let timedOut = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };
    const killTree = (sig) => {
      if (!child.pid) return;
      try {
        if (posix) process.kill(-child.pid, sig); // 负号 = 整个进程组
        else child.kill(sig);
      } catch {
        try { child.kill(sig); } catch {}
      }
    };
    const timer = opts.timeout ? setTimeout(() => {
      timedOut = true;
      killTree('SIGKILL');
      // 即使 close 因管道被孙子进程持有而不触发，也要在短宽限期后强制收尾
      setTimeout(() => finish({ ok: false, code: null, out, err, timedOut: true }), 400);
    }, opts.timeout) : null;

    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    child.on('error', e => finish({ ok: false, code: -1, out, err: err + e.message }));
    child.on('close', code => finish({ ok: code === 0 && !timedOut, code, out, err, timedOut }));
    // 程序提前退出后再写 stdin 会触发 EPIPE：没有 error 监听会变成 uncaughtException 打崩主进程
    if (child.stdin) {
      child.stdin.on('error', () => {});
      try {
        if (opts.stdin !== undefined) {
          child.stdin.write(opts.stdin);
          child.stdin.end();
        } else {
          child.stdin.end();
        }
      } catch {}
    }
  });
}

function extractFreopen(code) {
  // 先剥离注释，避免误匹配注释掉的 freopen
  const noBlock = code.replace(/\/\*[\s\S]*?\*\//g, '');
  const noLine = noBlock.replace(/\/\/.*$/gm, '');
  const m = /freopen\s*\(\s*["']([^"']+)["']\s*,\s*["']r/.exec(noLine);
  return m ? m[1] : null;
}

function tmpDir() {
  const d = path.join(os.tmpdir(), 'usaco-aker', crypto.randomUUID());
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function cleanup(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

// ---------- 编译器检测 ----------
let compilerCache = null;
let compilerProbed = false;
function detectCompiler() {
  if (compilerProbed) return compilerCache;
  compilerProbed = true;
  compilerCache = detectCompilerUncached();
  return compilerCache;
}
function detectCompilerUncached() {
  const cands = process.platform === 'win32'
    ? ['g++', 'g++-13', 'g++-14', 'clang++']
    : ['clang++', 'g++', 'gcc'];
  const { execSync } = require('node:child_process');
  for (const c of cands) {
    try {
      const out = execSync(`${c} --version`, { timeout: 8000, encoding: 'utf8' });
      const ver = out.split('\n')[0];
      return { name: c, path: (() => { try { return execSync(`which ${c}`, { encoding: 'utf8' }).trim(); } catch { return c; } })(), version: ver };
    } catch {}
  }
  return null;
}

// ---------- 编译 ----------
async function compile(code, { fileBase = 'sol' } = {}) {
  // fileBase 参与路径拼接：白名单防止 ../../ 逃逸出临时目录
  const base = /^[A-Za-z0-9_-]+$/.test(String(fileBase)) ? String(fileBase) : 'sol';
  const dir = tmpDir();
  const src = path.join(dir, base + '.cpp');
  fs.writeFileSync(src, code);
  const exe = path.join(dir, fileBase + (process.platform === 'win32' ? '.exe' : ''));
  const args = [STDLIB.split(' ')];
  if ((await probeBits()) === 'shim') {
    // 写入垫片头并加入 include 路径
    const inc = path.join(dir, 'include');
    const bitsDir = path.join(inc, 'bits');
    fs.mkdirSync(bitsDir, { recursive: true });
    fs.writeFileSync(path.join(bitsDir, 'stdc++.h'), BITS_SHIMM);
    args.push(['-I', inc]);
  }
  args.push(['-o', exe, src]);
  const r = await run(detectCompiler().name, args.flat(), { timeout: 20000 });
  return { dir, src, exe, ...r, ok: r.ok };
}

// ---------- 输出比对：按行 trim，忽略末尾空行 ----------
function normalize(out) {
  // 只裁掉末尾空行：原实现过滤所有空行，导致 "1\n\n2" 与 "1\n2" 被误判为一致
  const lines = String(out == null ? '' : out).replace(/\r\n/g, '\n').split('\n')
    .map(l => l.replace(/\s+$/g, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}
function compare(expected, got) {
  const a = normalize(expected), b = normalize(got);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// ---------- 单用例 ----------
async function runCase(exe, dir, { input, expected, inFile, outFile, timeout }) {
  const start = Date.now();
  let r;
  if (inFile) {
    // freopen 模式：写 in 文件，运行，读 out 文件（stdin 必须关闭）
    const outPath = path.join(dir, outFile);
    try { fs.rmSync(outPath, { force: true }); } catch {} // 清掉上一轮残留，避免读到旧输出
    fs.writeFileSync(path.join(dir, inFile), input);
    r = await run(exe, [], { timeout, cwd: dir, stdin: '' });
    let got = null;
    try { got = fs.readFileSync(outPath, 'utf8'); } catch { got = null; }
    if (r.timedOut) {
      return { verdict: 'TLE', timeMs: Date.now() - start, got: '', stderr: r.err, timedOut: true, crashed: false };
    }
    if (got === null) {
      // 程序没写输出文件 = 运行失败，不能当空串与空期望比对（否则假 AC）
      return { verdict: r.ok ? 'RE' : 'RE', timeMs: Date.now() - start, got: '', stderr: r.err || '未生成输出文件',
               timedOut: false, crashed: true };
    }
    const ok = compare(expected, got);
    return { verdict: ok ? 'AC' : 'WA', timeMs: Date.now() - start, got, stderr: r.err,
             timedOut: false, crashed: !r.ok };
  } else {
    // stdin/stdout 模式
    r = await run(exe, [], { timeout, stdin: input, cwd: dir });
    if (r.timedOut) {
      return { verdict: 'TLE', timeMs: Date.now() - start, got: r.out, stderr: r.err, timedOut: true, crashed: false };
    }
    if (r.code !== 0) {
      return { verdict: 'RE', timeMs: Date.now() - start, got: r.out, stderr: r.err, timedOut: false, crashed: true };
    }
    const ok = compare(expected, r.out);
    return { verdict: ok ? 'AC' : 'WA', timeMs: Date.now() - start, got: r.out, stderr: r.err,
             timedOut: false, crashed: false };
  }
}

// ---------- 整题测试 ----------
async function testProblem({ code, cases, timeout = 2000 }) {
  const { dir, src, exe, ok, err } = await compile(code);
  const results = [];
  if (!ok) { cleanup(dir); return { compileOk: false, compileOutput: err, results: [] }; }
  const fname = extractFreopen(code);
  for (const c of cases) {
    try {
      const r = await runCase(exe, dir, {
        input: c.input,
        expected: c.output,
        // 用例自带文件名优先，否则才用从代码里解析出的 freopen 名
        inFile: (c.inName || fname) || null,
        outFile: (c.outName || (c.inName || fname || '').replace(/\.in$/, '.out')) || null,
        timeout,
      });
      results.push({ id: c.id, name: c.name, ...r });
    } catch (e) {
      results.push({ id: c.id, name: c.name, verdict: 'RE', timeMs: 0, got: '', stderr: String(e) });
    }
  }
  cleanup(dir);
  return { compileOk: true, compileOutput: '', results };
}

// ---------- 对拍 ----------
async function runStress({ genCode, bruteCode, solCode, rounds = 200, timeout = 2000 }) {
  const gen = await compile(genCode, { fileBase: 'gen' });
  if (!gen.ok) { cleanup(gen.dir); return { ok: false, msg: '生成器编译失败:\n' + gen.err }; }
  const brute = await compile(bruteCode, { fileBase: 'brute' });
  if (!brute.ok) { cleanup(gen.dir); return { ok: false, msg: '暴力编译失败:\n' + brute.err }; }
  const sol = await compile(solCode, { fileBase: 'sol' });
  if (!sol.ok) { cleanup(gen.dir); cleanup(brute.dir); return { ok: false, msg: '正解编译失败:\n' + sol.err }; }

  const gf = extractFreopen(genCode);
  const bf = extractFreopen(bruteCode);
  const sf = extractFreopen(solCode);
  const out = [];
  let mismatch = 0, firstMismatch = null, ran = 0;

  for (let i = 1; i <= rounds; i++) {
    ran = i;
    let input;
    if (gf) {
      fs.writeFileSync(path.join(gen.dir, gf), '');
      await run(gen.exe, [], { timeout, cwd: gen.dir, stdin: '' });
      try { input = fs.readFileSync(path.join(gen.dir, gf), 'utf8'); }
      catch { input = ''; }
    } else {
      const r = await run(gen.exe, [], { timeout, cwd: gen.dir });
      if (r.timedOut) {
        cleanup(gen.dir); cleanup(brute.dir); cleanup(sol.dir);
        return { ok: false, msg: '生成器在第 ' + i + ' 轮超时，请检查数据范围' };
      }
      if (r.code !== 0) {
        cleanup(gen.dir); cleanup(brute.dir); cleanup(sol.dir);
        return { ok: false, msg: '生成器在第 ' + i + ' 轮异常退出 (code=' + r.code + '): ' + r.err.slice(0, 400) };
      }
      input = r.out;
      if (!input.trim()) {
        cleanup(gen.dir); cleanup(brute.dir); cleanup(sol.dir);
        return { ok: false, msg: '生成器第 ' + i + ' 轮没有输出（既不读 stdin 也没写 freopen 文件）' };
      }
    }
    // 跑暴力
    let bOut;
    if (bf) {
      fs.writeFileSync(path.join(brute.dir, bf), input);
      await run(brute.exe, [], { timeout, cwd: brute.dir, stdin: '' });
      try { bOut = fs.readFileSync(path.join(brute.dir, bf.replace(/\.in$/, '.out')), 'utf8'); }
      catch { bOut = null; }
    } else {
      const r = await run(brute.exe, [], { timeout, stdin: input, cwd: brute.dir });
      bOut = r.out;
    }
    // 跑正解
    let sOut;
    if (sf) {
      fs.writeFileSync(path.join(sol.dir, sf), input);
      await run(sol.exe, [], { timeout, cwd: sol.dir, stdin: '' });
      try { sOut = fs.readFileSync(path.join(sol.dir, sf.replace(/\.in$/, '.out')), 'utf8'); }
      catch { sOut = null; }
    } else {
      const r = await run(sol.exe, [], { timeout, stdin: input, cwd: sol.dir });
      sOut = r.out;
    }
    if (bOut === null || sOut === null) {
      cleanup(gen.dir); cleanup(brute.dir); cleanup(sol.dir);
      return { ok: false, msg: '第 ' + i + ' 轮：freopen 模式下没有生成输出文件（暴力=' + (bOut === null ? '缺失' : '有') +
        '，正解=' + (sOut === null ? '缺失' : '有') + '）' };
    }
    if (!compare(bOut, sOut)) {
      mismatch++;
      if (!firstMismatch) firstMismatch = { round: i, input, brute: bOut, sol: sOut };
      out.push(`round ${i}: MISMATCH`);
    }
    if (mismatch >= 5) { out.push('... 已出现 5 次不一致，提前停止'); break; }
  }
  cleanup(gen.dir); cleanup(brute.dir); cleanup(sol.dir);
  return { ok: mismatch === 0, mismatch, rounds: ran, out, firstMismatch };
}

module.exports = { detectCompiler, compile, testProblem, runStress, extractFreopen, compare };