import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  displayToggleActionForIndex,
  findMusouInstallation,
  formatRestedDuration,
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

interface ModeItem {
  id: MusouURLAction;
  title: string;
  subtitle: string;
  hudTitle: string;
  icon: Icon;
  modeMatch: string[];
  keywords: string[];
}

interface QuickActionItem {
  id: MusouURLAction;
  title: string;
  subtitle: string;
  hudTitle: string;
  icon: Icon;
  requiresOptIn: boolean;
  foreground?: boolean;
  keepOpen?: boolean;
  keywords: string[];
}

interface VisualOptionItem {
  id: MusouURLAction;
  title: string;
  subtitle: string;
  hudTitle: string;
  icon: Icon;
  kind: "shade" | "effect" | "pause";
  matchValue?: string | number;
  keywords: string[];
}

const MODE_ITEMS: ModeItem[] = [
  {
    id: "work-focus",
    title: "Work Focus",
    subtitle:
      "Keep your active window (and pinned windows) lit while everything else turns pure black.",
    hudTitle: "Toggled Musou Work Focus",
    icon: Icon.AppWindow,
    modeMatch: ["work", "work focus"],
    keywords: ["work", "focus", "dim", "active", "window"],
  },
  {
    id: "follow-mouse",
    title: "Follow the Mouse",
    subtitle:
      "Reveal whichever window you click or hover over while keeping the rest black.",
    hudTitle: "Enabled Musou Follow the Mouse",
    icon: Icon.Compass,
    modeMatch: ["follow", "follow the mouse"],
    keywords: ["follow", "mouse", "spotlight", "hover", "click"],
  },
  {
    id: "away",
    title: "Away",
    subtitle:
      "Black out idle covered displays automatically while keeping playing video lit.",
    hudTitle: "Enabled Musou Away Mode",
    icon: Icon.Moon,
    modeMatch: ["away"],
    keywords: ["away", "idle", "screensaver", "oled"],
  },
  {
    id: "custom",
    title: "Custom",
    subtitle:
      "Pick individual windows to keep lit or vanish behind pure black.",
    hudTitle: "Enabled Musou Custom Mode",
    icon: Icon.AppWindowGrid2x2,
    modeMatch: ["custom"],
    keywords: ["custom", "pick", "keep", "vanish", "windows"],
  },
];

const QUICK_ACTIONS: QuickActionItem[] = [
  {
    id: "blackout",
    title: "Black Out Screens",
    subtitle:
      "Immediately drop all covered Mac displays to pure #000000 black.",
    hudTitle: "Blacking Out Screens with Musou",
    icon: Icon.EyeDisabled,
    requiresOptIn: true,
    keywords: ["blackout", "black", "dark", "sleep", "screens"],
  },
  {
    id: "dismiss",
    title: "Wake Screens",
    subtitle:
      "Instantly restore your desktop and lift any active Musou blackout.",
    hudTitle: "Woke Screens from Musou",
    icon: Icon.Sun,
    requiresOptIn: true,
    keywords: ["wake", "dismiss", "restore", "unblack", "light"],
  },
  {
    id: "pin",
    title: "Pin Active Window",
    subtitle:
      "Keep your current window lit beside your active work during Work Focus.",
    hudTitle: "Toggled Pin on Active Window",
    icon: Icon.Pin,
    requiresOptIn: true,
    keywords: ["pin", "keep", "reference", "window"],
  },
  {
    id: "toggle-video-only",
    title: "Only the Video",
    subtitle:
      "Toggle browser video isolation to black out tabs and sidebars around playing video.",
    hudTitle: "Toggled Only the Video",
    icon: Icon.Video,
    requiresOptIn: true,
    keepOpen: true,
    keywords: ["video", "youtube", "cinema", "theater", "stream"],
  },
  {
    id: "toggle-rest-bars",
    title: "Toggle Rest Browser Bars",
    subtitle:
      "Black out idle browser toolbars and tab strips until you move back to them.",
    hudTitle: "Toggled Rest Browser Bars",
    icon: Icon.Window,
    requiresOptIn: true,
    keepOpen: true,
    keywords: ["bars", "tabs", "browser", "toolbar", "rest"],
  },
  {
    id: "panel",
    title: "Open Musou Quick Panel",
    subtitle:
      "Show the Musou menu bar quick panel for live controls and shortcuts.",
    hudTitle: "Opened Musou Quick Panel",
    icon: Icon.AppWindowSidebarRight,
    requiresOptIn: false,
    foreground: true,
    keywords: ["panel", "menu", "popover", "tray"],
  },
  {
    id: "settings",
    title: "Open Settings",
    subtitle:
      "Open Musou preferences to configure displays, effects, shortcuts, and alerts.",
    hudTitle: "Opened Musou Settings",
    icon: Icon.Gear,
    requiresOptIn: false,
    foreground: true,
    keywords: ["settings", "preferences", "displays", "effects", "automation"],
  },
];

