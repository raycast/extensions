import { loadPatterns } from "../../lib/loaders";
import { prefs } from "../storage";

type Input = {
  /** Optional words to narrow the list, matched against pattern names and descriptions, e.g. "summary" or "wisdom". */
  query?: string;
};

/**
 * Raycast AI tool (ISC-126): the fabric patterns this Mac has, each with a one-line description, so
 * Raycast AI can pick one before calling run-pattern. Reads only; runs no model.
 */
export default async function tool(input: Input) {
  const p = prefs();
  const words = (input.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const patterns = await loadPatterns(p.fabricPath, { myPatternsDir: p.myPatternsFolder });
  return patterns
    .map((x) => ({ name: x.name, description: x.description }))
    .filter((x) => words.every((w) => `${x.name} ${x.description ?? ""}`.toLowerCase().includes(w)));
}
