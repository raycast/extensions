import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readdir } from "node:fs/promises";
import { basename } from "node:path";
import { useMemo, useState } from "react";
import { applyOrganize } from "../lib/actions/organize-flows";
import { formatBytes } from "../lib/archive/entries";
import { showFailure } from "../lib/feedback";
import { compileFilter, describeFilter } from "../lib/filter/filter";
import { planOrganize, summarizeOrganize } from "../lib/organize/plan";
import { createLastRuleStore, createRuleStore, PRESET_RULES } from "../lib/organize/rules";
import type { OrganizePlanEntry, OrganizeRule } from "../lib/organize/types";
import type { Preferences } from "../lib/prefs";
import { scanAll } from "../lib/scan/walk";
import { raycastStorage } from "../lib/storage/kv";
import { tildePath } from "../lib/actions/paths";
import { RuleForm } from "./RuleForm";

async function loadRules(root: string) {
  const [mine, last] = await Promise.all([
    createRuleStore(raycastStorage).read(),
    createLastRuleStore(raycastStorage).read(),
  ]);
  return { rules: [...mine, ...PRESET_RULES], lastId: last[root] };
}

async function buildPlan(root: string, rule: OrganizeRule) {
  const { entries, stats } = await scanAll(root, {
    maxDepth: rule.filter.recursive ? undefined : 0,
    includeHidden: rule.filter.includeHidden,
  });
  const match = compileFilter(rule.filter);
  const plan = await planOrganize(root, entries.filter(match), rule, (dir) => readdir(dir).catch(() => undefined));
  return { plan, truncated: stats.truncated };
}

/** Smart Organize: pick a rule, see exactly what would move, then apply. Undo puts everything back. */
export function OrganizeView({ root, prefs }: { root: string; prefs: Preferences }) {
  const rules = usePromise(loadRules, [root], { onError: () => undefined });
  const [ruleId, setRuleId] = useState<string | undefined>();
  const all = rules.data?.rules ?? PRESET_RULES;
  const selected =
    all.find((r) => r.id === (ruleId ?? rules.data?.lastId)) ?? all.find((r) => r.id === "preset-by-type") ?? all[0];
  const preview = usePromise(buildPlan, [root, selected], { execute: !rules.isLoading, onError: () => undefined });
  const plan = preview.data?.plan ?? [];
  const summary = summarizeOrganize(plan);
  const groups = useMemo(() => {
    const map = new Map<string, OrganizePlanEntry[]>();
    for (const p of plan.filter((p) => p.status === "move" || p.status === "rename")) {
      const list = map.get(p.toRel) ?? [];
      list.push(p);
      map.set(p.toRel, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [plan]);
  const skipped = plan.filter((p) => p.status === "error");

  const apply = () =>
    applyOrganize(root, plan, `Organized ${basename(root)} (${selected.name})`, prefs, selected.id)
      .then(() => preview.revalidate())
      .catch(showFailure);

  const common = (
    <>
      <Action
        title={`Organize ${summary.moving} Item${summary.moving === 1 ? "" : "s"}`}
        icon={Icon.CheckCircle}
        onAction={apply}
      />
      <Action.Push
        title={selected.builtIn ? "Customize This Rule…" : "Edit Rule…"}
        icon={Icon.Pencil}
        shortcut={Keyboard.Shortcut.Common.Edit}
        target={
          <RuleForm
            initial={selected}
            onSaved={(r) => {
              setRuleId(r.id);
              rules.revalidate();
            }}
          />
        }
      />
      <Action.Push
        title="New Rule…"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={
          <RuleForm
            onSaved={(r) => {
              setRuleId(r.id);
              rules.revalidate();
            }}
          />
        }
      />
      <Action.ShowInFinder path={root} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
    </>
  );

  return (
    <List
      isLoading={rules.isLoading || preview.isLoading}
      navigationTitle={`Organize ${basename(root)}`}
      searchBarPlaceholder={`${tildePath(root)} — ${summary.moving} to move into ${summary.folders} folder${summary.folders === 1 ? "" : "s"} (${formatBytes(summary.bytes)})`}
      searchBarAccessory={
        <List.Dropdown tooltip="Rule" value={selected.id} onChange={setRuleId}>
          {(rules.data?.rules.filter((r) => !r.builtIn).length ?? 0) > 0 && (
            <List.Dropdown.Section title="My Rules">
              {all
                .filter((r) => !r.builtIn)
                .map((r) => (
                  <List.Dropdown.Item key={r.id} value={r.id} title={r.name} />
                ))}
            </List.Dropdown.Section>
          )}
          <List.Dropdown.Section title="Presets">
            {PRESET_RULES.map((r) => (
              <List.Dropdown.Item key={r.id} value={r.id} title={r.name} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      actions={<ActionPanel>{common}</ActionPanel>}
    >
      <List.EmptyView
        icon={{ source: "smart-organize.png" }}
        title={preview.error ? "Couldn't read the folder" : "Already organized"}
        description={
          preview.error?.message ??
          `Nothing in ${basename(root)} matches “${selected.name}” (${describeFilter(selected.filter)}) outside its destination.${summary.inPlace ? ` ${summary.inPlace} already in place.` : ""}`
        }
        actions={<ActionPanel>{common}</ActionPanel>}
      />
      {groups.map(([rel, items]) => (
        <List.Section
          key={rel}
          title={`→ ${rel || basename(root)}/`}
          subtitle={`${items.length} · ${formatBytes(items.reduce((a, p) => a + p.size, 0))}`}
        >
          {items.map((p) => (
            <List.Item
              key={p.from}
              title={basename(p.from)}
              icon={{ fileIcon: p.from }}
              accessories={[
                ...(p.status === "rename"
                  ? [{ tag: { value: `as ${p.toName}`, color: Color.Orange }, tooltip: "Renamed to avoid a clash" }]
                  : []),
                { text: formatBytes(p.size) },
              ]}
              actions={
                <ActionPanel>
                  {common}
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                </ActionPanel>
              }
              quickLook={{ path: p.from }}
            />
          ))}
        </List.Section>
      ))}
      {skipped.length > 0 && (
        <List.Section title="Skipped">
          {skipped.map((p) => (
            <List.Item
              key={p.from}
              title={basename(p.from)}
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              accessories={[{ text: p.reason }]}
            />
          ))}
        </List.Section>
      )}
      {preview.data?.truncated && (
        <List.Section title="Note">
          <List.Item title="The folder is very large; only the first 200,000 items were scanned" icon={Icon.Info} />
        </List.Section>
      )}
    </List>
  );
}
