import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { metrics, reportWindow, type Row } from "./insight-metrics";
import type { CoordinateKind } from "./schema-reference";
import { queryPlatformApi } from "./platform-api";
import { usePlatformList } from "./use-platform-list";
import { queryVariant, splitRef, studioUrl } from "./variant";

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
        orderBy: { column: FETCH_COUNT, direction: DESCENDING }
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

type Field = { coordinate: string; kind: CoordinateKind };
type Report =
  | { type: "Operations" }
  | { type: "Clients"; operationId: string }
  | { type: "Subgraphs" }
  | { type: "Field"; field: Field };
type Results = { records: Row[] };
const sorts = {
  REQUEST_COUNT: "Most requests",
  REQUEST_WITH_ERROR_COUNT: "Most requests with errors",
  REQUEST_LATENCY_P90_MS: "Highest p90 latency",
};

async function loadReport(ref: string, report: Report, hours: string, sort: keyof typeof sorts, until?: string) {
  const { from, to, resolution } = reportWindow(hours, until);
  const variables = { ...splitRef(ref), from, to, resolution };
  const queries = { Operations: OPERATIONS, Clients: CLIENTS, Subgraphs: SUBGRAPHS, Field: FIELD_METRICS };
  const { graph } = await queryPlatformApi<{ graph: { overview?: Results; report: Results } | null }>(
    queries[report.type],
    {
      ...variables,
      ...(report.type === "Clients" || report.type === "Operations" ? { sort } : {}),
      ...(report.type === "Clients" ? { operationId: report.operationId } : {}),
      ...(report.type === "Field" ? { coordinate: coordinateInput(report.field) } : {}),
    },
  );
  if (!graph) throw new Error("Graph not found or access denied.");
  return { rows: graph.report.records, overview: graph.overview?.records[0], from, to, hours, sort };
}

function coordinateInput({ coordinate, kind }: Field) {
  const [namedType, namedAttribute] = coordinate.split(".");
  return { kind, namedType, namedAttribute };
}

function Statistics({ row, report }: { row: Row; report: Report }) {
  const m = metrics(row);
  return (
    <>
      <List.Item.Detail.Metadata.Label title={report.type === "Subgraphs" ? "Fetches" : "Requests"} text={m.count} />
      {report.type === "Field" ? (
        <>
          <List.Item.Detail.Metadata.Label title="Errors" text={m.errors} />
          <List.Item.Detail.Metadata.Label title="Observed executions" text={m.executions} />
        </>
      ) : (
        <>
          <List.Item.Detail.Metadata.Label title="Error rate" text={m.errorRate} />
          <List.Item.Detail.Metadata.Label title="P90 latency" text={m.latency} />
        </>
      )}
    </>
  );
}

