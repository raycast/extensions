// Raycast AI Toolbox — AI Chat command (multi-session).
// Streaming / cancel / throttle / reasoning separation adapted from Pocket AI
// (MIT). See NOTICE. Sessions are persisted via sessionRepo (never the key).

import {
  Action,
  ActionPanel,
  Clipboard,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChatMessage,
  Preferences,
  Session,
  SessionSummary,
  Turn,
  TurnStatus,
} from "./types";
import {
  ProviderConfig,
  fetchModels,
  streamChatCompletion,
  type ModelOption,
} from "./lib/provider";
import { normalizeBaseUrl } from "./lib/url";
import { buildMessages } from "./lib/conversation";
import { resolveModel, modelOptions } from "./lib/models";
import { deriveTitle } from "./lib/session-repo";
import { sessionRepo } from "./lib/storage";

interface Request {
  id: number;
  messages: ChatMessage[];
  provider: ProviderConfig;
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value || !value.trim()) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

async function fail(title: string, message?: string): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message });
}

function formatTime(ms: number): string {
  if (!ms) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function SessionPicker({
  summaries,
  activeId,
  onPick,
}: {
  summaries: SessionSummary[];
  activeId: string | undefined;
  onPick: (id: string) => void;
}) {
  return (
    <List navigationTitle="切换会话" searchBarPlaceholder="选择一个会话…">
      {summaries.map((s) => (
        <List.Item
          key={s.id}
          title={s.title}
          subtitle={`${s.turnCount} 轮 · ${formatTime(s.updatedAt)}`}
          icon={s.id === activeId ? Icon.Checkmark : Icon.Message}
          actions={
            <ActionPanel>
              <Action
                title="切换到此会话"
                icon={Icon.ArrowLeft}
                onAction={() => onPick(s.id)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function ChatCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const { push, pop } = useNavigation();
  const [session, setSession] = useState<Session | undefined>(undefined);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [summaries, setSummaries] = useState<SessionSummary[]>([]);
  const [query, setQuery] = useState("");
  const [request, setRequest] = useState<Request | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [showReasoning, setShowReasoning] = useState<Record<number, boolean>>(
    {},
  );
  const [selectedModel, setSelectedModel] = useState("");
  const [availableModels, setAvailableModels] = useState<ModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    undefined,
  );
  const [follow, setFollow] = useState(true);

  const controller = useRef<AbortController | undefined>(undefined);
  const nextId = useRef(0);
  const sessionRef = useRef<Session | undefined>(undefined);
  const turnsRef = useRef<Turn[]>([]);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  const maxTurns = parseNumber(preferences.maxContext, 10);
  const timeoutMs = parseNumber(preferences.timeout, 120) * 1000;

  // Effective model: explicit dropdown selection > manual Preference > first
  // fetched model. A failed /models fetch therefore never blocks chat.
  const effectiveModel = useMemo(
    () => resolveModel(selectedModel, preferences.model, availableModels),
    [selectedModel, preferences.model, availableModels],
  );

  const providerConfig = useMemo<ProviderConfig>(
    () => ({
      apiKey: preferences.apiKey ?? "",
      baseUrl: preferences.baseUrl ?? "https://api.deepseek.com/v1",
      model: effectiveModel,
      temperature: preferences.temperature?.trim()
        ? parseNumber(preferences.temperature, NaN)
        : undefined,
      timeoutMs,
    }),
    [preferences, timeoutMs, effectiveModel],
  );

  const baseUrlError = useMemo(() => {
    try {
      normalizeBaseUrl(providerConfig.baseUrl);
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }, [providerConfig.baseUrl]);

  const latestItemId = useMemo(() => {
    const t = turns.at(-1);
    if (!t) return undefined;
    if (t.answer) return `turn-${t.id}-answer`;
    if (t.error) return `turn-${t.id}-error`;
    if (t.status === "streaming") return `turn-${t.id}-waiting`;
    return `turn-${t.id}-query`;
  }, [turns]);

  // Follow the newest item while it streams; resume re-snaps to the end.
  useEffect(() => {
    if (follow) setSelectedItemId(latestItemId);
  }, [follow, latestItemId]);

  const refreshSummaries = useCallback(async () => {
    try {
      setSummaries(await sessionRepo.listSummaries());
    } catch {
      /* ignore */
    }
  }, []);

  // Optional model discovery via /models; failure keeps manual model usable.
  const loadModels = useCallback(async () => {
    const key = preferences.apiKey ?? "";
    const base = preferences.baseUrl ?? "https://api.deepseek.com/v1";
    if (!key.trim()) {
      setAvailableModels([]);
      setModelsError("");
      return;
    }
    const ctrl = new AbortController();
    setModelsLoading(true);
    setModelsError("");
    try {
      setAvailableModels(
        await fetchModels({ apiKey: key, baseUrl: base }, ctrl.signal),
      );
    } catch (error) {
      setModelsError(error instanceof Error ? error.message : String(error));
    } finally {
      setModelsLoading(false);
    }
  }, [preferences.apiKey, preferences.baseUrl]);

  useEffect(() => {
    const id = setTimeout(() => void loadModels(), 250);
    return () => clearTimeout(id);
  }, [loadModels]);

  // Resume the most recent session once on mount.
  useEffect(() => {
    let active = true;
    sessionRepo
      .ensureActive(providerConfig.model)
      .then((s) => {
        if (!active) return;
        setSession(s);
        setTurns(s.turns);
        nextId.current = s.turns.reduce((m, t) => Math.max(m, t.id), 0);
        return refreshSummaries();
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Persist the current session only when idle (avoid mid-stream thrash).
  useEffect(() => {
    if (loading || !session) return;
    sessionRepo
      .saveSession({ ...session, turns })
      .then(refreshSummaries)
      .catch(() => undefined);
  }, [session, turns, loading, refreshSummaries]);

  // Abort any in-flight request on unmount.
  useEffect(() => () => controller.current?.abort(), []);

  const persistCurrent = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur) return;
    try {
      await sessionRepo.saveSession({ ...cur, turns: turnsRef.current });
    } catch {
      /* ignore */
    }
  }, []);

  const finishTurn = useCallback(
    (
      id: number,
      status: TurnStatus,
      answer: string,
      reasoning: string,
      error?: string,
    ) => {
      setTurns((current) =>
        current.map((t) =>
          t.id === id ? { ...t, answer, reasoning, status, error } : t,
        ),
      );
    },
    [],
  );

  const send = useCallback(
    (text: string, replaceLast = false) => {
      const q = text.trim();
      if (!q) return;
      if (baseUrlError) {
        void fail("Base URL 配置错误", baseUrlError);
        return;
      }
      if (!providerConfig.apiKey.trim()) {
        void fail("请先配置 API Key", "在 Preferences 的密码项中填写。");
        return;
      }
      if (!providerConfig.model.trim()) {
        void fail("请先配置 Model ID", "填写你要使用的模型 id。");
        return;
      }
      if (
        providerConfig.temperature !== undefined &&
        !Number.isFinite(providerConfig.temperature)
      ) {
        void fail("Temperature 无效", "请填写 0-2 之间的数字，或留空。");
        return;
      }

      controller.current?.abort();

      const previous = replaceLast
        ? turns.slice(0, -1)
        : turns.map((t): Turn =>
            t.status === "streaming" ? { ...t, status: "stopped" } : t,
          );

      const messages = buildMessages(previous, q, {
        systemPrompt: preferences.systemPrompt,
        maxTurns,
      });
      const id = ++nextId.current;
      const model = providerConfig.model.trim();

      setTurns([
        ...previous,
        {
          id,
          query: q,
          answer: "",
          reasoning: "",
          model,
          status: "streaming",
        },
      ]);
      setQuery("");
      setLoading(true);
      setRequest({ id, messages, provider: { ...providerConfig } });

      // Auto-title a fresh session from its first question.
      if (session && previous.length === 0 && session.title === "新对话") {
        setSession({ ...session, title: deriveTitle(q), model });
      } else if (session && session.model !== model) {
        setSession({ ...session, model });
      }
    },
    [
      baseUrlError,
      maxTurns,
      preferences.systemPrompt,
      providerConfig,
      session,
      turns,
    ],
  );

  // Run the streaming request whenever a new request is enqueued.
  useEffect(() => {
    if (!request) return;
    const abort = new AbortController();
    controller.current = abort;
    let active = true;
    let answer = "";
    let reasoning = "";
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      if (!active) return;
      setTurns((current) =>
        current.map((t) =>
          t.id === request.id ? { ...t, answer, reasoning } : t,
        ),
      );
    };
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        flush();
      }, 40);
    };

    streamChatCompletion(
      request.provider,
      request.messages,
      {
        onContent: (token) => {
          answer += token;
          schedule();
        },
        onReasoning: (token) => {
          reasoning += token;
          schedule();
        },
      },
      abort.signal,
    )
      .then(() => {
        if (active) finishTurn(request.id, "complete", answer, reasoning);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (abort.signal.aborted) {
          finishTurn(request.id, "stopped", answer, reasoning);
        } else {
          finishTurn(
            request.id,
            "error",
            answer,
            reasoning,
            error instanceof Error ? error.message : String(error),
          );
        }
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      abort.abort();
      if (timer) clearTimeout(timer);
    };
  }, [request, finishTurn]);

  const stop = useCallback(() => {
    controller.current?.abort();
    setTurns((current) =>
      current.map((t): Turn =>
        t.status === "streaming" ? { ...t, status: "stopped" } : t,
      ),
    );
    setLoading(false);
  }, []);

  const newSession = useCallback(async () => {
    controller.current?.abort();
    await persistCurrent();
    const s = await sessionRepo.createSession(providerConfig.model);
    setSession(s);
    setTurns([]);
    setQuery("");
    setRequest(undefined);
    setLoading(false);
    setShowReasoning({});
    nextId.current = 0;
    setFollow(true);
    await refreshSummaries();
  }, [persistCurrent, providerConfig.model, refreshSummaries]);

  const switchSession = useCallback(
    async (id: string) => {
      if (!id || id === sessionRef.current?.id) return;
      controller.current?.abort();
      await persistCurrent();
      const s = await sessionRepo.getSession(id);
      if (!s) {
        await refreshSummaries();
        return;
      }
      setSession(s);
      setTurns(s.turns);
      setRequest(undefined);
      setLoading(false);
      setShowReasoning({});
      nextId.current = s.turns.reduce((m, t) => Math.max(m, t.id), 0);
      setFollow(true);
      await sessionRepo.setActiveId(id);
      await refreshSummaries();
    },
    [persistCurrent, refreshSummaries],
  );

  const deleteCurrent = useCallback(async () => {
    const id = sessionRef.current?.id;
    if (!id) return;
    controller.current?.abort();
    const { nextActiveId } = await sessionRepo.deleteSession(id);
    if (nextActiveId) {
      const s = await sessionRepo.getSession(nextActiveId);
      setSession(s ?? undefined);
      setTurns(s?.turns ?? []);
      nextId.current = s ? s.turns.reduce((m, t) => Math.max(m, t.id), 0) : 0;
    } else {
      const s = await sessionRepo.createSession(providerConfig.model);
      setSession(s);
      setTurns([]);
      nextId.current = 0;
    }
    setRequest(undefined);
    setLoading(false);
    setShowReasoning({});
    setFollow(true);
    await refreshSummaries();
  }, [providerConfig.model, refreshSummaries]);

  const last = turns.at(-1);
  const canStop = loading && !query.trim();
  const lastAnswer = last?.answer;
  const transcript = turns
    .map((t) => `## 你\n\n${t.query}\n\n## AI\n\n${t.answer}`)
    .join("\n\n---\n\n");

  const actions = (
    <ActionPanel>
      <Action
        title={canStop ? "停止生成" : turns.length ? "发送追问" : "发送给 AI"}
        icon={canStop ? Icon.Stop : Icon.Message}
        onAction={
          canStop
            ? stop
            : () => {
                if (query.trim()) send(query);
                else void fail("请在顶部输入框输入内容");
              }
        }
      />
      {lastAnswer ? (
        <Action.CopyToClipboard title="复制最终回答" content={lastAnswer} />
      ) : null}
      {transcript ? (
        <Action.CopyToClipboard
          title="复制完整对话"
          content={transcript}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      ) : null}
      {last && !loading ? (
        <Action
          title={last.status === "error" ? "重试上一条请求" : "重新生成回答"}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => send(last.query, true)}
        />
      ) : null}
      {latestItemId ? (
        <Action
          title={follow ? "暂停自动滚动" : "跳到最新并恢复"}
          icon={Icon.ArrowDown}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "l" },
            Windows: { modifiers: ["ctrl"], key: "l" },
          }}
          onAction={() => {
            const next = !follow;
            setFollow(next);
            if (next) setSelectedItemId(latestItemId);
          }}
        />
      ) : null}
      <Action
        title="新建会话"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() => void newSession()}
      />
      {summaries.length > 1 ? (
        <Action
          title="切换会话…"
          icon={Icon.List}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "j" },
            Windows: { modifiers: ["ctrl"], key: "j" },
          }}
          onAction={() =>
            push(
              <SessionPicker
                summaries={summaries}
                activeId={session?.id}
                onPick={(id) => {
                  void switchSession(id);
                  pop();
                }}
              />,
            )
          }
        />
      ) : null}
      {summaries.length > 1 && session ? (
        <Action
          title="删除当前会话"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={() => void deleteCurrent()}
        />
      ) : null}
      <Action
        title="使用剪贴板内容提问"
        icon={Icon.Clipboard}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "v" },
          Windows: { modifiers: ["ctrl", "shift"], key: "v" },
        }}
        onAction={async () => {
          const text = await Clipboard.readText();
          if (text?.trim()) send(text);
          else void fail("剪贴板为空");
        }}
      />
      <Action
        title={modelsLoading ? "正在加载模型列表…" : "刷新模型列表"}
        icon={Icon.List}
        onAction={() => void loadModels()}
      />
      <Action
        title="配置 Provider"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel>
  );

  const renderAnswer = (turn: Turn) => (
    <List.Section key={`ai-${turn.id}`} title="AI">
      {turn.reasoning && showReasoning[turn.id] ? (
        <List.Item
          id={`turn-${turn.id}-reasoning`}
          title="推理过程"
          detail={<List.Item.Detail markdown={turn.reasoning} />}
          icon={Icon.LightBulb}
          actions={actions}
        />
      ) : null}

      {turn.status === "streaming" && !turn.answer ? (
        <List.Item
          id={`turn-${turn.id}-waiting`}
          title="等待首字…"
          icon={Icon.Dot}
          actions={actions}
        />
      ) : null}

      {turn.error ? (
        <List.Item
          id={`turn-${turn.id}-error`}
          title="请求失败"
          subtitle={turn.error}
          detail={<List.Item.Detail markdown={turn.error} />}
          icon={Icon.ExclamationMark}
          actions={actions}
        />
      ) : null}

      {turn.status === "stopped" && !turn.answer ? (
        <List.Item
          id={`turn-${turn.id}-stopped`}
          title="已停止生成"
          icon={Icon.Stop}
          actions={actions}
        />
      ) : null}

      {turn.answer ? (
        <List.Item
          id={`turn-${turn.id}-answer`}
          title={turn.model || "AI"}
          accessories={
            turn.reasoning
              ? [{ text: showReasoning[turn.id] ? "隐藏推理" : "查看推理" }]
              : []
          }
          detail={
            <List.Item.Detail
              markdown={turn.answer}
              isLoading={turn.status === "streaming"}
            />
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="复制此回答"
                content={turn.answer}
              />
              {turn.reasoning ? (
                <Action
                  title={
                    showReasoning[turn.id] ? "隐藏推理过程" : "查看推理过程"
                  }
                  icon={Icon.LightBulb}
                  onAction={() =>
                    setShowReasoning((s) => ({
                      ...s,
                      [turn.id]: !s[turn.id],
                    }))
                  }
                />
              ) : null}
            </ActionPanel>
          }
        />
      ) : null}
    </List.Section>
  );

  const modelOptionList = modelOptions(availableModels, effectiveModel);
  const modelAccessory =
    modelOptionList.length > 0 ? (
      <List.Dropdown
        tooltip="选择模型（获取失败仍可用手动模型）"
        value={effectiveModel}
        storeValue={false}
        onChange={(value) => {
          if (value.startsWith("__")) return;
          setSelectedModel(value);
        }}
      >
        {modelOptionList.map((m) => (
          <List.Dropdown.Item key={m.id} value={m.id} title={m.name} />
        ))}
        {modelsLoading ? (
          <List.Dropdown.Item value="__loading__" title="加载模型中…" />
        ) : null}
        {modelsError ? (
          <List.Dropdown.Item
            value="__error__"
            title={`模型列表获取失败：${modelsError}`}
          />
        ) : null}
      </List.Dropdown>
    ) : null;

  const accessory = modelAccessory;

  return (
    <List
      navigationTitle={
        session ? `AI Chat · ${session.title}` : "AI Chat · Raycast AI Toolbox"
      }
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={false}
      isShowingDetail={turns.length > 0}
      searchBarPlaceholder={
        turns.length ? "输入追问内容，回车发送…" : "输入问题，回车发送…"
      }
      isLoading={loading || session === undefined}
      actions={actions}
      searchBarAccessory={accessory}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => {
        const next = id ?? undefined;
        if (next && next !== latestItemId) setFollow(false);
        setSelectedItemId(next);
      }}
    >
      {baseUrlError ? (
        <List.Item
          id="base-url-error"
          title="Base URL 配置错误"
          subtitle={baseUrlError}
          icon={Icon.ExclamationMark}
          actions={actions}
        />
      ) : null}

      {!baseUrlError && modelsError ? (
        <List.Item
          id="models-error"
          title="模型列表获取失败（仍可用手动配置的模型继续对话）"
          subtitle={modelsError}
          icon={Icon.QuestionMark}
          actions={actions}
        />
      ) : null}

      {session && turns.length === 0 && !baseUrlError ? (
        <List.EmptyView
          icon={Icon.Message}
          title="开始一段对话"
          description={
            providerConfig.apiKey.trim()
              ? "在顶部输入框输入问题并回车；同一会话内追问会保留上下文。新建会话 ⌘N，切换会话 ⌘J（或 Actions 菜单）。"
              : "请先在配置中填写 API Key 与 Model ID。"
          }
        />
      ) : null}

      {turns.map((turn) => [
        <List.Section key={`you-${turn.id}`} title="你">
          <List.Item
            id={`turn-${turn.id}-query`}
            title={turn.query}
            icon={Icon.Person}
            actions={actions}
          />
        </List.Section>,
        renderAnswer(turn),
      ])}
    </List>
  );
}
