import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function runSpencer(helperPath: string, args: string[]) {
  try {
    const { stdout } = await exec("/bin/bash", [helperPath, ...args], { timeout: 60_000 });
    return stdout;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    if (stderr) throw new Error(stderr);
    throw error;
  }
}

export async function listWorkspaces(helperPath: string) {
  const output = await runSpencer(helperPath, ["list"]);
  const [header, ...lines] = output.split(/\r?\n/);
  if (/^No (?:saved |available )?layouts(?: found| available)?\.?$/.test(header)) return [];
  if (header !== "Available layouts:") throw new Error("Spencer returned an unexpected workspace list.");
  return [...new Set(lines.filter((line) => line.startsWith("  ") && line.length > 2).map((line) => line.slice(2)))];
}

export async function restoreWorkspace(helperPath: string, name: string) {
  await runSpencer(helperPath, ["restore", name]);
}

async function writeCommandFile(directory: string, filename: string, content: string) {
  const temporary = join(directory, `.spencer-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { mode: 0o755, flag: "wx" });
    await rename(temporary, join(directory, filename));
  } finally {
    await rm(temporary, { force: true });
  }
}

function quoteShellArgument(value: string) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

export async function createShortcutCommands(helperPath: string, directory: string, workspaceNames: string[]) {
  await mkdir(directory, { recursive: true });
  const quotedHelperPath = quoteShellArgument(helperPath);

  for (const name of workspaceNames) {
    const slug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "workspace";
    const id = createHash("sha256").update(name).digest("hex").slice(0, 16);
    const quotedName = quoteShellArgument(name);
    const command = [
      "#!/bin/bash",
      "# @raycast.schemaVersion 1",
      `# @raycast.title Restore ${name}`,
      "# @raycast.mode compact",
      "# @raycast.packageName Spencer Workspaces",
      "# @raycast.icon 🪟",
      "",
      `if [[ ! -f ${quotedHelperPath} ]]; then`,
      '  printf "%s\\n" "Open the Spencer extension in Raycast and regenerate this hotkey command."',
      "  exit 1",
      "fi",
      `exec /bin/bash ${quotedHelperPath} restore ${quotedName} 2>&1`,
      "",
    ].join("\n");
    await writeCommandFile(directory, `restore-${slug}-${id}.sh`, command);
  }
}
