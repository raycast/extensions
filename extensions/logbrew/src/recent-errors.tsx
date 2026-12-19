import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import type { ErrorLog, Outcome, Project } from "./api";
import { SignOutAction, StatusView, severityIcon, severityTag, useConnection, useSignIn } from "./raycast";
import { errorLogLink, listProjects, listRecentErrors } from "./logbrew";
import { screenOf, viewOf } from "./screens";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import type { Connection } from "./raycast";
import type { Inputs } from "./screens";
import type { JSX } from "react";
import type { ProjectChoice } from "./projects";

const nothing = 0;

function firstLine(message: string): string {
  const [line = ""] = message.split("\n");
  return line === "" ? "Error without a message" : line;
}

function ErrorItem(props: Readonly<{ connection: Connection; log: ErrorLog; onReload: () => void }>): JSX.Element {
  const { connection, log, onReload } = props;
  const link = errorLogLink(connection.origins, log);
  return (
    <List.Item
      accessories={[
        severityTag(log.severity),
        { date: new Date(log.occurredAt), tooltip: `Seen ${new Date(log.occurredAt).toLocaleString()}` },
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title={log.traceId === "" ? "Open Logs in LogBrew" : "Open Trace in LogBrew"}
            url={link}
          />
          <Action.CopyToClipboard content={log.message} shortcut={Keyboard.Shortcut.Common.Copy} title="Copy Message" />
          {log.traceId === "" ? undefined : <Action.CopyToClipboard content={log.traceId} title="Copy Trace ID" />}
          <Action
            icon={Icon.ArrowClockwise}
            onAction={onReload}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            title="Reload"
          />
          <SignOutAction connection={connection} onSignedOut={onReload} />
        </ActionPanel>
      }
      icon={severityIcon(log.severity)}
      id={log.id}
      keywords={[log.serviceName, log.environment, log.release].filter((word) => word !== "")}
      subtitle={log.serviceName}
      title={firstLine(log.message)}
    />
  );
}

function ProjectPicker(
  props: Readonly<{ onChange: (id: string) => void; projects: readonly Project[]; value: string }>,
): JSX.Element {
  const { onChange, projects, value } = props;
  return (
    <List.Dropdown onChange={onChange} tooltip="Project" value={value}>
      {projects.map((project) => (
        <List.Dropdown.Item key={project.id} title={project.name} value={project.id} />
      ))}
    </List.Dropdown>
  );
}

async function loadProjects(connection: Connection | undefined): Promise<Outcome<readonly Project[]> | undefined> {
  return connection === undefined ? undefined : listProjects(connection.platform);
}

async function loadErrors(
  connection: Connection | undefined,
  projectId: string,
): Promise<Outcome<readonly ErrorLog[]> | undefined> {
  if (connection === undefined || projectId === "") {
    return undefined;
  }
  return listRecentErrors(connection.platform, projectId);
}

function chosen(projects: Outcome<readonly Project[]> | undefined, stored: string): ProjectChoice {
  const choices = projects?.kind === "ok" ? projects.value : [];
  if (choices.some((project) => project.id === stored)) {
    return { choices, projectId: stored };
  }
  const [first] = choices;
  return { choices, projectId: first?.id ?? "" };
}

type Loaded = Readonly<{
  errors: Outcome<readonly ErrorLog[]> | undefined;
  projects: Outcome<readonly Project[]> | undefined;
}>;

function errorsResult(loaded: Loaded): Inputs<ErrorLog>["result"] {
  const { errors, projects } = loaded;
  if (projects?.kind !== "ok") {
    return projects;
  }
  return projects.value.length === nothing ? { kind: "ok", value: [] } : errors;
}

export default function RecentErrors(): JSX.Element {
  const connection = useConnection();
  const [stored, setStored] = useCachedState("recent-errors-project", "");
  const projects = useCachedPromise(loadProjects, [connection], { keepPreviousData: true });
  const { choices, projectId } = chosen(projects.data, stored);
  const errors = useCachedPromise(loadErrors, [connection, projectId], { keepPreviousData: true });
  function reload(): void {
    projects.revalidate();
    errors.revalidate();
  }
  const progress = {
    loading: errors.isLoading || projects.isLoading,
    result: errorsResult({ errors: errors.data, projects: projects.data }),
  };
  const { signIn, start } = useSignIn(connection, reload, progress);
  const view = viewOf({
    ...progress,
    hasProjects: projects.data?.kind === "ok" ? choices.length > nothing : undefined,
    signIn,
    validUrl: connection !== undefined,
  });
  return (
    <List
      filtering
      isLoading={errors.isLoading || projects.isLoading || signIn.kind === "starting" || signIn.kind === "waiting"}
      searchBarAccessory={
        choices.length > nothing ? (
          <ProjectPicker onChange={setStored} projects={choices} value={projectId} />
        ) : undefined
      }
      searchBarPlaceholder="Filter errors by message or service"
    >
      <StatusView connection={connection} onRetry={reload} onSignIn={start} screen={screenOf(view, "errors")} />
      {connection === undefined || view.kind !== "ready"
        ? undefined
        : view.items.map((log) => <ErrorItem connection={connection} key={log.id} log={log} onReload={reload} />)}
    </List>
  );
}
