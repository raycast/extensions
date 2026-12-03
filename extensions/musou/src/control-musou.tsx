import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  findMusouInstallation,
  isURLAutomationEnabled,
  MUSOU_DOWNLOAD_URL,
  MUSOU_INSTALL_GUIDE_URL,
  MusouInstallation,
  MusouLiveStatus,
  MusouURLAction,
  NOT_INSTALLED_BODY,
  NOT_INSTALLED_PRIMARY_ACTION,
  NOT_INSTALLED_SECONDARY_ACTION,
  NOT_INSTALLED_TITLE,
  readMusouLiveStatus,
  triggerMusouURL,
} from "./lib/musou";

interface QuickActionItem {
  id: MusouURLAction;
  title: string;
  subtitle: string;
  hudTitle: string;
  icon: Icon;
  section: "Modes" | "Quick Controls";
  requiresOptIn: boolean;
  foreground?: boolean;
  keywords: string[];
}

const ACTIONS: QuickActionItem[] = [
  {
    id: "work-focus",
    title: "Toggle Work Focus",
    subtitle:
      "Turn everything outside your active window pure black inside your current Space.",
    hudTitle: "Toggled Musou Work Focus",
    icon: Icon.AppWindow,
    section: "Modes",
    requiresOptIn: true,
    keywords: ["work", "focus", "dim", "active", "window"],
  },
  {
    id: "only-video",
    title: "Enable Video Mode",
    subtitle:
      "Black out browser clutter and sidebars around your playing video.",
    hudTitle: "Enabled Musou Video Mode",
    icon: Icon.Video,
    section: "Modes",
    requiresOptIn: true,
    keywords: ["video", "youtube", "cinema", "theater", "stream"],
  },
  {
    id: "follow-mouse",
    title: "Enable Follow Mouse Mode",
    subtitle:
      "Reveal whichever window your pointer moves over or clicks while keeping the rest black.",
    hudTitle: "Enabled Musou Follow Mouse Mode",
    icon: Icon.Compass,
    section: "Modes",
    requiresOptIn: true,
    keywords: ["follow", "mouse", "spotlight", "hover", "click"],
  },
  {
    id: "away",
    title: "Enable Away Mode",
    subtitle:
      "Black out idle covered displays automatically while keeping playing video lit.",
    hudTitle: "Enabled Musou Away Mode",
    icon: Icon.Moon,
    section: "Modes",
    requiresOptIn: true,
    keywords: ["away", "idle", "screensaver", "oled"],
  },
  {
    id: "blackout",
    title: "Black out Screens",
    subtitle:
      "Immediately drop all covered Mac displays to pure #000000 black.",
    hudTitle: "Blacking Out Screens with Musou",
    icon: Icon.EyeDisabled,
    section: "Quick Controls",
    requiresOptIn: true,
    keywords: ["blackout", "black", "dark", "sleep", "screens"],
  },
  {
    id: "pin",
    title: "Toggle Pin Active Window",
    subtitle:
      "Keep your current window lit beside your active work during Work Focus.",
    hudTitle: "Toggled Pin on Active Window",
    icon: Icon.Pin,
    section: "Quick Controls",
    requiresOptIn: true,
    keywords: ["pin", "keep", "reference", "window"],
  },
  {
    id: "dismiss",
    title: "Wake Screens",
    subtitle:
      "Instantly restore your desktop and lift any active Musou blackout.",
    hudTitle: "Woke Screens from Musou",
    icon: Icon.Sun,
    section: "Quick Controls",
    requiresOptIn: true,
    keywords: ["wake", "dismiss", "restore", "unblack", "light"],
  },
  {
    id: "panel",
    title: "Open Musou Quick Panel",
    subtitle:
      "Show the Musou menu bar quick panel for live controls and shortcuts.",
    hudTitle: "Opened Musou Quick Panel",
    icon: Icon.AppWindowSidebarRight,
    section: "Quick Controls",
    requiresOptIn: false,
    foreground: true,
    keywords: ["panel", "menu", "popover", "tray"],
  },
  {
    id: "settings",
    title: "Open Musou Settings",
    subtitle:
      "Open Musou preferences to configure displays, effects, shortcuts, and alerts.",
    hudTitle: "Opened Musou Settings",
    icon: Icon.Gear,
    section: "Quick Controls",
    requiresOptIn: false,
    foreground: true,
    keywords: ["settings", "preferences", "displays", "effects", "automation"],
  },
];

interface MusouViewState {
  install: MusouInstallation | null;
  status: MusouLiveStatus | null;
  automationEnabled: boolean;
}

async function loadMusouState(): Promise<MusouViewState> {
  const install = await findMusouInstallation();
  if (!install) {
    return { install: null, status: null, automationEnabled: true };
  }
  const [status, automationEnabled] = await Promise.all([
    readMusouLiveStatus(install),
    isURLAutomationEnabled(),
  ]);
  return { install, status, automationEnabled };
}

