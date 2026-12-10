import { formatLocalDateOnly, formatLocalISO, getLocalTimezoneOffset, parseStrictDateInput } from "./date-utils";
import { CalendarInfo, ExtensionPreferences, LLMProvider, ParsedEvent } from "./types";

const DEFAULT_TIMEOUT_MS = 25_000;

export const DEFAULT_MODELS: Record<LLMProvider, string> = {
  openai: "gpt-6-luna",
  anthropic: "claude-haiku-4-5",
  gemini: "gemini-2.5-flash-lite",
  openrouter: "openai/gpt-6-luna",
  custom: "llama3.2",
};

function formatPresetForProvider(preset: string, provider: LLMProvider): string {
  if (provider !== "openrouter" || preset.includes("/")) {
    return preset;
  }
  if (preset.startsWith("gpt-") || /^o[134]/.test(preset)) {
    return `openai/${preset}`;
  }
  if (preset.startsWith("gemini-")) {
    return `google/${preset}`;
  }
  if (preset.startsWith("claude-")) {
    return `anthropic/${preset}`;
  }
  return preset;
}

export function getEffectiveModel(prefs: ExtensionPreferences): string {
  const customOverride = prefs.model?.trim();
  if (customOverride) return customOverride;

  const preset = prefs.modelPreset?.trim();
  if (preset && preset !== "auto") {
    return formatPresetForProvider(preset, prefs.provider);
  }

  return DEFAULT_MODELS[prefs.provider] ?? "gpt-6-luna";
}

export function getScopedApiKey(prefs: ExtensionPreferences): string | undefined {
  switch (prefs.provider) {
    case "openai":
      return prefs.openaiApiKey?.trim() || undefined;
    case "anthropic":
      return prefs.anthropicApiKey?.trim() || undefined;
    case "gemini":
      return prefs.geminiApiKey?.trim() || undefined;
    case "openrouter":
      return prefs.openrouterApiKey?.trim() || undefined;
    case "custom":
      return prefs.customApiKey?.trim() || undefined;
    default:
      return undefined;
  }
}

export function validateCustomBaseUrl(rawUrl?: string): string {
  const trimmed = rawUrl?.trim() || "http://localhost:11434/v1";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid Custom Base URL: "${trimmed}".`);
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";

  if (parsed.protocol === "https:") {
    return trimmed.replace(/\/+$/, "");
  }
  if (parsed.protocol === "http:" && isLoopback) {
    return trimmed.replace(/\/+$/, "");
  }
  throw new Error(
    `Custom Base URL "${trimmed}" must use https:// for non-localhost endpoints (http:// is only allowed for localhost/127.0.0.1/::1).`,
  );
}

