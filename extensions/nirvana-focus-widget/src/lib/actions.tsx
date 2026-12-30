import { Action, ActionPanel, Icon } from "@raycast/api";
import { listIcons } from "./lists";
import { ALL, UNASSIGNED, lists, label, type Config, type Snapshot, defaults } from "./model";
export function FilterActions({
  config: c,
  snapshot: s,
  select,
  fixedList = false,
  hideArea = false,
}: {
  config: Config;
  snapshot?: Snapshot;
  fixedList?: boolean;
  hideArea?: boolean;
  select: (c: Config) => Promise<void>;
}) {
  return (
    <>
      {!fixedList && (
        <ActionPanel.Submenu title={`List: ${label(c.view)}`} icon={Icon.List}>
          {lists.map((v) => (
            <Action
              key={v}
              title={label(v)}
              icon={v === c.view ? Icon.Checkmark : listIcons[v]}
              onAction={() => select({ ...c, view: v })}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {!hideArea && (
        <ActionPanel.Submenu
          title={`Area: ${label(c.area)}`}
          icon={Icon.Filter}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        >
          {[ALL, UNASSIGNED, ...(s?.areas.map((a) => a.name) || [])].map((a) => (
            <Action
              key={a}
              title={label(a)}
              icon={a === c.area ? Icon.Checkmark : Icon.Circle}
              onAction={() => select({ ...c, area: a })}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      <ActionPanel.Submenu title={`Tag: ${c.tag || "Any Tag"}`} icon={Icon.Tag}>
        <Action
          title="Any Tag"
          icon={c.tagKind === "none" ? Icon.Checkmark : Icon.Circle}
          onAction={() => select({ ...c, tagKind: "none", tag: "" })}
        />
        {(["context", "person"] as const).map((k) => (
          <ActionPanel.Section key={k} title={k === "context" ? "Contexts" : "People"}>
            {(k === "context" ? s?.contexts : s?.people)?.map((t) => (
              <Action
                key={t.name}
                title={t.name}
                icon={c.tagKind === k && c.tag === t.name ? Icon.Checkmark : Icon.Circle}
                onAction={() => select({ ...c, tagKind: k, tag: t.name })}
              />
            ))}
          </ActionPanel.Section>
        ))}
      </ActionPanel.Submenu>
      {(c.area !== ALL || c.tagKind !== "none") && (
        <Action title="Reset Filters" icon={Icon.ArrowClockwise} onAction={() => select(defaults(c.view))} />
      )}
    </>
  );
}
