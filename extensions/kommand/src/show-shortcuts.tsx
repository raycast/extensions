import { ActionPanel, getFrontmostApplication, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  collectShortcutKeyCodes,
  serializeKeyCodes,
  translateSerializedKeyCodes,
} from "./lib/key-layout-helper";
import { getShortcutsForApp, hasKommandLibrary } from "./lib/database";
import {
  groupByCategory,
  KommandNotInstalledView,
  KommandSetupView,
  AddShortcutAction,
  OpenKommandAction,
  ShortcutItem,
} from "./lib/components";
import { findKommandAppPath } from "./lib/launch";

export default function ShowShortcuts() {
  const hasLibrary = hasKommandLibrary();
  const [isSearching, setIsSearching] = useState(false);

  const {
    data: app,
    isLoading: appLoading,
    error: appError,
  } = usePromise(async () => {
    const app = await getFrontmostApplication();
    return { name: app.name ?? "Unknown", bundleId: app.bundleId ?? "" };
  });

  const {
    data: shortcuts,
    isLoading: dbLoading,
    error: dbError,
  } = usePromise(
    async (bundleId: string) => getShortcutsForApp(bundleId),
    [app?.bundleId ?? ""],
    {
      execute: hasLibrary && !!app?.bundleId,
    },
  );

  const { data: kommandAppPath, isLoading: appLookupLoading } = usePromise(
    findKommandAppPath,
    [],
    {
      execute: !hasLibrary,
    },
  );

  const serializedKeyCodes = serializeKeyCodes(
    collectShortcutKeyCodes(shortcuts ?? []),
  );

  const { data: keyLabels, isLoading: labelsLoading } = usePromise(
    translateSerializedKeyCodes,
    [serializedKeyCodes],
    {
      execute: serializedKeyCodes.length > 0,
    },
  );

  if (!hasLibrary) {
    if (appLookupLoading) {
      return <List isLoading />;
    }
    return kommandAppPath ? <KommandSetupView /> : <KommandNotInstalledView />;
  }

  if (appError || (!appLoading && !app?.bundleId) || dbError) {
    return (
      <List>
        <List.EmptyView
          title={dbError ? "Could Not Load Shortcuts" : "No Current App"}
          description={
            dbError ? String(dbError) : "Switch to an app and try again."
          }
        />
      </List>
    );
  }

  const isLoading = appLoading || dbLoading || labelsLoading;
  const appName = app?.name ?? "…";

  if (!isLoading && shortcuts && shortcuts.length === 0) {
    return (
      <List>
        <List.EmptyView
          title={`No Shortcuts for ${appName}`}
          description="Add your first shortcut in Kommand."
          actions={
            <ActionPanel>
              <AddShortcutAction
                target={{ kind: "app", bundleId: app?.bundleId }}
              />
              <OpenKommandAction />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const { favorites, sections } = groupByCategory(shortcuts ?? []);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={`Search shortcuts in ${appName}`}
      filtering
      onSearchTextChange={(text) => setIsSearching(text.trim().length > 0)}
    >
      {favorites.length > 0 && (
        <List.Section
          title="Favorites"
          subtitle={isSearching ? undefined : `${favorites.length}`}
        >
          {favorites.map((s) => (
            <ShortcutItem key={s.id} shortcut={s} keyLabels={keyLabels} />
          ))}
        </List.Section>
      )}

      {sections.map((section) => (
        <List.Section
          key={section.name}
          title={section.name}
          subtitle={isSearching ? undefined : `${section.shortcuts.length}`}
        >
          {section.shortcuts.map((s) => (
            <ShortcutItem key={s.id} shortcut={s} keyLabels={keyLabels} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
