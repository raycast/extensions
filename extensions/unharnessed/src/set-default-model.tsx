import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { getDefaultModel, setDefaultModel } from "@/lib/default-model";
import { formatModelCost, groupByProvider, listModels } from "@/lib/models";

export default function SetDefaultModel() {
  const { data: models = [], isLoading, error, revalidate } = useCachedPromise(listModels, []);
  const { data: current, isLoading: currentLoading, mutate } = usePromise(getDefaultModel, []);
  // A default whose provider is no longer logged in still shows, so it can be changed.
  const currentMissing = Boolean(current) && !models.some((model) => model.value === current);

  async function choose(value: string | undefined, title: string) {
    try {
      await mutate(setDefaultModel(value), { optimisticUpdate: () => value });
      await showToast({ style: Toast.Style.Success, title: "Default model set", message: title });
    } catch (failure) {
      await showFailureToast(failure, { title: "Could not set the default model" });
    }
  }

  const actions = (value: string | undefined, title: string) => (
    <ActionPanel>
      <Action title="Set as Default Model" icon={Icon.CheckCircle} onAction={() => choose(value, title)} />
      {value && (
        <Action.CopyToClipboard title="Copy Model ID" content={value} shortcut={Keyboard.Shortcut.Common.Copy} />
      )}
      <Action
        title="Refresh Models"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );

  const selected = (value: string | undefined): List.Item.Accessory[] =>
    value === current ? [{ tag: { value: "Default", color: Color.Green }, icon: Icon.Checkmark }] : [];

  return (
    <List isLoading={isLoading || currentLoading} searchBarPlaceholder="Search models by name or provider">
      <List.EmptyView
        icon={Icon.Stars}
        title={error ? "Could not list models" : "No models"}
        description={error ? error.message : "Run unharnessed and use /login to add a provider."}
      />
      <List.Section title="Default">
        <List.Item
          icon={Icon.Stars}
          title="Unharnessed Default"
          subtitle="No --model: Unharnessed picks"
          accessories={selected(undefined)}
          actions={actions(undefined, "Unharnessed Default")}
        />
        {currentMissing && current && (
          <List.Item
            icon={Icon.Warning}
            title={current}
            accessories={[{ tag: { value: "Not in model list", color: Color.Orange } }, ...selected(current)]}
            actions={actions(current, current)}
          />
        )}
      </List.Section>
      {[...groupByProvider(models)].map(([provider, entries]) => (
        <List.Section key={provider} title={provider} subtitle={String(entries.length)}>
          {entries.map((model) => (
            <List.Item
              key={model.value}
              title={model.name}
              subtitle={model.name === model.id ? undefined : model.id}
              keywords={[provider, model.id, model.value]}
              accessories={[
                ...selected(model.value),
                ...(model.cost
                  ? [{ text: formatModelCost(model.cost), tooltip: "US dollars per million tokens: input / output" }]
                  : []),
                ...(model.context ? [{ text: model.context, tooltip: "Context window" }] : []),
                ...(model.thinking ? [{ icon: Icon.LightBulb, tooltip: "Supports reasoning" }] : []),
              ]}
              actions={actions(model.value, model.name)}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
