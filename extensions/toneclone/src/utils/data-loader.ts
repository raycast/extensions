import { choosePersona } from "./rewrite";
import { getFrontmostApplication, getPreferenceValues } from "@raycast/api";
import { api } from "../api";
import { Persona, KnowledgeCard, QueryPreset } from "../types";
import { getLastPersona, getAppPersona, getDomainPersona, getPersonaKnowledgeCards } from "../preferences";
import { PRESET_MATCH_URL } from "./deeplink";

export interface LoadDataResult {
  personas: Persona[];
  presets: QueryPreset[];
  frontmostApp?: { name: string };
  selectedPersonaId?: string;
  knowledgeCards: KnowledgeCard[];
  defaultKnowledgeCards: string[];
  cardsFailed?: boolean;
}

/**
 * Load initial data for generation forms with optimized parallel API calls
 */
export async function loadInitialData(options: {
  command: string;
  url?: string;
  loadKnowledgeCards?: boolean;
}): Promise<LoadDataResult> {
  const { command, url, loadKnowledgeCards = true } = options;

  // Start independent reads together. Only the user's personas are required.
  const [personasData, builtIns, presetsData, frontmostApp] = await Promise.all([
    api.getPersonas(),
    api.getBuiltInPersonas().catch(() => []),
    api.getQueryPresets(PRESET_MATCH_URL).catch(() => []),
    getFrontmostApplication().catch(() => undefined),
  ]);
  const allPersonas = [...personasData, ...builtIns.map((p) => ({ ...p, isBuiltIn: true }))];

  // Match selection commands: specific context, configured default, then history.
  const [domain, app, last] = await Promise.all([
    url ? getDomainPersona(command, url) : undefined,
    frontmostApp?.name ? getAppPersona(command, frontmostApp.name) : undefined,
    getLastPersona(command),
  ]);
  const { defaultPersona } = getPreferenceValues<Preferences>();
  const selectedPersonaId = choosePersona(allPersonas, [domain, app, defaultPersona, last])?.personaId;

  const { knowledgeCards, defaultKnowledgeCards, cardsFailed } =
    loadKnowledgeCards && selectedPersonaId
      ? await loadPersonaKnowledgeCards(selectedPersonaId, allPersonas)
      : { knowledgeCards: [], defaultKnowledgeCards: [] };

  return {
    personas: allPersonas,
    presets: presetsData,
    frontmostApp,
    selectedPersonaId,
    cardsFailed,
    knowledgeCards,
    defaultKnowledgeCards,
  };
}

/**
 * Load knowledge for a specific persona (used when persona changes)
 */
export async function loadPersonaKnowledgeCards(
  personaId: string,
  allPersonas?: Persona[],
): Promise<{
  knowledgeCards: KnowledgeCard[];
  defaultKnowledgeCards: string[];
  cardsFailed?: boolean;
}> {
  try {
    // Check if this is a built-in persona
    if (allPersonas) {
      const persona = allPersonas.find((p) => p.personaId === personaId);
      if (persona?.isBuiltIn) {
        // Built-in personas don't have knowledge cards
        return { knowledgeCards: [], defaultKnowledgeCards: [] };
      }
    }

    const knowledgeCards = await api.getPersonaKnowledgeCards(personaId);

    if (knowledgeCards.length > 0) {
      const allKnowledgeCardIds = knowledgeCards.map((kc) => kc.knowledgeCardId);
      const defaultKnowledgeCards = await getPersonaKnowledgeCards(personaId, allKnowledgeCardIds);
      return { knowledgeCards, defaultKnowledgeCards };
    }

    return { knowledgeCards: [], defaultKnowledgeCards: [] };
  } catch {
    return { knowledgeCards: [], defaultKnowledgeCards: [], cardsFailed: true };
  }
}
