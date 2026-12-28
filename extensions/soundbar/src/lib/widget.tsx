import { Action, Icon, LaunchType, launchCommand, showHUD } from "@raycast/api";
import { SoundBarMissingError, SoundBarPathError, openMixer, soundbar } from "./soundbar";
import { Done } from "./types";

/** What a card says when SoundBar can't answer: not installed, off, or not running, with what to do. */
export function emptyFor(error?: Error): { title: string; subtitle?: string } | undefined {
  if (!error) return undefined;
  if (error instanceof SoundBarPathError)
    return { title: "No soundbar command there", subtitle: "Fix the path in the extension's preferences" };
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
  return async (args: string[]): Promise<boolean> => {
    try {
      const done = await soundbar<Done>(args);
      await showHUD(done.message ?? "Done");
      return true;
    } catch (caught) {
      await showHUD((caught as Error).message);
      return false;
    } finally {
      revalidate();
    }
  };
}

/** Opens one of the extension's own commands from a card. */
export function show(name: string) {
  return () => launchCommand({ name, type: LaunchType.UserInitiated });
}

/** Asks SoundBar again at once: the way out of a card that couldn't read it. */
export function RetryAction({ onRetry }: { onRetry: () => void }) {
  return <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />;
}

/** Opens SoundBar's mixer from a card. */
export function OpenSoundBarAction() {
  return <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />;
}
