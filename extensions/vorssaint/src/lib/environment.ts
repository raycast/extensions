import { ActionEnvironment } from "./actions";
import { readDefaults } from "./defaults";
import { supportsDeepLinks } from "./deeplinks";
import { requireApp } from "./setup";

/** Everything a command needs to know about the installed app, read fresh. */
export async function loadEnvironment(): Promise<ActionEnvironment> {
  const appPath = requireApp();
  const [defaults, deepLinks] = await Promise.all([
    readDefaults(),
    supportsDeepLinks(appPath),
  ]);
  return { defaults, deepLinks };
}
