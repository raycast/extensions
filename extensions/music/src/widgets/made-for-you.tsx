import { getPreferenceValues } from "@raycast/api";

import { MusicWidget } from "../components/music-widget";

export default function MadeForYou() {
  const { layout } = getPreferenceValues<Preferences.Widgets.MadeForYou>();
  return <MusicWidget feed="mixes" layout={layout} />;
}
