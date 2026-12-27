<div align="center">

<img src="assets/banner.svg" alt="USACO AKer — USACO 竞赛备赛工作台" width="100%" />

<br/>

<img src="assets/icon.svg" alt="USACO AKer 简约线条图标" width="72" height="72" />

### USACO AKer · 本地优先的竞赛训练系统

**题库、代码、Agent 轨迹与复盘共享同一条上下文。**

<sub>USACO contest prep workbench · Electron + React · local-first AI coding workflow</sub>

<p>
  <img alt="desktop" src="https://img.shields.io/badge/desktop-Electron%2043%20%C2%B7%20React%2019-7C6CF6?style=flat-square&labelColor=0B1020" />
  <img alt="editor" src="https://img.shields.io/badge/editor-CodeMirror%206%20%C2%B7%20C%2B%2B-22D3EE?style=flat-square&labelColor=0B1020" />
  <img alt="status" src="https://img.shields.io/badge/status-early%20preview%20v0.1.0-F472B6?style=flat-square&labelColor=0B1020" />
  <img alt="matrix" src="https://img.shields.io/badge/Zak%20Matrix-contest%20ecosystem-818CF8?style=flat-square&labelColor=0B1020" />
</p>

<p>
  <a href="#-一句话定位">定位</a> ·
  <a href="#-特性">特性</a> ·
  <a href="#-界面">界面</a> ·
  <a href="#-架构与技术栈">架构</a> ·
  <a href="#-安装与下载">安装</a> ·
  <a href="#-产品矩阵">产品矩阵</a>
</p>

</div>

---

## ✦ 一句话定位

> **USACO AKer 是一个面向 USACO 的本地优先竞赛训练工作台**：把题库、题面、C++ 编辑与运行、AI 教练（KAI）的解题流程、赛事模式与复盘沉淀放进同一个三栏桌面窗口，让每一次练习都留下可回看的轨迹。

> 定位：本地优先（Local-first）——题目、代码、会话与复盘数据保存在本机；AI Provider 密钥只保存在本机。

## ✦ 特性

<table>
  <tr>
    <td width="50%" valign="top">📚 <b>题库与题面</b><br/>本地题库管理、题面 / 限制 / 样例常驻工作区，覆盖 CF、ABC、USACO 等竞赛题型。</td>
    <td width="50%" valign="top">⌨️ <b>三栏竞赛 IDE</b><br/>CodeMirror 6 C++ 编辑器、编译运行与测试用例，代码 / 笔记 / Agent 轨迹同屏。</td>
  </tr>
  <tr>
    <td width="50%" valign="top">🧠 <b>AI 教练 KAI</b><br/>Ultrafast 与 Guided 两种模式，支持多 Provider 配置、流式回复、工具调用与只读问答。</td>
    <td width="50%" valign="top">🔄 <b>Guided 解题闭环</b><br/>Read → Think → Build → Humanize → Recall 七步引导，复盘自动回流下一道题。</td>
  </tr>
  <tr>
    <td width="50%" valign="top">🏁 <b>赛事模式与复盘</b><br/>比赛 Dashboard、进度与指标、赛后复盘沉淀，学习闭环可长期积累。</td>
    <td width="50%" valign="top">🔒 <b>本地优先与隐私</b><br/>SQLite 本地存储；Provider 密钥由主进程解析，只保存在本机；运行时不刷题面/代码到外部。</td>
  </tr>
</table>

## ✦ 界面

<p align="center">
  <img src="docs/screenshots/home.png" alt="USACO AKer 首页" width="49%" />
  <img src="docs/screenshots/editor.png" alt="USACO AKer 编辑器" width="49%" />
</p>
<p align="center"><sub>首页 · 题目 / 代码 / Guided 流程三栏工作台</sub></p>

<p align="center">
  <img src="docs/screenshots/statement.png" alt="USACO AKer 题面" width="32%" />
  <img src="docs/screenshots/contest.png" alt="USACO AKer 赛事模式" width="32%" />
  <img src="docs/screenshots/postmortem.png" alt="USACO AKer 复盘" width="32%" />
</p>
<p align="center"><sub>题面 · 赛事模式 · 复盘沉淀</sub></p>

