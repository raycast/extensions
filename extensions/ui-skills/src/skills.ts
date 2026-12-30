import { parse } from "yaml";

export type Skill = {
  /** Full registry slug, e.g. "ibelick/improve-ui". */
  slug: string;
  /** Author / namespace, e.g. "ibelick". */
  owner: string;
  /** Skill name inside the owner namespace, e.g. "improve-ui". */
  name: string;
  /** Raw SKILL.md URL published in the registry. */
  sourceUrl: string;
  /** Short description published in the registry. */
  description: string;
};

export type SkillFrontmatter = {
  description?: string;
  license?: string;
  compatibility?: string;
  "allowed-tools"?: string | string[];
  version?: string;
};

export type SkillContent = {
  raw: string;
  body: string;
  frontmatter: SkillFrontmatter;
};

export type SourceRepo = {
  label: string;
  url: string;
};

export const UI_SKILLS_BASE_URL = "https://www.ui-skills.com";
export const REGISTRY_URL = `${UI_SKILLS_BASE_URL}/skills/registry.txt`;
const REPO_URL = "https://github.com/raycast/extensions";
// Segments may not start with `-`, otherwise a copied command could inject a CLI flag (`--skill --global`).
const SAFE_SEGMENT = /^[a-z0-9._][a-z0-9._-]*$/i;
const SAFE_SLUG = /^[a-z0-9._][a-z0-9._-]*\/[a-z0-9._][a-z0-9._-]*$/i;

/**
 * Parses the tab-separated UI Skills registry:
 * `owner/name <TAB> raw SKILL.md URL <TAB> description`.
 */
export function parseRegistry(text: string): Skill[] {
  const skills: Skill[] = [];
  const seen = new Set<string>();

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const [slug, sourceUrl, ...rest] = trimmed.split("\t");
    if (!slug || !sourceUrl) continue;

    const [owner, ...nameParts] = slug.split("/");
    const name = nameParts.join("/");
    if (!SAFE_SLUG.test(slug) || seen.has(slug)) continue;

    seen.add(slug);
    skills.push({
      slug,
      owner,
      name,
      sourceUrl: sourceUrl.trim(),
      description: rest.join("\t").trim(),
    });
  }

  return skills;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "for",
  "how",
  "i",
  "in",
  "is",
  "it",
  "my",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Light suffix handling so "animations" / "reordering" still match "animation" / "reorder". */
function termVariants(term: string): string[] {
  const variants = new Set<string>([term]);
  if (term.length > 3 && term.endsWith("s")) variants.add(term.slice(0, -1));
  if (term.length > 5 && term.endsWith("ing")) variants.add(term.slice(0, -3));
  if (term.length > 4 && term.endsWith("ed")) variants.add(term.slice(0, -2));
  return [...variants];
}

function tokenScore(tokens: string[], variants: string[], exact: number, prefix: number): number {
  for (const variant of variants) {
    if (tokens.includes(variant)) return exact;
    if (tokens.some((token) => token.startsWith(variant))) return prefix;
  }
  return 0;
}

type TermScore = {
  score: number;
  nameScore: number;
};

function scoreTerm(skill: Skill, tokens: { name: string[]; description: string[] }, variants: string[]): TermScore {
  const name = skill.name.toLowerCase();
  const slug = skill.slug.toLowerCase();
  const owner = skill.owner.toLowerCase();

  let nameScore = 0;
  for (const variant of variants) {
    if (name === variant) nameScore = Math.max(nameScore, 30);
    else if (name.startsWith(variant)) nameScore = Math.max(nameScore, 18);
    else if (name.includes(variant)) nameScore = Math.max(nameScore, 12);
    else if (tokens.name.some((token) => token.startsWith(variant))) nameScore = Math.max(nameScore, 10);
  }

  let ownerScore = 0;
  for (const variant of variants) {
    if (owner === variant) ownerScore = Math.max(ownerScore, 14);
    else if (owner.startsWith(variant)) ownerScore = Math.max(ownerScore, 8);
    else if (owner.includes(variant)) ownerScore = Math.max(5, ownerScore);
  }

  let slugScore = 0;
  if (variants.some((variant) => slug.includes(variant))) slugScore = 4;

  let descriptionScore = tokenScore(tokens.description, variants, 4, 3);
  if (descriptionScore === 0 && variants.some((variant) => skill.description.toLowerCase().includes(variant))) {
    descriptionScore = 2;
  }

  return {
    score: nameScore + ownerScore + slugScore + descriptionScore,
    nameScore,
  };
}

/**
 * Client-side search over the registry.
 *
 * Every meaningful word in the query is matched against the skill name, owner,
 * slug, and description; name matches rank above owner matches, which rank
 * above description matches. If no skill matches every word, the best partial
 * matches (skills matching the most words) are returned instead.
 */
