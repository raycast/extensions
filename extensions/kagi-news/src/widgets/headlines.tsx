import { getPreferenceValues } from "@raycast/api";
import HeadlinesWidget from "../components/HeadlinesWidget";

export default function Headlines() {
  const { category, language } = getPreferenceValues<Preferences.Widgets.Headlines>();
  return <HeadlinesWidget category={category} language={language} />;
}
