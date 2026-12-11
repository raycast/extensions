import { LaunchProps } from "@raycast/api";
import { runPickFlow } from "./lib/pick-flow";
import { ContrastContext } from "./lib/types";

/**
 * Picks the text color, then the background color, with the native macOS eyedropper,
 * and opens the result. The result views also launch this command to pick colors again.
 */
export default async function Command(props: LaunchProps<{ launchContext?: ContrastContext }>) {
  await runPickFlow(props.launchContext ?? {});
}
