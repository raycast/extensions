// Shared action sections: environment links, search-token filters, and hierarchy navigation.

import { SaveQuicklinkAction } from "./quicklink";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { consoleDagsBucketUrl, consoleEnvironmentUrl, consoleLogsUrl } from "../lib/composer";
import { TokenKey, setToken } from "../lib/filter";
import { codeBlock, inlineCode } from "../lib/format";
import { errorText, useEnvInScope } from "../lib/raycast";
import { hotkey } from "../lib/shortcut";
import { ComposerEnvironment, EnvironmentListing } from "../lib/types";
import { SwitchProjectAction } from "./project-picker";

export function EnvironmentActions(props: { env: ComposerEnvironment; title?: string }) {
  const { env } = props;
  const bucket = consoleDagsBucketUrl(env);
  return (
    <ActionPanel.Section title={props.title ?? `Environment · ${env.id}`}>
      <Action.OpenInBrowser
        title="Open Airflow UI"
        url={env.airflowUri}
        icon={Icon.Globe}
        shortcut={hotkey(["cmd", "shift"], "a")}
      />
      <Action.OpenInBrowser title="Open Composer Monitoring" url={consoleEnvironmentUrl(env)} icon={Icon.LineChart} />
      <Action.OpenInBrowser title="Open Composer Logs" url={consoleLogsUrl(env)} icon={Icon.Terminal} />
      {bucket && <Action.OpenInBrowser title="Open DAGs Bucket" url={bucket} icon={Icon.Folder} />}
      <Action.CopyToClipboard title="Copy Airflow URI" content={env.airflowUri} />
      <Action.CopyToClipboard title="Copy Environment Resource Name" content={env.name} />
      <SaveQuicklinkAction
        context={{ project: env.project, env: env.name }}
        name={`Composer · ${env.id}`}
        shortcut={false}
      />
    </ActionPanel.Section>
  );
}

export interface FilterOption {
  key: TokenKey;
  value: string;
  title: string;
}

/** Submenu that writes key:value tokens into the search bar (and one to clear them). */
export function FilterSubmenu(props: {
  searchText: string;
  setSearchText: (s: string) => void;
  options: FilterOption[];
  title?: string;
}) {
  const { searchText, setSearchText } = props;
  return (
    <ActionPanel.Submenu title={props.title ?? "Filter…"} icon={Icon.Filter} shortcut={hotkey(["cmd"], "f")}>
      {props.options.map((o) => (
        <Action
          key={`${o.key}:${o.value}`}
          title={o.title}
          icon={Icon.Filter}
          onAction={() => setSearchText(setToken(searchText, o.key, o.value))}
        />
      ))}
      <Action title="Clear Filters" icon={Icon.XMarkCircle} onAction={() => setSearchText("")} />
    </ActionPanel.Submenu>
  );
}

/** "Up" (pop) plus any number of widen/narrow pushes supplied by the caller. */
export function NavigateSection(props: { upTitle?: string; children?: React.ReactNode }) {
  const { pop } = useNavigation();
  return (
    <ActionPanel.Section title="Navigate">
      {props.upTitle && (
        <Action
          title={`Up to ${props.upTitle}`}
          icon={Icon.ArrowUp}
          shortcut={hotkey(["cmd"], "arrowUp")}
          onAction={pop}
        />
      )}
      <>{props.children}</>
      <SwitchProjectAction />
    </ActionPanel.Section>
  );
}

export const refreshShortcut: Keyboard.Shortcut = hotkey(["cmd"], "r");
export const detailShortcut: Keyboard.Shortcut = hotkey(["cmd"], "d");

/**
 * Row for a list whose data failed to load, with Retry. A row rather than an EmptyView: Raycast hides
 * the EmptyView while any item is shown, and lists keep the previous rows after a failed refresh.
 */
