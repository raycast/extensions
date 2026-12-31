import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { basename, dirname } from "node:path";
import { promisify } from "node:util";
import { useEffect, useState, type ReactNode } from "react";
import { CliDependencyError, installCommand, resolveCli, upgradeCommand } from "./cli";

const run = promisify(execFile);
type Preferences = { prunePath?: string };
export type FileEntry = { path: string; bytes: number };
export async function runText(args: readonly string[], signal?: AbortSignal, acceptPartial = false): Promise<string> {
  const exe = await resolveCli({ configuredPath: getPreferenceValues<Preferences>().prunePath, signal });
  let output: string;
  try {
    const { stdout } = await run(exe, [...args], { signal, timeout: 300_000 });
    output = stdout;
  } catch (err) {
    const cause = err as Error & { stdout?: string; stderr?: string; killed?: boolean };
    if (acceptPartial && cause.stdout?.trim().startsWith("{")) output = cause.stdout;
    else {
      const cliError = cause.stderr?.split("\n").find((line) => line.startsWith("prune: "));
      throw new Error(
        cause.killed ? "Prune timed out. Reopen the command to check the current state." : (cliError ?? cause.message),
      );
    }
  }
  return output;
}

export async function runJSON<T>(args: readonly string[], signal?: AbortSignal, acceptPartial = false): Promise<T> {
  const output = await runText(args, signal, acceptPartial);
  try {
    return JSON.parse(output) as T;
  } catch {
    throw new Error(
      "This Prune CLI does not support JSON for this command. Update Prune or configure a newer CLI build.",
    );
  }
}

export function useReport<T>(args: readonly string[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [version, setVersion] = useState(0);
  const argsKey = JSON.stringify(args);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError(undefined);
    void runJSON<T>(JSON.parse(argsKey), controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setData(result);
      },
      (cause: Error) => {
        if (!controller.signal.aborted) setError(cause);
      },
    );
    return () => controller.abort();
  }, [argsKey, version]);

  return { data, error, loading: data === undefined && !error, refresh: () => setVersion((v) => v + 1) };
}

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${number.format(bytes)} ${units[unit]}`;
}

export function FolderCommand({
  title,
  description,
  open,
}: {
  title: string;
  description: string;
  open: (folder: string) => ReactNode;
}) {
  const { push } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={title}
            icon={Icon.MagnifyingGlass}
            onSubmit={({ folders }: { folders: string[] }) => {
              if (!folders?.[0]) return setError("Choose a folder.");
              push(open(folders[0]));
            }}
          />
          <Action title="Configure Prune" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folders"
        title="Folder"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection={false}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text={description} />
    </Form>
  );
}

export function ReportList({
  title,
  loading,
  error,
  empty,
  children,
}: {
  title: string;
  loading: boolean;
  error?: Error;
  empty: string;
  children?: ReactNode;
}) {
  const dependency = error instanceof CliDependencyError ? error.kind : undefined;
  const heading =
    dependency === "missing"
      ? "Install Prune CLI"
      : dependency === "outdated"
        ? "Update Prune CLI"
        : dependency === "invalid"
          ? "Check Prune CLI Path"
          : error
            ? "Could Not Load Report"
            : loading
              ? "Checking disk…"
              : empty;
  return (
    <List navigationTitle={title} isLoading={loading} searchBarPlaceholder="Filter results">
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.MagnifyingGlass}
        title={heading}
        description={error?.message ?? (loading ? "Press Escape to cancel." : undefined)}
        actions={
          error ? (
            <ActionPanel>
              <Action title="Configure Prune" icon={Icon.Gear} onAction={openExtensionPreferences} />
              {dependency === "missing" && (
                <Action.CopyToClipboard title="Copy Homebrew Install Command" content={installCommand} />
              )}
              {dependency === "outdated" && (
                <Action.CopyToClipboard title="Copy Homebrew Upgrade Command" content={upgradeCommand} />
              )}
              <Action.OpenInBrowser
                title="View Prune Setup Guide"
                url="https://prune.gh0styx.com/guides/prune-cli-security-check-and-maintenance/"
              />
            </ActionPanel>
          ) : undefined
        }
      />
      {children}
    </List>
  );
}

export function FileResult({
  entry,
  name,
  subtitle,
  reveal = true,
  review,
  primaryReview = false,
}: {
  entry: FileEntry;
  name?: string;
  subtitle?: string;
  reveal?: boolean;
  review?: ReactNode;
  primaryReview?: boolean;
}) {
  return (
    <List.Item
      icon={reveal ? { fileIcon: entry.path } : Icon.Document}
      title={name ?? (basename(entry.path) || entry.path)}
      subtitle={subtitle ?? dirname(entry.path)}
      accessories={[{ text: formatBytes(entry.bytes) }]}
      actions={
        <ActionPanel>
          {primaryReview && review}
          {reveal && <Action.ShowInFinder path={entry.path} />}
          <Action.CopyToClipboard title="Copy Path" content={entry.path} />
          {!primaryReview && review}
        </ActionPanel>
      }
    />
  );
}
