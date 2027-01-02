import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { Clipboard, environment, open, showHUD } from "@raycast/api";
import { runCollector } from "./collector";
import { harnesses, type Provider } from "./harnesses";
import type { Session } from "./status";

const execute = promisify(execFile);

export function sessionTarget(item: Session, preferOrigin = true) {
  return (
    (preferOrigin ? item.originUrl : undefined) ||
    item.openUrl ||
    harnesses[item.provider].sessionUrl?.replace(
      "{id}",
      encodeURIComponent(item.sessionId),
    )
  );
}

const editorApps = {
  cursor: "/Applications/Cursor.app",
  vscode: "/Applications/Visual Studio Code.app",
};

export function originatingTerminal(item: Session) {
  return (
    item.terminalOrigin?.host ??
    (item.terminalUrl && item.status !== "idle" ? "iterm" : undefined)
  );
}

async function revealTerminal(item: Session) {
  if (!originatingTerminal(item)) return false;
  try {
    const destination = JSON.parse(
      await runCollector("prepare-terminal", item.terminalSessionId ?? item.id),
    ) as {
      url?: string;
      tty?: string;
      editor?: keyof typeof editorApps;
    };
    if (destination.url?.startsWith("iterm2:reveal?sessionid=")) {
      await open(destination.url);
      return true;
    }
    if (destination.tty && /^\/dev\/ttys[0-9]+$/.test(destination.tty)) {
      const { stdout } = await execute(
        "/usr/bin/osascript",
        [
          join(environment.assetsPath, "reveal-terminal.applescript"),
          destination.tty,
        ],
        { timeout: 20_000 },
      );
      return stdout.trim() === "true";
    }
    if (destination.editor && Object.hasOwn(editorApps, destination.editor)) {
      await open(editorApps[destination.editor]);
      return true;
    }
  } catch {
    // The terminal may already be closed or macOS may deny tab selection.
  }
  return false;
}

export async function openAgent(item: Session, preferOrigin = true) {
  if (preferOrigin && item.originUrl) {
    try {
      await open(item.originUrl, "com.linear");
    } catch {
      await open(item.originUrl);
    }
    return;
  }
  if (preferOrigin && (await revealTerminal(item))) return;
  const target = sessionTarget(item, preferOrigin);
  if (target) {
    await open(target);
    return;
  }
  const opener = appOpeners[item.provider];
  if (!opener) throw new Error("No link found for this session.");
  await opener.open(item);
}

export function sessionSourceLabel(item: Session, includeWorkers = true) {
  const provider = harnesses[item.provider].label;
  const label =
    item.origin === "linear-workbench"
      ? `${provider} · Linear Workbench`
      : provider;
  const count = item.workers?.length;
  return includeWorkers && count
    ? `${label} · ${count} worker${count === 1 ? "" : "s"}`
    : label;
}

async function openAntigravity(item: Session) {
  await open("/Applications/Antigravity.app");
  const deadline = Date.now() + 8_000;
  do {
    const result = JSON.parse(
      await runCollector(
        "focus-antigravity",
        item.sessionId,
        item.sourceApp || "antigravity",
      ),
    ) as { focused: boolean; unsupported?: boolean };
    if (result.focused) return;
    if (result.unsupported) break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);

  await Clipboard.copy(item.parentTitle || item.title, { concealed: true });
  await showHUD(
    item.parentTitle
      ? "Parent conversation title copied. Find it in Antigravity with ⌘K."
      : "Session title copied. Find it in Antigravity with ⌘K.",
  );
}

const appOpeners: Partial<
  Record<
    Provider,
    {
      open: (item: Session) => Promise<void>;
      searchTitle?: (item: Session) => string;
    }
  >
> = {
  antigravity: {
    open: openAntigravity,
    searchTitle: (item) => item.parentTitle || item.title,
  },
};

export function sessionSearchTitle(item: Session) {
  return appOpeners[item.provider]?.searchTitle?.(item);
}

export function resumeCommand(item: Session) {
  const command = harnesses[item.provider].resumeCommand;
  if (!command) return;
  const quote = (text: string) => "'" + text.replace(/'/g, "'\\''") + "'";
  const prefix = item.cwd ? `cd ${quote(item.cwd)} && ` : "";
  return `${prefix}${command} ${quote(item.parentSessionId ?? item.sessionId)}`;
}
