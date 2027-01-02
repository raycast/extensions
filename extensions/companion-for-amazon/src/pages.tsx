import { Action, ActionPanel, List } from "@raycast/api";
import { SECTIONS } from "./lib/areas";
import { storeUrl } from "./lib/stores";
import { OpenInSafari, StoreDropdown, useStore } from "./lib/ui";

export default function Pages() {
  const [store, setStore] = useStore();
  return (
    <List
      searchBarPlaceholder="Search Amazon pages"
      searchBarAccessory={<StoreDropdown store={store} onChange={setStore} />}
    >
      {SECTIONS.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.pages.map((page) => (
            <List.Item
              key={page.path}
              title={page.title}
              icon={page.icon}
              keywords={page.keywords}
              actions={
                <ActionPanel>
                  <OpenInSafari url={storeUrl(store, page.path)} />
                  <Action.CopyToClipboard title="Copy Link" content={storeUrl(store, page.path)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