export function buildSystemPrompt(now: Date, defaultDurationMinutes: number, calendars: CalendarInfo[]): string {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "local";
  const offset = getLocalTimezoneOffset(now);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(now);
  const localNowISO = formatLocalISO(now);
  const calendarNames =
    calendars.length > 0 ? calendars.map((c) => `"${c.title} (${c.source})"`).join(", ") : "none provided";

  return [
    "You are a precise calendar event parser. Convert the user's natural-language text into a single JSON object.",
    "Return ONLY valid JSON with NO markdown fences, NO commentary, and NO extra keys.",
    "",
    "Current local reference time:",
    `- Local ISO timestamp: ${localNowISO}`,
    `- Day of week: ${weekday}`,
    `- IANA Timezone: ${timeZone} (UTC${offset})`,
    `- Default duration when end time is not specified: ${defaultDurationMinutes} minutes`,
    `- User's available calendars: ${calendarNames}`,
    "",
    "Output JSON schema:",
    "{",
    '  "title": string,               // concise event title (strip time/date/reminder filler)',
    '  "startDate": string,           // ISO-8601 with local timezone offset (e.g. "2026-12-17T19:00:00' +
      offset +
      '") OR "YYYY-MM-DD" if isAllDay is true',
    '  "endDate": string | null,      // ISO-8601 with local timezone offset OR inclusive "YYYY-MM-DD" if isAllDay is true (or null if omitted)',
    '  "isAllDay": boolean,           // true if no specific time of day is given or event is explicitly all-day/multi-day',
    '  "location": string,            // venue, address, Zoom/Meet room, or "" if none',
    '  "notes": string,               // extra details, agenda, attendees, or "" if none',
    '  "url": string,                 // meeting link or URL if present, otherwise ""',
    '  "alertMinutes": number | null, // minutes before event if user asks for a reminder/alert (e.g. 15, 30, 60, 1440), else null',
    '  "suggestedCalendar": string | null, // exact "Title (Source)" from available calendars ONLY if the prompt strongly indicates it (e.g. "work", "personal"), else null',
    '  "sourceTimezone": string | null, // ONLY if the user specified a timezone different from local (e.g. "PST", "EST", "JST", "UTC"), else null',
    '  "sourceTimeSummary": string | null, // ONLY when sourceTimezone is non-null: concise remote time label (e.g. "Mon, Dec 14 · 9:00 AM PST"), else null',
    '  "alternateDates": string[]     // ONLY when phrasing is ambiguous (e.g. "next Friday"): up to 2 plausible alternate "YYYY-MM-DD" dates, else []',
    "}",
    "",
    "Rules:",
    "1. Resolve relative dates accurately from the reference timestamp above ('tomorrow', 'this Friday', 'next Thursday', 'in 2 hours', 'in 3 weeks').",
    "2. If a user mentions a specific timezone (e.g. '3pm EST' or '10am PST'), convert startDate and endDate accurately into the user's local timezone offset (" +
      offset +
      "), populate sourceTimezone and sourceTimeSummary, and mention the original timezone in notes.",
    "3. If a time is ambiguous like 'dinner at 7', infer PM (19:00). If 'breakfast at 8', infer AM (08:00).",
    "4. If no date is mentioned and the specified time has already passed today, schedule for tomorrow; otherwise today.",
    "5. For all-day events, use YYYY-MM-DD for both startDate and endDate (inclusive: a single-day event on Dec 17 has startDate='2026-12-17' and endDate='2026-12-17').",
    "6. Never invent a URL or location that wasn't in the input.",
    "7. For ambiguous relative weekday phrases like 'next Friday', choose the most natural interpretation for startDate and list the other common interpretation(s) in alternateDates as YYYY-MM-DD.",
  ].join("\n");
}

export function extractJSONObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();

  // Strip optional ```json ... ``` markdown fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try extracting the outermost {...} substring
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      const parsed = JSON.parse(sliced);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }

  throw new Error("Model did not return a valid JSON event object.");
}

