export interface AppLike {
  name: string;
  path: string;
  bundleId?: string;
}

export interface KnownApp {
  bundleId: string;
  name: string;
}

/** Third-party terminals, most likely chosen on purpose first. Terminal.app is the fallback. */
export const KNOWN_TERMINALS: readonly KnownApp[] = [
  { bundleId: "com.mitchellh.ghostty", name: "Ghostty" },
  { bundleId: "com.googlecode.iterm2", name: "iTerm" },
  { bundleId: "dev.warp.Warp-Stable", name: "Warp" },
  { bundleId: "com.github.wez.wezterm", name: "WezTerm" },
  { bundleId: "net.kovidgoyal.kitty", name: "kitty" },
  { bundleId: "org.alacritty", name: "Alacritty" },
  { bundleId: "co.zeit.hyper", name: "Hyper" },
  { bundleId: "org.tabby", name: "Tabby" },
];

export const KNOWN_CODE_EDITORS: readonly KnownApp[] = [
  { bundleId: "com.todesktop.230313mzl4w4u92", name: "Cursor" },
  { bundleId: "com.microsoft.VSCode", name: "Visual Studio Code" },
  { bundleId: "dev.zed.Zed", name: "Zed" },
  { bundleId: "com.exafunction.windsurf", name: "Windsurf" },
  { bundleId: "com.sublimetext.4", name: "Sublime Text" },
  { bundleId: "com.panic.Nova", name: "Nova" },
  { bundleId: "com.barebones.bbedit", name: "BBEdit" },
  { bundleId: "com.microsoft.VSCodeInsiders", name: "VS Code Insiders" },
  { bundleId: "com.vscodium", name: "VSCodium" },
];

export const KNOWN_GIT_CLIENTS: readonly KnownApp[] = [
  { bundleId: "com.fournova.Tower3", name: "Tower" },
  { bundleId: "com.DanPristupov.Fork", name: "Fork" },
  { bundleId: "com.github.GitHubClient", name: "GitHub Desktop" },
  { bundleId: "com.torusknot.SourceTreeNotMAS", name: "Sourcetree" },
  { bundleId: "com.axosoft.gitkraken", name: "GitKraken" },
  { bundleId: "co.gitup.mac", name: "GitUp" },
];

export const TERMINAL_APP: AppLike = {
  name: "Terminal",
  path: "/System/Applications/Utilities/Terminal.app",
  bundleId: "com.apple.Terminal",
};

/** The first installed app from `catalog`, in catalog order. */
export function pickInstalled<T extends AppLike>(installed: readonly T[], catalog: readonly KnownApp[]): T | undefined {
  for (const known of catalog) {
    const hit = installed.find((a) => a.bundleId === known.bundleId);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Arguments for /usr/bin/open that start `terminal` in `dir`. Most terminals accept a folder as a
 * document (`open -a App dir`); a few need a working-directory flag in a new instance.
 */
export function terminalOpenArgs(terminal: AppLike, dir: string): string[] {
  switch (terminal.bundleId) {
    case "com.github.wez.wezterm":
      return ["-na", terminal.path, "--args", "start", "--cwd", dir];
    case "net.kovidgoyal.kitty":
      return ["-na", terminal.path, "--args", "--single-instance", "--directory", dir];
    case "org.alacritty":
      return ["-na", terminal.path, "--args", "--working-directory", dir];
    default:
      return ["-a", terminal.path, dir];
  }
}

export const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "heic",
  "heif",
  "gif",
  "tif",
  "tiff",
  "bmp",
  "webp",
  "avif",
  "psd",
  "svg",
]);
export const TEXT_EXTENSIONS = new Set(["txt", "md", "markdown", "rtf", "csv", "log"]);

/** URL schemes that open a file at a line: scheme://file/path:line:column. */
export const EDITOR_URL_SCHEMES: Record<string, string> = {
  "com.microsoft.VSCode": "vscode",
  "com.microsoft.VSCodeInsiders": "vscode-insiders",
  "com.todesktop.230313mzl4w4u92": "cursor",
  "com.exafunction.windsurf": "windsurf",
  "com.vscodium": "vscodium",
  "dev.zed.Zed": "zed",
};

export function editorLineUrl(
  bundleId: string | undefined,
  path: string,
  line: number,
  column = 1,
): string | undefined {
  const scheme = bundleId ? EDITOR_URL_SCHEMES[bundleId] : undefined;
  return scheme ? `${scheme}://file${encodeURI(path)}:${line}:${column}` : undefined;
}
