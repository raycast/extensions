import { LaunchProps, LaunchType, environment, showHUD, updateCommandMetadata } from "@raycast/api";
import { State, currentStyle, readState, refreshMenuBar, silentBecause, summary, toggleOnce } from "./lib";

export default async function Command(props: LaunchProps<{ launchContext: { refresh?: boolean } }>) {
  if (props.launchContext?.refresh || environment.launchType === LaunchType.Background) {
    await updateCommandMetadata({ subtitle: summary(readState()) });
    return;
  }
  let state: State;
  let again = false;
  try {
    ({ state, skipped: again } = toggleOnce(1200));
  } catch (e) {
    await showHUD(e instanceof Error ? e.message : String(e));
    return;
  }
  await updateCommandMetadata({ subtitle: summary(state) });
  if (!again) await refreshMenuBar();
  const why = silentBecause(state);
  await showHUD(
    state.playing ? "♪ Playing " + currentStyle(state).label + (why ? ", but " + why : "") : "Music stopped",
  );
}
