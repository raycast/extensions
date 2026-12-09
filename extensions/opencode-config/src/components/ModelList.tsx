import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { getAt, JsonObject } from "../lib/config-file";
import { loadExtensionSchema } from "../lib/raycast";
import { winningLayer } from "../lib/merge";
import type { LayerKind } from "../lib/paths";
import { layerLabel, loadScopeState, Scope, scopeDisplayName } from "../lib/scope";
import { cliModels } from "../lib/suggestion-sources";
import { BUILT_IN_AGENTS, configModels } from "../lib/suggestions";
import { commit } from "./commit";
import { LoadErrorList } from "./LoadErrorList";

const LAYER_TAGS: Record<LayerKind, string> = {
  global: "Global",
  project: "Project",
  "dot-dir": "Project",
  system: "System",
};

function providerOf(model: string): string {
  return model.split("/")[0];
}

function agentNames(merged: JsonObject): string[] {
  const configured = Object.keys((merged.agents as JsonObject | undefined) ?? {});
  return [...new Set([...BUILT_IN_AGENTS, ...configured])];
}

/** Pick the default model (and per-agent models) for one config file. */
export function ModelList({ scope, onDidChange }: { scope: Scope; onDidChange?: () => void }) {
  const {
    data: state,
    isLoading: loadingState,
    error,
    revalidate,
  } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const { data: available, isLoading: loadingModels } = useCachedPromise(
    (cwd: string) => cliModels(cwd || undefined),
    [scope.projectDir ?? ""],
    { keepPreviousData: true },
  );
  const fileLabel = scope.projectDir ? scopeDisplayName(scope) : "the global config";

  const merged = (state?.merged?.value ?? state?.doc.data ?? {}) as JsonObject;
  const own = state?.doc.data ?? {};
  const ownModel = typeof own.model === "string" ? own.model : undefined;
  const effective = typeof merged.model === "string" ? merged.model : undefined;
  const all = [...new Set([...configModels(merged), ...(available ?? [])])];
  if (effective && !all.includes(effective)) all.unshift(effective);
  const agents = agentNames(merged);
  const agentsUsing = (model: string) => agents.filter((a) => getAt(merged, ["agents", a, "model"]) === model);

  // Models in use (the default, then any an agent uses) come first, like installed tools.
  const inUse = all.filter((m) => m === effective || agentsUsing(m).length > 0);
  inUse.sort((a, b) => Number(b === effective) - Number(a === effective));
  const byProvider = new Map<string, string[]>();
  for (const model of all) {
    if (inUse.includes(model)) continue;
    byProvider.set(providerOf(model), [...(byProvider.get(providerOf(model)) ?? []), model]);
  }

  // Where the default comes from: the file being edited (blue) or one it inherits from (gray).
  const defaultLayer = state?.merged ? winningLayer(state.merged, ["model"]) : undefined;
  const layer = state?.layers.find((l) => l.id === defaultLayer);
  const defaultTag: List.Item.Accessory | undefined = effective
    ? {
        tag: { value: layer ? LAYER_TAGS[layer.kind] : "Here", color: ownModel ? Color.Blue : Color.SecondaryText },
        tooltip: ownModel
          ? `Default model in ${fileLabel}`
          : `Inherited from ${layer ? layerLabel(layer) : "another file"}`,
      }
    : undefined;

  async function setModel(path: string[], model: string | undefined, message: string) {
    if (await commit(scope, [{ path, value: model }], message)) {
      revalidate();
      onDidChange?.();
    }
  }

  function item(model: string, showProvider: boolean) {
    const provider = providerOf(model);
    const isOwn = model === ownModel;
    const isEffective = model === effective;
    const using = agentsUsing(model);
    const displayName = getAt(merged, ["providers", provider, "models", model.slice(provider.length + 1), "name"]);
    const accessories: List.Item.Accessory[] = using.map((agent) => ({
      tag: { value: agent, color: Color.SecondaryText },
      tooltip: `The ${agent} agent uses this model`,
    }));
    if (isEffective && defaultTag) accessories.push(defaultTag);

    const setDefault = (
      <Action
        title={isEffective ? "Set as Default Here" : "Set as Default Model"}
        icon={Icon.CheckCircle}
        onAction={() => setModel(["model"], model, `Default model set to ${model}`)}
      />
    );
    const removeDefault = ownModel ? (
      <Action
        title={isOwn ? "Remove Default Model" : "Remove Default Here"}
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        shortcut={isOwn ? undefined : Keyboard.Shortcut.Common.Remove}
        onAction={() => setModel(["model"], undefined, "Default model removed")}
      />
    ) : null;

    return (
      <List.Item
        key={model}
        icon={
          isEffective
            ? { source: Icon.CheckCircle, tintColor: Color.Green }
            : using.length
              ? { source: Icon.Person, tintColor: Color.SecondaryText }
              : { source: Icon.Circle, tintColor: Color.SecondaryText }
        }
        title={model.slice(provider.length + 1)}
        subtitle={[typeof displayName === "string" ? displayName : undefined, showProvider ? provider : undefined]
          .filter(Boolean)
          .join(" · ")}
        keywords={[model, provider, ...(typeof displayName === "string" ? [displayName] : [])]}
        accessories={accessories}
        actions={
          <ActionPanel>
            {!scope.readOnly && (
              <ActionPanel.Section>
                {isOwn ? removeDefault : setDefault}
                <ActionPanel.Submenu
                  title="Use for Agent"
                  icon={Icon.Person}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                >
                  {agents.map((agent) => {
                    const current = getAt(merged, ["agents", agent, "model"]) === model;
                    return (
                      <Action
                        key={agent}
                        title={agent}
                        icon={current ? Icon.CheckCircle : Icon.Circle}
                        onAction={() =>
                          current
                            ? setModel(["agents", agent, "model"], undefined, `${agent} uses the default model again`)
                            : setModel(["agents", agent, "model"], model, `${agent} now uses ${model}`)
                        }
                      />
                    );
                  })}
                </ActionPanel.Submenu>
                {!isOwn && removeDefault}
              </ActionPanel.Section>
            )}
            <ActionPanel.Section>
              <Action.CopyToClipboard title="Copy Model ID" content={model} shortcut={Keyboard.Shortcut.Common.Copy} />
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    return (
      <LoadErrorList error={error} isLoading={loadingState} title="Couldn't Read This Config" onRetry={revalidate} />
    );
  }

  return (
    <List
      isLoading={loadingState || loadingModels}
      searchBarPlaceholder="Search models"
      navigationTitle={scope.readOnly ? "Models (Read-only)" : "Default Model"}
    >
      <List.EmptyView
        icon={Icon.ComputerChip}
        title={loadingModels ? "Loading Models…" : "No Models Found"}
        description="Models come from `opencode models` and your provider config. Set the OpenCode binary path in preferences if it isn't found."
      />
      <List.Section title="In Use">{inUse.map((m) => item(m, true))}</List.Section>
      {[...byProvider.entries()].map(([provider, models]) => (
        <List.Section key={provider} title={provider} subtitle={String(models.length)}>
          {models.map((m) => item(m, false))}
        </List.Section>
      ))}
    </List>
  );
}
