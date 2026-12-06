import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  Toast,
  getSelectedText,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import {
  buildAnalysisArguments,
  estimateCredits,
  validateAnalysisField,
  type AnalysisTool,
} from "../lib/analysis-tools";
import { defaultModel, runAnalysisTool } from "../lib/api";
import { errorMessage, needsAccountAction, showError } from "../lib/feedback";
import { APP_ORIGIN } from "../lib/config";
import { renderToolOutput, toolOutputText } from "../lib/markdown";
import { ContinueInChatAcademiaAction } from "./paper-actions";

export function AnalysisResult(props: { tool: AnalysisTool; args: Record<string, unknown> }) {
  const { tool, args } = props;
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `${tool.title}…`,
        message: "This can take up to a minute",
      });
      const output = await runAnalysisTool(tool.name, args);
      toast.style = Toast.Style.Success;
      toast.title = "Done";
      toast.message = typeof output.creditsCharged === "number" ? `${output.creditsCharged} credits used` : undefined;
      return output;
    },
    [],
    { onError: (failure) => showError(failure, `${tool.title} failed`) },
  );

  const markdown = error
    ? `# ${tool.title}\n\n**Could not finish.** ${errorMessage(error)}`
    : data
      ? renderToolOutput(tool.title, data)
      : `# ${tool.title}\n\nWorking on it…`;
  const pasteText =
    data && tool.pasteField && typeof data[tool.pasteField] === "string"
      ? (data[tool.pasteField] as string)
      : undefined;
  const plain = data ? toolOutputText(data) : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={tool.title}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Tool" text={tool.title} />
            <Detail.Metadata.Label title="Model" text={String(args.model ?? defaultModel())} />
            {typeof data.creditsCharged === "number" ? (
              <Detail.Metadata.Label title="Credits Used" text={String(data.creditsCharged)} />
            ) : null}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Note" text="AI draft: review before use" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {pasteText ? (
            <>
              <Action.Paste title="Paste Revised Text" content={pasteText} />
              <Action.CopyToClipboard title="Copy Revised Text" content={pasteText} />
            </>
          ) : null}
          {data ? <Action.CopyToClipboard title="Copy Result" content={plain} /> : null}
          {data ? (
            <Action.Paste title="Paste Result" content={plain} shortcut={{ modifiers: ["cmd", "shift"], key: "v" }} />
          ) : null}
          {data ? (
            <Action.CopyToClipboard
              title="Copy as Markdown"
              content={markdown}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
          ) : null}
          {error && needsAccountAction(error) ? (
            <Action.OpenInBrowser title="Open ChatAcademia" url={APP_ORIGIN} />
          ) : null}
          {error ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
          <ContinueInChatAcademiaAction text={data ? plain : String(args.topic ?? args.text ?? "")} />
        </ActionPanel>
      }
    />
  );
}

// `navigationTitle` only for pushed forms: as a command's root view Raycast
// already shows the command title.
export function AnalysisForm(props: {
  tool: AnalysisTool;
  initialValues?: Record<string, string>;
  navigationTitle?: string;
}) {
  const { tool } = props;
  const { push } = useNavigation();
  const selectionField = tool.fields.find((field) => field.fromSelection);
  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<Record<string, string>>({
    initialValues: {
      ...Object.fromEntries(tool.fields.map((field) => [field.id, ""])),
      ...(tool.name === "brainstorm_research_questions" ? { count: "5" } : {}),
      ...(tool.name === "create_review_protocol" ? { reviewType: "systematic" } : {}),
      ...props.initialValues,
    },
    validation: Object.fromEntries(
      tool.fields.map((field) => [field.id, (value: string | undefined) => validateAnalysisField(field, value)]),
    ),
    onSubmit: (submitted) => {
      // Cross-field rules (a field that falls back to another) on top of the
      // per-field validation.
      const built = buildAnalysisArguments(tool, submitted);
      const failed = Object.entries(built.errors);
      if (failed.length > 0) {
        for (const [id, message] of failed) setValidationError(id, message);
        return false;
      }
      push(<AnalysisResult tool={tool} args={{ model: defaultModel(), ...built.args }} />);
    },
  });

  const latestValues = useRef(values);
  latestValues.current = values;

  // Prefill the main text field from the selected text in the frontmost app.
  useEffect(() => {
    if (!selectionField || props.initialValues?.[selectionField.id]) return;
    (async () => {
      const selected = await getSelectedText().catch(() => "");
      // Check the latest value: never overwrite what the user typed meanwhile.
      if (selected.trim() && !latestValues.current[selectionField.id]) setValue(selectionField.id, selected.trim());
    })();
  }, []);

  const { args } = buildAnalysisArguments(tool, values);

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Run ${tool.title}`} icon={Icon.Wand} onSubmit={handleSubmit} />
          {selectionField ? (
            <Action
              title="Paste from Clipboard"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={async () => setValue(selectionField.id, (await Clipboard.readText()) ?? "")}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text={`${tool.subtitle}. Uses about ${estimateCredits(tool, args)}.`} />
      {tool.fields.map((field) => {
        const common = {
          ...itemProps[field.id],
          title: field.title + (field.required ? "" : " (Optional)"),
          placeholder: field.placeholder,
          info: field.info,
        };
        if (field.kind === "review-type")
          return (
            <Form.Dropdown key={field.id} {...itemProps[field.id]} title={field.title}>
              <Form.Dropdown.Item value="systematic" title="Systematic Review" />
              <Form.Dropdown.Item value="scoping" title="Scoping Review" />
              <Form.Dropdown.Item value="narrative" title="Narrative Review" />
            </Form.Dropdown>
          );
        if (field.kind === "textarea") return <Form.TextArea key={field.id} {...common} enableMarkdown={false} />;
        return <Form.TextField key={field.id} {...common} />;
      })}
    </Form>
  );
}