export function normalizeParsedEvent(
  raw: Record<string, unknown>,
  defaultDurationMinutes: number,
  defaultAlertMinutes: number | null,
): ParsedEvent {
  if (typeof raw.title !== "string" || raw.title.trim().length === 0) {
    throw new Error("Model response is missing a valid event title.");
  }
  const title = raw.title.trim();

  if (typeof raw.isAllDay !== "boolean") {
    throw new Error("Model response must include a boolean isAllDay field.");
  }
  const isAllDay = raw.isAllDay;

  if (typeof raw.startDate !== "string" || raw.startDate.trim().length === 0) {
    throw new Error("Model response is missing a valid startDate.");
  }
  const parsedStart = parseStrictDateInput(raw.startDate, isAllDay);
  if (!parsedStart) {
    throw new Error(`Model returned an invalid startDate: "${raw.startDate}".`);
  }

  let parsedEnd: Date;
  const hasExplicitEnd = typeof raw.endDate === "string" && raw.endDate.trim().length > 0;
  if (raw.endDate !== undefined && raw.endDate !== null && typeof raw.endDate !== "string") {
    throw new Error("Model returned a non-string endDate.");
  }

  if (hasExplicitEnd) {
    const strictEnd = parseStrictDateInput(raw.endDate as string, isAllDay);
    if (!strictEnd) {
      throw new Error(`Model returned an invalid endDate: "${raw.endDate as string}".`);
    }
    parsedEnd = strictEnd;
    if (isAllDay && formatLocalDateOnly(parsedEnd) < formatLocalDateOnly(parsedStart)) {
      throw new Error("Model returned an endDate earlier than startDate.");
    }
    if (!isAllDay && parsedEnd.getTime() <= parsedStart.getTime()) {
      throw new Error("Model returned an endDate that is not after startDate.");
    }
  } else if (isAllDay) {
    parsedEnd = new Date(parsedStart.getTime());
  } else {
    parsedEnd = new Date(parsedStart.getTime() + defaultDurationMinutes * 60_000);
  }

  let alertMinutes: number | null = defaultAlertMinutes;
  if (raw.alertMinutes !== undefined && raw.alertMinutes !== null) {
    if (typeof raw.alertMinutes === "number" && Number.isFinite(raw.alertMinutes) && raw.alertMinutes >= 0) {
      alertMinutes = Math.round(raw.alertMinutes);
    } else {
      throw new Error(`Model returned an invalid alertMinutes value: ${String(raw.alertMinutes)}.`);
    }
  }

  const location = typeof raw.location === "string" ? raw.location.trim() : "";
  const notes = typeof raw.notes === "string" ? raw.notes.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const suggestedCalendar =
    typeof raw.suggestedCalendar === "string" && raw.suggestedCalendar.trim().length > 0
      ? raw.suggestedCalendar.trim()
      : null;

  const sourceTimezone =
    typeof raw.sourceTimezone === "string" && raw.sourceTimezone.trim().length > 0 ? raw.sourceTimezone.trim() : null;
  const sourceTimeSummary =
    sourceTimezone && typeof raw.sourceTimeSummary === "string" && raw.sourceTimeSummary.trim().length > 0
      ? raw.sourceTimeSummary.trim()
      : null;

  const startDayKey = formatLocalDateOnly(parsedStart);
  const alternateDates: string[] = [];
  if (Array.isArray(raw.alternateDates)) {
    for (const item of raw.alternateDates) {
      if (typeof item !== "string") continue;
      const strict = parseStrictDateInput(item.trim(), true);
      if (!strict) continue;
      const key = formatLocalDateOnly(strict);
      if (key !== startDayKey && !alternateDates.includes(key)) {
        alternateDates.push(key);
        if (alternateDates.length >= 2) break;
      }
    }
  }

  return {
    title,
    startDate: isAllDay ? formatLocalDateOnly(parsedStart) : formatLocalISO(parsedStart),
    endDate: isAllDay ? formatLocalDateOnly(parsedEnd) : formatLocalISO(parsedEnd),
    isAllDay,
    location,
    notes,
    url,
    alertMinutes,
    suggestedCalendar,
    sourceTimezone,
    sourceTimeSummary,
    alternateDates,
  };
}

function createTimedSignal(
  externalSignal?: AbortSignal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? new Error("Request cancelled."));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
    didTimeout: () => timedOut,
  };
}

async function fetchWithDeadline(url: string, init: RequestInit, externalSignal?: AbortSignal): Promise<Response> {
  const { signal, cleanup, didTimeout } = createTimedSignal(externalSignal);
  try {
    return await fetch(url, { ...init, signal });
  } catch (err) {
    if (didTimeout()) {
      throw new Error(`LLM request timed out after ${Math.round(DEFAULT_TIMEOUT_MS / 1000)} seconds.`);
    }
    throw err;
  } finally {
    cleanup();
  }
}

export function buildOpenAICompatibleBody(
  model: string,
  systemPrompt: string,
  userInput: string,
  options: { includeJsonFormat: boolean; includeTemperature: boolean; includeReasoningNone: boolean },
): Record<string, unknown> {
  const bareModel = model.includes("/") ? (model.split("/").pop() ?? model) : model;
  const isGpt6 = /^gpt-6(\b|[.-])/i.test(bareModel);
  const isLegacyReasoning = /^(gpt-5(\b|[.-])|o[134](\b|[.-]))/i.test(bareModel);

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userInput },
    ],
  };

  if (isGpt6 && options.includeReasoningNone) {
    body.reasoning_effort = "none";
  }

  if (options.includeTemperature && !isLegacyReasoning) {
    body.temperature = 0;
  }

  if (options.includeJsonFormat) {
    body.response_format = { type: "json_object" };
  }

  return body;
}

