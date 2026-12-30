import { getPreferenceValues } from "@raycast/api";

import { MusicWidget } from "../components/music-widget";

export default function RecentlyPlayed() {
  const { content, layout } = getPreferenceValues<Preferences.Widgets.RecentlyPlayed>();
  return <MusicWidget feed={content} layout={layout} />;
}
