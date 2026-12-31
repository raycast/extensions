/**
 * Transform Selection — a no-view command: take the selection (or clipboard),
 * run one tool or saved chain on it, and paste or copy the result.
 *
 * The target comes from the command argument, which is what a Quicklink or a
 * deeplink fills in, or else from the "Default tool" preference, which is what a
 * plain hotkey on the command uses.
 */
import { LaunchProps, getPreferenceValues, showHUD } from "@raycast/api";
import {
  NO_INPUT,
  deliver,
  findTarget,
  guarded,
  pushRecent,
  readChains,
  readInput,
  runChain,
  runTool,
} from "./lib";

export default function Command(
  props: LaunchProps<{ arguments: Arguments.TransformSelection }>,
) {
  return guarded(() => transform(props));
}

async function transform(
  props: LaunchProps<{ arguments: Arguments.TransformSelection }>,
) {
  const query =
    props.arguments.tool?.trim() ||
    getPreferenceValues<Preferences.TransformSelection>().defaultTool ||
    "";
  if (!query) {
    await showHUD(
      "Set a tool: add it as an argument or in the command's Default tool preference",
    );
    return;
  }

  const target = findTarget(query, await readChains());
  if (!target) {
    await showHUD(`No tool or chain named "${query}"`);
    return;
  }

  const input = await readInput();
  const tool = target.tool;
  if (tool && tool.mode === "transform" && !input) {
    await showHUD(NO_INPUT);
    return;
  }

  const res = target.chain
    ? await runChain(target.chain, input)
    : await runTool(tool!, tool!.mode === "generate" ? "" : input);
  if (res.error || res.output === undefined) {
    await showHUD(res.error ?? "The tool failed to run.");
    return;
  }
  if (tool) await pushRecent(tool.slug);
  await deliver(res.output, res.tally ?? "");
}