export function searchSkills(skills: Skill[], query: string): Skill[] {
  const rawTerms = query.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  const meaningfulTerms = rawTerms.filter((term) => !STOP_WORDS.has(term));
  const terms = meaningfulTerms.length > 0 ? meaningfulTerms : rawTerms;
  if (terms.length === 0) return skills;

  // An exact `owner/name` query must rank that skill first, even when a segment
  // is a stop word (e.g. `cursor/how` — filtering `how` would leave a generic
  // `cursor` query that ranks other owners' skills higher).
  const exactSlug = query.trim().toLowerCase();

  const scored = skills
    .map((skill, index) => {
      const tokens = {
        name: tokenize(skill.name),
        description: tokenize(skill.description),
      };
      let score = 0;
      let matchedTerms = 0;
      let nameScore = 0;
      for (const term of terms) {
        const termScore = scoreTerm(skill, tokens, termVariants(term));
        if (termScore.score > 0) {
          matchedTerms += 1;
          score += termScore.score;
          nameScore += termScore.nameScore;
        }
      }
      if (skill.slug.toLowerCase() === exactSlug) {
        score += 1000;
        matchedTerms = terms.length;
      }
      return { skill, index, score, matchedTerms, nameScore };
    })
    .filter((entry) => entry.matchedTerms > 0);

  if (scored.length === 0) return [];

  const fullMatches = scored.filter((entry) => entry.matchedTerms === terms.length);
  const pool = fullMatches.length > 0 ? fullMatches : scored;

  return pool
    .sort(
      (a, b) => b.matchedTerms - a.matchedTerms || b.score - a.score || b.nameScore - a.nameScore || a.index - b.index,
    )
    .map((entry) => entry.skill);
}

/** Derives the GitHub repository that hosts a skill's SKILL.md, when possible. */
export function getSourceRepo(skill: Skill): SourceRepo | null {
  try {
    const url = new URL(skill.sourceUrl);
    if (url.hostname !== "raw.githubusercontent.com" && url.hostname !== "github.com") return null;

    const [owner, rawRepo] = url.pathname.split("/").filter(Boolean);
    if (!owner || !rawRepo) return null;

    const repo = rawRepo.replace(/\.git$/, "");
    if (!SAFE_SEGMENT.test(owner) || !SAFE_SEGMENT.test(repo)) return null;
    return {
      label: `${owner}/${repo}`,
      url: `https://github.com/${owner}/${repo}`,
    };
  } catch {
    return null;
  }
}

export function buildSkillPageUrl(skill: Skill): string {
  return `${UI_SKILLS_BASE_URL}/skills/${skill.slug}`;
}

/** `npx skills add <repo> --skill <name>`, matching the Install command on each UI Skills page. */
export function buildInstallCommand(skill: Skill): string | undefined {
  const repo = getSourceRepo(skill);
  if (!repo || !SAFE_SLUG.test(skill.slug) || !SAFE_SEGMENT.test(skill.name)) return undefined;
  const path = new URL(skill.sourceUrl).pathname;
  // Reference docs (e.g. `skill/reference/animate.md`) are not standalone skills;
  // a skill entry points at its SKILL.md (or the SKILL.src.md source some repos publish).
  if (!/\/SKILL(?:\.src)?\.md$/i.test(path)) return undefined;
  // Alias entries reuse another skill's file, so prefer the on-disk skill directory
  // (`.../skills/<dir>/SKILL.md`) over the registry name for `--skill`.
  const directory = path.match(/\/skills\/([^/]+)\/SKILL(?:\.src)?\.md$/i)?.[1];
  const name = directory ?? skill.name;
  if (!SAFE_SEGMENT.test(name)) return undefined;
  return `npx skills add ${repo.url} --skill ${name}`;
}

/** The official UI Skills CLI can print any skill's markdown without installing it. */
export function buildCliCommand(skill: Skill): string | undefined {
  if (!SAFE_SLUG.test(skill.slug)) return undefined;
  return `npx ui-skills get ${skill.slug}`;
}

export function normalizeAllowedTools(tools: string | string[] | undefined): string[] {
  if (!tools) return [];
  return Array.isArray(tools) ? tools : [tools];
}

export function parseFrontmatter(content: string): { frontmatter: SkillFrontmatter; body: string } {
  const match = content.match(/^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)([\s\S]*)$/);
  if (!match) return { frontmatter: {}, body: content };

  const body = match[2];
  const frontmatter: SkillFrontmatter = {};

  try {
    // Keep a trailing newline so YAML block scalars parse the same way as in the raw file.
    const parsed: unknown = parse(`${match[1]}\n`);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { frontmatter, body };
    }

    const data = parsed as Record<string, unknown>;
    for (const key of ["description", "license", "compatibility"] as const) {
      if (typeof data[key] === "string") frontmatter[key] = data[key];
    }

    const tools = data["allowed-tools"];
    if (typeof tools === "string" || (Array.isArray(tools) && tools.every((item) => typeof item === "string"))) {
      frontmatter["allowed-tools"] = tools;
    }

    const metadata = data.metadata;
    if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
      const version = (metadata as Record<string, unknown>).version;
      if (typeof version === "string" || typeof version === "number") {
        frontmatter.version = String(version);
      }
    }
  } catch {
    // Invalid YAML frontmatter should not prevent showing the Markdown body.
  }

  return { frontmatter, body };
}

export function buildGithubIssueUrl({
  title,
  description,
  error,
  reproductionSteps = [],
}: {
  title: string;
  description: string;
  error: Error;
  reproductionSteps?: string[];
}): string {
  const issueTitle = title.startsWith("[UI Skills]") ? title : `[UI Skills] ${title}`;
  const repro = reproductionSteps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  const currentBehaviour = error.stack
    ? [`Error: ${error.message}`, "", "```", error.stack, "```"].join("\n")
    : `Error: ${error.message}`;
  const query = new URLSearchParams({
    title: issueTitle,
    description,
    repro,
    "current-behaviour": currentBehaviour,
    "expected-behaviour": "The action should complete without throwing an error.",
  });

  return `${REPO_URL}/issues/new?${query.toString()}`;
}
