import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { useEffect, useState } from "react";
import { findTrawler, searchLink } from "./trawler";

const LIMIT = 200;

/** Picture formats Raycast can draw itself, so these rows show the picture instead of a file icon. */
const PICTURE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".tif", ".tiff", ".bmp"]);

/** A picture on a drive or share that isn't connected can't be drawn, so it keeps the plain file icon. */
export function rowIcon(path: string) {
  return PICTURE_EXTENSIONS.has(extname(path).toLowerCase()) && existsSync(path)
    ? { source: path }
    : { fileIcon: path };
}

const KINDS = [
  { value: "all", title: "All Kinds" },
  { value: "document", title: "Documents" },
  { value: "picture", title: "Pictures" },
  { value: "video", title: "Videos" },
  { value: "audio", title: "Audio" },
  { value: "folder", title: "Folders" },
  { value: "compressed", title: "Archives" },
  { value: "executable", title: "Apps and Programs" },
];

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "results"; paths: string[] }
  | { kind: "problem"; title: string; description: string; needsApp?: boolean };

/** Splits a search into words, keeping "quoted phrases" together, as Terminal would. */
export function searchWords(text: string): string[] {
  return text.match(/[^\s"]*"[^"]*"?[^\s"]*|[^\s"]+/g) ?? [];
}

function shortPath(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** The trawler command inside the app, if this edition has one (Trawler Lite does not). */
async function findCommand(): Promise<{ command?: string; appMissing: boolean }> {
  const app = await findTrawler();
  if (!app) return { appMissing: true };
  const command = join(app.path, "Contents", "Resources", "trawler");
  return { command: existsSync(command) ? command : undefined, appMissing: false };
}

function runSearch(command: string, text: string, kind: string, signal: AbortSignal): Promise<State> {
  const args = ["--json", "--limit", String(LIMIT), "--filter", kind, "--", ...searchWords(text)];
  return new Promise((resolve) => {
    execFile(command, args, { signal, timeout: 20000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (signal.aborted) return;
      // Exit code 1 means the search found nothing.
      const code = error && "code" in error ? error.code : 0;
      if (error && code !== 1) {
        const message = String(stderr)
          .trim()
          .replace(/^trawler: /, "");
        resolve({
          kind: "problem",
          title: "Trawler could not search",
          description: message || "Open Trawler once, then try again.",
        });
        return;
      }
      try {
        const paths = stdout.trim() ? (JSON.parse(stdout) as string[]) : [];
        resolve({ kind: "results", paths });
      } catch {
        resolve({ kind: "results", paths: [] });
      }
    });
  });
}

export default function Command() {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    const query = text.trim();
    if (!query) {
      setState({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ kind: "loading" });
    const timer = setTimeout(async () => {
      const { command, appMissing } = await findCommand();
      if (controller.signal.aborted) return;
      if (appMissing) {
        setState({
          kind: "problem",
          title: "Trawler is not installed",
          description: "Get Trawler from gettrawler.app.",
          needsApp: true,
        });
        return;
      }
      if (!command) {
        setState({
          kind: "problem",
          title: "Find Files needs Trawler from gettrawler.app",
          description: "Trawler Lite can't show results here. Use Search with Trawler to open your search in the app.",
        });
        return;
      }
      setState(await runSearch(command, query, kind, controller.signal));
    }, 150);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [text, kind]);

  const query = text.trim();
  const paths = state.kind === "results" ? state.paths : [];

  return (
    <List
      isLoading={state.kind === "loading"}
      searchBarPlaceholder="Search with Trawler's syntax, e.g. invoice ext:pdf"
      onSearchTextChange={setText}
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Kind" storeValue onChange={setKind}>
          {KINDS.map((k) => (
            <List.Dropdown.Item key={k.value} value={k.value} title={k.title} />
          ))}
        </List.Dropdown>
      }
    >
      {state.kind === "idle" && (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Type to search every drive with Trawler" />
      )}
      {state.kind === "problem" && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={state.title}
          description={state.description}
          actions={
            <ActionPanel>
              {state.needsApp ? (
                <Action.OpenInBrowser title="Open Gettrawler.app" url="https://gettrawler.app" />
              ) : (
                <Action.Open title="Continue in Trawler" target={searchLink(query)} icon={Icon.ArrowRight} />
              )}
            </ActionPanel>
          }
        />
      )}
      {state.kind === "results" && paths.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matches"
          actions={
            <ActionPanel>
              <Action.Open title="Continue in Trawler" target={searchLink(query)} icon={Icon.ArrowRight} />
            </ActionPanel>
          }
        />
      )}
      {paths.length > 0 && (
        <List.Section
          title={paths.length >= LIMIT ? `First ${LIMIT} matches` : `${paths.length} matches`}
          subtitle={paths.length >= LIMIT ? "Continue in Trawler to see them all" : undefined}
        >
          {paths.map((path) => (
            <List.Item
              key={path}
              title={basename(path) || path}
              subtitle={shortPath(dirname(path))}
              icon={rowIcon(path)}
              quickLook={{ path, name: basename(path) }}
              actions={
                <ActionPanel>
                  <Action.Open title="Open" target={path} />
                  <Action.ShowInFinder path={path} />
                  <Action.Open
                    title="Continue in Trawler"
                    target={searchLink(query)}
                    icon={Icon.ArrowRight}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                  />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                  <Action.OpenWith path={path} shortcut={Keyboard.Shortcut.Common.Open} />
                  <Action.CopyToClipboard title="Copy Path" content={path} shortcut={Keyboard.Shortcut.Common.Copy} />
                  <Action.CopyToClipboard
                    title="Copy File"
                    content={{ file: path }}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
