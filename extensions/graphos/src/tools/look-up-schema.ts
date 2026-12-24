import { excerpt, preview, requirePublishedSchema } from "../ai-results";
import { withExistingGraphOSSignIn } from "../platform-api";
import { resultLink } from "../result-link";
import { indexSchema, searchSchema, type SchemaItem } from "../schema-reference";
import { studioUrl } from "../variant";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** A GraphQL type, field, or coordinate such as Product.price. Not a natural-language question. */
  search: string;
};

/** Look up types, fields, arguments, descriptions, and deprecations in a variant's published GraphQL schema. */
export default function tool({ graphRef, search }: Input) {
  return withExistingGraphOSSignIn(async () => {
    if (!search.trim()) throw new Error("Enter a type name, field name, or field coordinate to look up.");
    const { document } = await requirePublishedSchema(graphRef);
    const index = indexSchema(document);
    const matches = searchSchema(index, search).flatMap(({ items }) => items);
    const exactType = index.byType.get(search.trim());
    function summarize(item: SchemaItem) {
      return {
        coordinate: item.coordinate,
        raycastUrl: resultLink("schema", graphRef, item.coordinate),
        signature: preview(item.signature),
        description: preview(item.description),
        deprecationReason: preview(item.deprecationReason),
        targetType: item.target,
      };
    }
    return {
      graphRef,
      studioUrl: studioUrl(graphRef),
      matches: excerpt(matches, 12, summarize),
      members: exactType ? excerpt(exactType, 15, summarize) : undefined,
    };
  });
}
