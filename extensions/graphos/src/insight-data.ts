import { metricChanges, reportWindow, type Row } from "./insight-metrics";
import { queryPlatformApi } from "./platform-api";
import type { CoordinateKind } from "./schema-reference";
import { queryVariant, splitRef } from "./variant";

const OPERATIONS = /* GraphQL */ `
  query Operations(
    $graphId: ID!
    $variant: String!
    $from: Timestamp!
    $to: Timestamp!
    $resolution: TimeseriesReportResolution!
    $sort: OperationInsightsTimeseriesReportMetric!
  ) {
    me {
      __typename
    }
    graph(id: $graphId) {
      overview: operationInsightsTimeseriesReport(
        dimensions: [GRAPH_VARIANT]
        metrics: [REQUEST_COUNT, REQUEST_WITH_ERROR_COUNT, REQUEST_LATENCY_P90_MS]
        filters: { include: { variantName: [$variant] } }
        from: $from
        to: $to
        resolution: $resolution
        limit: 1
      ) {
        records {
          dimensions {
            type
            value
          }
          metrics {
            type
            value
          }
        }
      }
      report: operationInsightsTimeseriesReport(
        dimensions: [OPERATION_ID, OPERATION_NAME]
        metrics: [REQUEST_COUNT, REQUEST_WITH_ERROR_COUNT, REQUEST_LATENCY_P90_MS]
        filters: { include: { variantName: [$variant] } }
        from: $from
        to: $to
        resolution: $resolution
        limit: 50
        orderBy: { column: $sort, direction: DESCENDING }
      ) {
        records {
          dimensions {
            type
            value
          }
          metrics {
            type
            value
          }
        }
      }
    }
  }
`;
const CLIENTS = /* GraphQL */ `
  query Clients(
    $graphId: ID!
    $variant: String!
    $from: Timestamp!
    $to: Timestamp!
    $resolution: TimeseriesReportResolution!
    $sort: OperationInsightsTimeseriesReportMetric!
    $operationId: String!
  ) {
    me {
      __typename
    }
    graph(id: $graphId) {
      report: operationInsightsTimeseriesReport(
        dimensions: [CLIENT_NAME, CLIENT_VERSION]
        metrics: [REQUEST_COUNT, REQUEST_WITH_ERROR_COUNT, REQUEST_LATENCY_P90_MS]
        filters: { include: { variantName: [$variant], operationId: [$operationId] } }
        from: $from
        to: $to
        resolution: $resolution
        limit: 50
        orderBy: { column: $sort, direction: DESCENDING }
      ) {
        records {
          dimensions {
            type
            value
          }
          metrics {
            type
            value
          }
        }
      }
    }
  }
`;
const SUBGRAPHS = /* GraphQL */ `
  query Subgraphs(
    $graphId: ID!
    $variant: String!
    $from: Timestamp!
    $to: Timestamp!
    $resolution: TimeseriesReportResolution!
    $sort: SubgraphInsightsTimeseriesReportMetric!
  ) {
    me {
      __typename
    }
    graph(id: $graphId) {
      report: subgraphInsightsTimeseriesReport(
        dimensions: [FETCH_SERVICE_NAME]
        metrics: [FETCH_COUNT, FETCH_WITH_ERRORS_COUNT, FETCH_LATENCY_P90_MS]
        filters: { include: { variantName: [$variant] } }
        from: $from
        to: $to
        resolution: $resolution
        limit: 50
        orderBy: { column: $sort, direction: DESCENDING }
      ) {
        records {
          dimensions {
            type
            value
          }
          metrics {
            type
            value
          }
        }
      }
    }
  }
`;
const FIELD_METRICS = /* GraphQL */ `
  query FieldMetrics(
    $graphId: ID!
    $variant: String!
    $from: Timestamp!
    $to: Timestamp!
    $resolution: TimeseriesReportResolution!
    $coordinate: SchemaCoordinateInsightsTimeseriesReportCoordinateFilterInInput!
  ) {
    me {
      __typename
    }
    graph(id: $graphId) {
      report: schemaCoordinateInsightsTimeseriesReport(
        dimensions: [NAMED_TYPE, NAMED_ATTRIBUTE]
        metrics: [REQUEST_COUNT, ERROR_COUNT, OBSERVED_EXECUTION_COUNT]
        filters: { include: { variantName: [$variant], coordinates: [$coordinate] } }
        from: $from
        to: $to
        resolution: $resolution
        limit: 50
      ) {
        records {
          dimensions {
            type
            value
          }
          metrics {
            type
            value
          }
        }
      }
    }
  }
`;
const FIELD_ACTIVITY = /* GraphQL */ `
  query FieldActivity($graphRef: ID!, $since: Timestamp!, $kind: CoordinateKind!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        schemaCoordinateInsightsUsageReport(
          since: $since
          limit: 1000
          groupByClient: true
          filters: { coordinateKinds: [$kind] }
        ) {
          records {
            namedType
            namedAttribute
            clientName
            clientVersion
            lastSeenAt
            used
          }
        }
      }
    }
  }
`;

