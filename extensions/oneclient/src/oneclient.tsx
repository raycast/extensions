import { Action, ActionPanel, getApplications, Icon, List, openExtensionPreferences } from "@raycast/api";
import { existsSync } from "node:fs";
import { CLI_DOWNLOAD, CliError } from "./cli";
import { databasePath } from "./paths";

const NOT_INSTALLED = "OneClient Is Not Installed";
const NEVER_OPENED = "Open OneClient Once";

export async function requireOneClient() {
  if (process.platform === "darwin") {
    const apps = await getApplications();
    if (!apps.some((app) => app.bundleId === "org.polyfrost.OneClient")) throw new Error(NOT_INSTALLED);
  }
  if (!existsSync(databasePath())) throw new Error(NEVER_OPENED);
}

export function errorDetails(error: Error) {
  if (error.message === NOT_INSTALLED) return { title: NOT_INSTALLED, description: "Install it, then open it once." };
  if (error.message === NEVER_OPENED) return { title: NEVER_OPENED, description: "It has not set up its files yet." };
  if (error instanceof CliError) return { title: "OneClient CLI Needed", description: `${error.message}.` };
  return { title: "Could Not Read OneClient", description: error.message };
}

export function OneClientErrorActions({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <ActionPanel>
      {error.message === NOT_INSTALLED ? (
        <Action.OpenInBrowser title="Get OneClient" url="https://polyfrost.org/projects/oneclient" />
      ) : (
        <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retry} />
      )}
      {error instanceof CliError && error.problem !== "timeout" && (
        <>
          <Action.OpenInBrowser title="Get the CLI" url={CLI_DOWNLOAD} />
          <Action title="Open Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </>
      )}
    </ActionPanel>
  );
}

export function OneClientError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      {...errorDetails(error)}
      actions={<OneClientErrorActions error={error} retry={retry} />}
    />
  );
}
