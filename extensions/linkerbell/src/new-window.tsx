import { Action, ActionPanel, closeMainWindow, Icon, List } from "@raycast/api";
import { useState } from "react";
import { callApi, readState } from "./linkerbell";
import { NotInstalled } from "./NotInstalled";
import { TargetSections, targetParams } from "./targets";

/** An empty window in a profile, or start a browser. */
export default function Command() {
  const [state] = useState(readState);
  const [search, setSearch] = useState("");
  if (!state) return <NotInstalled />;
  return (
    <List filtering={false} onSearchTextChange={setSearch} searchBarPlaceholder="Search profiles and browsers">
      <TargetSections
        state={state}
        search={search}
        actions={(t) => (
          <ActionPanel>
            <Action
              title="Open New Window"
              icon={Icon.Window}
              onAction={async () => {
                await closeMainWindow();
                await callApi("new-window", targetParams(t));
              }}
            />
          </ActionPanel>
        )}
      />
    </List>
  );
}
