import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import type { ReactNode } from "react";
import { ErrorView, rebootRouter, runChange, useSectionOrder, waitUntilBack } from "./components";
import { readForm, readOptions, readTable, writeFormValues, type FormValues } from "./lib/api";
import { useRouterData, type Page } from "./lib/data";
import { routerAddress, withRouter } from "./lib/session";
import { SETTINGS_PAGES, type FieldSpec, type FormSection, type SettingsPageSpec } from "./lib/settings-spec";
import { PageActionsSection, TableRowActions } from "./page-actions";

interface LoadedSection {
  values?: FormValues;
  rows?: FormValues[];
}

interface PageData {
  sections: LoadedSection[];
  options: Record<string, { value: string; title: string }[]>;
}

function pageLoader(spec: SettingsPageSpec): Page<PageData> {
  return {
    key: `settings-${spec.id}`,
    load: () =>
      withRouter(async (client) => {
        const sections = await Promise.all(
          spec.sections.map(async (section): Promise<LoadedSection> =>
            section.kind === "form"
              ? { values: await readForm(client, section.form) }
              : { rows: await readTable(client, section.form, section.operation) },
          ),
        );
        const options: PageData["options"] = {};
        for (const section of spec.sections) {
          if (section.kind !== "form") continue;
          for (const field of section.fields) {
            if (field.optionsFrom && !options[field.optionsFrom]) {
              options[field.optionsFrom] = await readOptions(client, field.optionsFrom);
            }
          }
        }
        return { sections, options };
      }),
  };
}

const PAGES = SETTINGS_PAGES.map((spec) => ({ spec, page: pageLoader(spec) }));

/** The loader of a settings page, for loading it ahead of time. */
export function settingsPageLoader(id: string): Page<unknown> | undefined {
  return PAGES.find((p) => p.spec.id === id)?.page as Page<unknown> | undefined;
}

export function settingsSpec(id: string): SettingsPageSpec | undefined {
  return SETTINGS_PAGES.find((p) => p.id === id);
}

function pageOf(spec: SettingsPageSpec): Page<PageData> {
  return PAGES.find((p) => p.spec.id === spec.id)!.page;
}

function valueText(
  field: FieldSpec,
  raw: unknown,
  values: FormValues,
  options: PageData["options"],
): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (field.secret) return "••••••••";
  if (field.format) return field.format(raw, values);
  const text = String(raw);
  if (field.kind === "toggle") return text === (field.on ?? "on") ? "On" : "Off";
  const choices = field.options ?? (field.optionsFrom ? options[field.optionsFrom] : undefined);
  return choices?.find((o) => o.value === text)?.title ?? text;
}

function editableKeys(section: FormSection): string[] | "all" {
  if (section.sendAll) return "all";
  return [
    ...section.fields.filter((f) => f.kind !== "info").map((f) => f.key),
    ...section.fields.flatMap((f) => (f.unit ? [f.unit.key] : [])),
    ...(section.keep ?? []),
  ];
}

function FieldForm({
  section,
  field,
  current,
  currentUnit,
  choices,
  onSaved,
}: {
  section: FormSection;
  field: FieldSpec;
  current: string;
  currentUnit?: string;
  choices?: { value: string; title: string }[];
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ value: string; unit: string }>({
    initialValues: { value: current, unit: currentUnit ?? "" },
    validation: { value: (v) => field.validate?.(v ?? "") },
    async onSubmit({ value, unit }) {
      const changes: Record<string, string> = {};
      if (value !== current) changes[field.key] = field.encode ? String(field.encode(value, current)) : value;
      if (field.unit && unit !== (currentUnit ?? "")) changes[field.unit.key] = unit;
      if (Object.keys(changes).length === 0) {
        pop();
        return;
      }
      const saved = await runChange(
        `Saving ${field.label}…`,
        `${field.label} Saved`,
        (client) =>
          field.writeForm
            ? writeFormValues(client, field.writeForm(value), "all", changes, { verify: !field.restarts })
            : writeFormValues(client, section.form, editableKeys(section), changes, { verify: !field.restarts }),
        field.confirm ? { title: `Change ${field.label}?`, message: field.confirm, primary: "Save" } : undefined,
      );
      if (saved) {
        onSaved();
        pop();
        if (field.restarts) void waitUntilBack();
      }
    },
  });
  return (
    <Form
      navigationTitle={field.label}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {choices ? (
        <Form.Dropdown title={field.label} info={field.hint} {...itemProps.value}>
          {choices.map((o) => (
            <Form.Dropdown.Item key={o.value} title={o.title} value={o.value} />
          ))}
        </Form.Dropdown>
      ) : field.secret ? (
        <Form.PasswordField
          title={field.label}
          placeholder={field.placeholder ?? field.label}
          info={field.hint}
          {...itemProps.value}
        />
      ) : (
        <Form.TextField
          title={field.label}
          placeholder={field.placeholder ?? field.label}
          info={field.hint}
          {...itemProps.value}
        />
      )}
      {field.unit && (
        <Form.Dropdown title="Unit" {...itemProps.unit}>
          {field.unit.options.map((o) => (
            <Form.Dropdown.Item key={o.value} title={o.title} value={o.value} />
          ))}
        </Form.Dropdown>
      )}
      {field.confirm && <Form.Description text={field.confirm} />}
    </Form>
  );
}

