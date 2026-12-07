// Deeplink / quicklink entry: open any level of the hierarchy directly from a launchContext.
//
//   raycast://extensions/<owner>/<extension>/index?launchContext=<url-encoded JSON>
//   { "env": "projects/p/locations/r/environments/e" }                 -> DAGs in env (a bare id works if unambiguous)
//   { "project": "my-project", "search": "is:failed" }                 -> DAGs in project, filtered
//   { "env": "...", "dag": "dwh_refresh" }                             -> runs of DAG
//   { "env": "...", "dag": "...", "state": "failed" }                  -> failed runs of DAG
//   { "env": "...", "dag": "...", "run": "<run id>" }                  -> task instances
//   { "env": "...", "dag": "...", "run": "...", "task": "x", "map": 0, "try": 1 } -> task log
//   { "view": "discover" } · { "view": "import-errors", "env"?: "..." } · { "view": "failures", "env"?: "..." }
//   { "view": "environments", "project"?: "..." } · { "view": "datasets" | "performance", "env"?: "..." }
//   { "env": "...", "view": "slowest-tasks", "hours": 24 } · { "env": "...", "view": "dataset", "dataset": "<uri>" }

import { Action, ActionPanel, Detail, Icon, List, closeMainWindow } from "@raycast/api";
import { useState } from "react";
import { CacheManager } from "../../../utils/CacheManager";
import { useCachedPromise } from "@raycast/utils";
import {
  clientFor,
  composerProjects,
  errorText,
  refreshEnvironments,
  unqueryableReason,
  useEnvironments,
  useProjectProp,
} from "../lib/raycast";
import { refreshShortcut } from "./env-actions";
import { ComposerEnvironment } from "../lib/types";
import { inlineCode } from "../lib/format";
import { DagList } from "./dag-list";
import { DagRuns } from "./dag-runs";
import { TaskInstances } from "./task-instances";
import { TaskLog } from "./task-log";
import { DagPerformance } from "./dag-performance";
import { DagTasks } from "./dag-tasks";
import { DagLineage } from "./lineage";
import { DatasetsList, RunLineage } from "./datasets";
import { EnvTaskStats, PerfOverview } from "./perf-overview";
import { DatasetDetail } from "./datasets";
import { ImportErrorsList } from "./import-errors-list";
import { DiscoverView } from "./discover";
import { HierarchyContext } from "./quicklink";
import { EnvironmentsList } from "./environments-list";
import { FailuresList } from "./failures-list";
import { useLineageGraph } from "./lineage";
import { LineageGraphView } from "./lineage-graph";

export type { HierarchyContext } from "./quicklink";

/** Airflow's own id rule (KEY_REGEX) for DAG and task ids; task group ids add dots. */
const AIRFLOW_ID = /^[A-Za-z0-9_.-]{1,250}$/;

const STRING_FIELDS = ["project", "env", "search", "dag", "state", "run", "task", "filter", "view", "dataset"] as const;
const NUMBER_FIELDS = ["map", "try", "hours"] as const;

export function isHierarchyContext(c: unknown): c is HierarchyContext {
  if (!c || typeof c !== "object" || Array.isArray(c)) return false;
  const ctx = c as Record<string, unknown>;
  // A quicklink can be edited by hand: reject wrongly typed fields instead of crashing while rendering.
  if (STRING_FIELDS.some((k) => ctx[k] !== undefined && typeof ctx[k] !== "string")) return false;
  if (NUMBER_FIELDS.some((k) => ctx[k] !== undefined && !Number.isFinite(ctx[k]))) return false;
  if (ctx.depth !== undefined && ctx.depth !== "full" && !Number.isFinite(ctx.depth)) return false;
  // Values reach headings and messages, so reject ids Airflow itself would never accept.
  for (const id of [ctx.dag, ctx.task]) if (id !== undefined && !AIRFLOW_ID.test(id as string)) return false;
  return ["project", "env", "dag", "search", "view"].some((k) => k in ctx);
}

/** Projects a saved link may open without asking: the current, pinned and recently used ones. */
export function isKnownProject(
  project: string,
  known = [...composerProjects(), ...CacheManager.getRecentlyUsedProjects()],
) {
  return known.includes(project);
}

