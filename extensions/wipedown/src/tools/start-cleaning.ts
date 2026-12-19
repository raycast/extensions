import { Tool } from "@raycast/api";
import { DURATION_HINT, holdLabel, startClean } from "../lib/engine";

type Input = {
  /** How long to lock input, in seconds (5 to 1800). Defaults to the user's preference. */
  seconds?: number;
  /** What to lock: "all" (keyboard and trackpad), "keyboard" or "trackpad". Defaults to "all". */
  lock?: "all" | "keyboard" | "trackpad";
  /** Set to true to black out the screen for cleaning the display instead of showing the keyboard map. */
  screen?: boolean;
  /** Theme id: surprise, greenhouse, neon, deepsea, cosmos, museum, crime or classic. */
  theme?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `Lock input so you can clean? Hold left ⌘ + right ⌘ for ${holdLabel()} to unlock early.`,
  info: [
    {
      name: "Locks",
      value: input.lock === "keyboard" ? "Keyboard" : input.lock === "trackpad" ? "Trackpad" : "Keyboard and trackpad",
    },
    { name: "Duration", value: input.seconds ? `${input.seconds} seconds` : undefined },
  ],
});

/** Locks the keyboard and/or trackpad for cleaning. Returns once the lock has started. */
export default async function tool(input: Input) {
  if (input.seconds !== undefined && !(input.seconds >= 5 && input.seconds <= 1800)) {
    throw new Error(`Invalid duration: ${input.seconds} seconds. ${DURATION_HINT}`);
  }
  await startClean({
    seconds: input.seconds,
    lock: input.lock,
    overlay: input.screen ? "black" : "map",
    theme: input.theme,
  });
  return "Cleaning mode started. Input unlocks on its own when the time runs out.";
}
