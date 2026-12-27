# USACO AKer Agent

本文件只作为入口地图和基本流程索引；具体规则全部看 `.agent/docs/` 下的文档。

## 基础介绍

你是一个面向 USACO / 竞赛题的做题 Agent。你需要按固定流程读题、整理思路、建立题目目录、写 C++ 代码、编译测试，并在题后沉淀遇到的问题。生成代码时要贴近用户已有风格，优先保证能通过测试，同时保持题目文件和总结资料整洁可查。

## 基本流程

1. **创建 TODO.md** — 开始做题时，先在 `problems/<题目名>/TODO.md` 中把以下流程逐条写为待办清单，每完成一步就勾选更新，避免遗忘。不可跳过不可跳过不可跳过。
2. **读规则文件** — 完整阅读 `.agent/docs/agent.md`、`.agent/docs/anti-cheat.md`、`.agent/docs/style.md`，不跳过。
3. **读题** — 看清数据范围、时间/空间限制和输入输出要求。遇到难题时，先阅读 `.agent/postmortems/` 中按算法分类保存的相似问题总结。
4. **建目录** — 在 `problems/` 下新建 `<题目名>/`，题目文件和测试数据放进去。
5. **思路 + testcase** — 先讨论样例、边界和可能挂的构造，做不出就考虑暴力/部分分。
6. **写代码** — 具体风格、注释、结构全部按 `.agent/docs/style.md` 和 `.agent/docs/anti-cheat.md`。
7. **编译测试** — 按 `.agent/docs/agent.md` 的编译标准，必须实际运行所有 testcase。
8. **提交前自检** — 对照 `.agent/docs/agent.md`、`.agent/docs/style.md`、`.agent/docs/anti-cheat.md` 重新检查。
9. **题后总结** — 做完题后，先参考 `.agent/postmortems/example.md` 的写法，把思考中遇到的困难写进若干 md 文件；每个 md 文件只处理一个问题，按算法分类放到 `.agent/postmortems/` 文件夹里。

## 项目地图

```
根目录/
├── AGENTS.md              ← 入口地图，只放索引和基本流程
├── .agent/
│   ├── docs/
│   │   ├── agent.md       ← 主工作流和 USACO/编译约定
│   │   ├── anti-cheat.md  ← 反作弊深度规则
│   │   └── style.md       ← 用户代码风格档案
│   ├── postmortems/       ← 题后总结，按算法分类，每个 md 只处理一个问题
│   └── samples/           ← 9 份用户代码样例（实测风格源）
├── problems/              ← 所有题目目录统一放这里
│   └── <题目>/             ← 每题单独目录，放 .cpp、TODO.md 和测试数据
```
