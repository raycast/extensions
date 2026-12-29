import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  List,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import {
  ACCENT_COLORS,
  BACKGROUND_COLORS,
  BreakScreenStyle,
  buildScreen,
  DEFAULT_STYLE,
  isCurrent,
  parseHexColor,
  StyleChanges,
  StyleOption,
  TEXT_COLORS,
  THEMES,
} from "../lib/break-screen";
import { PreviewSample, renderPreviewMarkdown } from "../lib/break-screen-preview";
import { launchOverlay } from "../lib/overlay";
import { DEFAULT_TIMEOUT } from "../lib/presets";
import { refreshInBackground } from "../lib/refresh";
import { breakScreenOpacity, updateBreakScreenStyle } from "../lib/scheduler";
import { loadBreakScreenStyle, loadTimeouts } from "../lib/storage";

const FULL_SCREEN_PREVIEW_SECONDS = 10;

type ColorKey = "background" | "backgroundEnd" | "text" | "accent";
type ToggleKey = "showName" | "showMessage" | "showCountdown";

interface Setting {
  title: string;
  icon: Icon;
  options: StyleOption[];
  /** Set for color settings, which also accept a hex code. */
  colorKey?: ColorKey;
}

function colorOptions(key: ColorKey, colors: [string, string][]): StyleOption[] {
  return colors.map(([title, color]) => ({ title, changes: { [key]: color } }));
}

const COLOR_SETTINGS: Setting[] = [
  { title: "Theme", icon: Icon.Swatch, options: THEMES },
  {
    title: "Background",
    icon: Icon.Raindrop,
    colorKey: "background",
    options: colorOptions("background", BACKGROUND_COLORS),
  },
  {
    title: "Gradient",
    icon: Icon.Raindrop,
    colorKey: "backgroundEnd",
    options: [
      { title: "No Gradient", changes: { backgroundEnd: null } },
      ...colorOptions("backgroundEnd", BACKGROUND_COLORS),
    ],
  },
  { title: "Text Color", icon: Icon.Text, colorKey: "text", options: colorOptions("text", TEXT_COLORS) },
  {
    title: "Progress Color",
    icon: Icon.EyeDropper,
    colorKey: "accent",
    options: [{ title: "macOS Accent Color", changes: { accent: null } }, ...colorOptions("accent", ACCENT_COLORS)],
  },
];

const LAYOUT_SETTINGS: Setting[] = [
  {
    title: "Font",
    icon: Icon.Text,
    options: [
      { title: "System", changes: { font: "system" } },
      { title: "Rounded", changes: { font: "rounded" } },
      { title: "Serif", changes: { font: "serif" } },
      { title: "Monospaced", changes: { font: "monospaced" } },
    ],
  },
  {
    title: "Text Size",
    icon: Icon.TextCursor,
    options: [
      { title: "Small", changes: { textSize: "small" } },
      { title: "Medium", changes: { textSize: "medium" } },
      { title: "Large", changes: { textSize: "large" } },
    ],
  },
  {
    title: "Progress",
    icon: Icon.CircleProgress50,
    options: [
      { title: "Bar", changes: { progress: "bar" } },
      { title: "Ring", changes: { progress: "ring" } },
      { title: "None", changes: { progress: "none" } },
    ],
  },
];

const TOGGLES: { title: string; key: ToggleKey }[] = [
  { title: "Timeout Name", key: "showName" },
  { title: "Message", key: "showMessage" },
  { title: "Countdown", key: "showCountdown" },
];

function swatch(color: string): Image.ImageLike {
  return { source: Icon.CircleFilled, tintColor: { light: color, dark: color, adjustContrast: false } };
}

function optionIcon({ changes }: StyleOption, setting: Setting): Image.ImageLike {
  const color = setting.colorKey ? changes[setting.colorKey] : changes.background;
  return color ? swatch(color) : setting.icon;
}

/** The name of the option in use, or the hex code of a custom color. */
function describeValue(setting: Setting, style: BreakScreenStyle): string {
  const current = setting.options.find((option) => isCurrent(option, style));
  return current?.title ?? (setting.colorKey && style[setting.colorKey]) ?? "Custom";
}

