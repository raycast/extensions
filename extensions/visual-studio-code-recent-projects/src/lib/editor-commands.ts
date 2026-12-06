import * as afs from "fs/promises";
import * as os from "os";
import path from "path";
import { getBuildNamePreference } from "./vscode";
import { fileExists, isWin } from "./utils";

export interface CommandMetadata {
  command: string;
  title: string;
  category?: string;
}

function transitFolder(): string {
  const build = getBuildNamePreference();

  let ts = path.join(os.homedir(), `Library/Application Support/${build}/User/globalStorage/tonka3000.raycast/transit`);

  if (isWin) {
    ts = path.join(os.homedir(), `AppData/Roaming/${build}/User/globalStorage/tonka3000.raycast/transit`);
  }
  return ts;
}

export async function getCommandFromVSCode() {
  const tsFolder = transitFolder();
  await afs.mkdir(tsFolder, { recursive: true });
  const requestFilename = path.join(tsFolder, "request.json");
  const exchangeDirectory = await afs.mkdtemp(path.join(tsFolder, "commands-"));
  const responseFilename = path.join(exchangeDirectory, "commands.json");
  try {
    await afs.writeFile(
      requestFilename,
      JSON.stringify({ command: "writecommands", args: { filename: responseFilename } }),
    );
    const commands = await waitForCommandsFile(responseFilename);
    if (!commands)
      throw new Error("Could not get editor commands. Make sure Raycast for VS Code is running in the editor.");
    return commands;
  } finally {
    await afs.rm(exchangeDirectory, { recursive: true, force: true });
  }
}

async function waitForCommandsFile(filename: string): Promise<CommandMetadata[] | undefined> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (await fileExists(filename)) {
      try {
        const data = await afs.readFile(filename, "utf-8");
        return JSON.parse(data) as CommandMetadata[] | undefined;
      } catch {
        // The file is probably still being written; retry shortly.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}
