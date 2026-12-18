import { ChatAcademiaError } from "./mcp-protocol";

// The ChatAcademia analysis tools (AI drafts on text or topics the user
// supplies). One definition drives the form, the result view and the AI tool.

export type FieldKind = "text" | "textarea" | "number" | "list" | "review-type";

export type AnalysisField = {
  id: string;
  title: string;
  kind: FieldKind;
  required: boolean;
  placeholder?: string;
  info?: string;
  max?: number;
  min?: number;
  // Prefilled from the selected text or clipboard when the form opens.
  fromSelection?: boolean;
  // Left empty, the value of this other field is sent instead.
  defaultsTo?: string;
};

export type AnalysisCategory = "Questions" | "Planning" | "Literature" | "Writing" | "Grants and Presentations";

export type AnalysisTool = {
  name: string;
  title: string;
  subtitle: string;
  category: AnalysisCategory;
  icon: string;
  baseCredits: number;
  perQuestion?: boolean;
  fields: AnalysisField[];
  // The output field that holds text worth pasting back (e.g. revised text).
  pasteField?: string;
};

const SHORT = 2000;
const LONG = 24000;

const topic: AnalysisField = {
  id: "topic",
  title: "Topic",
  kind: "text",
  required: true,
  max: SHORT,
  placeholder: "Sleep and memory consolidation in adolescents",
  info: "The research subject or field, not a finished question.",
};
const question: AnalysisField = {
  id: "question",
  title: "Research Question",
  kind: "textarea",
  required: true,
  max: SHORT,
  placeholder: "Does sleep duration predict next-day recall in adolescents?",
};
// Tools that take a finished question do not need the user to restate the
// topic: an empty topic is sent as the question.
const topicOrQuestion: AnalysisField = {
  ...topic,
  required: false,
  defaultsTo: "question",
  info: "Optional: the research subject or field. Left empty, your question is used.",
};
const optionalQuestion: AnalysisField = { ...question, required: false, info: "Optional question to focus on." };
const context: AnalysisField = {
  id: "context",
  title: "Context",
  kind: "textarea",
  required: false,
  max: SHORT,
  placeholder: "Constraints, setting or preferences (optional)",
};
const evidence: AnalysisField = {
  id: "evidence",
  title: "Evidence",
  kind: "textarea",
  required: true,
  max: LONG,
  fromSelection: true,
  placeholder: "Paste abstracts, study text or literature notes",
  info: "ChatAcademia analyzes only what you paste here; it does not search.",
};
const text: AnalysisField = {
  id: "text",
  title: "Text",
  kind: "textarea",
  required: true,
  max: LONG,
  fromSelection: true,
  placeholder: "Paste the paper text, abstract or draft",
};
const audience: AnalysisField = {
  id: "audience",
  title: "Audience",
  kind: "text",
  required: true,
  max: SHORT,
  placeholder: "Graduate students in public health",
};

