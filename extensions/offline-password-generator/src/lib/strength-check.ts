import { ZxcvbnFactory, type MatchExtended, type ZxcvbnResult } from "@zxcvbn-ts/core";
import { adjacencyGraphs, dictionary as commonDictionary } from "@zxcvbn-ts/language-common";
import { dictionary as englishDictionary, translations } from "@zxcvbn-ts/language-en";

export const PASSWORD_CHARACTER_LIMIT = 256;
export const COMPOSITION_NOTE = "Character variety alone does not determine strength.";
export const STRENGTH_CHECK_ERROR = "Could not check that password.";
export const PASSWORD_TOO_LONG = "Enter at most 256 characters.";

const ATTACK_ASSUMPTION = "assumes a slow offline hash at 10,000 guesses per second";

const checker = new ZxcvbnFactory({
  translations,
  graphs: adjacencyGraphs,
  dictionary: {
    ...commonDictionary,
    ...englishDictionary,
  },
  maxLength: PASSWORD_CHARACTER_LIMIT,
});

export type StrengthLabelName = "Very weak" | "Weak" | "Fair" | "Strong" | "Very strong";

export type StrengthReport = {
  score: 0 | 1 | 2 | 3 | 4;
  label: StrengthLabelName;
  length: number;
  composition: {
    uppercase: number;
    lowercase: number;
    digits: number;
    symbols: number;
    other: number;
  };
  compositionNote: string;
  guessingResistance: string;
  patterns: string[];
  recommendations: string[];
};

export type StrengthAnalysis =
  | { status: "empty" }
  | { status: "too-long"; message: typeof PASSWORD_TOO_LONG }
  | { status: "error"; message: typeof STRENGTH_CHECK_ERROR }
  | { status: "ready"; report: StrengthReport };

const SCORE_LABELS: readonly StrengthLabelName[] = ["Very weak", "Weak", "Fair", "Strong", "Very strong"];

const PATTERN_LABELS: Record<string, string> = {
  dictionary: "Dictionary word",
  wordSequence: "Dictionary word",
  spatial: "Keyboard pattern",
  repeat: "Repeated characters",
  sequence: "Sequence",
  date: "Date",
  regex: "Common pattern",
  separator: "Common pattern",
};

const PATTERN_ORDER = [
  "Dictionary word",
  "Keyboard pattern",
  "Repeated characters",
  "Sequence",
  "Date",
  "Common pattern",
];

export type Analyzer = (password: string) => ZxcvbnResult;

function compositionOf(password: string): StrengthReport["composition"] {
  const composition = { uppercase: 0, lowercase: 0, digits: 0, symbols: 0, other: 0 };
  for (const character of Array.from(password)) {
    if (/[A-Z]/.test(character)) {
      composition.uppercase += 1;
    } else if (/[a-z]/.test(character)) {
      composition.lowercase += 1;
    } else if (/[0-9]/.test(character)) {
      composition.digits += 1;
    } else if (/^[\u0021-\u007e]$/.test(character)) {
      composition.symbols += 1;
    } else {
      composition.other += 1;
    }
  }
  return composition;
}

function forbiddenText(password: string, matches: readonly MatchExtended[]): string[] {
  const values = new Set<string>([password]);
  for (const match of matches) {
    if (typeof match.token === "string") {
      values.add(match.token);
    }
    if ("matchedWord" in match && typeof match.matchedWord === "string") {
      values.add(match.matchedWord);
    }
    if ("baseToken" in match && typeof match.baseToken === "string") {
      values.add(match.baseToken);
    }
  }
  return [...values].filter((value) => value.length >= 4 || value === password);
}

function safeRecommendation(text: string, forbidden: readonly string[]): string | null {
  const lower = text.toLocaleLowerCase("en-US");
  for (const secret of forbidden) {
    if (secret.length > 0 && lower.includes(secret.toLocaleLowerCase("en-US"))) {
      return null;
    }
  }
  return text;
}

function sanitize(password: string, result: ZxcvbnResult): StrengthReport {
  const forbidden = forbiddenText(password, result.sequence);
  const labels: string[] = [];
  for (const match of result.sequence) {
    const label = PATTERN_LABELS[match.pattern];
    if (label && !labels.includes(label)) {
      labels.push(label);
    }
  }
  labels.sort((left, right) => PATTERN_ORDER.indexOf(left) - PATTERN_ORDER.indexOf(right));
  const recommendations: string[] = [];
  const feedback = [result.feedback.warning, ...result.feedback.suggestions].filter(
    (entry): entry is string => typeof entry === "string" && entry.length > 0,
  );
  for (const entry of feedback) {
    const safe = safeRecommendation(entry, forbidden);
    if (safe && !recommendations.includes(safe)) {
      recommendations.push(safe);
    }
  }
  if (recommendations.length === 0 && result.score < 4) {
    recommendations.push("Use a longer passphrase that is not a known word, pattern, or repeat.");
  }
  const display = result.crackTimes.offlineSlowHashingXPerSecond.display;
  return {
    score: result.score,
    label: SCORE_LABELS[result.score] ?? "Very weak",
    length: Array.from(password).length,
    composition: compositionOf(password),
    compositionNote: COMPOSITION_NOTE,
    guessingResistance: `${display} (${ATTACK_ASSUMPTION})`,
    patterns: labels,
    recommendations,
  };
}

export function analyzePassword(
  password: string,
  analyze: Analyzer = (value) => checker.check(value),
): StrengthAnalysis {
  if (password.length === 0) {
    return { status: "empty" };
  }
  if (password.length > PASSWORD_CHARACTER_LIMIT) {
    return { status: "too-long", message: PASSWORD_TOO_LONG };
  }
  try {
    return { status: "ready", report: sanitize(password, analyze(password)) };
  } catch {
    return { status: "error", message: STRENGTH_CHECK_ERROR };
  }
}

export function publishAnalysis(token: number, current: number, password: string): StrengthAnalysis | null {
  if (token !== current) {
    return null;
  }
  return analyzePassword(password);
}

export type StrengthSession = {
  reads: number;
  generation: number;
  password: string;
  isCurrent: (token: number) => boolean;
  clear: () => void;
  paste: () => Promise<"applied" | "stale" | "empty">;
  setPassword: (value: string, token: number) => boolean;
};

export function createStrengthSession(clipboard: { readText: () => Promise<string | undefined> }): StrengthSession {
  let generation = 0;
  let password = "";
  let reads = 0;
  return {
    get reads() {
      return reads;
    },
    get generation() {
      return generation;
    },
    get password() {
      return password;
    },
    isCurrent(token: number) {
      return token === generation;
    },
    clear() {
      generation += 1;
      password = "";
    },
    async paste() {
      const token = generation;
      reads += 1;
      const text = await clipboard.readText();
      if (token !== generation) {
        return "stale";
      }
      password = text ?? "";
      return password.length === 0 ? "empty" : "applied";
    },
    setPassword(value: string, token: number) {
      if (token !== generation) {
        return false;
      }
      if (value !== password) {
        generation += 1;
      }
      password = value;
      return true;
    },
  };
}