async function callOpenAICompatible(
  baseUrl: string,
  apiKey: string | undefined,
  model: string,
  systemPrompt: string,
  userInput: string,
  signal?: AbortSignal,
  extraHeaders?: Record<string, string>,
): Promise<string> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(extraHeaders ?? {}),
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const options = {
    includeJsonFormat: true,
    includeTemperature: true,
    includeReasoningNone: true,
  };

  let res = await fetchWithDeadline(
    endpoint,
    {
      method: "POST",
      headers,
      body: JSON.stringify(buildOpenAICompatibleBody(model, systemPrompt, userInput, options)),
    },
    signal,
  );

  // Retry once on 400 if the endpoint/model rejects optional parameters (response_format, temperature, reasoning_effort)
  if (res.status === 400) {
    const errText = await res.text().catch(() => res.statusText);
    const lower = errText.toLowerCase();
    const retryOptions = { ...options };
    let shouldRetry = false;

    if (lower.includes("response_format") || lower.includes("json_object")) {
      retryOptions.includeJsonFormat = false;
      shouldRetry = true;
    }
    if (lower.includes("temperature")) {
      retryOptions.includeTemperature = false;
      shouldRetry = true;
    }
    if (lower.includes("reasoning_effort") || lower.includes("reasoning")) {
      retryOptions.includeReasoningNone = false;
      retryOptions.includeTemperature = false;
      shouldRetry = true;
    }

    if (!shouldRetry) {
      throw new Error(`LLM API error (400): ${errText.slice(0, 300)}`);
    }

    res = await fetchWithDeadline(
      endpoint,
      {
        method: "POST",
        headers,
        body: JSON.stringify(buildOpenAICompatibleBody(model, systemPrompt, userInput, retryOptions)),
      },
      signal,
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`LLM API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("LLM returned an empty response.");
  }
  return content;
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userInput: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetchWithDeadline(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 1024,
        temperature: 0,
        system: systemPrompt,
        messages: [{ role: "user", content: userInput }],
      }),
    },
    signal,
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const textBlock = data.content?.find((b) => b.type === "text" && typeof b.text === "string");
  if (!textBlock?.text) {
    throw new Error("Anthropic returned an empty response.");
  }
  return textBlock.text;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userInput: string,
  signal?: AbortSignal,
): Promise<string> {
  const cleanModel = model.replace(/^models\//, "");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const res = await fetchWithDeadline(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userInput }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    },
    signal,
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  if (!text?.trim()) {
    throw new Error("Gemini returned an empty response.");
  }
  return text;
}

export function getDefaultAlertMinutes(prefValue: string): number | null {
  if (!prefValue || prefValue === "none") return null;
  const parsed = Number(prefValue);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export async function parseNaturalLanguageEvent(
  userInput: string,
  prefs: ExtensionPreferences,
  calendars: CalendarInfo[],
  now: Date = new Date(),
  signal?: AbortSignal,
): Promise<ParsedEvent> {
  const trimmedInput = userInput.trim();
  if (!trimmedInput) {
    throw new Error("Please enter an event description to parse.");
  }

  const apiKey = getScopedApiKey(prefs);
  const provider = prefs.provider;
  const model = getEffectiveModel(prefs);
  const defaultDuration = Math.max(5, Number(prefs.defaultDurationMinutes) || 60);
  const defaultAlert = getDefaultAlertMinutes(prefs.defaultAlertMinutes);

  if (provider !== "custom" && !apiKey) {
    throw new Error(
      `Missing API key for ${provider}. Open Extension Preferences (⌘,) to add your ${provider} API key.`,
    );
  }

  const systemPrompt = buildSystemPrompt(now, defaultDuration, calendars);
  let rawResponse: string;

  switch (provider) {
    case "openai":
      rawResponse = await callOpenAICompatible(
        "https://api.openai.com/v1",
        apiKey,
        model,
        systemPrompt,
        trimmedInput,
        signal,
      );
      break;
    case "openrouter":
      rawResponse = await callOpenAICompatible(
        "https://openrouter.ai/api/v1",
        apiKey,
        model,
        systemPrompt,
        trimmedInput,
        signal,
        {
          "HTTP-Referer": "https://raycast.com",
          "X-Title": "Raycast BYOK Calendar",
        },
      );
      break;
    case "anthropic":
      rawResponse = await callAnthropic(apiKey!, model, systemPrompt, trimmedInput, signal);
      break;
    case "gemini":
      rawResponse = await callGemini(apiKey!, model, systemPrompt, trimmedInput, signal);
      break;
    case "custom": {
      const baseUrl = validateCustomBaseUrl(prefs.customBaseUrl);
      rawResponse = await callOpenAICompatible(baseUrl, apiKey, model, systemPrompt, trimmedInput, signal);
      break;
    }
    default:
      throw new Error(`Unsupported LLM provider: ${String(provider)}`);
  }

  const jsonObj = extractJSONObject(rawResponse);
  return normalizeParsedEvent(jsonObj, defaultDuration, defaultAlert);
}
