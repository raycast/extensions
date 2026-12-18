import {
  BrowserExtension,
  environment,
  getPreferenceValues,
  type LaunchProps,
  open,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { type AgentRequest, handleAgentRequest } from "./lib/agent-bridge.js";
import {
  buildPrompt,
  parseArgumentValues,
  parseInput,
  parseServiceCounts,
  PROMPT_FIELDS,
  requireBrowser,
  requireText,
} from "./lib/agent-prompts.js";
import { getFocusedTabUrl } from "./lib/browser-url.js";
import { openPrompt } from "./lib/open-prompt.js";
import { preparePresetExecution } from "./lib/preset-execution.js";
import {
  deletePreset,
  loadPreset,
  loadPresets,
  upsertPreset,
} from "./lib/preset-storage.js";
import {
  PRESET_STORAGE_LOCK_DIRECTORY,
  withPresetStorageLock,
} from "./lib/preset-storage-lock.js";
import {
  BROWSERS,
  buildPresetDeeplink,
  CHATGPT_REASONING_EFFORTS,
  extractTemplateArguments,
  type PromptPreset,
  usesBrowserUrl,
} from "./lib/presets.js";
import {
  AI_SERVICES,
  buildPromptUrlRequests,
  CHATGPT_MODELS,
} from "./lib/prompt-urls.js";

export default async function AgentBridgeCommand(
  props: LaunchProps<{ launchContext: { requestId?: string } }>,
) {
  try {
    await handleAgentRequest(
      join(environment.supportPath, "agent-bridge"),
      props.launchContext?.requestId,
      runAgentRequest,
    );
  } catch (error) {
    await showFailureToast(error, { title: "Agent Bridge request failed" });
  }
}

async function runAgentRequest({ action, input }: AgentRequest) {
  let syncWarning: string | undefined;
  const result = await runAction(action, input, {
    onSyncError: (error) => {
      syncWarning = `iCloud sync unavailable; only this Mac is up to date: ${error.message}`;
    },
  });
  return { ...result, syncWarning };
}

async function runAction(
  action: string,
  input: unknown,
  sync: { onSyncError: (error: Error) => void },
): Promise<object> {
  async function findPrompt(id: unknown): Promise<PromptPreset> {
    const prompt = await loadPreset(requireText(id, "id"), undefined, sync);
    if (!prompt) throw new Error(`No saved prompt with ID ${id}`);
    return prompt;
  }
  async function save(prompt: PromptPreset, before?: PromptPreset) {
    await upsertPreset(prompt, undefined, sync);
    return { before, prompt: describePrompt(prompt) };
  }

  switch (action) {
    case "list":
      return {
        prompts: (await loadPresets(undefined, sync)).map(describePrompt),
        options: {
          services: AI_SERVICES.map(({ id }) => id),
          browsers: BROWSERS,
          chatgptModels: CHATGPT_MODELS,
          chatgptReasoningEfforts: CHATGPT_REASONING_EFFORTS,
        },
      };
    case "create":
      return save(
        buildPrompt(randomUUID(), undefined, parseInput(input, PROMPT_FIELDS)),
      );
    case "update": {
      const { id, ...changes } = parseInput(input, ["id", ...PROMPT_FIELDS]);
      // One lock for the read and the save, so a concurrent edit isn't lost.
      return withPresetStorageLock(PRESET_STORAGE_LOCK_DIRECTORY, async () => {
        const before = await findPrompt(id);
        return save(buildPrompt(before.id, before, changes), before);
      });
    }
    case "duplicate": {
      const { id, ...changes } = parseInput(input, ["id", ...PROMPT_FIELDS]);
      const source = await findPrompt(id);
      const copy = {
        ...source,
        name: `${source.name} (Copy)`,
        hotkey: undefined,
      };
      return save(buildPrompt(randomUUID(), copy, changes));
    }
    case "delete": {
      const prompt = await findPrompt(parseInput(input, ["id"]).id);
      await deletePreset(prompt.id, undefined, sync);
      return { deleted: prompt };
    }
    case "run": {
      const {
        id,
        arguments: values,
        browser,
      } = parseInput(input, ["id", "arguments", "browser"]);
      const override =
        browser === undefined ? {} : { browser: requireBrowser(browser) };
      const prompt = await findPrompt(id);
      const prepared = await preparePresetExecution(
        prompt,
        parseArgumentValues(prompt.template, values),
        async () => prompt,
        readBrowserUrl,
      );
      if (prepared.status !== "ready") {
        throw new Error("The saved prompt changed. Try again.");
      }
      return openTabs(prepared.requests, prepared.prompt, {
        ...prompt,
        ...override,
      });
    }
    case "open": {
      const {
        prompt: text,
        serviceCounts,
        browser,
      } = parseInput(input, ["prompt", "serviceCounts", "browser"]);
      const prompt = requireText(text, "prompt");
      return openTabs(
        buildPromptUrlRequests(prompt, parseServiceCounts(serviceCounts)),
        prompt,
        browser === undefined ? {} : { browser: requireBrowser(browser) },
      );
    }
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

function describePrompt(prompt: PromptPreset) {
  return {
    ...prompt,
    arguments: extractTemplateArguments(prompt.template),
    usesBrowserUrl: usesBrowserUrl(prompt.template),
    deeplink: buildPresetDeeplink(
      environment.ownerOrAuthorName,
      environment.extensionName,
      prompt.id,
    ),
  };
}

async function readBrowserUrl(): Promise<string> {
  if (!environment.canAccess(BrowserExtension)) {
    throw new Error(
      "Install the Raycast browser extension to use {browser-url}",
    );
  }
  return getFocusedTabUrl(BrowserExtension);
}

async function openTabs(
  requests: ReturnType<typeof buildPromptUrlRequests>,
  prompt: string,
  options: Pick<PromptPreset, "chatgpt" | "gemini" | "browser">,
) {
  if (requests.length === 0) {
    throw new Error("This saved prompt has no enabled services");
  }
  const preferences = getPreferenceValues<Preferences.AgentBridge>();
  const result = await openPrompt(requests, prompt, options, preferences, open);
  const openedIn = new Set<string>(
    result.opened.map(({ service }) => service.id),
  );
  const sends: Record<string, boolean> = {
    chatgpt:
      preferences.autoSendChatGPT || Boolean(options.chatgpt?.reasoningEffort),
    grok: preferences.autoSendGrok,
    gemini: true,
  };
  return {
    prompt,
    // Empty means the system default browser.
    browser: options.browser ?? preferences.browser,
    openedTabs: result.opened.map(({ service }) => service.id),
    // Other services only had the prompt placed in their URL.
    autoSendAttempted: [...openedIn].filter((id) => sends[id]),
    automationWarning: result.automationWarning,
    errors: result.errors,
  };
}
