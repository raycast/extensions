import { profile, request, SearchHit } from "../api";

type Input = {
  /** Words to look for in titles, notes, subtasks and tags. */
  query: string;
};

/** Searches the user's tasks, projects and notes in init.Tasks. */
export default async function tool(input: Input) {
  const result = await request<{ data: SearchHit[] }>("GET", "/search", {
    query: { q: input.query, limit: "30", profile: profile() },
  });
  return result.data.map((hit) => ({
    kind: hit.kind,
    id: hit.id,
    text: hit.label,
    matchedIn: hit.field,
    project: hit.crumb,
  }));
}
