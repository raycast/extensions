// Cross-cutting debug view: failed DAG runs in a time window across environments in scope.
// Group by run (default) or by DAG. Drill in -> failed tasks -> log.

import { hotkey } from "../lib/shortcut";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { compareEnvironments } from "../lib/composer";
import { matches, parseSearch } from "../lib/filter";
import { relativeTime } from "../lib/format";
import {
  clientFor,
  envKey,
  errorText,
  FAILURE_WINDOW_HOURS,
  inScope,
  queryable,
  recentFailuresQuery,
  refreshEnvironments,
  tierColor,
  tierLabel,
  useEnvInScope,
  useEnvironments,
  useProjectInScope,
} from "../lib/raycast";
import { ComposerEnvironment, DagRun } from "../lib/types";
import { DagRuns, RunListItem } from "./dag-runs";
import {
  EmptyActions,
  EnvErrorItem,
  EnvironmentActions,
  FilterSubmenu,
  LoadErrorView,
  LookupErrorsSection,
  NavigateSection,
  crumbs,
  refreshShortcut,
} from "./env-actions";

const MAX_PER_ENV = 200;
const WINDOWS = [6, 24, 72, 168];

interface EnvFailures {
  env: ComposerEnvironment;
  runs: DagRun[];
  total: number;
  error?: string;
}

