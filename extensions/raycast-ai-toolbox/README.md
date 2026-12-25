# Raycast AI Toolbox

一个轻量的 Raycast 扩展：用**你自己的 API Key**直连 DeepSeek（或任何 OpenAI 兼容端点）进行多轮流式对话。

- ✅ 不依赖 Raycast Pro
- ✅ 不依赖 Raycast 内置 AI（全部走自有 `fetch`）
- ✅ `@raycast/api` v2，官方原生 `List` / `List.Item.Detail`
- ✅ 兼容 macOS + Windows
- ✅ 基于 [Pocket AI](https://github.com/edliuustc/pocket-ai-raycast)（MIT）裁剪改造，见 `NOTICE`

## 功能（当前版本）

连续多轮对话、流式输出、复制回答、停止生成、新建对话、重新生成、Markdown 展示、本地聊天历史、`reasoning_content` 与最终回答分离、超时与主动取消、错误分级提示。

## 配置（Raycast Preferences）

| 配置项 | 类型 | 说明 |
|---|---|---|
| API Key | password | 由 Raycast 安全存储，不写入源码 / LocalStorage / 历史 |
| Base URL | textfield | 默认 `https://api.deepseek.com/v1`，自动归一化 |
| Model ID | textfield | 填写你账户实际可用的模型 id（如 `deepseek-chat` / `deepseek-reasoner`） |
| Temperature | textfield | 可选，0–2 |
| System Prompt | textfield | 可选 |
| Max Context Turns | textfield | 上下文保留轮数，默认 10 |
| Request Timeout | textfield | 秒，默认 120 |

> DeepSeek 会下线旧模型 id，请填**当前有效**的 Model ID，不要依赖内置预设。

## 开发 / 运行

需要 [Raycast](https://www.raycast.com/) 及其 `ray` CLI（在 Raycast 设置中“将 ray 添加到 PATH”）。

```bash
npm install

# macOS / 本地开发（热重载）
npm run dev          # ray develop

# 质量校验
npm run typecheck    # tsc --noEmit
npm run lint         # ray lint
npm test             # node --test（SSE / URL / provider / conversation）

# 打包构建
npm run build        # ray build -e dist
```

将本目录作为 Raycast 扩展加载：`ray develop` 会自动注册开发版命令；正式安装见 Raycast Store 发布流程。

## Windows 兼容性

源码不含任何 macOS 专属依赖（无 `run-applescript` / AppleScript）。
所有快捷键均提供 `macOS` 与 `Windows` 两套定义，网络层使用标准
`fetch` + `AbortSignal`，因此理论上跨平台。
Windows 实际运行需在 Windows 版 Raycast 中执行 `ray develop` / `ray build` 验证（见 CHANGELOG「已验证/未验证」）。

## 安全说明

- API Key 只存在于 Raycast 加密的密码型 Preference 中。
- 聊天历史（LocalStorage）只保存 query / answer / reasoning / model / status，绝不包含密钥。

## 真实 DeepSeek 冒烟测试（Stage 1）

> 状态：✅ 已用本地 Key 对真实 `api.deepseek.com` 跑通 `npm run smoke`，8/8 通过（输出脱敏）。

真实接口测试**必须由用户在本地完成**；密钥只能通过环境变量或 `.smoke.env`（已 gitignore）提供，**切勿粘贴到聊天**。脚本复用 `src/lib` 真实代码，逐项验证：API Key 读取、Base URL、Model ID、单轮、SSE 流式、多轮上下文、主动停止、错误映射，输出**全程脱敏**，密钥不打印、不写日志、不写 LocalStorage。

```bash
# 无凭据连通/错误探测（安全，可在 CI/本地直接跑）
npm run smoke:probe

# 完整真实测试（需要你的有效 Key）
cp .smoke.env.example .smoke.env   # 编辑填入 DEEPSEEK_API_KEY / DEEPSEEK_MODEL
npm run smoke
```

Raycast 内的等价手测：命令「AI Chat」→「配置 Provider」填 Key/Model → 依次验证发送、流式、追问保留上下文、停止、错误提示。

## 许可证

MIT。版权归属与第三方来源声明见 `LICENSE` 与 `NOTICE`。
