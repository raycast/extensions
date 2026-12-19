# Changelog

本项目基于 Pocket AI（MIT）裁剪改造。差异记录如下。

## V0.1（核心 + 测试）

### 新增 / 改造
- `package.json`：仅保留两个命令 `chat` / `configure`；preferences 精简为 apiKey/password、baseUrl、model、temperature、systemPrompt、maxContext、timeout。
- `src/lib/url.ts`：改编自 Pocket `tools.ts` 的 `normalizeBaseUrl`/`completionUrl`，默认 DeepSeek `/v1`。
- `src/lib/sse.ts`：改编自 Pocket `stream.ts` 的 `readCompletionStream`，新增 `reasoning_content` 分离解析，拆分出可测的 `parseChunk` / `createSSEAccumulator` / `readSSE`。
- `src/lib/signals.ts`：新增，兼容无 `AbortSignal.any`/`timeout` 的运行时的信号组合与超时。
- `src/lib/provider.ts`：改编自 Pocket 的请求 + 错误映射（`providerError`），原生 `fetch`，支持流式 / 非流式 JSON 兜底、取消、超时；新增可选 `fetchModels`。
- `src/lib/conversation.ts`：改编自 Pocket `session.ts`，仅重发最终答案、按 maxTurns 窗口裁剪、排除 reasoning。
- `src/lib/storage.ts`：聊天历史持久化（LocalStorage，非敏感字段）。
- `src/chat.tsx`：由 Pocket `tool-command.tsx`（834 行）大幅简化为单视图聊天，保留流式 Detail、40ms 节流、AbortController 取消、复制/停止/新建/重新生成、跨平台快捷键。
- `src/configure.ts`：`openExtensionPreferences()`。
- `tests/`：SSE、URL、provider（错误/取消/超时/鉴权头/非流式）、conversation。

### 删除（相对 Pocket AI）
- OpenClaw、Hermes、Remote Agent 后端与 `src/lib/agents/*`、`src/components/remote-agent-view.tsx`、`backend-menu.tsx`。
- Tools Registry / 自定义命令：`src/lib/tools.ts`、`src/lib/agent-*`、`create-command.tsx`、`manage-tools.tsx`、`custom-tool.tsx`、`tool-editor.tsx`、`settings-view.tsx`、`agent-settings.tsx`。
- 其他无关功能：`dictionary.tsx`、`translator.tsx`、`polisher.tsx`。
- 依赖：`@openclaw/gateway-client`、`@openclaw/gateway-protocol`（及任何 AppleScript 依赖，本项目不引入）。

## V0.2

### Stage 1 — 真实 DeepSeek 冒烟测试脚手架
- 新增 `scripts/smoke.ts`：复用真实 `src/lib` 模块，逐项验证 API Key 读取 / Base URL / Model ID / 单轮 / SSE 流式 / 多轮上下文 / 主动停止 / 错误映射；输出全程脱敏，密钥不打印、不写日志、不写 LocalStorage。
- 新增 npm 脚本 `smoke`、`smoke:probe`；`.smoke.env.example`；`.gitignore` 忽略 `.smoke.env` / `.env`。
- 已在 macOS 用用户本地 Key 跑通 `npm run smoke`，对真实 `api.deepseek.com` **8/8 全过**：Key 读取（脱敏 `••••a95b` len=35）、Base URL、Model 自动发现（`deepseek-v4-pro`，共 2 个）、单轮、SSE 增量流式（实测 369 个增量事件：content=69 / reasoning=300）、多轮上下文（正确返回被引用值 4217）、主动停止（在 3 个 token 处中断）、真实 HTTP 401 错误映射。全程密钥不打印、不写日志、不写 LocalStorage。

### Stage 2 — 多会话历史（P0）
- 新增 `src/lib/kv.ts`（KV 抽象）、`src/lib/session-repo.ts`（会话仓储：新建/切换/删除/自动标题/最近优先/上限/重启恢复，可注入时钟与 id 以便测试）。
- `src/types.ts` 新增 `Session` / `SessionSummary`（不含任何密钥字段）。
- `src/lib/storage.ts` 重写为 Raycast LocalStorage ↔ 仓储的接线层，移除旧单历史函数。
- `src/chat.tsx` 改造为多会话：右上角 `List.Dropdown` 切换会话，动作含新建/删除当前/复制完整对话；首条提问自动生成标题；空闲时持久化到当前会话；挂载时恢复最近会话。
- 上限：会话 ≤ 50（超出删除最旧 blob），每会话轮次 ≤ 100（超出裁剪）。
- 新增 `tests/session-repo.test.ts`（9 项）。V0.1 的 29 项测试保持通过，合计 38。

