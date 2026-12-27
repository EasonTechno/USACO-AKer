<p align="center">
  <img src="assets/hero.png" alt="USACO AKer — USACO 竞赛备赛工作台" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/EasonTechno/USACO-AKer"><b>GitHub 仓库</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/EasonTechno/USACO-AKer/releases">Releases</a>
  &nbsp;·&nbsp;
  <a href="https://imnzak.cn">imnzak.cn</a>
</p>

<p align="center">
  <img src="assets/screens-1.png" alt="USACO AKer 真实截图：首页" width="100%" />
</p>

<p align="center">
  <img src="assets/screens-2.png" alt="USACO AKer 真实截图：编辑器" width="100%" />
</p>

<p align="center">
  <img src="assets/screens-3.png" alt="USACO AKer 真实截图：赛事模式与复盘" width="100%" />
</p>

<p align="center"><sub><b>产品矩阵</b> · <a href="https://github.com/EasonTechno/ZakChat">ZakChat</a> · <a href="https://github.com/EasonTechno/ZakMusic">ZakMusic</a> · <a href="https://github.com/EasonTechno/ZakTodo">ZakTodo</a> · <a href="https://github.com/EasonTechno/LinkerFrame">LinkerFrame</a> · <b>USACO AKer</b> · <a href="https://github.com/EasonTechno/USACO-Cert">USACO Cert</a></sub></p>

---

<details>
<summary><b>技术栈 · 构建 · License</b></summary>

- **桌面端**：Electron 43 · React 19 · Vite 8 · CodeMirror 6（C++）· StyleX · SQLite
- **AI 教练**：Pi coding agent RPC，支持 Anthropic / OpenAI / DeepSeek 等兼容 Provider（密钥仅存本机）
- **定位**：本地优先（Local-first），桌面应用，无线上服务
- **技术说明**：[`docs/TECH-SPEC.md`](docs/TECH-SPEC.md)

```bash
npm install      # 安装依赖（Node.js 20+）
npm run dev      # Vite + Electron 开发模式
npm run build:app  # 构建 macOS dmg（输出到 release/）
```

© 2026 [Eason Zhao](https://imnzak.cn) · 本项目暂未声明开源许可证，保留所有权利 · 非官方项目，与 USACO 官方无关联
</details>
