import { env } from "node:process";
import { join } from "node:path";
import type { Application } from "@raycast/api";
import { execute, findExecutable } from "./workstream.ts";
import type { Editor } from "./workstream.ts";

export const editorTitles: Record<Editor, string> = {
  vscode: "Visual Studio Code",
  zed: "Zed",
  vim: "Vim",
  ghostty: "Ghostty",
  finder: "Finder",
};

export const editorNames: Editor[] = [
  "vscode",
  "zed",
  "vim",
  "ghostty",
  "finder",
];

const graphical = {
  vscode: {
    command: "code",
    apps: ["Visual Studio Code.app", "Visual Studio Code - Insiders.app"],
    binary: "Contents/Resources/app/bin/code",
  },
  zed: {
    command: "zed",
    apps: ["Zed.app", "Zed Preview.app"],
    binary: "Contents/MacOS/cli",
  },
};

export function editorArgs(
  editor: "vscode" | "zed",
  root: string,
  repos: string[],
): string[] {
  return [
    editor === "vscode" ? "--new-window" : "--new",
    ...(repos.length ? repos : [root]),
  ];
}

export async function openGraphical(
  editor: "vscode" | "zed",
  root: string,
  repos: string[],
  applications: Application[],
): Promise<void> {
  const spec = graphical[editor];
  const appPaths = applications
    .filter((app) => spec.apps.some((name) => app.path.endsWith("/" + name)))
    .map((app) => app.path);
  appPaths.push(
    ...spec.apps.flatMap((name) => [
      join("/Applications", name),
      join(env.HOME ?? "", "Applications", name),
    ]),
  );
  const executable = await findExecutable(
    spec.command,
    appPaths.map((path) => join(path, spec.binary)),
  );
  if (!executable)
    throw new Error(`Install ${editorTitles[editor]} to open this workstream.`);
  await execute(executable, editorArgs(editor, root, repos));
}

export function jetBrainsApps(applications: Application[]): Application[] {
  return applications.filter((app) => {
    const bundleId = app.bundleId?.toLowerCase() ?? "";
    return (
      bundleId === "com.google.android.studio" ||
      (bundleId.startsWith("com.jetbrains.") &&
        !/(toolbox|gateway|client|fleet)/.test(bundleId))
    );
  });
}

const terminalVim = `
on run argv
  set directory to quoted form of item 1 of argv
  set editorBin to quoted form of item 2 of argv
  tell application id "com.apple.Terminal"
    do script "cd " & directory & " && exec " & editorBin & " ."
    activate
  end tell
end run
`;

async function resolveVim(): Promise<string> {
  return (
    (await findExecutable("nvim")) ??
    (await findExecutable("vim")) ??
    "/usr/bin/vim"
  );
}

export async function openGhostty(
  path: string,
  applications: Application[],
): Promise<void> {
  const ghostty = applications.find(
    (app) => app.bundleId === "com.mitchellh.ghostty",
  );
  if (!ghostty) {
    throw new Error("Install Ghostty to open this workstream.");
  }
  await execute("/usr/bin/open", [
    "-n",
    "-a",
    ghostty.path,
    "--args",
    `--working-directory=${path}`,
  ]);
}

export async function openVim(
  path: string,
  applications: Application[],
): Promise<void> {
  const vimBin = await resolveVim();
  const ghostty = applications.find(
    (app) => app.bundleId === "com.mitchellh.ghostty",
  );
  if (ghostty) {
    await execute("/usr/bin/open", [
      "-n",
      "-a",
      ghostty.path,
      "--args",
      `--working-directory=${path}`,
      "-e",
      vimBin,
      ".",
    ]);
    return;
  }
  const { runAppleScript } = await import("@raycast/utils");
  await runAppleScript(terminalVim, [path, vimBin]);
}
