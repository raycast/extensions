import type { LaunchProps } from "@raycast/api";
import { performCreate } from "./lib/create-flow";
import { showFailure } from "./lib/feedback";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewFolder }>) {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    const name = props.arguments.name?.trim() || "untitled folder";
    await performCreate({ kind: "folder", dir: target.path, name }, prefs);
  } catch (error) {
    await showFailure(error);
  }
}
