import { callTool } from "./mcp";

// Tool names and argument shapes come from Frank's live tools/list (read Nov 30, 2026):
// create_research (name, description, goals, topics, researchType, botTypes),
// edit_research (researchId, duration 5|10|15|20|30, language), list_researches, get_research.
// Result fields (read Nov 30, 2026): researchId, name, status, type, goals, createdAt, interviewerLink.
// list_researches returns an array of these; create_research and get_research return one.

export const LANGUAGES = [
  { value: "en", title: "English" },
  { value: "es", title: "Spanish" },
  { value: "fr", title: "French" },
  { value: "de", title: "German" },
  { value: "it", title: "Italian" },
  { value: "pt", title: "Portuguese" },
  { value: "ja", title: "Japanese" },
  { value: "ko", title: "Korean" },
  { value: "zh", title: "Chinese" },
  { value: "multi", title: "Multilingual (participant's language)" },
] as const;

export const DURATIONS = [5, 10, 15, 20, 30] as const;

export const RESEARCH_TYPES = [
  { value: "discovery", title: "Discovery" },
  { value: "product_experience", title: "Product Experience" },
  { value: "retention_growth", title: "Retention and Growth" },
] as const;

export type Study = {
  id: string;
  name: string;
  status?: string;
  type?: string;
  goals?: string[];
  link?: string;
  createdAt?: string;
};

type Raw = Record<string, unknown>;

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

// interviewerLink is null while a study is a draft. Publishing in Frank is what creates it.
function pickLink(r: Raw): string | undefined {
  const v = str(r.interviewerLink);
  return v && v.startsWith("http") ? v : undefined;
}

export function toStudy(raw: unknown): Study | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const r = raw as Raw;
  const id = str(r.researchId);
  if (!id) {
    return undefined;
  }
  return {
    id,
    name: str(r.name) ?? "Untitled study",
    status: str(r.status),
    type: str(r.type),
    goals: Array.isArray(r.goals) ? r.goals.filter((g): g is string => typeof g === "string") : undefined,
    link: pickLink(r),
    createdAt: str(r.createdAt),
  };
}

function toStudyList(raw: unknown): Study[] {
  if (!Array.isArray(raw)) {
    throw new Error("Frank AI Researcher returned an unexpected list of studies. Try again.");
  }
  const studies = raw.map(toStudy).filter((s): s is Study => Boolean(s));
  if (raw.length > 0 && studies.length === 0) {
    throw new Error("Frank AI Researcher returned studies that could not be read. Try again.");
  }
  return studies;
}

export type NewStudy = {
  name: string;
  goals: string[];
  audience: string;
  questions: string[];
  language: string;
  duration: number;
  researchType?: string;
};

export type DraftResult = {
  study: Study;
  /** False when the draft was created but its language and interview length could not be saved. */
  settingsSaved: boolean;
  settingsError?: string;
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Sets language and interview length on an existing draft. Never publishes. */
export async function saveDraftSettings(study: Study, language: string, duration: number): Promise<Study> {
  const edited = await callTool("edit_research", { researchId: study.id, language, duration });
  return toStudy(edited) ?? study;
}

/**
 * Creates the study as a draft, then sets language and interview length. Never publishes.
 * If the draft is created but the settings step fails, the created study is still returned
 * (settingsSaved: false) so the caller can retry the settings on the same draft instead of
 * creating a second one.
 */
export async function createDraftStudy(input: NewStudy): Promise<DraftResult> {
  const created = await callTool("create_research", {
    name: input.name,
    description: `Audience: ${input.audience}`,
    goals: input.goals,
    topics: [{ name: "Main questions", questions: input.questions.map((text) => ({ text })) }],
    botTypes: ["audio"],
    ...(input.researchType ? { researchType: input.researchType } : {}),
  });
  const study = toStudy(created);
  if (!study) {
    throw new Error("Frank created the study but did not return its ID. Open Frank to check it.");
  }
  try {
    return { study: await saveDraftSettings(study, input.language, input.duration), settingsSaved: true };
  } catch (error) {
    return {
      study,
      settingsSaved: false,
      settingsError: message(error) || "Frank AI Researcher could not save the language and interview length.",
    };
  }
}

export async function listStudies(): Promise<Study[]> {
  return toStudyList(await callTool("list_researches", {}));
}

export async function getStudyMarkdown(id: string): Promise<string> {
  const raw = await callTool("get_research", { researchId: id });
  if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) {
    throw new Error("Frank AI Researcher returned no study details. Try again.");
  }
  if (typeof raw === "string") {
    return raw;
  }
  return "```json\n" + JSON.stringify(raw, null, 2) + "\n```";
}
