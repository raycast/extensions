import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { useEffect, useState } from "react";
import { withToast } from "../lib/actions";
import { listTarget, opt } from "../lib/argv";
import { ensureBadges, badgePath, symbolNames } from "../lib/artwork";
import { LIST_COLORS } from "../lib/format";
import { privateFeaturesEnabled, remctl } from "../lib/remctl";
import { mutate, useSnapshot } from "../lib/store";
import type { ReminderList, SmartList } from "../lib/types";

const dot = (hex: string) => ({ source: Icon.CircleFilled, tintColor: hex });

type ListValues = { name: string; color: string; badge: string; emoji: string; groceries: boolean; group: string };

/** Create or edit a list, previewing symbols as real Reminders badges in the chosen color. */
export function ListForm({ list }: { list?: ReminderList }) {
  const { pop } = useNavigation();
  const canPrivate = privateFeaturesEnabled();
  const { snapshot } = useSnapshot();
  const groups = (snapshot?.lists ?? []).filter((item) => item.isGroup);
  const currentColor =
    LIST_COLORS.find((color) => color.hex.toLowerCase() === list?.color?.hex?.toLowerCase())?.name ?? list?.color?.name;
  const { handleSubmit, itemProps, values } = useForm<ListValues>({
    initialValues: {
      name: list?.title ?? "",
      color: currentColor && currentColor !== "custom" ? currentColor : list ? "" : "blue",
      badge: list?.badge?.symbol ?? (list?.badge?.emoji ? "emoji" : ""),
      emoji: list?.badge?.emoji ?? "",
      groceries: list?.isGroceries ?? false,
      group: "",
    },
    validation: { name: FormValidation.Required },
    onSubmit: save,
  });
  const hex = LIST_COLORS.find((color) => color.name === values.color)?.hex ?? list?.color?.hex ?? "#0088FF";
  const symbols = canPrivate ? symbolNames() : [];
  const [, setRendered] = useState(0);
  useEffect(() => {
    if (!symbols.length) return;
    ensureBadges(symbols.map((symbol) => ({ color: { hex }, badge: { symbol } })))
      .then((changed) => changed && setRendered((n) => n + 1))
      .catch(() => undefined);
  }, [hex]);

  async function save(v: ListValues) {
    const colorArgs = opt("--color", v.color || undefined);
    const badgeArgs = [
      ...(v.badge && v.badge !== "emoji" ? opt("--symbol", v.badge) : []),
      ...(v.badge === "emoji" && v.emoji.trim() ? opt("--emoji", v.emoji.trim()) : []),
    ];
    const appearance = [...colorArgs, ...badgeArgs];
    const toast = await showToast({ style: Toast.Style.Animated, title: list ? "Saving list…" : "Creating list…" });
    try {
      if (!list) {
        const needsPrivate = !!(canPrivate && (v.badge || v.groceries || v.group));
        await mutate(() =>
          remctl([
            "list-create",
            ...colorArgs,
            ...badgeArgs,
            ...(needsPrivate ? ["--private"] : []),
            ...(v.groceries ? ["--groceries"] : []),
            ...opt("--group-id", v.group || undefined),
            "--json",
            "--",
            v.name.trim(),
          ]),
        );
      } else {
        const renamed = v.name.trim() !== list.title;
        const changedLook =
          appearance.length > 0 &&
          (v.color !== currentColor ||
            v.badge !== (list.badge?.symbol ?? (list.badge?.emoji ? "emoji" : "")) ||
            v.emoji !== (list.badge?.emoji ?? ""));
        const groceriesChanged = v.groceries !== list.isGroceries;
        if (canPrivate && (changedLook || groceriesChanged || renamed)) {
          await mutate(() =>
            remctl(
              listTarget("list-edit", { listId: list.id }, [
                ...(renamed ? opt("--new-name", v.name.trim()) : []),
                ...(changedLook ? appearance : []),
                ...(groceriesChanged ? [v.groceries ? "--groceries" : "--standard"] : []),
                "--private",
              ]),
            ),
          );
        } else if (renamed) {
          await mutate(() => remctl(listTarget("list-rename", { listId: list.id }, opt("--new-name", v.name.trim()))));
        }
      }
      toast.style = Toast.Style.Success;
      toast.title = list ? "List saved" : `Created “${v.name.trim()}”`;
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "RemCTL couldn't save the list";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle={list ? `Edit “${list.title}”` : "New List"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={list ? "Save List" : "Create List"} icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="List name" autoFocus {...itemProps.name} />
      {list && !canPrivate ? null : (
        <Form.Dropdown title="Color" {...itemProps.color}>
          {list && (!currentColor || currentColor === "custom") ? (
            <Form.Dropdown.Item
              value=""
              title={`Current (${list.color?.hex ?? "custom"})`}
              icon={dot(list.color?.hex ?? "#888888")}
            />
          ) : null}
          {LIST_COLORS.map((color) => (
            <Form.Dropdown.Item
              key={color.name}
              value={color.name}
              title={color.name[0].toUpperCase() + color.name.slice(1)}
              icon={dot(color.hex)}
            />
          ))}
        </Form.Dropdown>
      )}
      {canPrivate ? (
        <>
          <Form.Dropdown title="Icon" {...itemProps.badge}>
            <Form.Dropdown.Item value="" title="Default" icon={Icon.BulletPoints} />
            <Form.Dropdown.Item value="emoji" title="Emoji…" icon="😀" />
            <Form.Dropdown.Section title="Symbols">
              {symbols.map((symbol) => (
                <Form.Dropdown.Item
                  key={symbol}
                  value={symbol}
                  title={symbol.replace(/(\d+)$/, " $1")}
                  icon={badgePath({ color: { hex }, badge: { symbol } }) ?? Icon.Circle}
                />
              ))}
            </Form.Dropdown.Section>
          </Form.Dropdown>
          {values.badge === "emoji" ? <Form.TextField title="Emoji" placeholder="🛒" {...itemProps.emoji} /> : null}
          <Form.Checkbox
            label="Groceries list"
            info="Reminders sorts groceries into aisles."
            {...itemProps.groceries}
          />
          {!list && groups.length ? (
            <Form.Dropdown title="Group" {...itemProps.group}>
              <Form.Dropdown.Item value="" title="None" />
              {groups.map((group) => (
                <Form.Dropdown.Item key={group.id} value={String(group.id)} title={group.title} icon={Icon.Folder} />
              ))}
            </Form.Dropdown>
          ) : null}
        </>
      ) : null}
    </Form>
  );
}

/**
 * A one-field form for names: new or renamed sections, groups, and templates.
 * `onSubmit` must reject when the write fails; the form then stays open with the name.
 */
export function NameForm(props: {
  title: string;
  label: string;
  placeholder: string;
  initial?: string;
  submitTitle: string;
  info?: string;
  onSubmit: (name: string) => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: props.initial ?? "" },
    validation: { name: FormValidation.Required },
    onSubmit: async ({ name }) => {
      try {
        await props.onSubmit(name.trim());
        pop();
      } catch {
        // The failure toast says why; keep the form so nothing typed is lost.
      }
    },
  });
  return (
    <Form
      navigationTitle={props.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={props.submitTitle} icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title={props.label}
        placeholder={props.placeholder}
        autoFocus
        info={props.info}
        {...itemProps.name}
      />
    </Form>
  );
}

type SmartValues = {
  name: string;
  match: string;
  tags: string;
  tagMatch: string;
  anyTag: boolean;
  date: string;
  dateOn: Date | null;
  dateEnd: Date | null;
  time: string;
  priority: string[];
  flagged: boolean;
  includeList: string;
  color: string;
  emoji: string;
};

const day = (date: Date | null) =>
  date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    : undefined;

/**
 * Create a custom smart list, or replace an existing one's filters
 * (`smart-list-edit` sets the whole filter; RemCTL cannot rename smart lists).
 */
export function SmartListForm({ smart }: { smart?: SmartList }) {
  const { pop } = useNavigation();
  const { snapshot } = useSnapshot();
  const lists = (snapshot?.lists ?? []).filter((list) => !list.isGroup);
  const { handleSubmit, itemProps, values } = useForm<SmartValues>({
    initialValues: {
      match: "all",
      tagMatch: "any",
      date: "",
      time: "",
      priority: [],
      includeList: "",
      name: smart?.name ?? "",
      color: smart ? "" : "purple",
    },
    validation: { name: FormValidation.Required },
    onSubmit: async (v) => {
      const filters = [
        ...(v.flagged ? ["--flagged"] : []),
        ...(v.anyTag ? ["--any-tag"] : opt("--tags", v.tags?.trim() || undefined)),
        ...(v.tags?.trim() && !v.anyTag ? opt("--tag-match", v.tagMatch) : []),
        ...(v.priority?.length ? opt("--priority", v.priority.join(",")) : []),
        ...(v.date === "today" ? ["--date", "today"] : []),
        ...(v.date === "today-past" ? ["--date", "today", "--date-today-include-past-due"] : []),
        ...(v.date === "any" ? ["--date", "any"] : []),
        ...(v.date === "on" ? opt("--date-on", day(v.dateOn)) : []),
        ...(v.date === "before" ? opt("--date-before", day(v.dateOn)) : []),
        ...(v.date === "after" ? opt("--date-after", day(v.dateOn)) : []),
        ...(v.date === "range" && v.dateOn && v.dateEnd
          ? opt("--date-range", `${day(v.dateOn)},${day(v.dateEnd)}`)
          : []),
        ...opt("--time", v.time || undefined),
        ...opt("--include-list-id", v.includeList || undefined),
      ];
      const appearance = [...opt("--color", v.color || undefined), ...opt("--emoji", v.emoji?.trim() || undefined)];
      // An edit may change only the appearance; RemCTL rejects --match without filters.
      if (!filters.length && !(smart && appearance.length)) {
        await showToast({ style: Toast.Style.Failure, title: "Choose at least one filter" });
        return;
      }
      const saved = await withToast(
        {
          progress: smart ? "Saving smart list…" : "Creating smart list…",
          success: smart ? `Updated “${smart.name}”` : `Created “${v.name.trim()}”`,
        },
        async () => {
          await mutate(() =>
            remctl(
              smart
                ? [
                    "smart-list-edit",
                    "--smart-list-id",
                    String(smart.id),
                    "--private",
                    ...(filters.length ? opt("--match", v.match) : []),
                    ...filters,
                    ...appearance,
                    "--json",
                  ]
                : [
                    "smart-list-create",
                    "--private",
                    ...(filters.length ? opt("--match", v.match) : []),
                    ...filters,
                    ...appearance,
                    "--json",
                    "--",
                    v.name.trim(),
                  ],
            ),
          );
          return true;
        },
      );
      // On failure the toast says why, and the form keeps its filters.
      if (saved) pop();
    },
  });
  return (
    <Form
      navigationTitle={smart ? `Edit “${smart.name}”` : "New Smart List"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={smart ? "Replace Filters" : "Create Smart List"}
            icon={Icon.Stars}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      {smart ? (
        <Form.Description
          title={smart.name}
          text={`Saving replaces this smart list's filters with the ones below.${smart.filter?.description ? `\nNow: ${smart.filter.description}` : ""}`}
        />
      ) : (
        <Form.TextField title="Name" placeholder="Focus" autoFocus {...itemProps.name} />
      )}
      <Form.Dropdown title="Match" {...itemProps.match}>
        <Form.Dropdown.Item value="all" title="All filters" />
        <Form.Dropdown.Item value="any" title="Any filter" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.TextField title="Tags" placeholder="work, errands" {...itemProps.tags} />
      <Form.Dropdown title="Tag Match" {...itemProps.tagMatch}>
        <Form.Dropdown.Item value="any" title="Any of these tags" />
        <Form.Dropdown.Item value="all" title="All of these tags" />
      </Form.Dropdown>
      <Form.Checkbox label="Any tag at all" {...itemProps.anyTag} />
      <Form.Dropdown title="Date" {...itemProps.date}>
        <Form.Dropdown.Item value="" title="Any or none" />
        <Form.Dropdown.Item value="any" title="Has a date" />
        <Form.Dropdown.Item value="today" title="Today" />
        <Form.Dropdown.Item value="today-past" title="Today, including past due" />
        <Form.Dropdown.Item value="on" title="On a day" />
        <Form.Dropdown.Item value="before" title="Before a day" />
        <Form.Dropdown.Item value="after" title="After a day" />
        <Form.Dropdown.Item value="range" title="Between two days" />
      </Form.Dropdown>
      {["on", "before", "after", "range"].includes(values.date) ? (
        <Form.DatePicker
          title={values.date === "range" ? "From" : "Day"}
          type={Form.DatePicker.Type.Date}
          {...itemProps.dateOn}
        />
      ) : null}
      {values.date === "range" ? (
        <Form.DatePicker title="To" type={Form.DatePicker.Type.Date} {...itemProps.dateEnd} />
      ) : null}
      <Form.Dropdown title="Time of Day" {...itemProps.time}>
        <Form.Dropdown.Item value="" title="Any" />
        <Form.Dropdown.Item value="morning" title="Morning" />
        <Form.Dropdown.Item value="afternoon" title="Afternoon" />
        <Form.Dropdown.Item value="evening" title="Evening" />
        <Form.Dropdown.Item value="night" title="Night" />
      </Form.Dropdown>
      <Form.TagPicker title="Priority" {...itemProps.priority}>
        <Form.TagPicker.Item value="high" title="High" />
        <Form.TagPicker.Item value="medium" title="Medium" />
        <Form.TagPicker.Item value="low" title="Low" />
        <Form.TagPicker.Item value="none" title="No Priority" />
      </Form.TagPicker>
      <Form.Checkbox label="Flagged" {...itemProps.flagged} />
      <Form.Dropdown title="From List" {...itemProps.includeList}>
        <Form.Dropdown.Item value="" title="Every list" />
        {lists.map((list) => (
          <Form.Dropdown.Item key={list.id} value={String(list.id)} title={list.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown title="Color" {...itemProps.color}>
        {smart ? <Form.Dropdown.Item value="" title="Keep current" /> : null}
        {LIST_COLORS.map((color) => (
          <Form.Dropdown.Item
            key={color.name}
            value={color.name}
            title={color.name[0].toUpperCase() + color.name.slice(1)}
            icon={dot(color.hex)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Emoji" placeholder="Optional" {...itemProps.emoji} />
    </Form>
  );
}
