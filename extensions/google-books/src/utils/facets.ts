import { Icon } from "@raycast/api";

export const FACETS = {
  inauthor: { label: "Author", icon: Icon.Person },
  inpublisher: { label: "Publisher", icon: Icon.Building },
  subject: { label: "Category", icon: Icon.Tag },
};

type Facet = keyof typeof FACETS;

export function facetQuery(facet: Facet, value: string): string {
  return `${facet}:"${value.replaceAll('"', "")}"`;
}

const FACET_QUERY = new RegExp(`^(${Object.keys(FACETS).join("|")}):"([^"]+)"$`);

export function describeQuery(query: string): { title: string; label?: string; icon: Icon } {
  const match = FACET_QUERY.exec(query);
  return match ? { title: match[2], ...FACETS[match[1] as Facet] } : { title: query, icon: Icon.Clock };
}
