import {
  Action,
  ActionPanel,
  closeMainWindow,
  Color,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { getFavicon, MutatePromise, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useMemo } from "react";
import {
  BrowserState,
  closeAgentTab,
  closeUserTabs,
  fetchBrowserState,
  isAgentTab,
  moveTabsToSpace,
  openInFront,
  pinTab,
  renameTab,
  showTab,
  YabTab,
} from "./lib/browser";
import { bringYabForward, withToast } from "./lib/ui";
import { errorMessage } from "./lib/yab";

interface TabSection {
  title: string;
  tabs: YabTab[];
}

/** Pinned tabs first, then loose tabs, then each folder, then the tabs agents have open. */
function groupTabs(tabs: YabTab[]): TabSection[] {
  const pinned: YabTab[] = [];
  const loose: YabTab[] = [];
  const agent: YabTab[] = [];
  const folders = new Map<string, YabTab[]>();
  for (const tab of tabs) {
    if (isAgentTab(tab)) agent.push(tab);
    else if (tab.pinned) pinned.push(tab);
    else if (tab.folder) folders.set(tab.folder, [...(folders.get(tab.folder) ?? []), tab]);
    else loose.push(tab);
  }
  return [
    { title: "Pinned", tabs: pinned },
    { title: "Tabs", tabs: loose },
    ...[...folders].map(([title, folderTabs]) => ({ title, tabs: folderTabs })),
    { title: "Agent Tabs", tabs: agent },
  ].filter((section) => section.tabs.length > 0);
}

function markdownLink(tab: YabTab): string {
  const title = tab.title.replace(/([[\]\\])/g, "\\$1");
  return `[${title}](${tab.url})`;
}

/**
 * What the search matches besides the title: the site, the parts of the path and the folder. The
 * query string is left out, because Raycast matches loosely and a long one matches almost anything.
 */
function searchKeywords(tab: YabTab): string[] {
  let parts: string[] = [];
  try {
    parts = decodeURIComponent(new URL(tab.url).pathname)
      .split("/")
      .filter((part) => part.length > 1 && part.length <= 40)
      .slice(0, 6);
  } catch {
    parts = [];
  }
  return [tab.host, ...parts, tab.folder].filter(Boolean);
}

export default function Command() {
  const { showFavicons } = getPreferenceValues<Preferences>();
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(fetchBrowserState, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Tabs" },
  });
  const sections = useMemo(() => groupTabs(data?.tabs ?? []), [data]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search tabs by title or address">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Globe}
        title={error ? "Couldn't Read Yab's Tabs" : "No Tabs Found"}
        description={error ? errorMessage(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action title="Open Yab" icon={Icon.AppWindow} onAction={bringYabForward} />
          </ActionPanel>
        }
      />
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title} subtitle={String(section.tabs.length)}>
          {section.tabs.map((tab) => (
            <TabItem
              key={tab.shortId}
              tab={tab}
              state={data}
              showFavicons={showFavicons}
              revalidate={revalidate}
              mutate={mutate}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

interface TabItemProps {
  tab: YabTab;
  state: BrowserState | undefined;
  showFavicons: boolean;
  revalidate: () => void;
  mutate: MutatePromise<BrowserState | undefined>;
}

function TabItem({ tab, state, showFavicons, revalidate, mutate }: TabItemProps) {
  const agent = isAgentTab(tab);
  const hasAddress = Boolean(tab.url) && !tab.urlCut;
  const isWebPage = /^https?:\/\//i.test(tab.url) && Boolean(tab.host);
  const otherSpaces = (state?.spaces ?? []).filter((space) => !space.active);

  const accessories: List.Item.Accessory[] = [];
  if (tab.active) accessories.push({ tag: { value: "In Front", color: Color.Green } });
  if (agent) accessories.push({ tag: { value: "Agent", color: Color.Purple } });
  if (tab.inEverySpace) accessories.push({ icon: Icon.Repeat, tooltip: "In every space" });
  if (tab.pinned) accessories.push({ icon: Icon.Tack, tooltip: "Pinned" });
  if (tab.lastUsed) {
    const lastUsed = new Date(tab.lastUsed);
    if (!Number.isNaN(lastUsed.getTime())) {
      accessories.push({ date: lastUsed, tooltip: `Last used ${lastUsed.toLocaleString()}` });
    }
  }

  async function switchToTab() {
    try {
      await showTab(tab.shortId);
      await bringYabForward();
      await closeMainWindow({ clearRootSearch: true });
    } catch (failure) {
      await showFailureToast(failure, { title: "Couldn't Switch to the Tab" });
    }
  }

  async function openCopy() {
    try {
      await openInFront(tab.url);
      await bringYabForward();
      await closeMainWindow({ clearRootSearch: true });
    } catch (failure) {
      await showFailureToast(failure, { title: "Couldn't Open the Page" });
    }
  }

  async function togglePin() {
    const value = !tab.pinned;
    await withToast(
      {
        working: value ? "Pinning Tab…" : "Unpinning Tab…",
        done: value ? "Tab Pinned" : "Tab Unpinned",
        failed: value ? "Couldn't Pin the Tab" : "Couldn't Unpin the Tab",
      },
      () => pinTab(tab.nativeId, value),
    );
    revalidate();
  }

  async function close() {
    // A pinned or kept tab of the person's is put to sleep in its place, as ⌘W does in Yab, rather
    // than removed. An agent's tab is always closed outright.
    const sleeps = !agent && (tab.pinned || tab.kept);
    await withToast(
      {
        working: "Closing Tab…",
        done: sleeps ? "Tab Put to Sleep" : "Tab Closed",
        failed: "Couldn't Close the Tab",
      },
      () =>
        mutate(agent ? closeAgentTab(tab.shortId) : closeUserTabs(state?.activeSpaceId ?? "", [tab.nativeId], sleeps), {
          optimisticUpdate: (current) =>
            current && !sleeps
              ? { ...current, tabs: current.tabs.filter((item) => item.shortId !== tab.shortId) }
              : current,
        }),
    );
  }

  async function moveTo(spaceId: string, spaceName: string) {
    await withToast(
      { working: `Moving to ${spaceName}…`, done: `Moved to ${spaceName}`, failed: "Couldn't Move the Tab" },
      () => moveTabsToSpace(spaceId, [tab.nativeId]),
    );
    revalidate();
  }

  const canManage = !agent && Boolean(tab.nativeId);
  // Yab refuses to close a tab pinned in every space from outside; it has to be unpinned first.
  const isSharedPin = tab.pinned && tab.inEverySpace;
  const canClose = agent || (Boolean(tab.nativeId) && Boolean(state?.activeSpaceId) && !isSharedPin);

  return (
    <List.Item
      icon={showFavicons && isWebPage ? getFavicon(tab.url, { fallback: Icon.Globe }) : Icon.Globe}
      title={tab.title}
      subtitle={tab.host}
      keywords={searchKeywords(tab)}
      accessories={accessories}
      actions={
        <ActionPanel title={tab.title}>
          <ActionPanel.Section>
            {agent ? (
              hasAddress ? (
                <Action title="Open Copy in My Tabs" icon={Icon.Eye} onAction={openCopy} />
              ) : null
            ) : (
              <Action title="Switch to Tab" icon={Icon.ArrowRight} onAction={switchToTab} />
            )}
            {hasAddress ? (
              <Action.CopyToClipboard title="Copy Address" content={tab.url} shortcut={Keyboard.Shortcut.Common.Copy} />
            ) : null}
            {hasAddress ? (
              <Action.CopyToClipboard
                title="Copy as Markdown Link"
                content={markdownLink(tab)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
              />
            ) : null}
            <Action.CopyToClipboard title="Copy Title" content={tab.title} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {canManage ? (
              <Action
                title={tab.pinned ? "Unpin Tab" : "Pin Tab"}
                icon={tab.pinned ? Icon.TackDisabled : Icon.Tack}
                shortcut={Keyboard.Shortcut.Common.Pin}
                onAction={togglePin}
              />
            ) : null}
            {canManage ? (
              <Action.Push
                title="Rename Tab…"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<RenameTabForm tab={tab} onRenamed={revalidate} />}
              />
            ) : null}
            {canManage && otherSpaces.length > 0 ? (
              <ActionPanel.Submenu title="Move to Space…" icon={Icon.ArrowRight}>
                {otherSpaces.map((space) => (
                  <Action
                    key={space.id}
                    title={space.name}
                    icon={{
                      source: Icon.CircleFilled,
                      tintColor: space.color ? `#${space.color}` : Color.SecondaryText,
                    }}
                    onAction={() => moveTo(space.id, space.name)}
                  />
                ))}
              </ActionPanel.Submenu>
            ) : null}
            {canClose ? (
              <Action
                title="Close Tab"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={close}
              />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function RenameTabForm({ tab, onRenamed }: { tab: YabTab; onRenamed: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: tab.title },
    async onSubmit(values) {
      const renamed = await withToast(
        { working: "Renaming Tab…", done: "Tab Renamed", failed: "Couldn't Rename the Tab" },
        () => renameTab(tab.nativeId, values.name.trim()),
      );
      if (!renamed) return;
      onRenamed();
      pop();
    },
    validation: {
      name: (value) => {
        if (!value?.trim()) return "Give the tab a name";
        if (value.trim().length > 160) return "Use 160 characters or fewer";
      },
    },
  });

  return (
    <Form
      navigationTitle="Rename Tab"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Tab" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Page" text={tab.host || tab.url || tab.title} />
      <Form.TextField title="Name" placeholder="Name shown on the tab" {...itemProps.name} />
    </Form>
  );
}