/** The project in a full environment resource name (projects/{p}/locations/{l}/environments/{e}). */
export function projectOfEnv(env?: string): string | undefined {
  return env?.match(/^projects\/([^/]+)\/locations\/[^/]+\/environments\/[^/]+$/)?.[1];
}

/** Remember a confirmed project as recently used, so its links open without asking again. */
function rememberProject(project: string) {
  const recent = CacheManager.getRecentlyUsedProjects().filter((p) => p !== project);
  CacheManager.saveRecentlyUsedProjects([project, ...recent].slice(0, Math.max(1, CacheManager.getCacheLimit())));
}

export function HierarchyLauncher(props: { context: HierarchyContext }) {
  // A link holding only a full environment resource name still opens in that environment's project.
  const ctx = { ...props.context, project: props.context.project ?? projectOfEnv(props.context.env) };
  // Browsing a project sends the user's gcloud token to its Airflow web servers, so a link (which anyone
  // can write) only opens a project the user has not chosen before once they confirm it.
  const [confirmed, setConfirmed] = useState(() => !ctx.project || isKnownProject(ctx.project));
  if (ctx.project && !confirmed)
    return (
      <ConfirmProject
        project={ctx.project}
        onConfirm={() => {
          rememberProject(ctx.project as string);
          setConfirmed(true);
        }}
      />
    );
  return <LinkTarget context={ctx} />;
}

function ConfirmProject(props: { project: string; onConfirm: () => void }) {
  return (
    <Detail
      markdown={`# Open ${inlineCode(props.project)}?\n\nThis link opens the project ${inlineCode(
        props.project,
      )}, which is not your current, pinned or recently used project.\n\nBrowsing it sends your Google Cloud credentials to the Airflow web servers in that project. Continue only if you trust the link and the project.`}
      actions={
        <ActionPanel>
          <Action title={`Open ${props.project}`} icon={Icon.ArrowRight} onAction={props.onConfirm} />
          <Action title="Cancel" icon={Icon.XMarkCircle} onAction={() => closeMainWindow()} />
        </ActionPanel>
      }
    />
  );
}

