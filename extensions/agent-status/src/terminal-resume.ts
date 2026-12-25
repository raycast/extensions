import { Clipboard, open, showToast } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import { execFile } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir, userInfo } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { codexWorkDirectory } from "./codex-threads";
import { quoteShellArgument } from "./hook-config";
import { openCodeDatabase, openCodeId, uuid } from "./session-catalog";
import type { Session } from "./status";

export type ResumeTerminal =
  "terminal" | "ghostty" | "cmux" | "iterm" | "warp" | "copy";

const run = promisify(execFile);

async function savedWorkDirectory(session: Session) {
  if (session.workdir) return session.workdir;
  if (!session.sessionRef) return undefined;
  if (session.surface === "codex-cli")
    return codexWorkDirectory(session.sessionRef);
  if (session.surface === "antigravity-cli" && uuid.test(session.sessionRef)) {
    try {
      const [row] = await executeSQL<{ workspace_uris: string }>(
        join(
          homedir(),
          ".gemini",
          "antigravity-cli",
          "conversation_summaries.db",
        ),
        `SELECT workspace_uris FROM conversation_summaries WHERE conversation_id = '${session.sessionRef}'`,
      );
      const uris: unknown = JSON.parse(row?.workspace_uris ?? "[]");
      const uri = Array.isArray(uris)
        ? uris.find(
            (value) => typeof value === "string" && value.startsWith("file:"),
          )
        : undefined;
      if (uri) return fileURLToPath(uri);
    } catch {
      return undefined;
    }
  }
  if (session.surface === "opencode" && openCodeId.test(session.sessionRef)) {
    const [row] = await executeSQL<{ directory: string }>(
      openCodeDatabase,
      `SELECT directory FROM session WHERE id = '${session.sessionRef}'`,
    ).catch(() => []);
    return row?.directory;
  }
}

async function workDirectory(session: Session) {
  const saved = await savedWorkDirectory(session);
  if (
    !saved ||
    !isAbsolute(saved) ||
    saved.includes("\0") ||
    /[\r\n]/.test(saved)
  )
    return homedir();
  if (!(await stat(saved).catch(() => undefined))?.isDirectory())
    throw new Error(
      "The working folder is unavailable. Use Copy Resume Command from a terminal in the project.",
    );
  return saved;
}

async function openCommandFile(
  command: string,
  cwd: string,
  application: string,
) {
  const folder = await mkdtemp(join(tmpdir(), "agent-status-resume-"));
  const launcher = join(folder, "Resume Agent.command");
  try {
    await writeFile(
      launcher,
      [
        "#!/bin/sh",
        '/bin/rm -f "$0"',
        '/bin/rmdir "$(/usr/bin/dirname "$0")" 2>/dev/null',
        "cd " + quoteShellArgument(cwd) + " || exit 1",
        "exec " + command,
        "",
      ].join("\n"),
      { mode: 0o700, flag: "wx" },
    );
    await open(launcher, application);
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}

export async function resumeInTerminal(
  terminal: Exclude<ResumeTerminal, "copy">,
  command: string,
  session: Session,
) {
  const cwd = await workDirectory(session);
  switch (terminal) {
    case "terminal":
      await openCommandFile(command, cwd, "com.apple.Terminal");
      break;
    case "cmux":
      await openCommandFile(command, cwd, "com.cmuxterm.app");
      break;
    case "ghostty":
      await run("/usr/bin/open", [
        "-n",
        "-b",
        "com.mitchellh.ghostty",
        "--args",
        "--working-directory=" + cwd,
        "-e",
        userInfo().shell || "/bin/zsh",
        "-lic",
        "exec " + command,
      ]);
      break;
    case "iterm":
      await open(
        "iterm2:/command?c=" +
          encodeURIComponent(command) +
          "&d=" +
          encodeURIComponent(cwd),
      );
      break;
    case "warp":
      await open("warp://action/new_window?path=" + encodeURIComponent(cwd));
      await Clipboard.copy(command);
      await showToast({
        title: "Resume Command Copied",
        message: "Paste it into the new Warp window.",
      });
      break;
  }
}
