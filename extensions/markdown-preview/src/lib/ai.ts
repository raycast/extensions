export type AITaskId = "fix" | "shorter" | "clearer" | "formal" | "summarize" | "translate" | "convert";

export type Creativity = "none" | "low" | "medium";

type AITask = {
  title: string;
  creativity: Creativity;
  /** Whether the answer is a new version of the document (as opposed to a summary). */
  rewritesDocument: boolean;
  instruction: (language?: string) => string;
};

export const AI_TASKS: Record<AITaskId, AITask> = {
  fix: {
    title: "Fix Markdown",
    creativity: "none",
    rewritesDocument: true,
    instruction: () =>
      "Fix the Markdown syntax of the document below without changing its wording or meaning: make heading levels consistent, repair broken lists, links, emphasis and tables, close unclosed code fences, and normalize the blank lines between blocks.",
  },
  shorter: {
    title: "Make Shorter",
    creativity: "low",
    rewritesDocument: true,
    instruction: () =>
      "Rewrite the document below so it is noticeably shorter. Keep every key fact, its structure and its language.",
  },
  clearer: {
    title: "Make Clearer",
    creativity: "low",
    rewritesDocument: true,
    instruction: () =>
      "Rewrite the document below so it is clearer and easier to scan: simpler sentences, one idea per paragraph, lists where they help. Keep every fact and its language.",
  },
  formal: {
    title: "Make More Formal",
    creativity: "low",
    rewritesDocument: true,
    instruction: () =>
      "Rewrite the document below in a more formal, professional tone. Keep every fact, its structure and its language.",
  },
  summarize: {
    title: "Summarize",
    creativity: "low",
    rewritesDocument: false,
    instruction: () =>
      "Summarize the document below as a TL;DR of at most three Markdown bullet points, in the language of the document.",
  },
  translate: {
    title: "Translate",
    creativity: "none",
    rewritesDocument: true,
    instruction: (language = "English") =>
      `Translate the document below into ${language}. Keep the Markdown structure identical: headings, lists, tables, emphasis and links stay where they are.`,
  },
  convert: {
    title: "Convert to Markdown",
    creativity: "low",
    rewritesDocument: true,
    instruction: () =>
      "Convert the text below (notes, an email, HTML or rich text) into clean, well-structured Markdown. Use headings, lists, tables, links and code blocks where the content calls for them. Keep the wording and the language, and add no content.",
  },
};

export const REWRITE_TASKS: AITaskId[] = ["shorter", "clearer", "formal"];

export const TRANSLATION_LANGUAGES = [
  "English",
  "French",
  "Spanish",
  "German",
  "Italian",
  "Portuguese",
  "Dutch",
  "Japanese",
  "Korean",
  "Chinese (Simplified)",
];

const OUTPUT_RULES =
  "Answer with the resulting Markdown only: no introduction, no comment and no surrounding code fence. Keep code blocks, inline code, URLs and image paths exactly as they are.";

export function buildPrompt(task: AITaskId, text: string, language?: string): string {
  return `${AI_TASKS[task].instruction(language)}\n${OUTPUT_RULES}\n\n<document>\n${text}\n</document>`;
}

/** Removes a ```markdown fence wrapped around the whole answer, which models add despite the rules. */
export function stripCodeFence(answer: string): string {
  const match = answer.trim().match(/^```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```$/i);
  return match ? match[1] : answer.trim();
}