export default function ControlMusouCommand() {
  const { isLoading, data, revalidate } = usePromise(loadMusouState, [], {
    onError: async (error) => {
      await showFailureToast(error, {
        title: "Failed to load Musou status",
      });
    },
  });

  const install = data?.install ?? null;
  const status = data?.status ?? null;
  const automationEnabled = data?.automationEnabled ?? true;

  if (!isLoading && !install) {
    const markdown = [
      `# ${NOT_INSTALLED_TITLE}`,
      "",
      NOT_INSTALLED_BODY,
      "",
      "- **Native Apple Silicon**: 3.9 MB Swift and 120 Hz Metal app for macOS 14.2+",
      "- **Zero Subscription Lock-In**: 14-day full free trial, then $0 free forever on 1 screen",
      "- **Quick Setup**: Move `Musou.app` to `/Applications`, open it once, and turn on **Allow URL automation** in **Musou Settings > More > Automation**",
    ].join("\n");

    return (
      <Detail
        markdown={markdown}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title={NOT_INSTALLED_PRIMARY_ACTION}
              url={MUSOU_DOWNLOAD_URL}
              icon={Icon.Download}
            />
            <Action.OpenInBrowser
              title={NOT_INSTALLED_SECONDARY_ACTION}
              url={MUSOU_INSTALL_GUIDE_URL}
              icon={Icon.Book}
            />
            <Action
              title="Check Again"
              icon={Icon.ArrowClockwise}
              onAction={() => revalidate()}
            />
          </ActionPanel>
        }
      />
    );
  }

  const statusTag = status
    ? {
        value: status.overlayShown ? "Blacked Out" : "Awake",
        color: status.overlayShown ? Color.Blue : Color.Green,
      }
    : undefined;

  const modes = ACTIONS.filter((item) => item.section === "Modes");
  const controls = ACTIONS.filter((item) => item.section === "Quick Controls");

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Musou modes and blackout actions..."
    >
      {!isLoading && !automationEnabled ? (
        <List.Section title="One-Time Setup">
          <List.Item
            icon={{ source: Icon.LockUnlocked, tintColor: Color.Orange }}
            title="Enable URL Automation in Musou Settings"
            subtitle="Required once in Musou Settings > More > Automation so Raycast can trigger modes and blackout."
            actions={
              <ActionPanel>
                <Action
                  title="Open Musou Settings"
                  icon={Icon.Gear}
                  onAction={() =>
                    void triggerMusouURL("settings", {
                      hudTitle: "Opened Musou Settings",
                      requiresOptIn: false,
                      foreground: true,
                    })
                  }
                />
                <Action
                  title="Refresh Status"
                  icon={Icon.ArrowClockwise}
                  onAction={() => revalidate()}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {status ? (
        <List.Section title="Live Status">
          <List.Item
            icon={Icon.Monitor}
            title={`Active Mode: ${status.mode}`}
            subtitle={`Musou ${status.version}${status.videoOnly ? " · Only the Video on" : ""}${status.agentMode ? " · Agent mode on" : ""}`}
            accessories={[
              ...(statusTag ? [{ tag: statusTag }] : []),
              ...(status.restBrowserBars
                ? [
                    {
                      tag: {
                        value: "Bars Resting",
                        color: Color.SecondaryText,
                      },
                    },
                  ]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Refresh Status"
                  icon={Icon.ArrowClockwise}
                  onAction={() => revalidate()}
                />
                <Action
                  title="Open Musou Settings"
                  icon={Icon.Gear}
                  onAction={() =>
                    void triggerMusouURL("settings", {
                      hudTitle: "Opened Musou Settings",
                      requiresOptIn: false,
                      foreground: true,
                    })
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      <List.Section title="Modes">
        {modes.map((item) => (
          <List.Item
            key={item.id}
            icon={item.icon}
            title={item.title}
            subtitle={item.subtitle}
            keywords={item.keywords}
            actions={
              <ActionPanel>
                <Action
                  title={item.title}
                  icon={item.icon}
                  onAction={() =>
                    void triggerMusouURL(item.id, {
                      hudTitle: item.hudTitle,
                      requiresOptIn: item.requiresOptIn,
                      foreground: item.foreground,
                    })
                  }
                />
                <Action
                  title="Refresh Status"
                  icon={Icon.ArrowClockwise}
                  onAction={() => revalidate()}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title="Quick Controls">
        {controls.map((item) => (
          <List.Item
            key={item.id}
            icon={item.icon}
            title={item.title}
            subtitle={item.subtitle}
            keywords={item.keywords}
            actions={
              <ActionPanel>
                <Action
                  title={item.title}
                  icon={item.icon}
                  onAction={() =>
                    void triggerMusouURL(item.id, {
                      hudTitle: item.hudTitle,
                      requiresOptIn: item.requiresOptIn,
                      foreground: item.foreground,
                    })
                  }
                />
                <Action
                  title="Refresh Status"
                  icon={Icon.ArrowClockwise}
                  onAction={() => revalidate()}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