const VISUAL_AND_PAUSE_ITEMS: VisualOptionItem[] = [
  {
    id: "shade-black",
    title: "Shade: Pure Black",
    subtitle: "100% pure #000000 OLED black.",
    hudTitle: "Set Shade to Pure Black",
    icon: Icon.CircleFilled,
    kind: "shade",
    matchValue: 1,
    keywords: ["shade", "black", "pure", "oled", "100"],
  },
  {
    id: "shade-dim-75",
    title: "Shade: Dim 75%",
    subtitle: "Soft 75% dimmed veil around active windows.",
    hudTitle: "Set Shade to Dim 75%",
    icon: Icon.Contrast,
    kind: "shade",
    matchValue: 0.75,
    keywords: ["shade", "dim", "75", "veil"],
  },
  {
    id: "shade-dim-50",
    title: "Shade: Dim 50%",
    subtitle: "Gentle 50% dim so background context stays faintly visible.",
    hudTitle: "Set Shade to Dim 50%",
    icon: Icon.Circle,
    kind: "shade",
    matchValue: 0.5,
    keywords: ["shade", "dim", "50", "light"],
  },
  {
    id: "effect-eclipse",
    title: "Wake Shader: Solar Eclipse",
    subtitle: "Corona sweep blackout and wake shader.",
    hudTitle: "Set Wake Shader to Solar Eclipse",
    icon: Icon.Sun,
    kind: "effect",
    matchValue: "eclipse",
    keywords: ["shader", "effect", "eclipse", "solar", "animation"],
  },
  {
    id: "effect-blackhole",
    title: "Wake Shader: Black Hole",
    subtitle: "Gravitational collapse and expansion shader.",
    hudTitle: "Set Wake Shader to Black Hole",
    icon: Icon.Stars,
    kind: "effect",
    matchValue: "blackhole",
    keywords: ["shader", "effect", "blackhole", "black hole", "animation"],
  },
  {
    id: "effect-instant",
    title: "Wake Shader: Instant",
    subtitle: "Zero-delay instant blackout and wake.",
    hudTitle: "Set Wake Shader to Instant",
    icon: Icon.Bolt,
    kind: "effect",
    matchValue: "instant",
    keywords: ["shader", "effect", "instant", "fast", "none"],
  },
  {
    id: "effect-fade",
    title: "Wake Shader: Fade",
    subtitle: "Smooth opacity fade transition.",
    hudTitle: "Set Wake Shader to Fade",
    icon: Icon.Sun,
    kind: "effect",
    matchValue: "fade",
    keywords: ["shader", "effect", "fade", "smooth"],
  },
  {
    id: "effect-dissolve",
    title: "Wake Shader: Dissolve",
    subtitle: "Granular tile dissolve blackout and wake.",
    hudTitle: "Set Wake Shader to Dissolve",
    icon: Icon.AppWindowGrid3x3,
    kind: "effect",
    matchValue: "dissolve",
    keywords: ["shader", "effect", "dissolve", "tiles"],
  },
  {
    id: "effect-burn",
    title: "Wake Shader: Burn",
    subtitle: "Ember edge burn reveal and conceal shader.",
    hudTitle: "Set Wake Shader to Burn",
    icon: Icon.Star,
    kind: "effect",
    matchValue: "burn",
    keywords: ["shader", "effect", "burn", "ember"],
  },
  {
    id: "effect-snap",
    title: "Wake Shader: Snap",
    subtitle: "Disintegration snap transition shader.",
    hudTitle: "Set Wake Shader to Snap",
    icon: Icon.Wand,
    kind: "effect",
    matchValue: "snap",
    keywords: ["shader", "effect", "snap", "dust"],
  },
  {
    id: "effect-fluid",
    title: "Wake Shader: Fluid",
    subtitle: "Liquid ink wave blackout and wake shader.",
    hudTitle: "Set Wake Shader to Fluid",
    icon: Icon.Raindrop,
    kind: "effect",
    matchValue: "fluid",
    keywords: ["shader", "effect", "fluid", "liquid", "ink"],
  },
  {
    id: "effect-aperture",
    title: "Wake Shader: Aperture",
    subtitle: "Camera iris aperture blackout and wake shader.",
    hudTitle: "Set Wake Shader to Aperture",
    icon: Icon.Camera,
    kind: "effect",
    matchValue: "aperture",
    keywords: ["shader", "effect", "aperture", "iris"],
  },
  {
    id: "pause-15m",
    title: "Pause: 15 min",
    subtitle: "Pause Musou automatic blackout for 15 minutes.",
    hudTitle: "Paused Musou for 15 Minutes",
    icon: Icon.Pause,
    kind: "pause",
    keywords: ["pause", "15", "minutes", "snooze"],
  },
  {
    id: "pause-1h",
    title: "Pause: 1 hr",
    subtitle: "Pause Musou automatic blackout for 1 hour.",
    hudTitle: "Paused Musou for 1 Hour",
    icon: Icon.Clock,
    kind: "pause",
    keywords: ["pause", "1", "hour", "snooze"],
  },
  {
    id: "pause-tomorrow",
    title: "Pause: Until Tomorrow",
    subtitle: "Pause Musou until tomorrow morning.",
    hudTitle: "Paused Musou Until Tomorrow",
    icon: Icon.Calendar,
    kind: "pause",
    keywords: ["pause", "tomorrow", "day", "snooze"],
  },
  {
    id: "resume",
    title: "Resume",
    subtitle: "Resume automatic blackout protection right away.",
    hudTitle: "Resumed Musou",
    icon: Icon.Play,
    kind: "pause",
    keywords: ["resume", "unpause", "enable", "start"],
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
    isURLAutomationEnabled(install.bundleId),
  ]);
  return { install, status, automationEnabled };
}

