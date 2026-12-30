import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { getAt, JsonPath } from "../lib/config-file";
import {
  actionTitle,
  EFFECT_TITLES,
  inheritedItems,
  isRule,
  moveItem,
  PERMISSION_ACTIONS,
  replaceItem,
  Rule,
  ruleTitle,
} from "../lib/entries";
import { loadExtensionSchema } from "../lib/raycast";
import { childSchema, resolveRef, RootSchema, schemaAt } from "../lib/schema";
import { layerLabel, loadScopeState, Scope, ScopeState } from "../lib/scope";
import { toJsonText } from "../lib/values";
import { commit } from "./commit";
import { FileActions } from "./FileActions";
import { LoadErrorList } from "./LoadErrorList";

const EFFECT_COLORS: Record<string, Color> = { allow: Color.Green, ask: Color.Yellow, deny: Color.Red };

export interface RuleListProps {
  scope: Scope;
  path: JsonPath;
  title: string;
  onDidChange?: () => void;
}

interface RuleSchema {
  actions?: string[];
  effects: string[];
}

function ruleSchema(schema: RootSchema, state: ScopeState, path: JsonPath): RuleSchema {
  const list = schemaAt(schema, path, state.doc.data) ?? schemaAt(schema, path);
  const item = resolveRef(schema, childSchema(schema, list, 0));
  const action = resolveRef(schema, item?.properties?.action);
  const effect = resolveRef(schema, item?.properties?.effect);
  return {
    actions: action?.enum?.map(String),
    effects: effect?.enum?.map(String) ?? ["allow", "ask", "deny"],
  };
}

function ownRules(state: ScopeState, path: JsonPath): unknown[] {
  const value = getAt(state.doc.data, path);
  return Array.isArray(value) ? value : [];
}

/**
 * Ordered permission or policy rules. OpenCode applies the last matching rule, and rules from
 * other files are combined with these in config order, so position matters.
 */
