import { getPreferenceValues } from "@raycast/api";
import HeadlinesWidget from "../components/HeadlinesWidget";

export default function Headlines2() {
  const { category, language } = getPreferenceValues<Preferences.Widgets.Headlines2>();
  return <HeadlinesWidget category={category} language={language} />;
}