/**
 * The List.Sections of one settings page, keyed by section title. Used by the page itself and by the
 * Admin Panel, which shows expanded menus inline.
 */
function buildSections(
  spec: SettingsPageSpec,
  data: PageData,
  revalidate: () => void,
  extraActions: (sectionTitle: string) => ReactNode,
  heading: (sectionTitle: string) => string,
): Record<string, ReactNode> {
  const sections: Record<string, ReactNode> = {};
  spec.sections.forEach((section, index) => {
    const loaded = data.sections[index];
    const title = heading(section.title);
    if (section.kind === "form") {
      const values = loaded?.values;
      if (!values) return;
      sections[section.title] = (
        <List.Section key={`${spec.id}-${section.title}`} title={title} subtitle={section.note}>
          {section.fields.map((field) => {
            const raw = values[field.key];
            if (raw === undefined && field.kind === "info") return null;
            if (field.showIf && !field.showIf(values)) return null;
            const text = valueText(field, raw, values, data.options) ?? "Not Set";
            const choices = field.options ?? (field.optionsFrom ? data.options[field.optionsFrom] : undefined);
            const isOn = field.kind === "toggle" && String(raw) === (field.on ?? "on");
            const editable = field.kind === "text" || field.kind === "select";
            return (
              <List.Item
                key={`${spec.id}-${section.title}-${field.key}`}
                title={field.label}
                icon={field.icon ?? Icon.Dot}
                keywords={[text, spec.title]}
                accessories={[
                  ...(field.hint ? [{ icon: Icon.Info, tooltip: field.hint }] : []),
                  ...(editable ? [{ icon: Icon.Pencil, tooltip: "Press ↩ to edit" }] : []),
                  field.kind === "toggle"
                    ? { tag: { value: text, color: isOn ? Color.Green : Color.SecondaryText } }
                    : { tag: text },
                ]}
                actions={
                  <ActionPanel>
                    {field.kind === "toggle" && (
                      <Action
                        title={isOn ? `Turn off ${field.label}` : `Turn on ${field.label}`}
                        icon={Icon.Switch}
                        shortcut={{ modifiers: ["cmd"], key: "t" }}
                        onAction={async () => {
                          const next = isOn ? (field.off ?? "off") : (field.on ?? "on");
                          const done = await runChange(
                            `Turning ${isOn ? "Off" : "On"} ${field.label}…`,
                            `${field.label} Turned ${isOn ? "Off" : "On"}`,
                            (client) =>
                              writeFormValues(
                                client,
                                section.form,
                                editableKeys(section),
                                { [field.key]: next },
                                { verify: !field.restarts },
                              ),
                            field.confirm
                              ? {
                                  title: `Turn ${isOn ? "off" : "on"} ${field.label}?`,
                                  message: field.confirm,
                                  primary: isOn ? "Turn Off" : "Turn On",
                                }
                              : undefined,
                          );
                          if (done) revalidate();
                          if (done && field.restarts) void waitUntilBack();
                        }}
                      />
                    )}
                    {editable && (
                      <Action.Push
                        title={`Edit ${field.label}`}
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={
                          <FieldForm
                            section={section}
                            field={field}
                            current={
                              field.decode ? field.decode(raw) : raw === undefined || raw === null ? "" : String(raw)
                            }
                            currentUnit={field.unit ? String(values[field.unit.key] ?? "") : undefined}
                            choices={field.kind === "select" ? choices : undefined}
                            onSaved={revalidate}
                          />
                        }
                      />
                    )}
                    {field.secret ? (
                      <Action.CopyToClipboard
                        title={`Copy ${field.label}`}
                        content={raw === undefined || raw === null ? "" : String(raw)}
                        concealed
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    ) : (
                      <Action.CopyToClipboard
                        title="Copy Value"
                        content={text}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    )}
                    {extraActions(section.title)}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      );
    } else {
      const rows = loaded?.rows;
      if (!rows) return;
      sections[section.title] = (
        <List.Section key={`${spec.id}-${section.title}`} title={title} subtitle={`${rows.length}`}>
          {rows.length === 0 && (
            <List.Item
              key={`${spec.id}-${section.title}-empty`}
              title={section.empty ?? "Nothing Here"}
              icon={Icon.Minus}
              actions={
                <ActionPanel>
                  <TableRowActions section={section} onChanged={revalidate} />
                  {extraActions(section.title)}
                </ActionPanel>
              }
            />
          )}
          {rows.slice(0, section.limit ?? 100).map((row, i) => {
            const rowTitle = section.rowTitle(row) || "—";
            const rowSubtitle = section.rowSubtitle?.(row);
            return (
              <List.Item
                key={`${spec.id}-${section.title}-${i}`}
                title={rowTitle}
                subtitle={rowSubtitle}
                keywords={[spec.title]}
                accessories={(section.rowTags?.(row) ?? [])
                  .filter((t): t is string => Boolean(t))
                  .map((tag) => ({ tag }))}
                actions={
                  <ActionPanel>
                    <Action.CopyToClipboard
                      title="Copy Row"
                      content={[rowTitle, rowSubtitle].filter(Boolean).join(" ")}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <TableRowActions section={section} row={row} index={i} onChanged={revalidate} />
                    {extraActions(section.title)}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      );
    }
  });
  return sections;
}

function useSettingsPage(spec: SettingsPageSpec) {
  const result = useRouterData(pageOf(spec));
  const ids = spec.sections.map((section) => section.title);
  const order = useSectionOrder(`settings-${spec.id}`, ids);
  const visible = ids.filter((_, i) => {
    const loaded = result.data?.sections[i];
    return Boolean(loaded?.values || loaded?.rows);
  });
  const common = (sectionTitle: string) => (
    <>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={result.revalidate}
        />
        <Action.OpenInBrowser
          title="Open Web Interface"
          url={routerAddress()}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action
          title="Reboot Router"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={rebootRouter}
        />
      </ActionPanel.Section>
      {order.actions(sectionTitle, visible)}
    </>
  );
  return { ...result, order, visible, common };
}

/** One settings page. `root` is set when a command shows the page directly, so it keeps the command's title. */
export function SettingsPage({ spec, root }: { spec: SettingsPageSpec; root?: boolean }) {
  const { data, isLoading, error, revalidate, order, visible, common } = useSettingsPage(spec);

  if (error && !data) {
    return (
      <List isLoading={isLoading} navigationTitle={root ? undefined : spec.title}>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading || order.isLoading}
      navigationTitle={root ? undefined : spec.title}
      searchBarPlaceholder={`Filter ${spec.title}`}
    >
      {data && visible.length === 0 && !spec.actions && (
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title="Not Available"
          description="This router doesn't have these settings."
        />
      )}
      {data && order.render(buildSections(spec, data, revalidate, common, (title) => title))}
      {spec.actions && <PageActionsSection title="Actions" actions={spec.actions} />}
    </List>
  );
}

/**
 * A settings page shown inside another list (an expanded menu on the Admin Panel or a menu command):
 * its sections are titled "<Menu> › <Page> › <Section>", and a placeholder stands in while it loads.
 */
export function InlineSettings({ spec, menu }: { spec: SettingsPageSpec; menu: string }) {
  const { data, isLoading, error, revalidate, order, common } = useSettingsPage(spec);
  const page = spec.title === menu ? undefined : spec.title;
  const heading = (sectionTitle: string) =>
    [menu, page, sectionTitle === spec.title || sectionTitle === menu ? undefined : sectionTitle]
      .filter(Boolean)
      .join(" › ");
  if (spec.sections.length === 0 && spec.actions) {
    return <PageActionsSection title={[menu, page].filter(Boolean).join(" › ")} actions={spec.actions} />;
  }
  if (!data) {
    return (
      <List.Section title={[menu, page].filter(Boolean).join(" › ")}>
        <List.Item
          title={isLoading ? "Loading…" : (error?.message ?? "Not available")}
          icon={isLoading ? Icon.CircleProgress : Icon.Warning}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    );
  }
  return (
    <>
      {order.render(buildSections(spec, data, revalidate, common, heading))}
      {spec.actions && <PageActionsSection title={heading("Actions")} actions={spec.actions} />}
    </>
  );
}
