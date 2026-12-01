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
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { buildAnalysisArguments, estimateCredits, type AnalysisTool } from "../lib/analysis-tools";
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

export function AnalysisForm(props: { tool: AnalysisTool; initialValues?: Record<string, string> }) {
  const { tool } = props;
  const { push } = useNavigation();
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(tool.name === "brainstorm_research_questions" ? { count: "5" } : {}),
    ...(tool.name === "create_review_protocol" ? { reviewType: "systematic" } : {}),
    ...props.initialValues,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const selectionField = tool.fields.find((field) => field.fromSelection);

  // Prefill the main text field from the selected text in the frontmost app.
  useEffect(() => {
    if (!selectionField || props.initialValues?.[selectionField.id]) return;
    (async () => {
      const selected = await getSelectedText().catch(() => "");
      if (selected.trim())
        setValues((current) =>
          current[selectionField.id] ? current : { ...current, [selectionField.id]: selected.trim() },
        );
    })();
  }, []);

  const update = (id: string) => (value: string) => {
    setValues((current) => ({ ...current, [id]: value }));
    setErrors((current) => ({ ...current, [id]: "" }));
  };
  const { args } = buildAnalysisArguments(tool, values);

  return (
    <Form
      navigationTitle={tool.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={`Run ${tool.title}`}
            icon={Icon.Wand}
            onSubmit={() => {
              const built = buildAnalysisArguments(tool, values);
              if (Object.keys(built.errors).length > 0) return setErrors(built.errors);
              push(<AnalysisResult tool={tool} args={{ model: defaultModel(), ...built.args }} />);
            }}
          />
          {selectionField ? (
            <Action
              title="Paste from Clipboard"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              onAction={async () => update(selectionField.id)((await Clipboard.readText()) ?? "")}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text={`${tool.subtitle}. Uses about ${estimateCredits(tool, args)}.`} />
      {tool.fields.map((field) => {
        const common = {
          id: field.id,
          title: field.title + (field.required ? "" : " (Optional)"),
          placeholder: field.placeholder,
          info: field.info,
          value: values[field.id] ?? "",
          error: errors[field.id] || undefined,
          onChange: update(field.id),
        };
        if (field.kind === "review-type")
          return (
            <Form.Dropdown
              key={field.id}
              id={field.id}
              title={field.title}
              value={values[field.id] ?? "systematic"}
              onChange={update(field.id)}
            >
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
