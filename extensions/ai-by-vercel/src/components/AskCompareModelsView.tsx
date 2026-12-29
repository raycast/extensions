import { List, showToast, Toast, Action, ActionPanel, Form, Icon } from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { useState, useEffect, useCallback, useMemo } from "react";
import { modelTitle } from "../catalog";
import { useModels } from "../hooks/useModels";
import { ReasoningField } from "./ReasoningField";
import type { CompareFormValues, Message, ModelStatus } from "../types";
import { askMultipleModels } from "../services/ai";
import { STREAMING_CURSOR } from "../constants";

type ViewState = "form" | "result";

const PROGRESS_ICONS = [
  Icon.CircleProgress25,
  Icon.CircleProgress50,
  Icon.CircleProgress75,
  Icon.CircleProgress100,
] as const;

const STATUS_CONFIG = {
  completed: { icon: Icon.CheckCircle, subtitle: "Completed" },
  error: { icon: Icon.XMarkCircle, subtitle: "Error" },
} as const;

export function AskCompareModelsView() {
  const [viewState, setViewState] = useState<ViewState>("form");
  const [question, setQuestion] = useState("");
  const [lastModels, setLastModels] = useCachedState<string[]>("compare-models", []);
  const [selection, setSelection] = useState<string[]>();
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [modelStatuses, setModelStatuses] = useState<Record<string, ModelStatus>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressIconIndex, setProgressIconIndex] = useState(0);

  const { models: availableModels = [], tokenPassOnly, isLoading, error, revalidate } = useModels();

  useEffect(() => {
    if (!isGenerating) return;

    const interval = setInterval(() => {
      setProgressIconIndex((prev) => (prev + 1) % PROGRESS_ICONS.length);
    }, 300);

    return () => clearInterval(interval);
  }, [isGenerating]);

  const titles = useMemo(() => new Map(availableModels.map(({ id, title }) => [id, title])), [availableModels]);
  const selectedModels = selection ?? (tokenPassOnly ? [] : lastModels.filter((id) => titles.has(id)));
  const titleFor = (id: string) => titles.get(id) ?? modelTitle(id);

  async function handleSubmit(values: CompareFormValues) {
    const userQuestion = values.question.trim();

    if (!userQuestion) {
      await showFailureToast("Please enter a question");
      return;
    }

    if (!values.models || values.models.length === 0) {
      await showFailureToast("Please select at least one model");
      return;
    }

    if (!tokenPassOnly) setLastModels(values.models);
    setQuestion(userQuestion);
    setViewState("result");
    setIsGenerating(true);
    setProgressIconIndex(0);

    const initialStatuses = Object.fromEntries(values.models.map((model) => [model, "generating" as ModelStatus]));
    const initialResponses = Object.fromEntries(values.models.map((model) => [model, ""]));

    setResponses(initialResponses);
    setModelStatuses(initialStatuses);

    await generateComparison(userQuestion, values.models, values.effort);
  }

  async function generateComparison(userQuestion: string, models: string[], effort?: string) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Generating responses...",
    });

    try {
      const messages: Message[] = [{ role: "user", content: userQuestion }];

      const results = await askMultipleModels(
        messages,
        models,
        (model, text) => {
          setResponses((prev) => ({ ...prev, [model]: text }));
        },
        effort,
      );

      const { statuses, responses, errors } = results.reduce(
        (acc, result) => {
          acc.statuses[result.model] = result.status;
          acc.responses[result.model] = result.status === "error" ? "" : result.response;
          if (result.status === "error") {
            acc.errors.push(titleFor(result.model));
          }
          return acc;
        },
        {
          statuses: {} as Record<string, ModelStatus>,
          responses: {} as Record<string, string>,
          errors: [] as string[],
        },
      );

      setModelStatuses(statuses);
      setResponses(responses);
      setIsGenerating(false);

      if (errors.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Partially completed";
        toast.message = `Failed: ${errors.join(", ")}. Please check the model name is correct, or try again later if requests are too frequent.`;
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "All responses completed successfully";
      }
    } catch (error) {
      console.error("Error:", error);
      setIsGenerating(false);
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to generate comparison";
      toast.message = "Please verify the model name is correct or try again later if requests are too frequent.";
      setViewState("form");
    }
  }

  const handleReset = useCallback(() => {
    setViewState("form");
    setQuestion("");
    setSelection(undefined);
    setResponses({});
    setModelStatuses({});
    setIsGenerating(false);
    setProgressIconIndex(0);
  }, []);

  const getModelIcon = useCallback(
    (status: ModelStatus) => {
      if (status === "generating") return PROGRESS_ICONS[progressIconIndex];
      return STATUS_CONFIG[status].icon;
    },
    [progressIconIndex],
  );

  const getModelSubtitle = useCallback((status: ModelStatus) => {
    if (status === "generating") return "Generating...";
    return STATUS_CONFIG[status].subtitle;
  }, []);

  const getModelMarkdown = useCallback((model: string, status: ModelStatus, response: string) => {
    if (status === "error") {
      return `# ${model}\n\n⚠️ **Failed to generate response for this model.**\n\nPlease check:\n- Model name is correct\n- API key is valid\n- Try again if requests are too frequent`;
    }

    const cursor =
      status === "generating" && !response ? "Waiting..." : status === "generating" ? STREAMING_CURSOR : "";
    return `# ${model}\n\n${response || ""}${cursor}`;
  }, []);

  if (viewState === "form") {
    return (
      <Form
        navigationTitle="Compare AI Models"
        isLoading={isLoading}
        actions={
          <ActionPanel>
            {availableModels.length > 0 && (
              <Action.SubmitForm title="Compare" icon={Icon.Stars} onSubmit={handleSubmit} />
            )}
            {error && <Action title="Retry Loading Models" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          </ActionPanel>
        }
      >
        <Form.TextArea id="question" title="Question" placeholder="Enter your question here..." autoFocus />
        {error && <Form.Description text={error.message} />}
        <Form.TagPicker
          id="models"
          title="Select Models"
          placeholder="Select models to compare"
          value={selectedModels}
          onChange={setSelection}
        >
          {availableModels.map(({ id, title }) => (
            <Form.TagPicker.Item key={id} value={id} title={title} />
          ))}
        </Form.TagPicker>
        <ReasoningField models={availableModels.filter((model) => selectedModels.includes(model.id))} />
      </Form>
    );
  }

  return (
    <List
      isLoading={isGenerating}
      isShowingDetail
      navigationTitle={`Model Comparison - ${question}`}
      searchBarPlaceholder="Search models..."
    >
      {selectedModels.map((model) => {
        const response = responses[model] || "";
        const status = modelStatuses[model] || "generating";

        return (
          <List.Item
            key={model}
            icon={getModelIcon(status)}
            title={titleFor(model)}
            subtitle={getModelSubtitle(status)}
            detail={<List.Item.Detail markdown={getModelMarkdown(titleFor(model), status, response)} />}
            actions={
              <ActionPanel>
                <Action title="New Comparison" icon={Icon.Plus} onAction={handleReset} />
                <Action.CopyToClipboard
                  title="Copy Response"
                  content={response}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
                <Action.CopyToClipboard
                  title="Copy All Responses"
                  content={selectedModels.map((m) => `${titleFor(m)}:\n${responses[m]}\n`).join("\n")}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
