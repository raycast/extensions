import { getPreferenceValues } from "@raycast/api";
import { HeadlinesWidget } from "../components/HeadlinesWidget";
import { resolveTopicFeed } from "../widgetFeeds";

export default function Topic() {
  const { topic } = getPreferenceValues<Preferences.Widgets.Topic>();
  return <HeadlinesWidget feed={resolveTopicFeed(topic)} />;
}
