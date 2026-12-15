import { Detail, LaunchProps } from "@raycast/api";
import { RemindersView } from "./components/RemindersView";
import { cachedSnapshot, useSnapshot } from "./lib/store";
import { withRemctl } from "./components/SetupScreen";

/** Open one list by name or numeric id. Quicklinks made from My Lists land here. */
function Command(props: LaunchProps<{ arguments: Arguments.ShowList }>) {
  const { snapshot } = useSnapshot();
  const query = props.arguments.list.trim().toLowerCase();
  const lists = (snapshot ?? cachedSnapshot())?.lists ?? [];
  const list =
    lists.find((item) => String(item.id) === query) ??
    lists.find((item) => item.title.toLowerCase() === query) ??
    lists.find((item) => item.title.toLowerCase().includes(query));
  if (!list) {
    return <Detail isLoading={!snapshot} markdown={snapshot ? `## No list matches “${props.arguments.list}”` : ""} />;
  }
  return <RemindersView initialView={`list:${list.id}`} isRoot />;
}

export default withRemctl(Command);
