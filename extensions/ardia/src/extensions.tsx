import { Action, ActionPanel, Alert, Color, Icon, List, confirmAlert } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, call, Profile } from "./lib";

type Ext = { id: string; name: string; version: string; description: string; enabled: boolean; pinned: boolean };

export default function Command() {
  const [profile, setProfile] = useState("default");
  const profiles = useCachedPromise(() => call<Profile[]>("profiles.list"));
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (p: string) => call<Ext[]>("extensions.list", { profile: p }),
    [profile],
  );
  const m = (title: string, method: string, e: Ext, extra: Record<string, unknown> = {}) => (
    <Action
      title={title}
      onAction={() => act(title, () => call(method, { profile, id: e.id, ...extra }), revalidate)}
    />
  );
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List
      isLoading={isLoading || profiles.isLoading}
      searchBarPlaceholder="Search extensions"
      searchBarAccessory={
        <List.Dropdown tooltip="Profile" value={profile} onChange={setProfile}>
          {(profiles.data ?? []).map((p) => (
            <List.Dropdown.Item key={p.id} title={p.name} value={p.id} />
          ))}
        </List.Dropdown>
      }
    >
      {(data ?? []).map((e) => (
        <List.Item
          key={e.id}
          icon={Icon.Plug}
          title={e.name}
          subtitle={e.version}
          accessories={[
            ...(e.pinned ? [{ icon: Icon.Pin }] : []),
            {
              tag: { value: e.enabled ? "enabled" : "disabled", color: e.enabled ? Color.Green : Color.SecondaryText },
            },
          ]}
          detail={<List.Item.Detail markdown={e.description} />}
          actions={
            <ActionPanel>
              {m(e.enabled ? "Disable" : "Enable", "extensions.setEnabled", e, { enabled: !e.enabled })}
              {m(e.pinned ? "Unpin from Toolbar" : "Pin to Toolbar", "extensions.setPinned", e, { pinned: !e.pinned })}
              {m("Reload", "extensions.reload", e)}
              <Action.OpenInBrowser
                title="Open in Chrome Web Store"
                url={`https://chromewebstore.google.com/detail/${e.id}`}
              />
              <Action.CopyToClipboard title="Copy Extension ID" content={e.id} />
              <Action
                title="Uninstall"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: `Uninstall ${e.name}?`,
                      primaryAction: { title: "Uninstall", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Uninstall", () => call("extensions.uninstall", { profile, id: e.id }), revalidate);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
