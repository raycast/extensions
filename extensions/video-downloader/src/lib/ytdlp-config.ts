import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

type Lookup = { home: string; env: NodeJS.ProcessEnv; exists: (file: string) => boolean };

// Where yt-dlp looks for a user's own config, in its order; the first one
// found is the one it uses.
function userConfigFiles({ home, env }: Lookup): string[] {
  const inFolder = (folder: string) => [
    path.join(folder, "yt-dlp.conf"),
    path.join(folder, "yt-dlp", "config"),
    path.join(folder, "yt-dlp", "config.txt"),
  ];
  return [
    ...inFolder(env.XDG_CONFIG_HOME || path.join(home, ".config")),
    ...(env.APPDATA ? inFolder(env.APPDATA) : []),
    path.join(home, "yt-dlp.conf"),
    path.join(home, "yt-dlp.conf.txt"),
    path.join(home, ".yt-dlp", "config"),
    path.join(home, ".yt-dlp", "config.txt"),
  ];
}

// yt-dlp also reads a yt-dlp.conf from the folder it downloads to, and a config
// can run commands, so a file that lands in Downloads must never count. Its own
// search stays off, and the user's config is passed by path when it's wanted.
export function configArgs(
  useConfig: boolean,
  lookup: Lookup = { home: homedir(), env: process.env, exists: existsSync },
): string[] {
  const file = useConfig ? userConfigFiles(lookup).find(lookup.exists) : undefined;
  return ["--ignore-config", ...(file ? ["--config-locations", file] : [])];
}
