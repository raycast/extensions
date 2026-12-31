import { useCachedPromise } from "@raycast/utils";

import { fetchSkillContent } from "../api";
import type { Skill } from "../skills";

/** Fetches and caches a skill's SKILL.md for the detail view. */
export function useSkillContent(skill: Skill, execute = true) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (target: Skill) => fetchSkillContent(target),
    [skill],
    {
      keepPreviousData: true,
      execute,
    },
  );

  return {
    content: data?.body,
    rawContent: data?.raw,
    frontmatter: data?.frontmatter ?? {},
    isLoading,
    error,
    revalidate,
  };
}