export function RuleList({ scope, path, title, onDidChange }: RuleListProps) {
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const readOnly = scope.readOnly;
  const rules = state ? ownRules(state, path) : [];
  const isPolicy = path[path.length - 1] === "policies";

  const save = async (next: unknown[], message: string) => {
    const ok = await commit(scope, [{ path, value: next.length ? next : undefined }], message);
    if (ok) changed();
    return ok;
  };

  // Rules from files OpenCode reads before this one come first, the rest after.
  const ownIndex = state ? state.layers.findIndex((l) => l.id === scope.id) : -1;
  const inherited = state
    ? inheritedItems(
        path,
        state.layerDocs.map(({ layer, data }) => ({ id: layer.id, data })),
        scope.id,
      )
    : [];
  const before = inherited.filter((r) => state!.layers.findIndex((l) => l.id === r.source) < ownIndex);
  const after = inherited.filter((r) => state!.layers.findIndex((l) => l.id === r.source) > ownIndex);

  function form(current: ScopeState, index: number, rule?: Rule) {
    return (
      <RuleForm
        title={rule ? "Edit Rule" : "Add Rule"}
        rule={rule}
        schema={ruleSchema(current.schema.schema, current, path)}
        isPolicy={isPolicy}
        onSubmit={(next) =>
          save(replaceItem(ownRules(current, path), index, next), rule ? "Rule saved" : `Added ${ruleTitle(next)}`)
        }
      />
    );
  }

  const addAction = (current: ScopeState) => (
    <Action.Push
      title="Add Rule…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={form(current, ownRules(current, path).length)}
    />
  );

  const inheritedItem = (current: ScopeState) =>
    function renderInherited({ source, item }: { source: string; item: unknown }, index: number) {
      const layer = current.layers.find((l) => l.id === source);
      const rule = isRule(item) ? item : undefined;
      return (
        <List.Item
          key={`${source}:${index}`}
          icon={{ source: Icon.Lock, tintColor: Color.SecondaryText }}
          title={rule ? ruleTitle(rule) : toJsonText(item)}
          subtitle={rule?.resource}
          accessories={[
            ...(rule
              ? [{ tag: { value: EFFECT_TITLES[rule.effect] ?? rule.effect, color: EFFECT_COLORS[rule.effect] } }]
              : []),
            ...(layer ? [{ text: layerLabel(layer) }] : []),
          ]}
          actions={
            <ActionPanel>
              {!readOnly && rule && (
                <Action
                  title="Copy to This File"
                  icon={Icon.Download}
                  onAction={() => save([...ownRules(current, path), rule], "Rule copied")}
                />
              )}
              <Action.CopyToClipboard title="Copy as JSON" content={toJsonText(item)} />
            </ActionPanel>
          }
        />
      );
    };

  const description = isPolicy
    ? "Policies can only deny. They apply on top of permissions and can't be loosened by project config."
    : "The last rule that matches wins. Rules from earlier files run first. `*` matches anything.";

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={readOnly ? `${title} (Read-only)` : title}
      searchBarPlaceholder="Search rules"
    >
      <List.EmptyView
        icon={Icon.Shield}
        title="No Rules"
        description={`${description}${readOnly ? "" : " Press ⌘N to add one."}`}
        actions={state && !readOnly ? <ActionPanel>{addAction(state)}</ActionPanel> : undefined}
      />
      {state && (
        <>
          {before.length > 0 && (
            <List.Section title="Applied First (Other Files)">{before.map(inheritedItem(state))}</List.Section>
          )}
          <List.Section title="This File" subtitle={description}>
            {rules.map((item, index) => {
              const rule = isRule(item) ? item : undefined;
              return (
                <List.Item
                  key={`${index}:${JSON.stringify(item)}`}
                  icon={{ source: Icon.Shield, tintColor: rule ? EFFECT_COLORS[rule.effect] : Color.Red }}
                  title={rule ? ruleTitle(rule) : "Invalid rule"}
                  subtitle={rule ? rule.resource : toJsonText(item)}
                  keywords={rule ? [rule.action, rule.effect, rule.resource] : []}
                  accessories={[
                    ...(rule && !PERMISSION_ACTIONS.some((a) => a.value === rule.action) && !isPolicy
                      ? [{ tag: { value: rule.action, color: Color.SecondaryText } }]
                      : []),
                    { text: `#${index + 1}` },
                  ]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        {!readOnly && rule && (
                          <Action.Push title="Edit Rule" icon={Icon.Pencil} target={form(state, index, rule)} />
                        )}
                        {!readOnly && rule && (
                          <ActionPanel.Submenu
                            title="Set Effect"
                            icon={Icon.Switch}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                          >
                            {ruleSchema(state.schema.schema, state, path).effects.map((effect) => (
                              <Action
                                key={effect}
                                title={EFFECT_TITLES[effect] ?? effect}
                                icon={effect === rule.effect ? Icon.CheckCircle : Icon.Circle}
                                onAction={() =>
                                  save(replaceItem(rules, index, { ...rule, effect }), `Set to ${effect}`)
                                }
                              />
                            ))}
                          </ActionPanel.Submenu>
                        )}
                        {!readOnly && index > 0 && (
                          <Action
                            title="Move Earlier"
                            icon={Icon.ArrowUp}
                            shortcut={Keyboard.Shortcut.Common.MoveUp}
                            onAction={() => save(moveItem(rules, index, -1), "Moved up")}
                          />
                        )}
                        {!readOnly && index < rules.length - 1 && (
                          <Action
                            title="Move Later"
                            icon={Icon.ArrowDown}
                            shortcut={Keyboard.Shortcut.Common.MoveDown}
                            onAction={() => save(moveItem(rules, index, 1), "Moved down")}
                          />
                        )}
                        {!readOnly && (
                          <Action
                            title="Duplicate Rule"
                            icon={Icon.CopyClipboard}
                            shortcut={Keyboard.Shortcut.Common.Duplicate}
                            onAction={() =>
                              save([...rules.slice(0, index + 1), item, ...rules.slice(index + 1)], "Duplicated")
                            }
                          />
                        )}
                        {!readOnly && (
                          <Action
                            title="Delete Rule"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            shortcut={Keyboard.Shortcut.Common.Remove}
                            onAction={() => save(replaceItem(rules, index, undefined), "Rule deleted")}
                          />
                        )}
                      </ActionPanel.Section>
                      <ActionPanel.Section>
                        {!readOnly && addAction(state)}
                        <Action.CopyToClipboard
                          title="Copy as JSON"
                          content={toJsonText(item)}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <FileActions scope={scope} onDidChange={changed} />
                    </ActionPanel>
                  }
                />
              );
            })}
            {!readOnly && (
              <List.Item icon={Icon.Plus} title="Add Rule…" actions={<ActionPanel>{addAction(state)}</ActionPanel>} />
            )}
          </List.Section>
          {after.length > 0 && (
            <List.Section title="Applied Last (Other Files Win)">{after.map(inheritedItem(state))}</List.Section>
          )}
        </>
      )}
    </List>
  );
}

