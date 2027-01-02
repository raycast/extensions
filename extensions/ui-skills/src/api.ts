import { parseFrontmatter, parseRegistry, REGISTRY_URL, type Skill, type SkillContent } from "./skills";

/** Fetches and parses the public UI Skills registry. */
export async function fetchRegistry(signal?: AbortSignal): Promise<Skill[]> {
  const response = await fetch(REGISTRY_URL, {
    signal,
    headers: { "User-Agent": "raycast-ui-skills" },
  });
  if (!response.ok) {
    throw new Error(`Could not load the UI Skills registry (HTTP ${response.status}).`);
  }

  const skills = parseRegistry(await response.text());
  if (skills.length === 0) {
    throw new Error("The UI Skills registry returned no skills.");
  }
  return skills;
}

/** Fetches a skill's SKILL.md and splits YAML frontmatter from the Markdown body. */
export async function fetchSkillContent(skill: Skill, signal?: AbortSignal): Promise<SkillContent> {
  const response = await fetch(skill.sourceUrl, {
    signal,
    headers: { "User-Agent": "raycast-ui-skills" },
  });
  if (!response.ok) {
    throw new Error(`Could not fetch SKILL.md (HTTP ${response.status}).`);
  }

  const raw = await response.text();
  if (!raw.trim()) {
    throw new Error("SKILL.md is empty.");
  }

  const { frontmatter, body } = parseFrontmatter(raw);
  return { raw, body, frontmatter };
}
