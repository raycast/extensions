import { Form, Icon } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { DEFAULT_MODEL } from "@/lib/cli";
import { getDefaultModel } from "@/lib/default-model";
import { groupByProvider, listModels } from "@/lib/models";

type Props = Omit<Form.Dropdown.Props, "children" | "title">;

/**
 * The models Unharnessed can use now, grouped by provider, plus its own default.
 * Selects the default model (Set Default Model) once it is read, unless the field was changed.
 */
export function ModelDropdown(props: Props) {
  const {
    data: models = [],
    isLoading,
    error,
  } = useCachedPromise(listModels, [], {
    // The field's info text reports the failure: no toast over the form.
    onError: () => undefined,
  });
  const { data: defaultModel, isLoading: defaultLoading } = usePromise(getDefaultModel, []);
  const { value, onChange } = props;
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current || defaultLoading) return;
    applied.current = true;
    if (defaultModel && value === DEFAULT_MODEL) onChange?.(defaultModel);
  }, [defaultLoading, defaultModel, value, onChange]);

  // A default whose provider is no longer logged in stays selectable.
  const defaultListed = !defaultModel || models.some((model) => model.value === defaultModel);

  let info = "Models of the providers Unharnessed is logged in to. Set Default Model chooses which comes first.";
  if (error) info = `Could not list models: ${error.message}`;
  else if (!isLoading && models.length === 0) info = "No models: run unharnessed and use /login to add a provider.";

  return (
    <Form.Dropdown {...props} title="Model" isLoading={isLoading || defaultLoading} info={info} filtering>
      <Form.Dropdown.Item value={DEFAULT_MODEL} title="Unharnessed Default" icon={Icon.Stars} />
      {!defaultListed && defaultModel && (
        <Form.Dropdown.Section title="Default Model">
          <Form.Dropdown.Item value={defaultModel} title={defaultModel} icon={isLoading ? undefined : Icon.Warning} />
        </Form.Dropdown.Section>
      )}
      {[...groupByProvider(models)].map(([provider, entries]) => (
        <Form.Dropdown.Section key={provider} title={provider}>
          {entries.map((model) => (
            <Form.Dropdown.Item
              key={model.value}
              value={model.value}
              title={model.name}
              icon={model.value === defaultModel ? Icon.Checkmark : undefined}
              keywords={[provider, model.id, model.value]}
            />
          ))}
        </Form.Dropdown.Section>
      ))}
    </Form.Dropdown>
  );
}
