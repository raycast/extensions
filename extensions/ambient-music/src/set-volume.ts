import { LaunchProps, showHUD } from "@raycast/api";
import { refreshMenuBar, setVolume } from "./lib";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SetVolume }>) {
  const n = Number(String(props.arguments.volume).replace("%", "").trim());
  if (!isFinite(n) || n < 0 || n > 100) {
    await showHUD("Volume is a number from 0 to 100");
    return;
  }
  const state = setVolume(n);
  await refreshMenuBar();
  await showHUD("Ambient music volume " + state.volume + "%");
}
