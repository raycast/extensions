export type PopularSkill = {
  id: string;
  name: string;
  source: string;
  installs: number;
  url: string;
};

/** Read the public leaderboard's embedded data without executing any page scripts. */
export function parsePopularSkills(html: string): PopularSkill[] {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)/g)];
  const stream = chunks.map((match) => JSON.parse(match[1]) as string).join("");
  const marker = /"initialSkills"\s*:\s*\[/.exec(stream);
  if (!marker) throw new Error("skills.sh leaderboard data is unavailable");
  const start = marker.index + marker[0].length - 1;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < stream.length; index++) {
    const character = stream[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') quoted = false;
      continue;
    }
    if (character === '"') quoted = true;
    else if (character === "[") depth++;
    else if (character === "]" && --depth === 0) {
      const entries: unknown = JSON.parse(stream.slice(start, index + 1));
      if (!Array.isArray(entries)) break;
      const seen = new Set<string>();
      const skills = entries.flatMap((entry: unknown): PopularSkill[] => {
        if (!entry || typeof entry !== "object") return [];
        const skill = entry as Record<string, unknown>;
        if (
          typeof skill.source !== "string" ||
          typeof skill.skillId !== "string" ||
          typeof skill.name !== "string" ||
          typeof skill.installs !== "number" ||
          !Number.isFinite(skill.installs)
        )
          return [];
        const id = `${skill.source}/${skill.skillId}`;
        if (seen.has(id)) return [];
        seen.add(id);
        return [
          {
            id,
            name: skill.name,
            source: skill.source,
            installs: skill.installs,
            url: `https://skills.sh/${id.split("/").map(encodeURIComponent).join("/")}`,
          },
        ];
      });
      if (!skills.length) throw new Error("skills.sh leaderboard contains no skills");
      return skills.slice(0, 8);
    }
  }
  throw new Error("Couldn't read the skills.sh leaderboard");
}
