import {
  ActionPanel,
  Action,
  List,
  showToast,
  showHUD,
  Toast,
  Clipboard,
  Icon,
  Color,
  getPreferenceValues,
  LaunchProps,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState, useEffect, useMemo, useRef } from "react";
import { getPassboltClient, PassboltClient } from "./lib/passbolt";
import { getActiveWebsites } from "./lib/active-website";
import { partitionResourcesByWebsite, websiteHostname, chooseActiveWebsite, type ActiveWebsite } from "./utils/website";
import ResourceDetail from "./details";
import { Resource } from "./types";
import { PasskeyListItem, PasskeyHelp } from "./passkey-item";
import { vaultUrl } from "./utils/passkeys";
import { filterResources } from "./utils/resources";

export default function Command(props: LaunchProps<{ launchContext?: { url?: string } }>) {
  return <VaultSearch launchUrl={props.launchContext?.url} />;
}

export function VaultSearch({ launchUrl, passkeysOnly = false }: { launchUrl?: string; passkeysOnly?: boolean }) {
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [allItems, setAllItems] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [client] = useState(() => getPassboltClient());

  const [activeWebsites, setActiveWebsites] = useState<ActiveWebsite[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const autoSelect = useRef(true);
  const refresh = () => {
    setIsLoading(true);
    setAllItems([]);
    setSelectedItemId(undefined);
    autoSelect.current = !searchText;
    setRevision((value) => value + 1);
  };
  const { matchCurrentWebsite = true, passboltUrl } = getPreferenceValues<Preferences.Search | Preferences.Passkeys>();
  const vault = useMemo(() => vaultUrl(passboltUrl), [passboltUrl]);

  useEffect(() => {
    let cancelled = false;
    setActiveWebsites([]);
    if (matchCurrentWebsite) {
      getActiveWebsites(launchUrl).then((websites) => {
        if (!cancelled) setActiveWebsites(websites);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [matchCurrentWebsite, launchUrl, revision]);

  // The best website can change while entries stream in: a partial vault can favor a
  // title-only match for one window over an exact match for another. Re-evaluate on
  // every update so the choice settles on the complete vault instead of freezing the
  // first guess; the row selection pin below keeps the selection stable meanwhile.
  const activeWebsite = useMemo(
    () => chooseActiveWebsite(allItems, activeWebsites, undefined, vault),
    [allItems, activeWebsites, vault],
  );

  // Stop pending requests and decryption when the command closes or refreshes.
  useEffect(() => {
    const controller = new AbortController();
    async function fetchResources() {
      setIsLoading(true);
      setFailed(false);
      try {
        const response = await client.searchResources("", {
          passkeysOnly,
          signal: controller.signal,
          onProgress: ({ items }) => {
            if (!controller.signal.aborted) setAllItems(items);
          },
        });
        if (controller.signal.aborted) return;
        setAllItems(response.body);
        const failures = response.body.filter((resource) => resource.metadata_error);
        if (failures.length) {
          await showToast({
            style: Toast.Style.Failure,
            title: `Could not decrypt metadata for ${failures.length} ${failures.length === 1 ? "resource" : "resources"}`,
            message: failures[0].metadata_error,
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setFailed(true);
        await showFailureToast("Passbolt vault load failed", {
          title: "Failed to fetch resources",
          message: error instanceof Error ? error.message : "Check your Passbolt settings.",
          primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
        });
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    fetchResources();
    return () => controller.abort();
  }, [client, revision, passkeysOnly]);

  // Filter items client-side for instant feedback
  const filteredItems = useMemo(() => filterResources(allItems, searchText), [allItems, searchText]);

  const { matching, others: remainingItems } = useMemo(
    () => partitionResourcesByWebsite(filteredItems, activeWebsite?.url, activeWebsite?.title, vault),
    [filteredItems, activeWebsite, vault],
  );

  // Separate favorites from the remaining items
  const { favoriteItems, otherItems } = useMemo(() => {
    const favorites: Resource[] = [];
    const others: Resource[] = [];

    remainingItems.forEach((item) => {
      if (item.favorite) {
        favorites.push(item);
      } else {
        others.push(item);
      }
    });

    return { favoriteItems: favorites, otherItems: others };
  }, [remainingItems]);

  useEffect(() => {
    if (!autoSelect.current || searchText || !matching.length) return;
    autoSelect.current = false;
    setSelectedItemId(matching[0].id);
  }, [matching, searchText]);

  const onSelectionChange = (id: string | null) => {
    if (id === null) return;
    // Raycast also reports its default first selection as streamed items arrive.
    const firstId = matching[0]?.id ?? favoriteItems[0]?.id ?? otherItems[0]?.id;
    if (id !== firstId) autoSelect.current = false;
    setSelectedItemId(id);
  };
  const onSearchTextChange = (text: string) => {
    if (text) autoSelect.current = false;
    setSearchText(text);
    setSelectedItemId(undefined);
  };

  async function copyPassword(item: Resource) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Decrypting password..." });
    try {
      const { password: decrypted } = await client.readPassword(item);
      await Clipboard.copy(decrypted, { concealed: true });
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to decrypt";
      toast.message = String(error);
      return;
    }
    // Kept outside the try so a UI hiccup after a successful copy is never reported as a decrypt failure.
    await toast.hide();
    // showHUD closes the Raycast window so focus returns to the previous app for pasting.
    await showHUD("Password copied");
  }

  function renderItem(item: Resource) {
    // An unreadable entry might be a passkey even when the schema is unavailable.
    if (item.metadata_error && !item.passkey) {
      return (
        <List.Item
          key={item.id}
          id={item.id}
          title={item.name || "Unable to decrypt resource"}
          icon={Icon.ExclamationMark}
          accessories={[{ text: item.metadata_error }]}
          actions={
            <ActionPanel>
              <Action
                title="Refresh Vault"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      );
    }
    return item.passkey ? (
      <PasskeyListItem key={item.id} item={item} client={client} refresh={refresh} />
    ) : (
      <ResourceListItem key={item.id} item={item} client={client} onCopyPassword={copyPassword} />
    );
  }

  const isEmpty = allItems.length === 0;

  const emptyActions = (
    <ActionPanel>
      {passkeysOnly && !failed && <PasskeyHelp />}
      <Action
        title="Refresh Vault"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {failed && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      selectedItemId={selectedItemId}
      onSelectionChange={onSelectionChange}
      searchBarPlaceholder={passkeysOnly ? "Search passkeys by domain, username, or name…" : "Search vault…"}
      filtering={false}
    >
      {!isLoading && isEmpty ? (
        <List.EmptyView
          icon={{ source: passkeysOnly ? Icon.Fingerprint : Icon.Lock, tintColor: Color.SecondaryText }}
          title={failed ? "Unable to load vault" : passkeysOnly ? "No passkeys found" : "Vault is empty"}
          description={
            failed
              ? "Check your Passbolt settings and try again."
              : passkeysOnly
                ? "On a website, add a passkey in account settings and save it with Passbolt 5.19 or later."
                : "No resources found in your Passbolt vault"
          }
          actions={emptyActions}
        />
      ) : !isLoading && filteredItems.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.MagnifyingGlass, tintColor: Color.SecondaryText }}
          title="No matching items found"
          description="Try a different search term"
          actions={emptyActions}
        />
      ) : (
        <>
          {matching.length > 0 && (
            <List.Section
              key="current-website"
              title={`Current Website · ${websiteHostname(activeWebsite?.url)}`}
              subtitle={`${matching.length} items`}
            >
              {matching.map(renderItem)}
            </List.Section>
          )}
          {favoriteItems.length > 0 && (
            <List.Section key="favorites" title="⭐ Favorites" subtitle={`${favoriteItems.length} items`}>
              {favoriteItems.map(renderItem)}
            </List.Section>
          )}
          {otherItems.length > 0 && (
            <List.Section
              key="other-items"
              title={matching.length > 0 || favoriteItems.length > 0 ? "Other Items" : "All Items"}
              subtitle={`${otherItems.length} items`}
            >
              {otherItems.map(renderItem)}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

interface ResourceListItemProps {
  item: Resource;
  client: PassboltClient;
  onCopyPassword: (item: Resource) => void;
}

function ResourceListItem({ item, client, onCopyPassword }: ResourceListItemProps) {
  const accessories: List.Item.Accessory[] = [];

  // Add URI as text accessory
  if (item.uri) {
    accessories.push({ text: item.uri });
  }

  // Add tags
  if (item.tags && item.tags.length > 0) {
    item.tags.slice(0, 2).forEach((tag) => {
      accessories.push({
        tag: {
          value: tag.slug,
          color: tag.is_shared ? Color.Green : Color.Blue,
        },
      });
    });
  }

  return (
    <List.Item
      id={item.id}
      title={item.name || "Unnamed resource"}
      subtitle={item.username}
      icon={item.favorite ? { source: Icon.Star, tintColor: Color.Yellow } : Icon.Key}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Password">
            <Action
              title="Copy Password"
              onAction={() => onCopyPassword(item)}
              icon={Icon.Key}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
            />
            <Action.Push
              title="Show Details"
              target={<ResourceDetail resource={item} client={client} />}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Quick Actions">
            {item.username && (
              <Action.CopyToClipboard
                title="Copy Username"
                content={item.username}
                icon={Icon.Person}
                shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
              />
            )}
            {item.uri && (
              <>
                <Action.OpenInBrowser
                  title="Open URI"
                  url={item.uri}
                  icon={Icon.Globe}
                  shortcut={{ modifiers: ["cmd"], key: "o" }}
                />
                <Action.CopyToClipboard title="Copy URI" content={item.uri} icon={Icon.Link} />
              </>
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