export const ANALYSIS_TOOLS: AnalysisTool[] = [
  {
    name: "brainstorm_research_questions",
    title: "Brainstorm Research Questions",
    subtitle: "Candidate questions with rationale and feasibility",
    category: "Questions",
    icon: "💡",
    baseCredits: 15,
    perQuestion: true,
    fields: [
      topic,
      context,
      { id: "count", title: "Number of Questions", kind: "number", required: false, min: 1, max: 15, placeholder: "5" },
    ],
  },
  {
    name: "refine_research_question",
    title: "Refine Research Question",
    subtitle: "Sharper scope, constructs and alternatives",
    category: "Questions",
    icon: "🎯",
    baseCredits: 15,
    fields: [topicOrQuestion, question, context],
  },
  {
    name: "generate_research_subquestions",
    title: "Generate Research Subquestions",
    subtitle: "Break a question into supporting subquestions",
    category: "Questions",
    icon: "🧩",
    baseCredits: 15,
    fields: [topicOrQuestion, question, context],
  },
  {
    name: "create_search_strategy",
    title: "Create Search Strategy",
    subtitle: "Boolean queries, synonyms and screening criteria",
    category: "Planning",
    icon: "🔎",
    baseCredits: 15,
    fields: [
      topic,
      question,
      {
        id: "databases",
        title: "Databases",
        kind: "list",
        required: true,
        placeholder: "PubMed, Scopus, Web of Science",
        info: "One to eight database names, separated by commas or new lines.",
        max: 8,
      },
      context,
    ],
  },
  {
    name: "design_research_study",
    title: "Design Research Study",
    subtitle: "Design, measures, analysis plan and ethics",
    category: "Planning",
    icon: "🧪",
    baseCredits: 15,
    fields: [
      topic,
      question,
      {
        id: "population",
        title: "Population",
        kind: "text",
        required: true,
        max: SHORT,
        placeholder: "Secondary school students aged 13–17",
      },
      {
        id: "resources",
        title: "Resources",
        kind: "textarea",
        required: true,
        max: SHORT,
        placeholder: "Six months, one research assistant, survey tools, no budget for devices",
      },
      context,
    ],
  },
  {
    name: "create_review_protocol",
    title: "Create Review Protocol",
    subtitle: "Systematic, scoping or narrative review protocol",
    category: "Planning",
    icon: "📋",
    baseCredits: 15,
    fields: [
      topicOrQuestion,
      question,
      { id: "reviewType", title: "Review Type", kind: "review-type", required: true },
      context,
    ],
  },
  {
    name: "identify_research_gaps",
    title: "Identify Research Gaps",
    subtitle: "Candidate gaps in the evidence you paste",
    category: "Literature",
    icon: "🕳️",
    baseCredits: 15,
    fields: [topic, evidence, context],
  },
  {
    name: "synthesize_literature",
    title: "Synthesize Literature",
    subtitle: "Agreements, contradictions and evidence gaps",
    category: "Literature",
    icon: "🧵",
    baseCredits: 15,
    fields: [topic, evidence, optionalQuestion],
  },
  {
    name: "evaluate_research_claim",
    title: "Evaluate Research Claim",
    subtitle: "Supports, refutes, mixed or insufficient",
    category: "Literature",
    icon: "⚖️",
    baseCredits: 15,
    fields: [
      {
        id: "claim",
        title: "Claim",
        kind: "textarea",
        required: true,
        max: SHORT,
        placeholder: "Mindfulness training reduces exam anxiety in undergraduates",
      },
      evidence,
      context,
    ],
  },
  {
    name: "summarize_academic_text",
    title: "Summarize Academic Text",
    subtitle: "Summary, findings, methods and open questions",
    category: "Literature",
    icon: "📝",
    baseCredits: 15,
    fields: [text, optionalQuestion, context],
  },
  {
    name: "extract_study_data",
    title: "Extract Study Data",
    subtitle: "Named fields with their supporting passages",
    category: "Literature",
    icon: "📊",
    baseCredits: 15,
    fields: [
      text,
      {
        id: "fields",
        title: "Fields",
        kind: "list",
        required: true,
        placeholder: "sample size, country, intervention, primary outcome",
        info: "One to twenty field names, separated by commas or new lines.",
        max: 20,
      },
      context,
    ],
  },
  {
    name: "review_manuscript",
    title: "Review Manuscript",
    subtitle: "Draft peer-review feedback on a manuscript",
    category: "Writing",
    icon: "🧐",
    baseCredits: 30,
    fields: [
      text,
      {
        id: "discipline",
        title: "Discipline",
        kind: "text",
        required: true,
        max: SHORT,
        placeholder: "Educational psychology",
      },
      context,
    ],
  },
  {
    name: "improve_academic_writing",
    title: "Improve Academic Writing",
    subtitle: "Clearer academic prose that keeps facts and citations",
    category: "Writing",
    icon: "✍️",
    baseCredits: 15,
    pasteField: "revisedText",
    fields: [
      text,
      {
        id: "goal",
        title: "Goal",
        kind: "text",
        required: true,
        max: SHORT,
        placeholder: "More concise, formal tone for a journal abstract",
      },
      context,
    ],
  },
  {
    name: "assess_grant_fit",
    title: "Assess Grant Fit",
    subtitle: "Aligned and missing requirements for a call",
    category: "Grants and Presentations",
    icon: "🏛️",
    baseCredits: 15,
    fields: [
      {
        id: "proposal",
        title: "Proposal",
        kind: "textarea",
        required: true,
        max: LONG,
        fromSelection: true,
        placeholder: "Paste your proposal or abstract",
      },
      {
        id: "grantRequirements",
        title: "Grant Requirements",
        kind: "textarea",
        required: true,
        max: LONG,
        placeholder: "Paste the call's eligibility and assessment criteria",
      },
      context,
    ],
  },
  {
    name: "create_poster_outline",
    title: "Create Poster Outline",
    subtitle: "Poster sections and visual suggestions",
    category: "Grants and Presentations",
    icon: "🖼️",
    baseCredits: 15,
    fields: [text, audience, context],
  },
  {
    name: "prepare_academic_seminar",
    title: "Prepare Academic Seminar",
    subtitle: "Timed outline with discussion questions",
    category: "Grants and Presentations",
    icon: "🎤",
    baseCredits: 15,
    fields: [
      topic,
      evidence,
      audience,
      {
        id: "durationMinutes",
        title: "Duration (Minutes)",
        kind: "number",
        required: true,
        min: 5,
        max: 180,
        placeholder: "45",
      },
      context,
    ],
  },
];

