import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { useRef, useState } from "react";
import { findTrawler, searchLink } from "./trawler";

const LIMIT = 200;

/** Picture formats Raycast can draw itself, so these rows show the picture instead of a file icon. */
const PICTURE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".tif", ".tiff", ".bmp"]);

function isPicture(path: string): boolean {
  return PICTURE_EXTENSIONS.has(extname(path).toLowerCase());
}

/**
 * The pictures among the results that can be read right now. A picture on a drive or share that
 * isn't connected keeps the plain file icon. Checked off the drawing path, all at once.
 */
async function readablePictures(paths: string[]): Promise<Set<string>> {
  const pictures = paths.filter(isPicture);
  const checks = await Promise.all(
    pictures.map((path) =>
      access(path).then(
        () => path,
        () => undefined,
      ),
    ),
  );
  return new Set(checks.filter((path): path is string => path !== undefined));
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

type Setup = { command?: string; appMissing: boolean };

/** Splits a search into words, keeping "quoted phrases" together, as Terminal would. */
export function searchWords(text: string): string[] {
  return text.match(/[^\s"]*"[^"]*"?[^\s"]*|[^\s"]+/g) ?? [];
}

function shortPath(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** The trawler command inside the app, if this edition has one (Trawler Lite does not). */
async function findCommand(): Promise<Setup> {
  const app = await findTrawler();
  if (!app) return { appMissing: true };
  const command = join(app.path, "Contents", "Resources", "trawler");
  return { command: existsSync(command) ? command : undefined, appMissing: false };
}

/** Trawler's matches, or an error that says why the search failed. */
function runSearch(command: string, text: string, kind: string, signal?: AbortSignal): Promise<string[]> {
  const args = ["--json", "--limit", String(LIMIT), "--filter", kind, "--", ...searchWords(text)];
  return new Promise((resolve, reject) => {
    execFile(command, args, { signal, timeout: 20000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      // Exit code 1 means the search found nothing.
      const code = error && "code" in error ? error.code : 0;
      if (error && code !== 1) {
        const message = String(stderr)
          .trim()
          .replace(/^trawler: /, "");
        reject(new Error(message || "Open Trawler once, then try again."));
        return;
      }
      if (!stdout.trim()) {
        resolve([]);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(stdout);
      } catch {
        reject(new Error("Trawler's reply could not be read. Open Trawler once, then try again."));
        return;
      }
      if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
        reject(new Error("Trawler's reply was not a list of files. Update Trawler, then try again."));
        return;
      }
      resolve(parsed);
    });
  });
}

export default function Command() {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const query = text.trim();
  const abortable = useRef<AbortController>(null);

  const setup = usePromise(findCommand, [], { onError: () => undefined });
  const command = setup.data?.command;
  const search = usePromise(runSearchFor, [command ?? "", query, kind], {
    execute: Boolean(command && query),
    abortable,
    onError: () => undefined,
  });
  function runSearchFor(command: string, query: string, kind: string) {
    return runSearch(command, query, kind, abortable.current?.signal);
  }
  const paths = query && command ? (search.data ?? []) : [];
  const pictures = usePromise(readablePictures, [paths], { execute: paths.length > 0, onError: () => undefined });

  const problem = setup.error
    ? { title: "Could not look for Trawler", description: setup.error.message }
    : setup.data?.appMissing
      ? { title: "Trawler is not installed", description: "Get Trawler from gettrawler.app.", needsApp: true }
      : setup.data && !command
        ? {
            title: "Find Files needs Trawler from gettrawler.app",
            description:
              "Trawler Lite can't show results here. Use Search with Trawler to open your search in the app.",
          }
        : query && search.error
          ? { title: "Trawler could not search", description: search.error.message }
          : undefined;
  const searched = Boolean(query && command && !search.isLoading && !search.error && search.data);

  function rowIcon(path: string) {
    return pictures.data?.has(path) ? { source: path } : { fileIcon: path };
  }

  return (
    <List
      isLoading={setup.isLoading || (Boolean(query && command) && search.isLoading)}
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
      {!query && !problem && (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Type to search every drive with Trawler" />
      )}
      {problem && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={problem.title}
          description={problem.description}
          actions={
            <ActionPanel>
              {"needsApp" in problem ? (
                <Action.OpenInBrowser title="Open Trawler Website" url="https://gettrawler.app" />
              ) : (
                <Action.Open title="Continue in Trawler" target={searchLink(query)} icon={Icon.ArrowRight} />
              )}
            </ActionPanel>
          }
        />
      )}
      {!problem && searched && paths.length === 0 && (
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
      {!problem && paths.length > 0 && (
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
                  <Action.OpenWith path={path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
                  <Action.CopyToClipboard
                    title="Copy Path"
                    content={path}
                    shortcut={Keyboard.Shortcut.Common.CopyPath}
                  />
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