function rowInfo(row: Row, report: Report) {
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

const operations: Report = { type: "Operations" };

type Props = { graphRef: string; report?: Report; initialHours?: string; until?: string };
export function Insights({ graphRef, report = operations, initialHours = "1", until }: Props) {
  const [hours, setHours] = useState(initialHours);
  const [sort, setSort] = useState<keyof typeof sorts>("REQUEST_COUNT");
  const windowPicker = !until ? (
    <List.Dropdown tooltip="Reporting window" value={hours} onChange={setHours} storeValue={false}>
      <List.Dropdown.Item title="Last complete hour" value="1" />
      <List.Dropdown.Item title="24 hours ending a day ago" value="24" />
      <List.Dropdown.Item title="7 days ending a day ago" value="168" />
    </List.Dropdown>
  ) : undefined;
  const {
    data: result,
    isLoading,
    errorView,
    revalidate,
  } = usePlatformList(loadReport, [graphRef, report, hours, sort, until], "Couldn't load insights", windowPicker);
  if (errorView) return errorView;
  const data = result?.hours === hours && result.sort === sort ? result : undefined;
  const actions = (
    <>
      {report.type === "Field" && data && (
        <Action.Push
          title="View Recent Field Clients"
          icon={Icon.Person}
          target={<FieldClients graphRef={graphRef} field={report.field} since={data.from} />}
        />
      )}
      {(report.type === "Operations" || report.type === "Clients") && (
        <ActionPanel.Submenu title="Sort by" icon={Icon.List}>
          {Object.entries(sorts).map(([key, label]) => (
            <Action key={key} title={label} onAction={() => setSort(key as keyof typeof sorts)} />
          ))}
        </ActionPanel.Submenu>
      )}
      <Action
        title="Refresh Insights"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => revalidate()}
      />
      <Action.OpenInBrowser title="Open in Studio" url={studioUrl(graphRef)} />
    </>
  );
  const rows = data?.rows ?? [];
  const windowLabel = data
    ? [data.from, data.to]
        .map((time) => new Date(time).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }))
        .join(" – ")
    : "";
  return (
    <List
      navigationTitle={graphRef}
      isLoading={isLoading}
      isShowingDetail={!!rows.length}
      searchBarPlaceholder={`Search ${report.type.toLowerCase()} in this report`}
      searchBarAccessory={windowPicker}
    >
      {data && (
        <List.EmptyView
          title={!rows.length ? "No metrics reported" : "No matching results"}
          description={windowLabel}
          actions={<ActionPanel>{actions}</ActionPanel>}
        />
      )}
      {data && (
        <List.Section title={report.type} subtitle={rows.length === 50 ? "Top 50" : undefined}>
          {rows.map((row, i) => {
            const { title, id, subtitle } = rowInfo(row, report);
            return (
              <List.Item
                key={i}
                title={title}
                subtitle={subtitle}
                keywords={id ? [id] : []}
                detail={
                  <List.Item.Detail
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title={report.type === "Field" ? "Coordinate" : report.type.slice(0, -1)}
                          text={title}
                        />
                        {id && <List.Item.Detail.Metadata.Label title="Operation ID" text={id} />}
                        <List.Item.Detail.Metadata.Label title="Window" text={windowLabel} />
                        <Statistics row={row} report={report} />
                        {data.overview && (
                          <>
                            <List.Item.Detail.Metadata.Separator />
                            <List.Item.Detail.Metadata.Label title="Entire variant" />
                            <Statistics row={data.overview} report={report} />
                          </>
                        )}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    {id && (
                      <Action.Push
                        title="View Clients"
                        icon={Icon.Person}
                        target={
                          <Insights
                            graphRef={graphRef}
                            report={{ type: "Clients", operationId: id }}
                            initialHours={data.hours}
                            until={data.to}
                          />
                        }
                      />
                    )}
                    {id && <Action.CopyToClipboard title="Copy Operation ID" content={id} />}
                    {actions}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

type Usage = {
  namedType: string;
  namedAttribute: string;
  clientName: string | null;
  clientVersion: string | null;
  lastSeenAt: string | null;
  used: boolean;
};
async function loadClients(ref: string, field: Field, since: string) {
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

function FieldClients({ graphRef, field, since }: { graphRef: string; field: Field; since: string }) {
  const { data, isLoading, errorView } = usePlatformList(
    loadClients,
    [graphRef, field, since],
    "Couldn't load field clients",
  );
  if (errorView) return errorView;
  return (
    <List navigationTitle={field.coordinate} isLoading={isLoading}>
      {data && (
        <List.EmptyView
          title={
            data.clients.length
              ? "No matching clients"
              : data.limited
                ? "Incomplete usage report"
                : data.known
                  ? "No usage observed"
                  : "No usage data for this field"
          }
          description={
            data.limited ? "The report reached its 1,000-row limit." : "Since " + new Date(since).toLocaleString()
          }
        />
      )}
      <List.Section
        title={data?.limited ? "Partial results · 1,000-row limit" : "Clients"}
        subtitle={new Date(since).toLocaleString() + " – now"}
      >
        {data?.clients.map((c, i) => (
          <List.Item
            key={i}
            title={c.clientName || "Unidentified client"}
            subtitle={c.clientVersion ?? undefined}
            accessories={c.lastSeenAt ? [{ date: new Date(c.lastSeenAt), tooltip: "Last seen" }] : []}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Studio" url={studioUrl(graphRef)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