const CUSTOM = "__custom__";

export function RuleForm({
  title,
  rule,
  schema,
  isPolicy,
  onSubmit,
}: {
  title: string;
  rule?: Rule;
  schema: RuleSchema;
  isPolicy: boolean;
  onSubmit: (rule: Rule) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const known = schema.actions ?? PERMISSION_ACTIONS.map((a) => a.value);
  const initialAction = rule?.action ?? (isPolicy ? known[0] : "shell");
  const [action, setAction] = useState(known.includes(initialAction) ? initialAction : CUSTOM);
  const [customAction, setCustomAction] = useState(known.includes(initialAction) ? "" : initialAction);
  const [resource, setResource] = useState(rule?.resource ?? "*");
  const [effect, setEffect] = useState(rule?.effect ?? (isPolicy ? "deny" : "ask"));
  const [errors, setErrors] = useState<{ action?: string; resource?: string }>({});
  const hint = PERMISSION_ACTIONS.find((a) => a.value === action)?.hint;

  async function submit() {
    const finalAction = action === CUSTOM ? customAction.trim() : action;
    const next: typeof errors = {};
    if (!finalAction) next.action = "Enter an action";
    if (!resource.trim()) next.resource = "Enter a pattern, or * for anything";
    if (next.action || next.resource) return setErrors(next);
    if (await onSubmit({ action: finalAction, resource: resource.trim(), effect })) pop();
  }

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Rule" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="action" title="Action" value={action} onChange={setAction}>
        {known.map((value) => (
          <Form.Dropdown.Item key={value} title={isPolicy ? value : actionTitle(value)} value={value} />
        ))}
        {!schema.actions && <Form.Dropdown.Item title="Other (MCP tool, plugin)…" value={CUSTOM} />}
      </Form.Dropdown>
      {action === CUSTOM && (
        <Form.TextField
          id="customAction"
          title="Action Name"
          placeholder="github_create_issue"
          value={customAction}
          error={errors.action}
          onChange={(v) => {
            setCustomAction(v);
            setErrors({});
          }}
          info="MCP tools are named <server>_<tool>. Plugins may define their own actions."
        />
      )}
      <Form.TextField
        id="resource"
        title="Resource"
        placeholder={hint ?? "*"}
        value={resource}
        error={errors.resource}
        onChange={(v) => {
          setResource(v);
          setErrors({});
        }}
        info="`*` matches any characters including `/`, `?` matches one character. For shell, `git status *` also matches bare `git status`."
      />
      <Form.Dropdown id="effect" title="Effect" value={effect} onChange={setEffect}>
        {schema.effects.map((value) => (
          <Form.Dropdown.Item key={value} title={EFFECT_TITLES[value] ?? value} value={value} />
        ))}
      </Form.Dropdown>
      <Form.Description
        text={
          isPolicy
            ? "Policies are hard limits: they can turn allow or ask into deny, never the other way."
            : "OpenCode uses the last rule that matches. If nothing matches, it asks."
        }
      />
    </Form>
  );
}
