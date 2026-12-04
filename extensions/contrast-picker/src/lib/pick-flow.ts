import { closeMainWindow, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openResult } from "./launch";
import { MAX_COLORS } from "./matrix";
import { pickHex } from "./pick";
import { ContrastContext } from "./types";

/**
 * Runs the eyedropper for a flow and opens its result. The Raycast window closes first,
 * because the eyedropper cannot pick while Raycast has focus.
 */
export async function runPickFlow(context: ContrastContext) {
  await closeMainWindow({ clearRootSearch: true });
  try {
    if (context.flow === "matrix") await pickMatrix(context);
    else await pickPair(context);
  } catch (error) {
    await showFailureToast(error, { title: "Could not pick the color" });
  }
}

async function pickPair(context: ContrastContext) {
  const flow = context.flow ?? "contrast";
  const pick = context.pick ?? "both";
  const kept: ContrastContext = { foreground: context.foreground, background: context.background, name: context.name };
  let { foreground, background } = kept;

  if (pick !== "background") {
    if (pick === "both") await showHUD("Pick the text color · Esc to cancel");
    const picked = await pickHex();
    if (!picked) return cancelPair(pick, kept, flow);
    foreground = picked;
  }

  if (pick !== "foreground") {
    if (pick === "both") await showHUD(`Text ${foreground} · now pick the background`);
    const picked = await pickHex();
    if (!picked) return cancelPair(pick, kept, flow);
    background = picked;
  }

  await openResult({ foreground, background, name: context.name }, flow);
}

/** Escape during a single re-pick goes back to the result with the old colors. Escape in a full pick just stops. */
async function cancelPair(pick: ContrastContext["pick"], kept: ContrastContext, flow: ContrastContext["flow"]) {
  if (flow === "palette") {
    if (kept.foreground) await openResult(kept, flow);
    else await showHUD("Palette cancelled");
    return;
  }
  if (pick !== "both" && kept.foreground && kept.background) {
    await openResult(kept, flow);
    return;
  }
  await showHUD("Contrast check cancelled");
}

/** Picks one color, or keeps picking until Escape. Escape always opens the matrix with the colors so far. */
async function pickMatrix(context: ContrastContext) {
  const colors = [...(context.colors ?? [])];
  do {
    if (context.repeat) {
      await showHUD(
        colors.length === 0 ? "Pick the first color · Esc to finish" : `${colors.length} picked · Esc to finish`,
      );
    }
    const picked = await pickHex();
    if (!picked) break;
    if (!colors.includes(picked)) colors.push(picked);
  } while (context.repeat && colors.length < MAX_COLORS);

  if (colors.length === 0) {
    await showHUD("Palette cancelled");
    return;
  }
  await openResult({ colors }, "matrix");
}