export const ANALYSIS_CATEGORIES: AnalysisCategory[] = [
  "Questions",
  "Planning",
  "Literature",
  "Writing",
  "Grants and Presentations",
];

export function getAnalysisTool(name: string): AnalysisTool {
  const tool = ANALYSIS_TOOLS.find((item) => item.name === name);
  if (!tool) throw new Error(`Unknown ChatAcademia tool: ${name}`);
  return tool;
}

export function splitList(value: string): string[] {
  return value
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

// Parses one trimmed, non-empty form value. Returns the MCP value, the field
// error, or `empty` for a list of only separators (",;").
function parseField(field: AnalysisField, raw: string): { value: unknown } | { error: string } | { empty: true } {
  if (field.kind === "number") {
    const number = Number(raw);
    if (
      !Number.isInteger(number) ||
      (field.min !== undefined && number < field.min) ||
      (field.max !== undefined && number > field.max)
    )
      return { error: `Enter a whole number from ${field.min} to ${field.max}` };
    return { value: number };
  }
  if (field.kind === "list") {
    const items = splitList(raw);
    if (items.length === 0) return { empty: true };
    if (field.max !== undefined && items.length > field.max) return { error: `At most ${field.max} items` };
    return { value: items };
  }
  if (field.max !== undefined && raw.length > field.max)
    return { error: `At most ${field.max.toLocaleString("en-US")} characters` };
  return { value: raw };
}

// Form validation of one field on its own (fields that fall back to another
// field are checked on submit by buildAnalysisArguments).
export function validateAnalysisField(field: AnalysisField, value: string | undefined): string | undefined {
  const raw = (value ?? "").trim();
  if (!raw) return field.required && !field.defaultsTo ? "Required" : undefined;
  const parsed = parseField(field, raw);
  if ("empty" in parsed) return field.required && !field.defaultsTo ? "Enter at least one item" : undefined;
  return "error" in parsed ? parsed.error : undefined;
}

// Validates form values and turns them into MCP arguments. Returns the errors
// per field id when invalid.
export function buildAnalysisArguments(
  tool: AnalysisTool,
  values: Record<string, string>,
): { args: Record<string, unknown>; errors: Record<string, string> } {
  const args: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of tool.fields) {
    const raw = (
      (values[field.id] ?? "").trim() || (field.defaultsTo ? (values[field.defaultsTo] ?? "").trim() : "")
    ).trim();
    if (!raw) {
      if (field.required) errors[field.id] = "Required";
      continue;
    }
    const parsed = parseField(field, raw);
    if ("empty" in parsed) {
      // A required list needs a real item; an optional one is left out.
      if (field.required) errors[field.id] = "Enter at least one item";
      continue;
    }
    if ("error" in parsed) {
      errors[field.id] = parsed.error;
      continue;
    }
    args[field.id] = parsed.value;
  }
  return { args, errors };
}

// Checks the list inputs of an AI tool call: items are trimmed, empty items
// dropped, and a required list with no item left (or too many items) is
// rejected with a clear message before any credits are spent.
export function cleanAnalysisInput<T extends Record<string, unknown>>(name: string, input: T): T {
  const tool = getAnalysisTool(name);
  const cleaned: Record<string, unknown> = { ...input };
  for (const field of tool.fields) {
    if (field.kind !== "list") continue;
    const value = input[field.id];
    if (value === undefined || value === null) {
      if (field.required) throw new ChatAcademiaError(`${field.title}: give at least one item.`, "input");
      continue;
    }
    const items = cleanList(Array.isArray(value) ? value : [value], field.title, {
      required: Boolean(field.required),
      max: field.max,
    });
    if (items.length) cleaned[field.id] = items;
    else delete cleaned[field.id];
  }
  return cleaned as T;
}

// Trims list items and drops empty ones; throws when a required list ends up
// empty or has more than `max` items.
export function cleanList(
  value: unknown[],
  label: string,
  options: { required?: boolean; max?: number } = {},
): string[] {
  const items = value
    .filter((item) => typeof item === "string" || typeof item === "number")
    .map((item) => String(item).trim())
    .filter(Boolean);
  if (options.required && items.length === 0)
    throw new ChatAcademiaError(`${label}: give at least one non-empty item.`, "input");
  if (options.max !== undefined && items.length > options.max)
    throw new ChatAcademiaError(`${label}: at most ${options.max} items.`, "input");
  return items;
}

export function estimateCredits(tool: AnalysisTool, args: Record<string, unknown>): string {
  const base = tool.perQuestion ? tool.baseCredits * Number(args.count ?? 10) : tool.baseCredits;
  return `${base} credits plus model usage`;
}
