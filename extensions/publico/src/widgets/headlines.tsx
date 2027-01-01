import { getPreferenceValues } from "@raycast/api";
import { HeadlinesWidget } from "../components/HeadlinesWidget";
import { resolveWidgetFeed } from "../widgetFeeds";

export default function Headlines() {
  const { feed } = getPreferenceValues<Preferences.Widgets.Headlines>();
  return <HeadlinesWidget feed={resolveWidgetFeed(feed)} />;
}
