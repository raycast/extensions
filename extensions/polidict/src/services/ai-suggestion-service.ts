import { AI, environment } from "@raycast/api";
import type { AiPrompt, Group, SuggestionResponse, SupportedLanguage, SupportedNativeLanguage } from "../types";
import { createApiClient } from "../api";
import { getLanguageDisplayName } from "../utils";
import { isAiLimitError } from "./ai-quota";

export type AISuggestionSource = "raycast" | "polidict";

export interface AISuggestionResult {
  suggestion: SuggestionResponse;
  source: AISuggestionSource;
}

function buildGroupsContext(groups: Group[]): string {
  if (groups.length === 0) return "";

  const groupsList = groups
    .map((g) => `- "${g.id}": ${g.name}${g.description ? ` (${g.description})` : ""}`)
    .join("\n");

  return `\nAvailable groups to categorize this word (select 0-3 most relevant):\n${groupsList}`;
}

function buildPrompt(
  text: string,
  targetLanguage: SupportedLanguage,
  nativeLanguage: SupportedNativeLanguage | undefined,
  availableGroups: Group[] = [],
): string {
  const translationPart = nativeLanguage ? ` Translate definitions to ${getLanguageDisplayName(nativeLanguage)}.` : "";
  const groupsPart = buildGroupsContext(availableGroups);

  return `Define "${text}" in ${getLanguageDisplayName(targetLanguage)}.${translationPart}${groupsPart}
Return ONLY valid JSON with this exact structure:
{"text":"${text}","definitions":[{"definition":"...","translation":"...","examples":["..."]}],"groupIds":["id1","id2"]}
No markdown, no explanation, just the JSON object.`;
}

function parseAIResponse(response: string): SuggestionResponse | undefined {
  try {
    return JSON.parse(response) as SuggestionResponse;
  } catch {
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch?.[1]) {
      try {
        return JSON.parse(jsonMatch[1].trim()) as SuggestionResponse;
      } catch {
        // Fall through
      }
    }

    const objectMatch = response.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      try {
        return JSON.parse(objectMatch[0]) as SuggestionResponse;
      } catch {
        // Fall through
      }
    }
  }
  console.error("Failed to parse AI response:", response.substring(0, 200));
  return undefined;
}

async function getRaycastAISuggestion(
  text: string,
  targetLanguage: SupportedLanguage,
  nativeLanguage: SupportedNativeLanguage | undefined,
  availableGroups: Group[] = [],
): Promise<SuggestionResponse | undefined> {
  const prompt = buildPrompt(text, targetLanguage, nativeLanguage, availableGroups);

  const response = await AI.ask(prompt, {
    model: AI.Model["Anthropic_Claude_4.5_Haiku"],
    creativity: "low",
  });

  return parseAIResponse(response);
}

async function getPolidictAISuggestion(
  text: string,
  targetLanguage: SupportedLanguage,
  availableGroups: Group[] = [],
): Promise<SuggestionResponse | undefined> {
  const client = createApiClient();
  return client.suggestions.getSuggestion(targetLanguage, {
    text,
    groupIds: availableGroups.map((g) => g.id),
  });
}

export interface AISuggestionOptions {
  useServerAI?: boolean;
  availableGroups?: Group[];
}

export async function getAISuggestion(
  text: string,
  targetLanguage: SupportedLanguage,
  nativeLanguage: SupportedNativeLanguage | undefined,
  options: AISuggestionOptions = {},
): Promise<AISuggestionResult | undefined> {
  const { useServerAI = false, availableGroups = [] } = options;

  if (environment.canAccess(AI)) {
    try {
      const suggestion = await getRaycastAISuggestion(text, targetLanguage, nativeLanguage, availableGroups);
      if (suggestion?.definitions?.length) {
        return { suggestion, source: "raycast" };
      }
    } catch (error) {
      console.error("Raycast AI suggestion failed:", error);
    }
  }

  if (useServerAI) {
    try {
      const suggestion = await getPolidictAISuggestion(text, targetLanguage, availableGroups);
      if (suggestion?.definitions?.length) {
        return { suggestion, source: "polidict" };
      }
    } catch (error) {
      if (isAiLimitError(error)) throw error;
      console.error("Polidict AI suggestion failed:", error);
    }
  }

  return undefined;
}

export function canAccessAI(hasServerAI: boolean): boolean {
  return environment.canAccess(AI) || hasServerAI;
}

export async function executeAiPrompt(aiPrompt: AiPrompt): Promise<SuggestionResponse | undefined> {
  if (!environment.canAccess(AI)) {
    throw new Error("Raycast AI is not available");
  }

  const prompt = `${aiPrompt.systemMessage}\n\n${aiPrompt.userMessage}`;
  const response = await AI.ask(prompt, {
    model: AI.Model["Anthropic_Claude_4.5_Haiku"],
    creativity: "low",
  });

  return parseAIResponse(response);
}