export type Field = { coordinate: string; kind: CoordinateKind };
export type Report =
  | { type: "Operations" }
  | { type: "Clients"; operationId: string }
  | { type: "Subgraphs" }
  | { type: "Field"; field: Field };
type Results = { records: Row[] };
export const sorts = {
  REQUEST_COUNT: "Most requests",
  REQUEST_WITH_ERROR_COUNT: "Most requests with errors",
  REQUEST_LATENCY_P90_MS: "Highest p90 latency",
};

const subgraphSorts = {
  REQUEST_COUNT: "FETCH_COUNT",
  REQUEST_WITH_ERROR_COUNT: "FETCH_WITH_ERRORS_COUNT",
  REQUEST_LATENCY_P90_MS: "FETCH_LATENCY_P90_MS",
} satisfies Record<keyof typeof sorts, string>;

export async function loadReport(ref: string, report: Report, hours: string, sort: keyof typeof sorts, until?: string) {
  const { from, to, resolution } = reportWindow(hours, until);
  const variables = { ...splitRef(ref), from, to, resolution };
  const queries = { Operations: OPERATIONS, Clients: CLIENTS, Subgraphs: SUBGRAPHS, Field: FIELD_METRICS };
  const { graph } = await queryPlatformApi<{ graph: { overview?: Results; report: Results } | null }>(
    queries[report.type],
    {
      ...variables,
      ...(report.type !== "Field" ? { sort: report.type === "Subgraphs" ? subgraphSorts[sort] : sort } : {}),
      ...(report.type === "Clients" ? { operationId: report.operationId } : {}),
      ...(report.type === "Field" ? { coordinate: coordinateInput(report.field) } : {}),
    },
  );
  if (!graph) throw new Error("Graph not found or access denied.");
  return { rows: graph.report.records, overview: graph.overview?.records[0], from, to, hours, sort };
}

export type TrafficWindow = Awaited<ReturnType<typeof loadReport>>;

export async function loadPrevious(ref: string, report: Report, current: TrafficWindow) {
  const previous = await loadReport(ref, report, current.hours, current.sort, current.from);
  const dimension = report.type === "Operations" ? "OPERATION_ID" : "FETCH_SERVICE_NAME";
  const key = (row: Row) => row.dimensions.find((d) => d.type === dimension)?.value;
  const byId = new Map<string, Row | undefined>();
  for (const row of previous.rows) {
    const id = key(row);
    if (id) byId.set(id, byId.has(id) ? undefined : row);
  }
  function match(row: Row) {
    const id = key(row);
    const baseline = id && byId.get(id);
    return baseline ? { row: baseline, changes: metricChanges(row, baseline) } : undefined;
  }
  return { from: previous.from, to: previous.to, limited: previous.rows.length === 50, match };
}

function coordinateInput({ coordinate, kind }: Field) {
  const [namedType, namedAttribute] = coordinate.split(".");
  return { kind, namedType, namedAttribute };
}

export function rowInfo(row: Row, report: Report) {
  const dims = Object.fromEntries(row.dimensions.map((d) => [d.type, d.value]));
  const id = dims.OPERATION_ID;
  switch (report.type) {
    case "Field":
      return { title: report.field.coordinate };
    case "Operations":
      return { title: dims.OPERATION_NAME || id || "Anonymous operation", id };
    case "Clients":
      return { title: dims.CLIENT_NAME || "Unidentified client", subtitle: dims.CLIENT_VERSION ?? undefined };
    case "Subgraphs":
      return { title: dims.FETCH_SERVICE_NAME || "Unknown subgraph" };
  }
}

type Usage = {
  namedType: string;
  namedAttribute: string;
  clientName: string | null;
  clientVersion: string | null;
  lastSeenAt: string | null;
  used: boolean;
};
export async function loadClients(ref: string, field: Field, since: string) {
  const {
    schemaCoordinateInsightsUsageReport: { records },
  } = await queryVariant<{ schemaCoordinateInsightsUsageReport: { records: Usage[] } }>(FIELD_ACTIVITY, ref, {
    since,
    kind: field.kind,
  });
  // The snapshot API filters by kind, not by individual coordinate.
  const clients = records.filter((r) => r.namedType + "." + r.namedAttribute === field.coordinate);
  return { clients: clients.filter((r) => r.used), limited: records.length >= 1000, known: clients.length > 0 };
}
