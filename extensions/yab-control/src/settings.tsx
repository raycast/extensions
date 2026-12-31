import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useMemo } from "react";
import { APP_TARGET, applySetting, fetchSettings, formatSettingValue, YabSetting } from "./lib/browser";
import { bringYabForward, withToast } from "./lib/ui";
import { errorMessage } from "./lib/yab";

const OTHER_PAGE = "Other";

interface SettingsSection {
  page: string;
  settings: YabSetting[];
}

/** Groups settings by the page of Yab's Settings window they sit on, pages in alphabetical order. */
function groupByPage(settings: YabSetting[]): SettingsSection[] {
  const pages = new Map<string, YabSetting[]>();
  for (const setting of settings) {
    const page = setting.page || OTHER_PAGE;
    pages.set(page, [...(pages.get(page) ?? []), setting]);
  }
  return [...pages]
    .map(([page, pageSettings]) => ({ page, settings: pageSettings }))
    .sort((a, b) => {
      if (a.page === OTHER_PAGE) return 1;
      if (b.page === OTHER_PAGE) return -1;
      return a.page.localeCompare(b.page);
    });
}

function isSameSetting(a: YabSetting, b: YabSetting): boolean {
  return a.id === b.id && a.target === b.target;
}

function shorten(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

export default function Command() {
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(fetchSettings, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Settings" },
  });
  const sections = useMemo(() => groupByPage(data ?? []), [data]);

  function change(setting: YabSetting, value: unknown): Promise<boolean> {
    return withToast(
      {
        working: "Changing Setting…",
        done: `${shorten(setting.title, 40)}: ${formatSettingValue(setting, value)}`,
        failed: "Couldn't Change the Setting",
      },
      () =>
        mutate(applySetting(setting, value), {
          optimisticUpdate: (current) =>
            current?.map((item) => (isSameSetting(item, setting) ? { ...item, value } : item)),
        }),
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search settings by name or page">
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Gear}
        title={error ? "Couldn't Read Yab's Settings" : "No Settings Found"}
        description={error ? errorMessage(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action title="Open Yab" icon={Icon.AppWindow} onAction={bringYabForward} />
          </ActionPanel>
        }
      />
      {sections.map((section) => (
        <List.Section key={section.page} title={section.page} subtitle={String(section.settings.length)}>
          {section.settings.map((setting) => (
            <SettingItem
              key={`${setting.target}:${setting.id}`}
              setting={setting}
              onChange={change}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

interface SettingItemProps {
  setting: YabSetting;
  onChange: (setting: YabSetting, value: unknown) => Promise<boolean>;
  onRefresh: () => void;
}

function SettingItem({ setting, onChange, onRefresh }: SettingItemProps) {
  const accessories: List.Item.Accessory[] = [];
  if (setting.target && setting.target !== APP_TARGET) {
    accessories.push({ tag: "This Space", tooltip: "Applies to the space showing in Yab" });
  }
  if (setting.kind === "boolean") {
    accessories.push({
      text: setting.value ? "On" : "Off",
      icon: setting.value
        ? { source: Icon.CheckCircle, tintColor: Color.Green }
        : { source: Icon.Circle, tintColor: Color.SecondaryText },
    });
  } else if (setting.kind === "enum") {
    accessories.push({ tag: formatSettingValue(setting, setting.value) });
  } else {
    accessories.push({ text: formatSettingValue(setting, setting.value) });
  }

  let primary;
  if (setting.kind === "boolean") {
    primary = (
      <Action
        title={setting.value ? "Disable Setting" : "Enable Setting"}
        icon={setting.value ? Icon.Circle : Icon.CheckCircle}
        onAction={() => onChange(setting, !setting.value)}
      />
    );
  } else if (setting.kind === "enum") {
    primary = (
      <ActionPanel.Submenu title="Change Value…" icon={Icon.Pencil}>
        {setting.options.map((option) => (
          <Action
            key={option}
            title={option}
            icon={option === String(setting.value) ? Icon.Checkmark : Icon.Circle}
            onAction={() => onChange(setting, option)}
          />
        ))}
      </ActionPanel.Submenu>
    );
  } else {
    primary = (
      <Action.Push
        title="Change Value…"
        icon={Icon.Pencil}
        target={<SettingValueForm setting={setting} onChange={onChange} />}
      />
    );
  }

  return (
    <List.Item
      title={setting.title}
      keywords={[setting.id, setting.page].filter(Boolean)}
      accessories={accessories}
      actions={
        <ActionPanel title={shorten(setting.title, 60)}>
          <ActionPanel.Section>{primary}</ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Setting ID" content={setting.id} />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function rangeHint(setting: YabSetting): string | undefined {
  if (setting.kind !== "number") return undefined;
  if (setting.minimum !== undefined && setting.maximum !== undefined) {
    return `A number from ${setting.minimum} to ${setting.maximum}.`;
  }
  if (setting.minimum !== undefined) return `A number of at least ${setting.minimum}.`;
  if (setting.maximum !== undefined) return `A number of at most ${setting.maximum}.`;
  return "A number.";
}

function SettingValueForm({ setting, onChange }: Pick<SettingItemProps, "setting" | "onChange">) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ value: string }>({
    initialValues: { value: setting.value === null || setting.value === undefined ? "" : String(setting.value) },
    async onSubmit(values) {
      const value = setting.kind === "number" ? Number(values.value.trim()) : values.value;
      if (await onChange(setting, value)) pop();
    },
    validation: {
      value: (value) => {
        if (setting.kind !== "number") return undefined;
        const text = value?.trim() ?? "";
        const number = Number(text);
        if (!text || Number.isNaN(number)) return "Enter a number";
        if (setting.minimum !== undefined && number < setting.minimum) return `Enter at least ${setting.minimum}`;
        if (setting.maximum !== undefined && number > setting.maximum) return `Enter at most ${setting.maximum}`;
      },
    },
  });

  return (
    <Form
      navigationTitle="Change Setting"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Setting" icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Setting" text={setting.title} />
      <Form.TextField
        title="Value"
        placeholder={setting.kind === "number" ? "Enter a number" : "Not set"}
        info={rangeHint(setting)}
        {...itemProps.value}
      />
    </Form>
  );
}
