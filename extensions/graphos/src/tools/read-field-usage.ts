import { excerpt, requirePublishedSchema } from "../ai-results";
import { trafficReport } from "../ai-traffic";
import { loadClients } from "../insight-data";
import { withExistingGraphOSSignIn } from "../platform-api";
import { resultLink } from "../result-link";
import { indexSchema } from "../schema-reference";

type Input = {
  /** Exact graph ref, such as storefront@staging. */
  graphRef: string;
  /** Exact, case-sensitive schema coordinate, such as Product.price. */
  coordinate: string;
  /** 1 for the last complete hour (default), or 24 or 168 hours ending at least a day ago. */
  hours?: "1" | "24" | "168";
  /** Also list recent client versions using this coordinate since the start of the reporting window. */
  includeClients?: boolean;
};

/** Read usage and error counts for a published schema field, input field, or enum value and optionally its recent clients. */
export default function tool({ graphRef, coordinate, hours = "1", includeClients }: Input) {
  return withExistingGraphOSSignIn(async () => {
    const [type, member, extra] = coordinate.split(".");
    if (!type || !member || extra !== undefined) throw new Error("Use a schema coordinate such as Product.price.");
    const { document } = await requirePublishedSchema(graphRef);
    const schema = indexSchema(document);
    const kind = schema.byType.get(type)?.find((item) => item.coordinate === coordinate)?.kind;
    if (!kind) throw new Error(`Coordinate ${coordinate} is not in the published schema for ${graphRef}.`);
    const field = { coordinate, kind };
    const report = await trafficReport(graphRef, { type: "Field", field }, hours, "volume");
    const usage = includeClients ? await loadClients(graphRef, field, report.from) : undefined;
    return {
      ...report,
      coordinate,
      raycastUrl: resultLink("schema", graphRef, coordinate),
      clientUsage: usage && {
        since: report.from,
        snapshotLimited: usage.limited,
        hasCoordinateData: usage.known,
        clients: excerpt(usage.clients, 15, ({ clientName, clientVersion, lastSeenAt }) => ({
          clientName,
          clientVersion,
          lastSeenAt,
        })),
      },
    };
  });
}
