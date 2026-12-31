import { runPickFlow } from "./lib/pick-flow";

/** Picks colors from the screen one after another until Escape, then opens Palette Matrix. */
export default async function Command() {
  await runPickFlow({ flow: "matrix", repeat: true, colors: [] });
}
