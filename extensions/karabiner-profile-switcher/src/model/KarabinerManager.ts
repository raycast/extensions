import { execFile as ExecFile } from "child_process";
import { existsSync } from "fs";
import { promisify } from "util";

import { ILayout, ILayoutManager } from "./interfaces";

const execFile = promisify(ExecFile);
const karabinerCliPaths = [
  // Karabiner-Elements 17.0.0 and later
  "/Applications/Karabiner-Elements.app/Contents/Helpers/karabiner_cli",
  "/Library/Application Support/org.pqrs/Karabiner-Elements/bin/karabiner_cli",
];

function getKarabinerCliPath(): string {
  const path = karabinerCliPaths.find((path) => existsSync(path));
  if (!path) {
    throw new Error(`karabiner_cli not found at ${karabinerCliPaths.join(" or ")}`);
  }
  return path;
}

export async function isKarabinerCliAvailable(): Promise<boolean> {
  return karabinerCliPaths.some((path) => existsSync(path));
}

export const KarabinerManager: ILayoutManager = class KarabinerProfile implements ILayout {
  static activeInput?: string;

  private constructor(
    readonly id: string,
    readonly title: string,
  ) {}

  get active(): boolean {
    return this.title === KarabinerManager.activeInput;
  }

  public async activate(): Promise<void> {
    const result = await execFile(getKarabinerCliPath(), ["--select-profile", this.id]);
    const status = result.stdout.split("\n")[0];
    if (status.startsWith("[error]")) {
      throw new Error(`Karabiner Profile "${this.title}" not found`);
    } else {
      return;
    }
  }

  static async getAll() {
    // Fetch data
    const karabinerCliPath = getKarabinerCliPath();
    const [inputsResult, activeResult] = await Promise.all([
      execFile(karabinerCliPath, ["--list-profile-names"]),
      execFile(karabinerCliPath, ["--show-current-profile-name"]),
    ]);

    // Set active source
    KarabinerManager.activeInput = activeResult.stdout.split("\n")[0];

    // Create instances
    const profileNames = inputsResult.stdout.split("\n");
    const sources: Array<ILayout> = [];
    for (const profileName of profileNames) {
      if (profileName.length === 0) continue;
      sources.push(new KarabinerProfile(profileName, profileName));
    }
    return sources;
  }
};