function isModeActive(
  status: MusouLiveStatus | null,
  matches: string[],
): boolean {
  if (!status) {
    return false;
  }
  const normalized = status.mode.trim().toLowerCase();
  return matches.includes(normalized);
}

function isShadeActive(
  status: MusouLiveStatus | null,
  target: number,
): boolean {
  if (!status) {
    return false;
  }
  return Math.abs(status.shade - target) < 0.03;
}

export default function ControlMusouCommand() {
  const { isLoading, data, revalidate } = usePromise(loadMusouState, [], {
    failureToastOptions: {
      title: "Failed to load Musou status",
    },
  });

  const install = data?.install ?? null;
  const status = data?.status ?? null;
  const automationEnabled = data?.automationEnabled ?? true;

  async function runAndRefresh(
    action: MusouURLAction,
    options: {
      hudTitle: string;
      requiresOptIn?: boolean;
      foreground?: boolean;
      closeRaycast?: boolean;
    },
  ) {
    const ok = await triggerMusouURL(action, options);
    if (ok && options.closeRaycast === false) {
      await new Promise((resolve) => setTimeout(resolve, 140));
      await revalidate();
    }
  }

  if (!isLoading && !install) {
    const markdown = [
      `# ${NOT_INSTALLED_TITLE}`,
      "",
      NOT_INSTALLED_BODY,
      "",
      "- **Native Apple Silicon**: Lightweight Swift and 120 Hz Metal app for macOS 14.2+ (Apple-notarized under Ilveri LLC)",
      "- **Download & Plans**: Visit [musouapp.com](https://musouapp.com) for the latest download and plan details",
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

  const modeSectionSubtitleParts: string[] = [];
  if (status) {
    modeSectionSubtitleParts.push(
      !status.enabled
        ? "Paused"
        : status.overlayShown
          ? "Blacked Out"
          : "Awake",
    );
    if (status.restedTodaySeconds !== null) {
      modeSectionSubtitleParts.push(
        `Rested today: ${formatRestedDuration(status.restedTodaySeconds)}`,
      );
    }
    modeSectionSubtitleParts.push(`v${status.version}`);
  }
  const modeSectionSubtitle = modeSectionSubtitleParts.join(" · ") || undefined;

  const displays = status?.monitors.slice(0, 4) ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Musou modes, displays, actions, shaders, or pause..."
    >
      {!isLoading && !automationEnabled ? (
        <List.Section title="One-Time Setup">
          <List.Item
            icon={{ source: Icon.LockUnlocked, tintColor: Color.Orange }}
            title="Enable URL Automation in Musou Settings"
            subtitle="Required once in Musou Settings > More > Automation so Raycast can trigger modes and displays."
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

      <List.Section title="Modes" subtitle={modeSectionSubtitle}>
        {MODE_ITEMS.map((item) => {
          const active = isModeActive(status, item.modeMatch);
          return (
            <List.Item
              key={item.id}
              icon={
                active
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : item.icon
              }
              title={item.title}
              subtitle={item.subtitle}
              keywords={item.keywords}
              accessories={
                active
                  ? [{ tag: { value: "Active", color: Color.Green } }]
                  : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title={`Switch to ${item.title}`}
                    icon={item.icon}
                    onAction={() =>
                      void runAndRefresh(item.id, {
                        hudTitle: item.hudTitle,
                        requiresOptIn: true,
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
          );
        })}
      </List.Section>

      <List.Section
        title="Your Displays"
        subtitle={
          displays.length > 0
            ? `${displays.filter((m) => m.enabled).length} of ${displays.length} covered`
            : undefined
        }
      >
        {displays.length > 0 ? (
          displays.map((monitor, index) => {
            const actionId = displayToggleActionForIndex(index);
            const detailParts = [
              monitor.width > 0 && monitor.height > 0
                ? `${monitor.width}x${monitor.height}`
                : "",
              monitor.refreshHz > 0 ? `${monitor.refreshHz} Hz` : "",
              monitor.main ? "Main Display" : "",
            ].filter(Boolean);

            return (
              <List.Item
                key={`${monitor.id}-${index}`}
                icon={{
                  source: Icon.Monitor,
                  tintColor: monitor.enabled
                    ? Color.Green
                    : Color.SecondaryText,
                }}
                title={monitor.name}
                subtitle={detailParts.join(" · ")}
                keywords={[
                  "display",
                  "monitor",
                  "screen",
                  monitor.name.toLowerCase(),
                  monitor.enabled ? "covered" : "excluded",
                ]}
                accessories={[
                  {
                    tag: {
                      value: monitor.enabled ? "Covered" : "Excluded",
                      color: monitor.enabled
                        ? Color.Green
                        : Color.SecondaryText,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    {actionId ? (
                      <Action
                        title={
                          monitor.enabled
                            ? `Exclude ${monitor.name}`
                            : `Cover ${monitor.name}`
                        }
                        icon={
                          monitor.enabled ? Icon.EyeDisabled : Icon.CheckCircle
                        }
                        onAction={() =>
                          void runAndRefresh(actionId, {
                            hudTitle: monitor.enabled
                              ? `Excluded ${monitor.name}`
                              : `Covered ${monitor.name}`,
                            requiresOptIn: true,
                            closeRaycast: false,
                          })
                        }
                      />
                    ) : null}
                    <Action
                      title="Refresh Displays"
                      icon={Icon.ArrowClockwise}
                      onAction={() => revalidate()}
                    />
                  </ActionPanel>
                }
              />
            );
          })
        ) : (
          <List.Item
            icon={Icon.Monitor}
            title="Manage Displays in Musou Settings"
            subtitle="Open Musou 1.4.1+ to see and toggle each connected display live here."
            keywords={["display", "monitor", "screen", "settings"]}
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
        )}
      </List.Section>

      <List.Section title="Quick Actions">
        {QUICK_ACTIONS.map((item) => {
          const accessories: List.Item.Accessory[] = [];
          if (status && item.id === "toggle-video-only") {
            accessories.push({
              tag: {
                value: status.videoOnly ? "On" : "Off",
                color: status.videoOnly ? Color.Blue : Color.SecondaryText,
              },
            });
          } else if (status && item.id === "toggle-rest-bars") {
            accessories.push({
              tag: {
                value: status.restBrowserBars ? "On" : "Off",
                color: status.restBrowserBars
                  ? Color.Blue
                  : Color.SecondaryText,
              },
            });
          } else if (status && item.id === "blackout" && status.overlayShown) {
            accessories.push({
              tag: { value: "Blacked Out", color: Color.Blue },
            });
          }

          return (
            <List.Item
              key={item.id}
              icon={item.icon}
              title={item.title}
              subtitle={item.subtitle}
              keywords={item.keywords}
              accessories={accessories.length > 0 ? accessories : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title={item.title}
                    icon={item.icon}
                    onAction={() =>
                      void runAndRefresh(item.id, {
                        hudTitle: item.hudTitle,
                        requiresOptIn: item.requiresOptIn,
                        foreground: item.foreground,
                        closeRaycast: !item.keepOpen,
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
          );
        })}
      </List.Section>

      <List.Section
        title="Visuals & Pause"
        subtitle={status && !status.enabled ? "Musou is paused" : undefined}
      >
        {VISUAL_AND_PAUSE_ITEMS.map((item) => {
          const active =
            (item.kind === "shade" &&
              typeof item.matchValue === "number" &&
              isShadeActive(status, item.matchValue)) ||
            (item.kind === "effect" &&
              typeof item.matchValue === "string" &&
              status?.wakeEffect === item.matchValue);

          const accessories: List.Item.Accessory[] = [];
          if (active) {
            accessories.push({
              tag: { value: "Active", color: Color.Green },
            });
          } else if (item.id === "resume" && status && !status.enabled) {
            accessories.push({
              tag: { value: "Paused", color: Color.Orange },
            });
          }

          return (
            <List.Item
              key={item.id}
              icon={
                active
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : item.icon
              }
              title={item.title}
              subtitle={item.subtitle}
              keywords={item.keywords}
              accessories={accessories.length > 0 ? accessories : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title={item.title}
                    icon={item.icon}
                    onAction={() =>
                      void runAndRefresh(item.id, {
                        hudTitle: item.hudTitle,
                        requiresOptIn: true,
                        closeRaycast: false,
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
          );
        })}
      </List.Section>
    </List>
  );
}
