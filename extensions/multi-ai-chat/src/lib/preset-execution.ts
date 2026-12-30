import { loadPreset } from "./preset-storage.js";
import { AI_SERVICES, buildPromptUrlRequests } from "./prompt-urls.js";
import {
  BROWSER_URL_ARGUMENT,
  renderPromptTemplate,
  type PromptPreset,
  usesBrowserUrl,
} from "./presets.js";

type PresetLoader = (id: string) => Promise<PromptPreset | undefined>;

export type PreparedPresetExecution =
  | { status: "missing" }
  | { status: "changed"; preset: PromptPreset }
  | {
      status: "ready";
      prompt: string;
      requests: ReturnType<typeof buildPromptUrlRequests>;
    };

export async function preparePresetExecution(
  preset: PromptPreset,
  values: Record<string, string>,
  loadPresetById: PresetLoader = loadPreset,
  getBrowserUrl?: () => Promise<string>,
): Promise<PreparedPresetExecution> {
  const storedPreset = await loadPresetById(preset.id);
  if (!storedPreset) return { status: "missing" };
  if (!isSamePresetRevision(preset, storedPreset)) {
    return { status: "changed", preset: storedPreset };
  }

  if (usesBrowserUrl(preset.template)) {
    if (!getBrowserUrl) throw new Error("Browser URL is unavailable");
    values = { ...values, [BROWSER_URL_ARGUMENT]: await getBrowserUrl() };
  }

  const prompt = renderPromptTemplate(preset.template, values);
  return {
    status: "ready",
    prompt,
    requests: buildPromptUrlRequests(
      prompt,
      preset.serviceCounts,
      preset.chatgpt,
    ),
  };
}

function isSamePresetRevision(
  displayedPreset: PromptPreset,
  storedPreset: PromptPreset,
): boolean {
  return (
    displayedPreset.id === storedPreset.id &&
    displayedPreset.name === storedPreset.name &&
    displayedPreset.template === storedPreset.template &&
    displayedPreset.browser === storedPreset.browser &&
    Boolean(displayedPreset.chatgpt?.temporaryChat) ===
      Boolean(storedPreset.chatgpt?.temporaryChat) &&
    displayedPreset.chatgpt?.model === storedPreset.chatgpt?.model &&
    displayedPreset.chatgpt?.reasoningEffort ===
      storedPreset.chatgpt?.reasoningEffort &&
    Boolean(displayedPreset.gemini?.deepResearch) ===
      Boolean(storedPreset.gemini?.deepResearch) &&
    AI_SERVICES.every(
      ({ id }) =>
        displayedPreset.serviceCounts[id] === storedPreset.serviceCounts[id],
    )
  );
}