### Stage 3 — 动态模型获取（P0）
- 新增 `src/lib/models.ts`：`resolveModel`（优先级 下拉选择 > 手动 Preferences > 首个获取到的模型）、`modelOptions`（保证手动/当前模型始终出现、去重、标注"手动配置"）。
- `src/chat.tsx` 接入 `fetchModels`：模型下拉（searchBarAccessory），250ms 防抖加载，加载失败在行内与下拉内显示**具体原因**，并保留"刷新模型列表"动作；获取失败时仍可正常对话（回退手动 Model）。
- 不硬编码过时模型；Model ID 仍以 Preferences 文本项为准的可选手动配置。
- 新增 `tests/models.test.ts`（3 项），合计 41 项测试通过。

### Stage 4 — 交互体验优化（P1，随本阶段一并落地）
- 复制完整对话（Markdown 拼接 + 复制快捷键）、复制单条回答、重新生成、停止、新建/切换会话、空状态/错误状态/模型获取失败提示；流式期间选中项跟随到最新回答。

### Stage 5 — Windows 兼容性（P1，仅代码层）
- 静态审查：源码无 `run-applescript` / AppleScript / `child_process` / `process.platform` 等 macOS 专属逻辑；`platforms: ["macOS","Windows"]`。
- 仅使用跨平台 API：Raycast（`Clipboard`/`LocalStorage`/`getPreferenceValues`/`openExtensionPreferences`/`showToast`）+ 标准 `fetch`/`ReadableStream`/`TextDecoder`/`AbortSignal`（含无 `AbortSignal.any/timeout` 时的手写兜底）/`Intl`/`crypto.randomUUID`（含兜底）。
- **未在真实 Windows 设备验证**（本机仅 macOS）。`ray develop` / `ray build` / 真实请求 / 快捷键 / 剪贴板在 Windows 的真机通过情况标记为 PENDING，需用户在 Windows Raycast 上执行 `npm run dev` 与 `npm run build` 后回报。

## 已验证 / 未验证（诚实记录）

- 已验证（macOS, node v26.7.0, @raycast/api 2.17.1）：
  - `npm install` 成功（242 包；esbuild 已批准并 rebuild）。
  - `tsc --noEmit` 通过（0 error）。
  - `eslint src tests` 通过（0 error / 0 warning）。
  - `node --import tsx --test` 通过：**41/41**（url 7、sse 8、provider 8、conversation 5、session-repo 9、models 3，含各阶段新增测试，V0.1 的 29 项保持通过）。
  - `ray build -e dist -o dist` 成功（exit 0；Stage 1/2/3/4 各阶段后均重新构建通过），产出 dist/chat.js、dist/configure.js、dist/package.json、dist/plugin.json。
  - **Raycast 内 UI 手测（#2）已由用户在真实 GUI 通过**：命令加载、单轮流式、多轮上下文（答出 4217）、停止生成、复制（正文不含推理）、新建会话(⌘N)/切换会话(⌘J)/删除会话、重启恢复最近会话、动态模型下拉、查看推理。过程中发现并修复 2 个缺陷：① `<List>` 缺 `isShowingDetail` 导致回答不显示；② `Action.Pick` 在 @raycast/api 2.17.1 不存在 + 新建会话应为 ⌘N（改推送式 SessionPicker）。提交 `a8708d6`、`5906098`。
- 未验证：Windows 实际运行（本机仅 macOS）。代码层面已保证无 macOS 专属依赖（无 AppleScript / run-applescript），跨平台快捷键齐备。
- ✅ **真实联网验证已完成**：用用户本地 Key 对真实 `api.deepseek.com` 跑通 `npm run smoke`（8/8），认证类成功路径为真实调用、非 mock；密钥输出全程脱敏。
  - **品牌图标（#5）已完成并在 Raycast GUI 确认显示**：`scripts/gen-icon.cjs` 生成 512×512 圆角蓝底 + 白色对话气泡 + 三点 + 右上星芒（纯 Node，无外部依赖），文件置于 `assets/icon.png`。根因修复：Raycast 会自动在 `icon` 引用前加 `assets/`，故 package.json 须写裸文件名 `"icon": "icon.png"`（此前写成 `assets/icon.png` 导致找 `assets/assets/icon.png` 而虚线，macOS/Windows 均复现）。提交 `150503f`。
- ⏳ 尚未完成：Windows 真机（见 Stage 5）、发布到 Store。
