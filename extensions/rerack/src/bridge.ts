export type LayoutInfo = {
  name: string;
  windows: number;
  apps: number;
  displays: number;
  unavailable: boolean;
};
export type AppInfo = { bundle: string; allowed: boolean; hidden: boolean; status: string };
type Frame = { x: number; y: number; w: number; h: number };
type Slot = { bundle: string; display: string; rect: Frame };
export type Preview = {
  name: string;
  moves: Slot[];
  unchanged: number;
  reopen: string[];
  skipped: string[];
  displays: { id: string; area: Frame }[];
};

type CommandResult = { code: number; output: string; error: string };

// Swift handles the same argument array and exit codes as the standalone CLI.
export function createClient(invoke: (args: string[]) => Promise<string>) {
  async function run(args: string[], allowPartial = false): Promise<string> {
    const { code, output, error } = JSON.parse(await invoke(args)) as CommandResult;
    if (code === 0 || (code === 3 && allowPartial)) return output.trim();

    // A partial restore includes both the app-specific error and placement counts.
    const detail = code === 3 ? [error.trim(), output.trim()].filter(Boolean).join("\n") : error.trim();
    throw new Error(detail.replace(/^rerack: /, "") || "Rerack could not complete the command.");
  }

  async function json<T>(args: string[], allowPartial = false): Promise<T> {
    const output = await run(args, allowPartial);
    return JSON.parse(output) as T;
  }

  return {
    listLayouts: () => json<LayoutInfo[]>(["list", "--json", "--details"]),
    listApps: () => json<AppInfo[]>(["apps", "--json"]),
    allowApp: (bundle: string) => run(["allow", "--", bundle]),
    saveLayout: (name: string, { overwrite = false }: { overwrite?: boolean } = {}) =>
      run(["save", ...(overwrite ? ["--force"] : []), "--", name]),
    restoreLayout: (name: string) => run(["restore", "--", name]),
    previewLayout: (name: string) => json<Preview>(["restore", "--dry-run", "--json", "--", name], true),
    undoLayout: () => run(["undo"]),
    deleteLayout: (name: string) => run(["delete", "--", name]),
  };
}
