import { randomUUID } from "node:crypto";
import type { ChatGPTReasoningEffort } from "./presets.js";

export const AI_SERVICES = [
  {
    id: "chatgpt",
    name: "ChatGPT",
    url: "https://chatgpt.com/",
  },
  {
    id: "claude",
    name: "Claude",
    url: "https://claude.ai/new",
  },
  {
    id: "grok",
    name: "Grok",
    url: "https://grok.com/",
  },
  {
    id: "perplexity",
    name: "Perplexity",
    url: "https://www.perplexity.ai/search",
  },
  {
    id: "gemini",
    name: "Gemini",
    url: "https://gemini.google.com/app",
  },
] as const;

// Slugs from chatgpt.com's model list; the site selects one via ?model=.
export const CHATGPT_MODELS = [
  { value: "gpt-6-2-instant", title: "GPT-6.2 Instant" },
  { value: "gpt-6-2-thinking", title: "GPT-6.2 Thinking" },
  { value: "gpt-6-pro", title: "GPT-6 Pro" },
] as const;

export interface ChatGPTOptions {
  temporaryChat?: boolean;
  model?: string;
  reasoningEffort?: ChatGPTReasoningEffort;
}

export interface GeminiOptions {
  deepResearch?: boolean;
}

type AIService = (typeof AI_SERVICES)[number];
export type AIServiceId = AIService["id"];
export type ServiceCounts = Partial<Record<AIServiceId, number>>;

interface PromptUrlRequest {
  service: AIService;
  tabNumber: number;
  url: string;
}

interface OpenPromptUrlsResult {
  opened: PromptUrlRequest[];
  total: number;
  succeeded: number;
  failed: number;
  errors: string[];
}

type PromptUrlOpener = (target: string, application?: string) => Promise<void>;

export function buildPromptUrl(
  service: AIService,
  prompt: string,
  chatgpt: ChatGPTOptions = {},
): string {
  // Gemini ignores URL prompts, and grok.com answers long ones with an error
  // page, so gemini-automation.ts and grok-typing.ts type the prompt instead.
  // The unique fragment lets that automation claim only the tabs it opened.
  if (service.id === "gemini" || service.id === "grok") {
    return `${service.url}#multi-ai-chat-${randomUUID()}`;
  }
  const url = new URL(service.url);
  url.searchParams.set("q", prompt);
  if (service.id === "chatgpt") {
    if (chatgpt.model) url.searchParams.set("model", chatgpt.model);
    if (chatgpt.temporaryChat) url.searchParams.set("temporary-chat", "true");
  }
  return url.toString();
}

export function buildPromptUrlRequests(
  prompt: string,
  serviceCounts: ServiceCounts,
  chatgpt?: ChatGPTOptions,
): PromptUrlRequest[] {
  const requests: PromptUrlRequest[] = [];

  for (const service of AI_SERVICES) {
    const count = serviceCounts[service.id] ?? 0;
    if (!Number.isInteger(count) || count < 0 || count > 5) continue;

    for (let tabNumber = 1; tabNumber <= count; tabNumber++) {
      requests.push({
        service,
        tabNumber,
        url: buildPromptUrl(service, prompt, chatgpt),
      });
    }
  }

  return requests;
}

export async function openPromptUrlRequests(
  requests: PromptUrlRequest[],
  browserBundleId: string,
  openUrl: PromptUrlOpener,
): Promise<OpenPromptUrlsResult> {
  const errors: string[] = [];
  const opened: PromptUrlRequest[] = [];

  for (const request of requests) {
    try {
      if (browserBundleId) {
        await openUrl(request.url, browserBundleId);
      } else {
        await openUrl(request.url);
      }
      opened.push(request);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(
        `${request.service.name} tab ${request.tabNumber}: ${message}`,
      );
    }
  }

  return {
    opened,
    total: requests.length,
    succeeded: opened.length,
    failed: requests.length - opened.length,
    errors,
  };
}
