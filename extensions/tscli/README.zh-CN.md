# tscli-raycast

> 基于 [tscli](https://github.com/jaxxstorm/tscli)（Tailscale API CLI）的 Raycast Tailscale 管理扩展，功能逐条对标 Raycast 官方 Tailscale 扩展。

[English](README.md) · **简体中文**

[![CI](https://github.com/skyjia/tscli-raycast/actions/workflows/ci.yml/badge.svg)](https://github.com/skyjia/tscli-raycast/actions/workflows/ci.yml)
[![PR conventions](https://github.com/skyjia/tscli-raycast/actions/workflows/pr-conventions.yml/badge.svg)](https://github.com/skyjia/tscli-raycast/actions/workflows/pr-conventions.yml)

*本 README 同时面向最终用户与贡献者（人类或 AI）。用户：从"项目背景"与"使用前提"读起。贡献者：请读 [CLAUDE.md](CLAUDE.md)（英文规范版）与下方"开发者与 AI"。*

仓库：<https://github.com/skyjia/tscli-raycast>。文档中出现的 `<your-tailnet>.ts.net` / `<user-relay-email>` 为刻意脱敏的占位符，真实值仅存在于本机 `~/.tscli.yaml`，不入仓库。

## 项目背景

Raycast 官方 [Tailscale 扩展](https://github.com/raycast/extensions/tree/aac55db85d95e345886a7f5b331f9f36ff1fbcc3/extensions/tailscale) 的底层实现是 **spawn 本机 `tailscale` 命令行工具**（与本地 `tailscaled` / Tailscale for Mac 守护进程通信）。这要求本机运行官方 Tailscale 客户端且 CLI 可用。

但某些环境下 `tailscale` CLI 不可用——典型场景是 **本机 Tailscale 连接由 Surge 托管**的 Mac（Surge 的隧道模块接管了连接面，系统里没有可驱动的官方 `tailscale` CLI 会话）。此时官方扩展整体失效。

本项目改为通过 **tscli**（一个 Tailscale **HTTP API** 的命令行客户端）取数与执行管理动作，摆脱对本机 tailscale 守护进程的依赖。每个 Raycast 命令都是对本地 `tscli` 子进程的一层薄封装（`tscli … -o json` → 解析 → 渲染）。

## 目标

1. **功能清单对标官方扩展**——命令、小组件、菜单栏、动作、偏好项逐条对照，登记在[功能对照表](docs/COMPARISON.md)中，这是本项目的权威需求基线与活文档。
2. **跟踪 tscli 能力**——本项目能力上限 = tscli 能力上限；上游演进按 [ADR-0006](docs/adr/0006-tracking-alignment-baseline.md) 持续跟进。
3. **不假装能做不到**——依赖本地守护进程的能力（Connect/Disconnect、Netcheck、启用 Exit Node）API 路线不可达，明确标 ❌ 并说明原因，不做误导性兼容。
4. **发挥 API 路线的增量价值**——官方扩展没有的 tailnet 管理能力（ACL/Policy、DNS、Auth Keys、用户、Webhook、OAuth App、多 tailnet 切换）。

## 关键差异速览

| 维度 | 官方 Tailscale 扩展 | 本项目 |
|---|---|---|
| 数据来源 | 本机 `tailscale` CLI（本地守护进程） | 本机 `tscli` 子进程（Tailscale SaaS API） |
| 适用前提 | Tailscale for Mac / tailscale CLI 可用 | tscli + Tailscale API Key（或 OAuth），与本机连接方式无关 |
| 本机连接控制 | up/down/exit-node/accept-dns 均可 | ❌ 不可达（由 Surge 等连接管理者负责） |
| Tailnet 管理 | 无（仅查看设备） | ➕ ACL/DNS/Keys/Users/Webhooks 等 |
| "在线"判定 | 本地实时状态 | API `connectedToControl` / `lastSeen`，分钟级延迟 |
| 写安全 | — | ➕ Write Protection（默认开启，fail-closed） |
| Surge 数据面 | — | ➕ 可选的本机 P2P/中继/延迟徽标（只读） |

## 使用前提

- macOS + [Raycast](https://www.raycast.com/)
- `brew install tscli`（或其他方式安装，≥ 0.12.0）
- 已配置 tscli：`tscli config setup`，或环境变量 `TAILSCALE_API_KEY` / `TAILSCALE_TAILNET`（见 tscli README）
- 扩展本身**不存储任何凭据**——完全复用 tscli 的配置（[ADR-0005](docs/adr/0005-credentials-and-tailnet-context.md)）
- 管理功能需授予对应的 Tailscale OAuth scope（[API-SCOPES.md](docs/API-SCOPES.md)）。写操作默认被 Write Protection 拦截，需手动关闭后才放行。

## 开发

```bash
npm install
npm run icons      # 重生成 assets/*.png（零依赖生成器）
npm run dev        # ray develop —— 热重载挂到本机 Raycast
npm run build      # ray build
npm run lint       # ray lint
npx tsc --noEmit   # 类型检查
```

## 开发者与 AI

**先读 [CLAUDE.md](CLAUDE.md)（英文规范版）**——它是上手锚点：架构、已核实的 tscli/API 行为（"Ground truth"）、Raycast 平台陷阱、刻意非目标。项目所需的一切都在该文件及其链接的文档里，无需聊天历史；切换工具/模型或重开会话后上下文均可重建。

要点：

- **技术栈：** `@raycast/api` 2.17.1 + TypeScript，Node ≥ 22.22.2；`ray build/develop/lint` 工具链。命令入口 `src/<name>.tsx`，小组件 `src/widgets/<name>.tsx`（manifest `name` = 文件名）。
- **单一数据通道（[ADR-0003](docs/adr/0003-tscli-only-data-channel.md)，硬规则）：** 一切 Tailscale 读写经 `src/api/tscli.ts`（argv 数组 spawn `tscli … -o json`、TTL 缓存 + 在途去重、统一 `TscliError` 模型）。禁止直连 Tailscale HTTP API——能力缺口在 [COMPARISON.md](docs/COMPARISON.md) 记 ❌，不绕行。Surge 数据面（`src/api/surge.ts`）是唯一另一处 spawn：只读、opt-in、命令面钉死（[ADR-0007](docs/adr/0007-surge-local-dataplane-channel.md)）。
- **Write Protection（FR-C5，fail-closed）：** 每个适配层写函数 spawn 前必须 `await assertWritable()`；默认开启。破坏性操作另走 `confirmAlert`。
- **隐私：** 禁止提交真实标识（tailnet DNS 名、账号邮箱、设备列表、探针 token）——文档用占位符。禁止记录凭据（`tscli --debug` 会明文 dump Authorization 头）。
- **验证（无测试框架）：** `npx tsc --noEmit` + `npm run build` + `npm run lint`，外加只读真机探针（`tscli … -o json`）与 esbuild-stub 适配层冒烟（配方见 CLAUDE.md）。任何增删/改动命令或其语义的 PR 须同 PR 更新 COMPARISON.md（[ADR-0006](docs/adr/0006-tracking-alignment-baseline.md)）。GitHub Actions 在每个 PR 上强制执行：`ci.yml` 跑类型检查/构建/lint 门禁，`pr-conventions.yml` 检查 COMPARISON 同步、提交密钥、英文文档/代码。
- **任务 runbook：** [`runbooks/`](runbooks/README.md) 中的工具无关纯 Markdown 流程（verify-adapter、cut-release、tscli-upgrade），任何 AI 工具或人均可用。[`AGENTS.md`](AGENTS.md) 为跨工具入口。

## 文档地图

英文为默认且规范的文档语言。`README.zh-CN.md` 是面向最终用户保留的中文翻译；面向 AI/工程师的文档仅有英文版。

| 文档 | 内容 |
|---|---|
| [CLAUDE.md](CLAUDE.md) | AI/工程师上手：架构、命令、已核实行为、平台陷阱 |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | 目标/非目标、功能与非功能需求、里程碑、风险 |
| [docs/COMPARISON.md](docs/COMPARISON.md) | **功能对照表**：官方 ↔ 本项目 ↔ tscli，逐条状态 |
| [docs/API-SCOPES.md](docs/API-SCOPES.md) | 每个功能所需的 OAuth scope ID、当前授权集、诊断规则 |
| [docs/adr/](docs/adr/) | 架构决策记录（7 条），索引见 [ADR README](docs/adr/README.md) |
| [docs/upstream-issues.md](docs/upstream-issues.md) | tscli 上游 issue 草稿（已核实的缺口） |
| [CHANGELOG.md](CHANGELOG.md) | 发布历史 |
| [RELEASE.md](RELEASE.md) | SemVer 版本管理与发布流程（基线 `v1.0.0`） |
| [runbooks/](runbooks/README.md) | 工具无关的任务 runbook：verify-adapter、cut-release、tscli-upgrade |
| [AGENTS.md](AGENTS.md) | 跨工具 AI 入口（指向 CLAUDE.md + runbook） |

## 基线

对照与跟踪的固定基线（更新基线须同步更新对照表与 ADR）：

- 官方扩展：`raycast/extensions` commit `aac55db85d95e345886a7f5b331f9f36ff1fbcc3`（`extensions/tailscale`）
- tscli：`v0.12.0`
- Tailscale API：以 tscli 所封装的 API 为准

## 目录结构

```
tscli-raycast/
├── README.md / README.zh-CN.md / CHANGELOG.md
├── CLAUDE.md                 # AI/工程师上手锚点
├── docs/                     # REQUIREMENTS / COMPARISON / API-SCOPES / adr / upstream-issues
├── package.json              # 单扩展 manifest（name: "tscli"，ADR-0002）
├── assets/                   # 原创图标（scripts/make-icons.mjs；不用官方美术资产）
├── scripts/make-icons.mjs    # 零依赖 PNG 生成器（npm run icons）
└── src/
    ├── <command>.tsx         # 命令入口（ray build 约定：直接放 src/ 下）
    ├── widgets/              # 小组件入口（必须在 src/widgets/ 下）
    ├── api/
    │   ├── tscli.ts          # 唯一 tscli 适配层（spawn/JSON/缓存/错误模型/tailnet 上下文）
    │   └── surge.ts          # 唯一 surge-cli 通道（只读、opt-in，ADR-0007）
    ├── components/           # 共享视图与表单
    ├── lib/                  # 格式化、路径、助手
    └── types.ts              # 域模型（防御性 normalize）
```

## 反馈与贡献

- **报 bug / 提功能：** 在 Raycast 运行 **Report Issue / Feedback** 命令。它生成一份*脱敏*的诊断上下文（扩展/tscli/Raycast/OS 版本、Write Protection 与 Surge 状态、错误 kind + 净化命令），可直接复制粘贴到 GitHub issue。**不会自动上报**，且不含真实标识（tailnet 名、设备 ID/名、IP、邮箱、密钥/token）。每个错误视图也有 "Report Issue / Feedback" 动作，替你捕获出错处的上下文。
- **原始日志：** 错误视图的 "Copy Error" 与 doctor 的 "Copy All Diagnostics" 提供完整本机细节，*可能*含真实标识——贴到公开 issue 前请手动脱敏。切勿分享 API key 或 token。
- **GitHub 模板：** bug/功能 issue 表单与 PR 模板引导贡献；PR 清单与项目规则一致（同 PR 更新 COMPARISON.md、新决策写 ADR、写操作 `assertWritable` + `confirmAlert`、单一 tscli 通道、英文文档、不含真实标识）。

## 许可证

采用 **MIT 许可证**——见 [LICENSE](LICENSE)。Copyright (c) 2026 Sky Jia。

你可以自由使用、复制、修改、合并、发布、分发、再许可及销售本软件的副本，唯一条件是在所有副本或重要部分中保留上述版权声明与本许可声明。本软件按"原样"提供，不附带任何形式的担保；作者不对因使用本软件产生的任何索赔或损害承担责任。

扩展图标为 `scripts/make-icons.mjs` 生成的原创美术资产——不使用任何 Tailscale 或 Raycast 官方美术资产。manifest name `tscli` 与标题 "Tailscale (tscli)" 的取意在于避免与官方扩展混淆。"Tailscale" 是 Tailscale Inc. 的商标；本项目为独立社区扩展，与 Tailscale Inc. 或 Raycast 无关联、未获其背书。