export function LoadErrorView(props: { title: string; error: unknown; onRetry: () => void }) {
  const message = errorText(props.error);
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={props.title}
      subtitle={message}
      detail={<List.Item.Detail markdown={`### ${props.title}\n\n${codeBlock(message)}`} />}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={refreshShortcut} onAction={props.onRetry} />
          <SwitchProjectAction />
          <Action.CopyToClipboard title="Copy Error" content={message} />
        </ActionPanel>
      }
    />
  );
}

/** Clears the search bar; renders nothing when it is already empty. */
export function ClearFiltersAction(props: { searchText: string; setSearchText: (s: string) => void }) {
  if (!props.searchText) return null;
  return <Action title="Clear Filters" icon={Icon.XMarkCircle} onAction={() => props.setSearchText("")} />;
}

/**
 * Row shown when a list has nothing to show, carrying the list's own actions. A row rather than an
 * EmptyView, so it stays visible next to warning rows (lookup errors, run warnings).
 */
export function EmptyRow(props: { title: string; subtitle?: string; filtered?: boolean; actions: React.ReactNode }) {
  return (
    <List.Item
      icon={props.filtered ? Icon.MagnifyingGlass : Icon.Info}
      title={props.title}
      subtitle={props.subtitle}
      actions={<ActionPanel>{props.actions}</ActionPanel>}
    />
  );
}

export function crumbs(...parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(" › ");
}

/** Actions for an empty list: refresh it, or move to another project. */
export function EmptyActions(props: { onRefresh: () => void; children?: React.ReactNode }) {
  return (
    <ActionPanel>
      <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={refreshShortcut} onAction={props.onRefresh} />
      <>{props.children}</>
      <SwitchProjectAction />
    </ActionPanel>
  );
}

/** Row for one environment whose query failed, with Retry. */
export function EnvErrorItem(props: { env: ComposerEnvironment; title: string; error: string; onRetry: () => void }) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={props.title}
      subtitle={props.error}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={refreshShortcut} onAction={props.onRetry} />
          <SwitchProjectAction />
          <EnvironmentActions env={props.env} />
        </ActionPanel>
      }
    />
  );
}

/** Regions or projects whose environment lookup failed: the results shown are incomplete. */
export function LookupErrorsSection(props: {
  errors?: EnvironmentListing["errors"];
  onRetry: () => void;
  subtitle?: string;
}) {
  if (!props.errors?.length) return null;
  return (
    <List.Section title="Environment Lookup Errors (Results Incomplete)" subtitle={props.subtitle}>
      {props.errors.map((e) => (
        <List.Item
          key={`${e.project}/${e.location}/${e.message}`}
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          title={`${e.project} · ${e.location}`}
          subtitle={e.message}
          accessories={e.status ? [{ text: `HTTP ${e.status}` }] : undefined}
          actions={
            <ActionPanel>
              <Action title="Retry Environment Scan" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
              <SwitchProjectAction />
              <Action.CopyToClipboard title="Copy Error" content={e.message} />
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

/**
 * Renders a drill-down view only while its environment's project is current or pinned. A project switch
 * pushes a new list on top of older views; once they are out of scope they stop querying and say so.
 */
export function EnvScopeGuard(props: {
  env: ComposerEnvironment;
  kind: "list" | "detail";
  /** The command's root view (a quicklink): there is nothing to go back to. */
  root?: boolean;
  children: React.ReactNode;
}) {
  const inScope = useEnvInScope(props.env);
  const { pop } = useNavigation();
  if (inScope) return <>{props.children}</>;
  const text = `${props.env.project} is no longer the current or a pinned project, so ${props.env.id} is not queried here.`;
  const actions = (
    <ActionPanel>
      <SwitchProjectAction />
      {!props.root && <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />}
    </ActionPanel>
  );
  return props.kind === "list" ? (
    <List>
      <List.EmptyView
        icon={{ source: Icon.Warning, tintColor: Color.Orange }}
        title="Project No Longer in Scope"
        description={text}
        actions={actions}
      />
    </List>
  ) : (
    <Detail
      markdown={`# Project no longer in scope\n\n${inlineCode(props.env.project)} is no longer the current or a pinned project, so ${inlineCode(props.env.id)} is not queried here.`}
      actions={actions}
    />
  );
}