export function FailuresList(props: { env?: ComposerEnvironment; project?: string; root?: boolean }) {
  // Filters handed in by a parent view are dropped once their project is no longer current or pinned.
  const propEnv = useEnvInScope(props.env);
  const propProject = useProjectInScope(props.project);
  const { data: envData, isLoading: envLoading, error: envError, revalidate: revalidateEnvs } = useEnvironments();
  const lookupErrors = envData?.errors ?? [];
  const prefHours = FAILURE_WINDOW_HOURS;
  const [hours, setHours] = useState(String(prefHours));
  const [groupByDag, setGroupByDag] = useState(false);
  const [searchText, setSearchText] = useState("");

  const scoped = useMemo(() => {
    const list = queryable(propEnv && !envData ? [propEnv] : envData?.environments);
    return list
      .filter((e) => (propEnv ? envKey(e) === envKey(propEnv) : true))
      .filter((e) => (propProject ? e.project === propProject : true))
      .sort(compareEnvironments);
  }, [envData, propEnv, propProject]);

  const {
    data: rawData,
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (uris: string[], h: number): Promise<{ hours: number; results: EnvFailures[] }> => ({
      hours: h,
      results: await Promise.all(
        scoped
          .filter((e) => uris.includes(e.airflowUri))
          .map(async (env) => {
            try {
              const { runs, total } = await clientFor(env).queryDagRuns(recentFailuresQuery(h), { max: MAX_PER_ENV });
              return { env, runs, total };
            } catch (e) {
              return { env, runs: [], total: 0, error: errorText(e) };
            }
          }),
      ),
    }),
    [scoped.map((e) => e.airflowUri), Number(hours)],
    { keepPreviousData: true, execute: scoped.length > 0 },
  );

  const refreshAll = () => {
    refreshEnvironments(revalidateEnvs);
    revalidate();
  };
  // keepPreviousData keeps the last window's runs while a new window loads: never label them with the new one.
  const data = rawData?.hours === Number(hours) ? rawData.results : undefined;
  const parsed = parseSearch(searchText);
  const sections = inScope(data, scoped).map((s) => ({
    ...s,
    loaded: s.runs.length,
    runs: s.runs.filter((r) =>
      matches(
        parsed,
        {
          project: [s.env.project],
          env: [s.env.id, tierLabel(s.env)],
          dag: [r.dag_id],
          run: [r.dag_run_id],
          type: [r.run_type],
        },
        [r.dag_id, r.dag_run_id, s.env.id, r.run_type],
      ),
    ),
  }));
  const totalShown = sections.reduce((n, s) => n + s.runs.length, 0);
  const totalLoaded = inScope(data, scoped).reduce((n, s) => n + s.runs.length, 0);
  const filteredOut = totalShown === 0 && totalLoaded > 0;
  const windowLabel = Number(hours) % 24 === 0 && Number(hours) >= 48 ? `${Number(hours) / 24}d` : `${hours}h`;
  const scopeLabel = propEnv?.id ?? propProject ?? "All environments";
  const windows = Array.from(new Set([...WINDOWS, prefHours])).sort((a, b) => a - b);

  const groupToggle = (
    <Action
      title={groupByDag ? "Group by Run" : "Group by DAG"}
      icon={Icon.AppWindowList}
      shortcut={hotkey(["cmd"], "g")}
      onAction={() => setGroupByDag((g) => !g)}
    />
  );
  const filterMenu = (
    <FilterSubmenu
      searchText={searchText}
      setSearchText={setSearchText}
      options={[
        { key: "env", value: "prod", title: "Prod Environments" },
        { key: "env", value: "stage", title: "Stage Environments" },
        { key: "env", value: "dev", title: "Dev Environments" },
        { key: "type", value: "scheduled", title: "Scheduled Runs" },
        { key: "type", value: "manual", title: "Manual Runs" },
      ]}
    />
  );

  return (
    <List
      isLoading={envLoading || isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      navigationTitle={props.root ? undefined : crumbs(scopeLabel, `${totalShown} failed in ${windowLabel}`)}
      searchBarPlaceholder="Filter failures…  dag:dwh  env:prod  type:scheduled"
      searchBarAccessory={
        <List.Dropdown tooltip="Window" value={hours} onChange={setHours}>
          {windows.map((h) => (
            <List.Dropdown.Item
              key={h}
              title={h % 24 === 0 && h >= 48 ? `Last ${h / 24} days` : `Last ${h} hours`}
              value={String(h)}
              icon={Icon.Clock}
            />
          ))}
        </List.Dropdown>
      }
    >
      {envError && !scoped.length ? (
        <LoadErrorView title="Could Not List Environments" error={envError} onRetry={refreshAll} />
      ) : lookupErrors.length === 0 ? (
        <List.EmptyView
          icon={filteredOut ? Icon.MagnifyingGlass : { source: Icon.CheckCircle, tintColor: Color.Green }}
          title={
            isLoading
              ? "Loading…"
              : filteredOut
                ? "No failed runs match these filters"
                : `No failed runs in the last ${windowLabel}`
          }
          description={
            filteredOut
              ? `${totalLoaded} failed run(s) in the window are hidden by the search`
              : `${scoped.length} environment(s) checked`
          }
          actions={
            <EmptyActions onRefresh={refreshAll}>
              {filteredOut && (
                <Action title="Clear Filters" icon={Icon.XMarkCircle} onAction={() => setSearchText("")} />
              )}
            </EmptyActions>
          }
        />
      ) : null}
      <LookupErrorsSection
        errors={lookupErrors}
        subtitle={`${scoped.length} environment(s) checked`}
        onRetry={refreshAll}
      />
      {sections.map((s) => {
        // The cap note stays visible while searching: the search only covers the newest MAX_PER_ENV failures.
        const capped = s.total > s.loaded;
        const subtitle = s.error
          ? "error"
          : `${s.runs.length}${capped ? ` · searched newest ${s.loaded} of ${s.total} (capped)` : ""} · ${tierLabel(
              s.env,
            )} · ${s.env.project}`;
        if (s.error)
          return (
            <List.Section key={envKey(s.env)} title={s.env.id} subtitle={subtitle}>
              <EnvErrorItem env={s.env} title="Could not query runs" error={s.error} onRetry={revalidate} />
            </List.Section>
          );
        if (!s.runs.length && capped)
          return (
            <List.Section key={envKey(s.env)} title={s.env.id} subtitle={subtitle}>
              <List.Item
                icon={{ source: Icon.Warning, tintColor: Color.Orange }}
                title="No match among the loaded failures"
                subtitle={`Only the newest ${s.loaded} of ${s.total} failures were loaded; older ones were not searched`}
                actions={<EmptyActions onRefresh={revalidate} />}
              />
            </List.Section>
          );
        if (!s.runs.length) return null;
        if (!groupByDag)
          return (
            <List.Section key={envKey(s.env)} title={s.env.id} subtitle={subtitle}>
              {s.runs.map((r) => (
                <RunListItemWithExtras
                  key={`${r.dag_id}|${r.dag_run_id}`}
                  env={s.env}
                  run={r}
                  extra={
                    <>
                      {groupToggle}
                      {filterMenu}
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={refreshShortcut}
                        onAction={revalidate}
                      />
                    </>
                  }
                />
              ))}
            </List.Section>
          );
        const byDag = new Map<string, DagRun[]>();
        s.runs.forEach((r) => byDag.set(r.dag_id, [...(byDag.get(r.dag_id) ?? []), r]));
        return (
          <List.Section key={envKey(s.env)} title={s.env.id} subtitle={`${byDag.size} DAGs · ${subtitle}`}>
            {[...byDag.entries()]
              .sort((a, b) => b[1].length - a[1].length)
              .map(([dagId, runs]) => (
                <List.Item
                  key={dagId}
                  icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                  title={dagId}
                  accessories={[
                    { tag: { value: `${runs.length} failed`, color: Color.Red } },
                    { tag: { value: s.env.id, color: tierColor(s.env) } },
                    { text: relativeTime(runs[0].end_date), tooltip: `Latest: ${runs[0].dag_run_id}` },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Show Failed Runs"
                        icon={Icon.List}
                        target={<DagRuns env={s.env} dagId={dagId} initialState="failed" />}
                      />
                      <Action.Push
                        title="Show All Runs"
                        icon={Icon.List}
                        target={<DagRuns env={s.env} dagId={dagId} />}
                      />
                      <Action.OpenInBrowser
                        title="Open DAG in Airflow"
                        url={clientFor(s.env).uiDagUrl(dagId)}
                        shortcut={hotkey(["cmd"], "o")}
                      />
                      <NavigateSection>
                        {groupToggle}
                        {filterMenu}
                        <Action
                          title="Refresh"
                          icon={Icon.ArrowClockwise}
                          shortcut={refreshShortcut}
                          onAction={revalidate}
                        />
                      </NavigateSection>
                      <Action.CopyToClipboard title="Copy DAG ID" content={dagId} />
                      <EnvironmentActions env={s.env} />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        );
      })}
    </List>
  );
}

/** RunListItem with extra list-level actions appended (group toggle, filters, refresh). */
function RunListItemWithExtras(props: { env: ComposerEnvironment; run: DagRun; extra: React.ReactNode }) {
  // RunListItem owns its ActionPanel; list-level actions are reachable via its Refresh plus ⌘G here.
  return <RunListItem env={props.env} run={props.run} showDagId extraActions={props.extra} />;
}
