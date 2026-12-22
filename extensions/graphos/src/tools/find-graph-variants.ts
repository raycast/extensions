import { fetchOrganizations } from "../graphs";
import { withExistingGraphOSSignIn } from "../platform-api";
import { studioUrl } from "../variant";

type Input = {
  /** Optional graph title, ID, variant name, or full graph ref. Leave blank for a list. */
  search?: string;
  /** Optional organization name or ID to limit the search. */
  organization?: string;
};

/** Find accessible GraphOS graph variants and their exact graph refs. */
export default function tool({ search, organization }: Input) {
  return withExistingGraphOSSignIn(async () => {
    const term = search?.trim().toLowerCase() ?? "";
    const orgTerm = organization?.trim().toLowerCase() ?? "";
    const variants = (await fetchOrganizations())
      .filter((org) => !orgTerm || [org.id, org.name].some((value) => value.toLowerCase().includes(orgTerm)))
      .flatMap((org) =>
        org.graphs.flatMap((graph) =>
          graph.variants.flatMap(({ name }) => {
            const graphRef = `${graph.id}@${name}`;
            const names = [graphRef, graph.id, graph.title, name].map((value) => value.toLowerCase());
            if (term && !names.some((value) => value.includes(term))) return [];
            return [
              {
                graphRef,
                title: graph.title,
                organization: org.name,
                studioUrl: studioUrl(graphRef),
                rank: names[0] === term ? 2 : names.includes(term) ? 1 : 0,
              },
            ];
          }),
        ),
      )
      .sort((a, b) => b.rank - a.rank || a.graphRef.localeCompare(b.graphRef));
    return {
      variants: variants
        .slice(0, 20)
        .map(({ graphRef, title, organization, studioUrl }) => ({ graphRef, title, organization, studioUrl })),
      totalMatches: variants.length,
    };
  });
}
