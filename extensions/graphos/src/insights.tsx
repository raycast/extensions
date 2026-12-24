import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import {
  loadClients,
  loadPrevious,
  loadReport,
  rowInfo,
  sorts,
  type Field,
  type Report,
  type TrafficWindow,
} from "./insight-data";
import { metrics, type Row } from "./insight-metrics";
import { usePlatformList } from "./use-platform-list";
import { studioUrl } from "./variant";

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

function windowText({ from, to }: { from: string; to: string }) {
  return [from, to]
    .map((time) => new Date(time).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }))
    .join(" – ");
}

function change(value: number | undefined, unit = "") {
  return value == null
    ? "—"
    : value.toLocaleString(undefined, { signDisplay: "exceptZero", maximumFractionDigits: 2 }) + unit;
}

function Comparison({ graphRef, report, current }: { graphRef: string; report: Report; current: TrafficWindow }) {
  const { data, isLoading, errorView } = usePlatformList(
    loadPrevious,
    [graphRef, report, current],
    "Couldn't load the previous window",
  );
  if (errorView) return errorView;
  if (!data) return <List isLoading />;
  const volume = report.type === "Operations" ? "Requests" : "Fetches";
  return (
    <List
      navigationTitle={graphRef}
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search current results"
    >
      <List.Section title={report.type} subtitle={current.rows.length === 50 ? "Current top 50" : "Current window"}>
        {current.rows.map((row, i) => {
          const { id, title } = rowInfo(row, report);
          const previous = data.match(row);
          return (
            <List.Item
              key={i}
              title={title}
              keywords={id ? [id] : []}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      {id && <List.Item.Detail.Metadata.Label title="Operation ID" text={id} />}
                      {previous && (
                        <>
                          <List.Item.Detail.Metadata.Label
                            title={volume + " change"}
                            text={change(previous.changes.count)}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Error rate change"
                            text={change(previous.changes.errorRatePoints, " pp")}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="P90 change"
                            text={change(previous.changes.p90Ms, " ms")}
                          />
                          <List.Item.Detail.Metadata.Separator />
                        </>
                      )}
                      <List.Item.Detail.Metadata.Label title="Current" text={windowText(current)} />
                      <Statistics row={row} report={report} />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label title="Previous" text={windowText(data)} />
                      {previous ? (
                        <Statistics row={previous.row} report={report} />
                      ) : (
                        <List.Item.Detail.Metadata.Label
                          title="No matching data"
                          text={data.limited ? "Previous report limited to 50 rows" : "No baseline reported"}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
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
      {data && data.rows.length > 0 && (report.type === "Operations" || report.type === "Subgraphs") && (
        <Action.Push
          title="Compare with Previous Window"
          icon={Icon.Switch}
          target={<Comparison graphRef={graphRef} report={report} current={data} />}
        />
      )}
    </>
  );
  const rows = data?.rows ?? [];
  const windowLabel = data ? windowText(data) : "";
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
