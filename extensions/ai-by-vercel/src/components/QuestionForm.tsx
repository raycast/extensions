import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useState } from "react";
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
  const { data: models = [], isLoading, error, revalidate } = useModels();
  const [selection, setSelection] = useState(defaultModel);
  const active = selection === undefined ? models[0] : models.find((model) => model.id === selection);

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {active && <Action.SubmitForm title="Ask Question" icon={Icon.Message} onSubmit={onSubmit} />}
          {error && <Action title="Retry Loading Models" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {onCancel && <Action title="Cancel" icon={Icon.XMarkCircle} onAction={onCancel} />}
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
        <Form.Dropdown id="model" title="Model" value={active?.id ?? ""} onChange={setSelection} storeValue={false}>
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
