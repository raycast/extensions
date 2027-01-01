import { useMemo, useState } from "react";

import type { Skill } from "../skills";

/**
 * Owner filter for the skill list. Counts are computed from the full registry
 * so the dropdown stays stable while the user types a search query.
 */
export function useOwnerFilter(allSkills: Skill[]) {
  const [owner, setOwner] = useState("all");

  const ownerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const skill of allSkills) {
      counts.set(skill.owner, (counts.get(skill.owner) ?? 0) + 1);
    }
    return new Map([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }, [allSkills]);

  const skills = useMemo(
    () => (owner === "all" ? allSkills : allSkills.filter((skill) => skill.owner === owner)),
    [allSkills, owner],
  );

  return { owner, setOwner, ownerCounts, skills };
}