## ✦ 架构与技术栈

```
USACO-AKer/
├── src/
│   ├── main/         Electron 主进程：窗口、IPC、SQLite、编译引擎、AI / Pi 会话、Provider
│   ├── preload/      安全预加载桥
│   └── renderer/     React 三栏界面（题库 / 编辑器 / KAI 面板）
├── prompts/          解题流程与 Agent 提示词
├── dist/             渲染层构建产物（Vite）
├── docs/             技术规格与截图
└── package.json      Electron Builder 配置（macOS dmg）
```

| 层 | 技术 |
| --- | --- |
| 桌面壳 | Electron 43 · electron-builder |
| 渲染层 | React 19 · Vite 8 · CodeMirror 6（C++）· StyleX · `@astryxdesign/core` |
| 本地数据 | SQLite（题库、会话、复盘、配置），本机文件系统工作区 |
| AI 能力 | Pi coding agent RPC（`@earendil-works/pi-coding-agent`），支持 Anthropic / OpenAI / DeepSeek 等兼容 Provider |
| 打包 | Vite 构建 → Electron Builder 产出 macOS dmg |

更详细的技术说明见 [`docs/TECH-SPEC.md`](docs/TECH-SPEC.md)。

## ✦ 安装与下载

### 从 GitHub Releases 下载

- 发布页：[GitHub Releases](https://github.com/EasonTechno/USACO-AKer/releases)（首个版本 v0.1.0 正在整理，构建产物将发布在这里）

### 从源码运行 / 构建

```bash
# 安装依赖（Node.js 20+）
npm install

# 开发模式（Vite + Electron）
npm run dev

# 构建 macOS dmg（输出到 release/）
npm run build:app
```

> 需要本机具备 Node.js、clang++ 等竞赛编译工具链；AI Provider 的密钥在应用设置中配置，仅保存在本机。

## ✦ 产品矩阵

<p align="center"><img src="assets/matrix-overview.svg" alt="Zak 产品矩阵总览" width="100%" /></p>

| 层级 | 产品 | 一句话定位 | 发布 |
| --- | --- | --- | --- |
| 用户级 | [ZakChat](https://github.com/EasonTechno/ZakChat) | 独立即时通讯客户端（Android + Rust 服务端） | [Releases](https://github.com/EasonTechno/ZakChat/releases) |
| 用户级 | [ZakMusic](https://github.com/EasonTechno/ZakMusic) | 个人音乐应用 | [Releases](https://github.com/EasonTechno/ZakMusic/releases) |
| 用户级 | [ZakTodo](https://github.com/EasonTechno/ZakTodo) | 跨平台待办与日历（Android / iOS / Web + 服务端） | [Releases](https://github.com/EasonTechno/ZakTodo/releases) |
| 开发者级 | [LinkerFrame](https://github.com/EasonTechno/LinkerFrame) | 写一次后端页面逻辑，编译 React / Vue / Flutter 多端 UI | [Releases](https://github.com/EasonTechno/LinkerFrame/releases) |
| 竞赛生态 | **[USACO AKer](https://github.com/EasonTechno/USACO-AKer)** | USACO 竞赛备赛桌面工作台 | [Releases](https://github.com/EasonTechno/USACO-AKer/releases) |
| 竞赛生态 | [USACO Cert](https://github.com/EasonTechno/USACO-Cert) | USACO 成绩纪念证书申请与验证（非官方） | [Releases](https://github.com/EasonTechno/USACO-Cert/releases) |

> **归档（暂停维护）**：InstaBox · ZakAgent — 保留归档，不再更新。
> **发布渠道**：矩阵项目统一以 GitHub 为唯一发布渠道（源码 + Releases）；Gitee 仅保留私有归档，不再自动同步。
> 🌐 个人主页：[imnzak.cn](https://imnzak.cn) · 作者：[Eason Zhao (@EasonTechno)](https://github.com/EasonTechno)

## ✦ License

© 2026 Eason Zhao（[@EasonTechno](https://github.com/EasonTechno)）· 本项目暂未声明开源许可证，保留所有权利。
USACO AKer 是个人非官方项目，与 USACO 官方无关联。
