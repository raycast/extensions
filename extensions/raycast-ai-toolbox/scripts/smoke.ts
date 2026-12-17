// Real-provider smoke test. Uses the ACTUAL library modules (url / provider /
// conversation / sse) so it validates the shipping code path.
//
// SAFETY:
//  - The API key is read only from environment variables or a gitignored
//    .smoke.env file. It is NEVER printed, logged, or written to LocalStorage.
//  - Run locally; do not paste the key into chat.
//
// Usage:
//   DEEPSEEK_API_KEY=sk-... DEEPSEEK_MODEL=deepseek-chat \
//     node --import tsx scripts/smoke.ts
//   node scripts/smoke.ts --no-auth     # connectivity + error mapping only

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { normalizeBaseUrl, completionUrl } from "../src/lib/url";
import {
  streamChatCompletion,
  fetchModels,
  ProviderError,
} from "../src/lib/provider";
import { buildMessages } from "../src/lib/conversation";

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}
const results: Check[] = [];
function record(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail });
  const mark = pass ? "PASS" : "FAIL";
  console.log(`[${mark}] ${name} — ${detail}`);
}

function loadEnvFile(): void {
  const file = join(process.cwd(), ".smoke.env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    const [, key, raw] = m;
    const val = raw.replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

function maskKey(key: string): string {
  if (!key) return "(empty)";
  if (key.length <= 8) return `••••${key.slice(-2)}`;
  return `••••${key.slice(-4)} (len=${key.length})`;
}

loadEnvFile();
const noAuth = process.argv.includes("--no-auth");
const apiKey = (
  process.env.DEEPSEEK_API_KEY ||
  process.env.RAYCAST_DEEPSEEK_API_KEY ||
  ""
).trim();
const baseUrlRaw = (
  process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1"
).trim();
let model = (process.env.DEEPSEEK_MODEL || "").trim();
const timeoutMs = Number(process.env.DEEPSEEK_TIMEOUT || 30) * 1000;

async function main(): Promise<void> {
  // Check 2 — Base URL normalization + endpoint construction.
  let baseUrl = "";
  try {
    baseUrl = normalizeBaseUrl(baseUrlRaw);
    record(
      "Base URL 归一化",
      true,
      `base=${baseUrl} completion=${completionUrl(baseUrlRaw)}`,
    );
  } catch (error) {
    record(
      "Base URL 归一化",
      false,
      error instanceof Error ? error.message : String(error),
    );
    return finish();
  }

  // Check 1 — API key present (never printed).
  if (noAuth) {
    record("API Key 读取", true, "(--no-auth：使用无效 Key 探测错误路径)");
  } else {
    record("API Key 读取", apiKey.length > 0, maskKey(apiKey));
    if (!apiKey) {
      console.log(
        "\n缺少 API Key，无法进行认证类检查（模型/单轮/多轮/停止）。",
      );
      return finish();
    }
  }

  // Check 3 — Model ID (auto-discover via /models when not set).
  if (!model) {
    if (noAuth) {
      model = "deepseek-chat";
      record(
        "Model ID 有效",
        true,
        "(--no-auth：跳过 /models 自动发现，使用占位 deepseek-chat)",
      );
    } else {
      const ctrl = new AbortController();
      let discovered = "";
      let count = 0;
      let discoveryError = "";
      try {
        const models = await fetchModels({ apiKey, baseUrl }, ctrl.signal);
        count = models.length;
        discovered =
          models.find((m) => /chat/i.test(m.id))?.id ?? models[0]?.id ?? "";
      } catch (error) {
        discoveryError = error instanceof Error ? error.message : String(error);
      }
      if (discovered) model = discovered;
      record(
        "Model ID 有效",
        Boolean(discovered),
        discovered
          ? `自动选择 ${discovered}（共 ${count} 个）`
          : `未能自动确定模型：${discoveryError || "列表为空"}`,
      );
    }
  } else {
    record("Model ID 有效", true, `model=${model}`);
  }

  // Check 8 — error mapping (auth failure) against the real host.
  {
    const badKey = "sk-invalid-00000000";
    const ctrl = new AbortController();
    let got: { status?: number; message: string } | undefined;
    try {
      await streamChatCompletion(
        { apiKey: badKey, baseUrl, model: model || "deepseek-chat", timeoutMs },
        buildMessages([], "ping", { maxTurns: 10 }),
        { onContent: () => {}, onReasoning: () => {} },
        ctrl.signal,
      );
    } catch (error) {
      got =
        error instanceof ProviderError
          ? { status: error.status, message: error.message }
          : { message: error instanceof Error ? error.message : String(error) };
    }
    const looksAuthed = Boolean(got && /401|API Key|鉴权/i.test(got.message));
    record(
      "错误提示 (HTTP 401 映射)",
      looksAuthed,
      got ? `HTTP ${got.status ?? "?"}: ${got.message.slice(0, 80)}` : "无错误返回（异常，请检查）",
    );
  }

  if (noAuth) {
    console.log("\n--no-auth 模式：跳过认证类检查（单轮/多轮/流式/停止）。");
    return finish();
  }

  const cfg = {
    apiKey,
    baseUrl,
    model: model || "deepseek-chat",
    timeoutMs,
  };

  // Check 4/5 — single-turn + incremental SSE streaming.
  // Streaming is proven by observing >1 incremental SSE event; a reasoning
  // model may put most deltas in reasoning_content, so count both channels.
  {
    const ctrl = new AbortController();
    let answer = "";
    let reasoning = "";
    let contentCalls = 0;
    let reasoningCalls = 0;
    try {
      await streamChatCompletion(
        cfg,
        buildMessages([], "请用三句话介绍手冲咖啡的基本步骤。", { maxTurns: 10 }),
        {
          onContent: (t) => {
            answer += t;
            contentCalls += 1;
          },
          onReasoning: (t) => {
            reasoning += t;
            reasoningCalls += 1;
          },
        },
        ctrl.signal,
      );
      record(
        "单轮对话",
        answer.trim().length > 0,
        `回答长度=${answer.trim().length}${reasoning ? `，reasoning 长度=${reasoning.length}` : ""}`,
      );
      const deltas = contentCalls + reasoningCalls;
      record(
        "SSE 流式输出",
        deltas > 1,
        `增量事件数=${deltas}（content=${contentCalls}, reasoning=${reasoningCalls}）`,
      );
    } catch (error) {
      record("单轮对话", false, error instanceof Error ? error.message : String(error));
      record("SSE 流式输出", false, "上游请求失败");
    }
  }

  // Check 6 — multi-turn context (assistant answer must flow back in).
  {
    const ctrl = new AbortController();
    const history = buildMessages(
      [
        {
          id: 1,
          query: "请记住这个数字：4217。",
          answer: "好的，我记住了数字 4217。",
          reasoning: "",
          model: cfg.model,
          status: "complete",
        },
      ],
      "我刚才让你记住的数字是多少？只回答数字。",
      { maxTurns: 10 },
    );
    let answer = "";
    try {
      await streamChatCompletion(
        cfg,
        history,
        { onContent: (t) => { answer += t; }, onReasoning: () => {} },
        ctrl.signal,
      );
      record(
        "多轮上下文",
        answer.includes("4217"),
        `回答="${answer.trim().slice(0, 40)}"`,
      );
    } catch (error) {
      record("多轮上下文", false, error instanceof Error ? error.message : String(error));
    }
  }

  // Check 7 — active stop / cancellation.
  {
    const ctrl = new AbortController();
    let rejected = false;
    let contentBeforeStop = 0;
    try {
      const p = streamChatCompletion(
        cfg,
        buildMessages([], "请从 1 数到 200，每个数字单独一行。", { maxTurns: 10 }),
        {
          onContent: () => {
            contentBeforeStop += 1;
            if (contentBeforeStop === 3) ctrl.abort(); // stop after first tokens
          },
          onReasoning: () => {},
        },
        ctrl.signal,
      );
      await p;
    } catch (error) {
      rejected = ctrl.signal.aborted || /abort/i.test(String(error));
    }
    record(
      "主动停止请求",
      rejected,
      `停止前收到 token 数=${contentBeforeStop}`,
    );
  }

  finish();
}

function finish(): void {
  console.log("\n==================== 冒烟测试汇总 ====================");
  const passed = results.filter((r) => r.pass).length;
  console.log(
    `通过 ${passed}/${results.length}`,
    "(凭据已脱敏，未写入日志/LocalStorage)",
  );
  for (const r of results) {
    console.log(`  ${r.pass ? "✓" : "✗"} ${r.name}: ${r.detail}`);
  }
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((error) => {
  console.error("smoke 运行异常:", error instanceof Error ? error.message : error);
  process.exit(1);
});
