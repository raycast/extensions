import { Action, ActionPanel, Color, Detail, Icon, List, Toast, showToast, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Everything goes through the `appling` command-line tool, which ships inside Appling.app, so this works whether
// or not the user installed the command on their PATH. Appling itself does the starting and stopping.

type Appling = {
  id: string;
  name: string;
  state:
    | "running"
    | "starting"
    | "unhealthy"
    | "stopping"
    | "failed"
    | "stopped"
    | "outside"
    | "link"
    | "file"
    | "folder"
    | "none";
  url?: string;
  ports: number[];
  folder?: string;
  startsWith?: string;
  log?: string;
};

const CANDIDATES = [
  "/opt/homebrew/bin/appling",
  "/usr/local/bin/appling",
  join(homedir(), ".local/bin/appling"),
  "/Applications/Appling.app/Contents/Helpers/appling",
  join(homedir(), "Applications/Appling.app/Contents/Helpers/appling"),
];

class NotInstalled extends Error {}

// Asks macOS where Appling is, for a copy kept outside the Applications folders.
function appPath(): Promise<string> {
  const script = `ObjC.import("AppKit");
    const url = $.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier("com.marquiseworks.appling");
    url.isNil() ? "" : url.path.js`;
  return new Promise((resolve) => {
    execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], { timeout: 5_000 }, (error, stdout) =>
      resolve(error ? "" : stdout.trim()),
    );
  });
}

// The usual places first; then wherever macOS says Appling is.
async function cliPath(): Promise<string | undefined> {
  const known = CANDIDATES.find((path) => existsSync(path));
  if (known) return known;
  const app = await appPath();
  const inside = app && join(app, "Contents/Helpers/appling");
  return inside && existsSync(inside) ? inside : undefined;
}

async function run(args: string[], timeout = 45_000): Promise<string> {
  const cli = await cliPath();
  if (!cli) throw new NotInstalled("Appling isn't installed.");
  return new Promise((resolve, reject) => {
    execFile(cli, args, { timeout }, (error, stdout, stderr) => {
      if (error) reject(new Error((stderr || stdout || error.message).trim()));
      else resolve(stdout.trim());
    });
  });
}

const live = ["running", "starting", "unhealthy", "outside"];

function stateTag(item: Appling): List.Item.Accessory {
  switch (item.state) {
    case "running":
      return { tag: { value: "Running", color: Color.Green } };
    case "starting":
      return { tag: { value: "Starting", color: Color.Yellow } };
    case "unhealthy":
      return { tag: { value: "Not answering", color: Color.Orange } };
    case "outside":
      return {
        tag: { value: "Outside Appling", color: Color.SecondaryText },
        tooltip: "Started in a terminal or by an AI tool",
      };
    case "failed":
      return { tag: { value: "Failed", color: Color.Red } };
    case "stopping":
      return { tag: { value: "Stopping", color: Color.SecondaryText } };
    default:
      return {};
  }
}

function icon(item: Appling): Icon {
  if (item.state === "link") return Icon.Link;
  if (item.state === "file") return Icon.Document;
  if (item.state === "folder") return Icon.Folder;
  return Icon.AppWindow;
}

async function act(label: string, args: string[], done: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: label });
  try {
    const message = await run(args);
    toast.style = Toast.Style.Success;
    toast.title = message.split("\n")[0] || "Done";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Appling couldn't do that";
    toast.message = error instanceof Error ? error.message.split("\n")[0] : String(error);
  }
  done();
}

function Logs({ item }: { item: Appling }) {
  const { data, isLoading } = usePromise(() => run(["logs", item.id, "-n", "120"]));
  return (
    <Detail isLoading={isLoading} navigationTitle={`${item.name} output`} markdown={"```\n" + (data ?? "") + "\n```"} />
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(
    async () => JSON.parse(await run(["list", "--json"])) as Appling[],
  );

  if (error instanceof NotInstalled) {
    return (
      <List>
        <List.EmptyView
          icon="icon.png"
          title="Get Appling to use this"
          description="Appling is a Mac launcher for the apps you build with Claude Code and Codex. Free for 7 days, then $19 once."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Get Appling" url="https://appling.app/?utm_source=raycast" />
              <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't read Appling"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const items = (data ?? []).slice().sort((a, b) => Number(live.includes(b.state)) - Number(live.includes(a.state)));

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find an appling">
      <List.EmptyView
        icon={Icon.AppWindowGrid3x3}
        title="No applings yet"
        description="Add one with /appling in Claude Code or $appling in Codex."
        actions={
          <ActionPanel>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {items.map((item) => {
        const running = live.includes(item.state);
        const startable =
          item.startsWith !== undefined &&
          ["running", "starting", "unhealthy", "outside", "stopped", "failed", "stopping"].includes(item.state);
        return (
          <List.Item
            key={item.id}
            icon={icon(item)}
            title={item.name}
            subtitle={item.url?.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            accessories={[stateTag(item)]}
            keywords={item.ports.map(String)}
            actions={
              <ActionPanel>
                {running && item.url && <Action.OpenInBrowser title="Open in Browser" url={item.url} />}
                {startable && !running && (
                  <Action
                    title="Start"
                    icon={Icon.Play}
                    onAction={() => act(`Starting ${item.name}…`, ["start", item.id], revalidate)}
                  />
                )}
                {!startable && (
                  <Action
                    title="Open"
                    icon={Icon.ArrowNe}
                    onAction={() => act(`Opening ${item.name}…`, ["open", item.id], revalidate)}
                  />
                )}
                {running && (
                  <Action
                    title="Stop"
                    icon={Icon.Stop}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                    onAction={() => act(`Stopping ${item.name}…`, ["stop", item.id], revalidate)}
                  />
                )}
                {running && item.state !== "outside" && (
                  <Action
                    title="Restart"
                    icon={Icon.RotateClockwise}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                    onAction={() => act(`Restarting ${item.name}…`, ["restart", item.id], revalidate)}
                  />
                )}
                {startable && item.state !== "outside" && (
                  <Action.Push
                    title="Show Output"
                    icon={Icon.Terminal}
                    shortcut={{ modifiers: ["cmd"], key: "l" }}
                    target={<Logs item={item} />}
                  />
                )}
                <Action.Open
                  title="Show in Appling"
                  icon={Icon.AppWindow}
                  target={`appling://open/${item.id}`}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                {item.url && (
                  <Action.CopyToClipboard
                    title="Copy Address"
                    content={item.url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                )}
                {item.folder && <Action.ShowInFinder title="Show Folder in Finder" path={item.folder} />}
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
