// The Websites row's actions: add one, or open the list, where each can be opened or no longer watched.
import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, Toast, showToast, useNavigation } from "@raycast/api";
import { useState } from "react";
import type { Level } from "../charts/theme";
import { shortName } from "../core/widget-data";
import { websiteLevel, websiteName, websiteText, websiteUrl } from "../core/websites";
import { savedWebsites } from "../store/websites";
import { type Websites, useWebsites } from "./use-websites";

function AddWebsite({ onAdd }: { onAdd: (url: string) => Promise<void> }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle="Add Website"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Website"
            icon={Icon.Plus}
            onSubmit={async ({ address }: { address: string }) => {
              const url = websiteUrl(address);
              if (!url) return setError("Enter a web address");
              if ((await savedWebsites()).includes(url)) return setError("Already watched");
              await onAdd(url);
              await showToast({ style: Toast.Style.Success, title: `Watching ${shortName(websiteName(url), 26)}` });
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="address"
        title="Address"
        placeholder="example.com or https://…"
        error={error}
        onChange={() => setError(undefined)}
        info="Domain or http/https URL. Checked every minute from this Mac; only the site sees it."
      />
    </Form>
  );
}

export function AddWebsiteAction({ websites }: { websites: Websites }) {
  return (
    <Action.Push
      title="Add Website…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddWebsite onAdd={websites.add} />}
    />
  );
}

const TINT: Record<Level, Color> = { normal: Color.Green, high: Color.Orange, critical: Color.Red };

/** Every website with its last check, and its own actions: Tinycast flattens submenus into one menu. */
function WebsiteList() {
  // The Dashboard underneath keeps checking; this shows its results.
  const websites = useWebsites(true, false);
  const now = Date.now();
  return (
    <List navigationTitle="Websites" isLoading={!websites} searchBarPlaceholder="Search websites">
      <List.EmptyView
        title="No websites yet"
        description="Add a site to check uptime and certificates"
        icon={Icon.Globe}
        actions={websites && <ActionPanel>{<AddWebsiteAction websites={websites} />}</ActionPanel>}
      />
      {websites?.list.map((url) => {
        const c = websites.checks[url];
        return (
          <List.Item
            key={url}
            title={websiteName(url)}
            icon={{ source: Icon.Globe, tintColor: c ? TINT[websiteLevel(c, now)] : Color.SecondaryText }}
            accessories={[{ text: c ? websiteText(c, now) : "Checking" }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={url} />
                <AddWebsiteAction websites={websites} />
                <Action.CopyToClipboard title="Copy Address" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
                <Action
                  title="Stop Watching"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    await websites.remove(url);
                    await showToast({
                      style: Toast.Style.Success,
                      title: `Stopped watching ${shortName(websiteName(url), 26)}`,
                    });
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export function ShowWebsitesAction() {
  return <Action.Push title="Show Websites" icon={Icon.Globe} target={<WebsiteList />} />;
}