function LinkTarget(props: { context: HierarchyContext }) {
  const ctx = props.context;
  // A saved link opens in its own project, whatever the hub currently has selected.
  useProjectProp(ctx.project);
  const { data, isLoading, error, revalidate } = useEnvironments();
  if (ctx.view === "discover") return <DiscoverView root />;
  if (ctx.view === "import-errors" && !ctx.env) return <ImportErrorsList root />;
  if (!ctx.env) {
    if (ctx.view === "environments") return <EnvironmentsList project={ctx.project} root />;
    if (ctx.view === "failures") return <FailuresList project={ctx.project} root />;
    if (ctx.view === "datasets") return <DatasetsList root />;
    if (ctx.view === "performance") return <PerfOverview root />;
    return <DagList project={ctx.project} initialSearch={ctx.search} root />;
  }
  // Saved links carry the full resource name; a bare id is accepted only when it is unambiguous.
  const all = data?.environments ?? [];
  const byId = all.filter((e) => e.id === ctx.env);
  const env = all.find((e) => e.name === ctx.env) ?? (byId.length === 1 ? byId[0] : undefined);
  if (!env && byId.length > 1) {
    const regions = byId.map((e) => inlineCode(e.location)).join(", ");
    return (
      <Detail
        markdown={`# Ambiguous environment\n\n${inlineCode(ctx.env)} exists in several regions (${regions}). Save the link again to store the full resource name.`}
      />
    );
  }
  if (!env) {
    if (isLoading) return <List isLoading searchBarPlaceholder={`Resolving ${ctx.env}…`} />;
    // A region that failed to scan may hold the environment: report those failures, not "not found".
    const lookupErrors = data?.errors ?? [];
    const title = error || lookupErrors.length ? "Environment lookup incomplete" : "Environment not found";
    const failures = lookupErrors.map(
      (e) => `- ${inlineCode(`${e.project} · ${e.location}`)}: ${inlineCode(e.message)}`,
    );
    return (
      <Detail
        markdown={`# ${title}\n\n${inlineCode(ctx.env)} was not found in the project ${inlineCode(ctx.project ?? "(current)")}.${
          error ? `\n\n> ${inlineCode(errorText(error))}` : ""
        }${failures.length ? `\n\nThese lookups failed, so it may be in one of them:\n\n${failures.join("\n")}` : ""}`}
        actions={
          <ActionPanel>
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              shortcut={refreshShortcut}
              onAction={() => refreshEnvironments(revalidate)}
            />
          </ActionPanel>
        }
      />
    );
  }
  const unsupported = unqueryableReason(env);
  if (unsupported) return <Detail markdown={`# Environment cannot be browsed\n\n${unsupported}`} />;
  if (!ctx.dag) {
    if (ctx.view === "datasets") return <DatasetsList env={env} root />;
    if (ctx.view === "failures") return <FailuresList env={env} root />;
    if (ctx.view === "performance") return <PerfOverview env={env} root />;
    if (ctx.view === "slowest-tasks") return <EnvTaskStats env={env} hours={ctx.hours ?? 24} root />;
    if (ctx.view === "import-errors") return <ImportErrorsList env={env} root />;
    if (ctx.view === "dataset" && ctx.dataset) return <DatasetLauncher env={env} uri={ctx.dataset} />;
    return <DagList env={env} initialSearch={ctx.search} root />;
  }
  if (!ctx.run && ctx.view === "perf") return <DagPerformance env={env} dagId={ctx.dag} root />;
  if (!ctx.run && ctx.view === "tasks") return <DagTasks env={env} dagId={ctx.dag} root />;
  if (!ctx.run && ctx.view === "graph")
    return <LineageGraphView env={env} dagId={ctx.dag} depth={ctx.depth === "full" ? Infinity : ctx.depth} root />;
  if (!ctx.run && ctx.view === "lineage") return <DagLineage env={env} dagId={ctx.dag} root />;
  if (ctx.run && !ctx.task && ctx.view === "run-lineage")
    return <RunLineage env={env} dagId={ctx.dag} runId={ctx.run} root />;
  if (!ctx.run) return <DagRuns env={env} dagId={ctx.dag} initialState={ctx.state} root />;
  if (!ctx.task) return <TaskInstances env={env} dagId={ctx.dag} runId={ctx.run} initialFilter={ctx.filter} root />;
  return <TaskLogLauncher env={env} ctx={ctx} root />;
}

function DatasetLauncher(props: { env: ComposerEnvironment; uri: string }) {
  const { data, isLoading, error } = useLineageGraph(props.env);
  const ds = data?.datasets.find((d) => d.uri === props.uri);
  if (ds) return <DatasetDetail env={props.env} dataset={ds} root />;
  if (isLoading) return <List isLoading searchBarPlaceholder={`Resolving ${props.uri}…`} />;
  return (
    <Detail
      markdown={`# Dataset not found\n\n${inlineCode(props.uri)}${error ? `\n\n> ${inlineCode(errorText(error))}` : ""}`}
    />
  );
}

function TaskLogLauncher(props: { env: ComposerEnvironment; ctx: HierarchyContext; root?: boolean }) {
  const { env, ctx } = props;
  const { data, isLoading, error } = useCachedPromise(
    (uri: string, d: string, r: string) => clientFor({ airflowUri: uri }).listTaskInstances(d, r),
    [env.airflowUri, ctx.dag ?? "", ctx.run ?? ""],
  );
  // With an explicit map index only that instance matches; without one, prefer the unmapped instance.
  const ti =
    ctx.map !== undefined
      ? data?.find((t) => t.task_id === ctx.task && t.map_index === ctx.map)
      : (data?.find((t) => t.task_id === ctx.task && t.map_index === -1) ?? data?.find((t) => t.task_id === ctx.task));
  if (ti) return <TaskLog env={env} ti={ti} tryNumber={ctx.try} root={props.root} />;
  if (isLoading) return <Detail isLoading markdown={`Resolving ${inlineCode(ctx.task ?? "")}…`} />;
  return (
    <Detail
      markdown={`# Task not found\n\n${inlineCode(ctx.task ?? "")} in run ${inlineCode(ctx.run ?? "")}.${error ? `\n\n> ${inlineCode(errorText(error))}` : ""}`}
    />
  );
}
