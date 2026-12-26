import { Action, ActionPanel, Form, Icon, showHUD, useNavigation } from "@raycast/api";
import { useState } from "react";
import { raycastStorage } from "../lib/storage/kv";
import { DESTINATION_TOKENS, renderDestination } from "../lib/organize/plan";
import { createRuleStore, newRuleId } from "../lib/organize/rules";
import type { OrganizeRule } from "../lib/organize/types";
import { FilterFields, filterFromValues, type FilterValues } from "./FilterFields";

export function RuleForm({ initial, onSaved }: { initial?: OrganizeRule; onSaved?: (rule: OrganizeRule) => void }) {
  const { pop } = useNavigation();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const editing = initial && !initial.builtIn;

  async function submit(v: FilterValues & { name: string; destination: string; dateSource: string }) {
    const name = v.name.trim();
    const parsed = filterFromValues(v);
    const next: Record<string, string | undefined> = parsed.ok ? {} : { ...parsed.errors };
    if (!name) next.name = "Give it a name";
    if (!v.destination.trim()) next.destination = "Where should files go?";
    const sample = renderDestination(
      v.destination,
      { name: "Example.png", path: "/x/Example.png", size: 1, mtimeMs: Date.now(), birthtimeMs: Date.now() },
      {
        dateSource: "modified",
        filter: parsed.ok ? parsed.filter : {},
      },
    );
    if (v.destination.trim() && !sample.ok) next.destination = sample.reason;
    setErrors(next);
    if (Object.values(next).some(Boolean) || !parsed.ok) return;
    const rule: OrganizeRule = {
      id: editing ? initial.id : newRuleId(),
      name: name.slice(0, 60),
      filter: parsed.filter,
      destination: v.destination.trim(),
      dateSource: v.dateSource === "created" ? "created" : "modified",
    };
    await createRuleStore(raycastStorage).update((list) =>
      list.some((r) => r.id === rule.id) ? list.map((r) => (r.id === rule.id ? rule : r)) : [...list, rule],
    );
    onSaved?.(rule);
    await showHUD(`Saved rule “${rule.name}”`);
    pop();
  }

  return (
    <Form
      navigationTitle={editing ? "Edit Rule" : "New Organize Rule"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Rule" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        placeholder="Invoices"
        id="name"
        title="Name"
        defaultValue={initial ? (editing ? initial.name : `My ${initial.name}`) : ""}
        error={errors.name}
      />
      <Form.TextField
        id="destination"
        title="Move Into"
        placeholder="{kind}  or  Screenshots/{yyyy-mm}"
        defaultValue={initial?.destination ?? "{kind}"}
        error={errors.destination}
        info={`A folder inside the organized folder. Tokens: ${DESTINATION_TOKENS}`}
      />
      <Form.Dropdown id="dateSource" title="Dates From" defaultValue={initial?.dateSource ?? "modified"}>
        <Form.Dropdown.Item value="modified" title="Date Modified" />
        <Form.Dropdown.Item value="created" title="Date Created" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Description text="Which files the rule applies to. Leave everything empty for all files." />
      <FilterFields initial={initial?.filter} errors={errors} />
    </Form>
  );
}
