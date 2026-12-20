import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { MiseExitError } from "../mise/exec";
import {
  CONFIG_FORMS_GUIDE,
  CONFIG_FORMS_REMOVED_IN,
  removedConfigError,
  removedConfigSummary,
  type RemovedConfigError,
} from "../mise/removed";

// The view renders LoadError in place of its list, so the hook's default failure toast is off.
export const loadErrorInView = { onError: () => undefined };

export const REMOVED_CONFIG_TITLE = "mise config uses removed syntax";

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  const removed = removedConfigIn(error);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={removed ? REMOVED_CONFIG_TITLE : "Couldn't load from mise"}
      description={removed ? removedConfigDescription(removed) : loadErrorMessage(error)}
      actions={
        <ActionPanel>
          {removed && <RemovedConfigActions error={removed} />}
          <Action
            title="Retry"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={retry}
          />
          <Action.CopyToClipboard title="Copy Error" content={error.message} />
        </ActionPanel>
      }
    />
  );
}

export function RemovedConfigActions({ error }: { error: RemovedConfigError }) {
  return (
    <>
      <Action.Open title="Open Config File" target={error.configFile} />
      <Action.OpenInBrowser title="Open Config Documentation" url={CONFIG_FORMS_GUIDE} />
    </>
  );
}

export function removedConfigIn(error: Error): RemovedConfigError | undefined {
  return error instanceof MiseExitError ? removedConfigError(error.stderr) : undefined;
}

function removedConfigDescription(error: RemovedConfigError): string {
  return `mise ${CONFIG_FORMS_REMOVED_IN} removed syntax this config still uses, so mise can't read it. ${removedConfigSummary(error)}`;
}

export function loadErrorMessage(error: Error): string {
  if (!(error instanceof MiseExitError)) return error.message;
  const removed = removedConfigIn(error);
  if (removed) return removedConfigSummary(removed);
  const lines = error.stderr.split("\n").map((line) => line.trim());
  return lines.findLast((line) => line !== "") ?? error.message;
}