/** Shows the real break screen for a few seconds. */
async function showFullScreenPreview(style: BreakScreenStyle, sample: PreviewSample) {
  try {
    launchOverlay({
      breakId: "preview",
      durationSeconds: FULL_SCREEN_PREVIEW_SECONDS,
      startDelaySeconds: 0,
      resultPath: null,
      snoozeLabel: null,
      skipLabel: "Close Preview",
      playSound: false,
      screen: buildScreen(style, {
        name: sample.name,
        message: sample.message,
        durationSeconds: FULL_SCREEN_PREVIEW_SECONDS,
        hasButtons: true,
        opacity: sample.opacity,
      }),
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could not show the preview" });
  }
}

function FullScreenPreviewAction({ style, sample }: { style: BreakScreenStyle; sample: PreviewSample }) {
  return (
    <Action
      title="Show Full-Screen Preview"
      icon={Icon.Monitor}
      shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
      onAction={() => showFullScreenPreview(style, sample)}
    />
  );
}

interface EditorProps {
  /** Set when the editor is the root of a command, where Raycast already shows the title. */
  isRoot?: boolean;
}

/** Lists the settings of the break screen next to a preview of it. */
export function BreakScreenEditor({ isRoot }: EditorProps) {
  const [style, setStyle] = useState(loadBreakScreenStyle);
  // Preview with the texts of a real timeout when there is one.
  const [sampleTimeout] = useState(() => loadTimeouts()[0] ?? DEFAULT_TIMEOUT);
  const sample = { ...sampleTimeout, opacity: breakScreenOpacity(getPreferenceValues<Preferences>()) };

  /** Saves changes and returns whether that worked. */
  const apply = async (changes: StyleChanges): Promise<boolean> => {
    try {
      setStyle(await updateBreakScreenStyle(changes));
      // Queues a break again that was waiting to appear with the old look.
      refreshInBackground();
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could not save the break screen" });
      return false;
    }
  };

  const reset = async () => {
    const confirmed = await confirmAlert({
      title: "Reset the break screen?",
      message: "All colors and layout settings go back to their defaults.",
      icon: Icon.RotateAntiClockwise,
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await apply(DEFAULT_STYLE);
  };

  const detail = <List.Item.Detail markdown={renderPreviewMarkdown(style, sample)} />;
  const commonActions = (
    <ActionPanel.Section>
      <FullScreenPreviewAction style={style} sample={sample} />
      <Action
        title="Reset to Default"
        icon={Icon.RotateAntiClockwise}
        style={Action.Style.Destructive}
        onAction={reset}
      />
    </ActionPanel.Section>
  );

  const renderSetting = (setting: Setting) => (
    <List.Item
      key={setting.title}
      title={setting.title}
      icon={setting.icon}
      accessories={[{ text: describeValue(setting, style) }]}
      detail={detail}
      actions={
        <ActionPanel>
          <Action.Push
            title={`Change ${setting.title}`}
            icon={Icon.Pencil}
            target={<OptionPicker setting={setting} style={style} sample={sample} onApply={apply} />}
          />
          {commonActions}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isShowingDetail
      navigationTitle={isRoot ? undefined : "Customize Break Screen"}
      searchBarPlaceholder="Search settings"
    >
      <List.Section title="Colors">
        {COLOR_SETTINGS.map(renderSetting)}
        <List.Item
          title="Opacity"
          icon={Icon.CircleFilled}
          accessories={[{ text: `${Math.round(sample.opacity * 100)}%` }]}
          detail={detail}
          actions={
            <ActionPanel>
              <Action title="Change in Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              {commonActions}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Layout">
        {LAYOUT_SETTINGS.map(renderSetting)}
        {TOGGLES.map(({ title, key }) => (
          <List.Item
            key={key}
            title={title}
            icon={style[key] ? Icon.Eye : Icon.EyeDisabled}
            accessories={[{ text: style[key] ? "Shown" : "Hidden" }]}
            detail={detail}
            actions={
              <ActionPanel>
                <Action
                  title={`${style[key] ? "Hide" : "Show"} ${title}`}
                  icon={style[key] ? Icon.EyeDisabled : Icon.Eye}
                  onAction={() => apply({ [key]: !style[key] })}
                />
                {commonActions}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

/** Lists the options of one setting; the preview shows the selected option before it is applied. */
function OptionPicker(props: {
  setting: Setting;
  style: BreakScreenStyle;
  sample: PreviewSample;
  /** Resolves to whether the changes were saved. */
  onApply: (changes: StyleChanges) => Promise<boolean>;
}) {
  const { setting, style, sample, onApply } = props;
  const { pop } = useNavigation();
  const [searchText, setSearchText] = useState("");

  const query = searchText.trim().toLowerCase();
  const options = setting.options.filter((option) => option.title.toLowerCase().includes(query));
  const customColor = setting.colorKey && parseHexColor(searchText);
  if (setting.colorKey && customColor) {
    options.unshift({ title: customColor, changes: { [setting.colorKey]: customColor } });
  }

  return (
    <List
      isShowingDetail
      filtering={false}
      navigationTitle={setting.title}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={setting.colorKey ? "Search colors or type a hex code like #2F5D43" : "Search options"}
    >
      {options.map((option) => {
        const optionStyle = { ...style, ...option.changes };
        return (
          <List.Item
            key={option.title}
            title={option.title}
            icon={optionIcon(option, setting)}
            accessories={isCurrent(option, style) ? [{ icon: { source: Icon.Check, tintColor: Color.Green } }] : []}
            detail={<List.Item.Detail markdown={renderPreviewMarkdown(optionStyle, sample)} />}
            actions={
              <ActionPanel>
                <Action
                  title={`Use ${option.title}`}
                  icon={Icon.Check}
                  onAction={async () => {
                    // Stay here when saving failed, so a typed color isn't lost.
                    if (await onApply(option.changes)) pop();
                  }}
                />
                <FullScreenPreviewAction style={optionStyle} sample={sample} />
              </ActionPanel>
            }
          />
        );
      })}
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Nothing found"
        description={setting.colorKey ? "Type a hex code like #2F5D43 to use your own color." : undefined}
      />
    </List>
  );
}
