import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useState } from "react";
import { selectedModel } from "../catalog";
import { useModels } from "../hooks/useModels";
import type { FormValues } from "../types";
import { ReasoningField } from "./ReasoningField";

interface QuestionFormProps {
  navigationTitle: string;
  questionTitle: string;
  questionPlaceholder: string;
  defaultQuestion?: string;
  defaultModel?: string;
  onSubmit: (values: FormValues) => Promise<void>;
  onCancel?: () => void;
  additionalDescription?: {
    title: string;
    text: string;
  };
}

export function QuestionForm({
  navigationTitle,
  questionTitle,
  questionPlaceholder,
  defaultQuestion = "",
  defaultModel,
  onSubmit,
  onCancel,
  additionalDescription,
}: QuestionFormProps) {
  const { models = [], tokenPassOnly, isLoading, error, revalidate } = useModels();
  const [lastModel, setLastModel] = useCachedState<string>("ask-model");
  const [selection, setSelection] = useState(defaultModel);
  const active = selectedModel(models, selection ?? (tokenPassOnly ? undefined : lastModel));

  function handleSubmit(values: FormValues) {
    if (!tokenPassOnly && !defaultModel) setLastModel(values.model);
    return onSubmit(values);
  }

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {active && <Action.SubmitForm title="Ask Question" icon={Icon.Message} onSubmit={handleSubmit} />}
          {error && <Action title="Retry Loading Models" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {active && onCancel && <Action title="Cancel" icon={Icon.XMarkCircle} onAction={onCancel} />}
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="question"
        title={questionTitle}
        placeholder={questionPlaceholder}
        defaultValue={defaultQuestion}
        autoFocus
      />
      {error && <Form.Description text={error.message} />}
      {models.length > 0 && (
        <Form.Dropdown id="model" title="Model" value={active?.id ?? ""} onChange={setSelection}>
          {!active && <Form.Dropdown.Item value="" title="Select a Model" />}
          {models.map(({ id, title }) => (
            <Form.Dropdown.Item key={id} value={id} title={title} />
          ))}
        </Form.Dropdown>
      )}
      {active && <ReasoningField models={[active]} />}
      {additionalDescription && (
        <Form.Description title={additionalDescription.title} text={additionalDescription.text} />
      )}
    </Form>
  );
}
