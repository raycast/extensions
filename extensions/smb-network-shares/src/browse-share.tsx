import { Icon, List } from "@raycast/api";
import { BrowseFolder } from "./browse-folder";
import { takeBrowseIntent } from "./menu-bar-snapshot";

export default function Command() {
  const intent = takeBrowseIntent();
  if (!intent) {
    return (
      <List>
        <List.EmptyView
          title="Nothing to browse"
          description="Open Browse from Menu Bar or Search Shares on a mounted share"
          icon={Icon.Folder}
        />
      </List>
    );
  }
  return <BrowseFolder intent={intent} />;
}
