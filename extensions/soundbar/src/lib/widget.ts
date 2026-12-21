import { LaunchType, launchCommand, showHUD } from "@raycast/api";
import { SoundBarMissingError, soundbar } from "./soundbar";
import { Done } from "./types";

/** What a card says when SoundBar can't answer: not installed, off, or not running, with what to do. */
export function emptyFor(error?: Error): { title: string; subtitle?: string } | undefined {
  if (!error) return undefined;
  if (error instanceof SoundBarMissingError)
    return { title: "SoundBar isn't installed", subtitle: "Get it at soundbarmac.com" };
  if (/command is off|Settings → Integrations/.test(error.message))
    return { title: "Turn on the soundbar command", subtitle: "SoundBar → Settings → Integrations" };
  return { title: "SoundBar isn't answering", subtitle: error.message };
}

/**
 * For a card's actions: asks SoundBar for a change, says what it did in SoundBar's own sentence,
 * and reads the card again at once.
 */
export function actor(revalidate: () => void) {
  return async (args: string[]) => {
    try {
      const done = await soundbar<Done>(args);
      await showHUD(done.message ?? "Done");
    } catch (caught) {
      await showHUD((caught as Error).message);
    }
    revalidate();
  };
}

/** Opens one of the extension's own commands from a card. */
export function show(name: string) {
  return () => launchCommand({ name, type: LaunchType.UserInitiated });
}
