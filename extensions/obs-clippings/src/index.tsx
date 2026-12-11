import path from "node:path";
import { promises as fs } from "node:fs";
import {
  Icon,
  Form,
  Action,
  ActionPanel,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { fetchArticle, type Article } from "./lib/extract";
import { normalizeTitle, parseSubFolder, resolveClippingFolder, validateFileName, writeUniqueFile } from "./lib/paths";
import {
  listModels,
  PROVIDER_NAMES,
  summarize,
  type ModelOption,
  type ProviderId,
  type SummarizerConfig,
} from "./lib/summarize";

// Dropdown value for "use the model from the extension preferences, or the provider's default".
const DEFAULT_MODEL = "__default__";

const PROVIDER_DEFAULT_MODEL: Record<ProviderId, string> = {
  raycast: "Raycast default",
  anthropic: "claude-opus-5-5",
  openai: "none set, pick a model",
  codex: "Codex default",
};

interface FormValues {
  urlField: string;
  titleField: string;
  folderField: string;
  tagField: string;
  commentField: string;
}

function summarizerConfig(preferences: Preferences): SummarizerConfig {
  const maxInputTokens = Number.parseInt(preferences.maxInputTokens ?? "", 10);
  return {
    provider: (preferences.summaryProvider || "raycast") as ProviderId,
    prompt: preferences.aiPrompt,
    apiKey: preferences.apiKey?.trim() || undefined,
    baseUrl: preferences.baseUrl?.trim() || undefined,
    model: preferences.model?.trim() || undefined,
    codexPath: preferences.codexPath?.trim() || undefined,
    maxInputTokens: Number.isFinite(maxInputTokens) && maxInputTokens > 0 ? maxInputTokens : undefined,
  };
}

export default function Command() {
  const description = "Markdown is **supported**";
  const [extractContent, setExtractContent] = useState(true);
  const [summarizeContent, setSummarizeContent] = useState(false);
  const preferences = getPreferenceValues<Preferences>();
  const config = summarizerConfig(preferences);
  const providerName = PROVIDER_NAMES[config.provider];

  // The model picker remembers the last choice for each provider.
  const [chosenModel, setChosenModel] = useCachedState<string>(`model:${config.provider}`, DEFAULT_MODEL);
  const showModelPicker = extractContent && summarizeContent;
  const {
    data: models,
    isLoading: modelsLoading,
    error: modelsError,
  } = useCachedPromise(
    // Only non-secret settings are arguments, since they become the cache key; the API key is read from config.
    (provider: ProviderId, baseUrl?: string, codexPath?: string) =>
      listModels({ ...config, provider, baseUrl, codexPath }),
    [config.provider, config.baseUrl, config.codexPath],
    { execute: showModelPicker, keepPreviousData: true },
  );
  const modelOptions: ModelOption[] = [...(models ?? [])];
  if (chosenModel !== DEFAULT_MODEL && !modelOptions.some((model) => model.id === chosenModel)) {
    modelOptions.unshift({ id: chosenModel, name: chosenModel });
  }
  const defaultModelLabel = `Default (${config.model ?? PROVIDER_DEFAULT_MODEL[config.provider]})`;

  // Set error fields
  const [urlError, setUrlError] = useState<string | undefined>();
  const [titleError, setTitleError] = useState<string | undefined>();
  const [folderError, setFolderError] = useState<string | undefined>();
  const [tagError, setTagError] = useState<string | undefined>();

  // Clear errors if there is a change
  function dropUrlErrorIfNeeded() {
    if (urlError && urlError.length > 0) {
      setUrlError(undefined);
    }
  }

  function dropTitleErrorIfNeeded() {
    if (titleError && titleError.length > 0) {
      setTitleError(undefined);
    }
  }

  function dropFolderErrorIfNeeded() {
    if (folderError && folderError.length > 0) {
      setFolderError(undefined);
    }
  }

  function dropTagErrorIfNeeded() {
    if (tagError && tagError.length > 0) {
      setTagError(undefined);
    }
  }

  async function onSubmit(values: FormValues) {
    if (!values.urlField || !values.titleField || !values.tagField) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Error",
        message: "Form isn't complete.",
      });
      return;
    }

    const title = normalizeTitle(values.titleField);
    const titleProblem = validateFileName(title);
    const subFolder = parseSubFolder(values.folderField);
    if (titleProblem || subFolder.error) {
      if (titleProblem) setTitleError(titleProblem);
      if (subFolder.error) setFolderError(subFolder.error);
      await showToast({ style: Toast.Style.Failure, title: "Error", message: titleProblem ?? subFolder.error });
      return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating clipping…" });

    try {
      const folderPath = resolveClippingFolder(preferences.vault, subFolder.segments);

      // Split tags into array and append "#" to each tag
      const tags = values.tagField
        .split(",")
        .map((tag) => `#${tag.trim()}`)
        .join(" ");

      let article: Article | null = null;
      let pageContent = "Content extraction not enabled.";
      let summaryContent = "AI summary not enabled.";
      const warnings: string[] = [];

      if (extractContent) {
        toast.message = "Extracting the article…";
        try {
          article = await fetchArticle(values.urlField);
          pageContent = article?.markdown ?? "No readable article content found on the page.";
          if (!article) warnings.push("No article content found");
        } catch (error) {
          pageContent = `Content couldn't be extracted: ${(error as Error).message}`;
          warnings.push("Extraction failed");
          console.error(error);
        }

        if (summarizeContent) {
          if (!article) {
            summaryContent = "No content to summarize.";
          } else {
            try {
              summaryContent = await summarize(
                article.text,
                { ...config, model: chosenModel === DEFAULT_MODEL ? config.model : chosenModel },
                (message) => {
                  toast.title = providerName;
                  toast.message = message;
                },
              );
            } catch (error) {
              summaryContent = `Summary failed: ${(error as Error).message}`;
              warnings.push("Summary failed");
              console.error(error);
            }
          }
        }
      }

      const details = [
        `> **Title:** ${values.titleField}`,
        `> **URL:** ${values.urlField}`,
        article?.byline ? `> **Author:** ${article.byline}` : undefined,
        article?.siteName ? `> **Site:** ${article.siteName}` : undefined,
        `> **Tags:** ${tags}`,
      ].filter(Boolean);

      const formDataString =
        "> [!info] Details\n" +
        `${details.join("\n")}\n\n` +
        "> [!documentation] Comments\n" +
        `${values.commentField ?? ""}\n\n` +
        "> [!example] AI Summary\n\n" +
        `${summaryContent}\n\n` +
        "> [!abstract] Page Content\n\n" +
        `${pageContent}\n`;

      // Create sub-folder if it doesn't exist.
      await fs.mkdir(folderPath, { recursive: true });
      const filePath = await writeUniqueFile(folderPath, title, formDataString);
      const savedName = path.basename(filePath);
      const renamed = savedName !== `${title}.md`;

      toast.style = warnings.length ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = warnings.length ? `Clipping saved (${warnings.join(", ").toLowerCase()})` : "Clipping created";
      toast.message = renamed ? `A clipping with that title exists; saved as "${savedName}"` : savedName;
    } catch (error) {
      console.error(error);
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't create clipping";
      toast.message = (error as Error).message;
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Clipping" onSubmit={onSubmit} icon={Icon.Bookmark} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Cog} />
          <Action title="Adjust AI Prompt" onAction={openExtensionPreferences} icon={Icon.QuotationMarks} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="urlField"
        title="URL"
        placeholder="Enter URL"
        error={urlError}
        onChange={dropUrlErrorIfNeeded}
        onBlur={async (event) => {
          const url = String(event.target.value);
          const urlRegex = /^(https?):\/\/[^\s/$.?#].[^\s]*$/i;
          if (!url) {
            setUrlError("Field is empty.");
          } else if (!urlRegex.test(url)) {
            setUrlError("Invalid URL");
          } else if (!url.startsWith("https://")) {
            setUrlError("Requires Full URL");
          } else {
            // Make a request to the URL
            try {
              const response = await fetch(url);
              if (response.status >= 200 && response.status < 300) {
                dropUrlErrorIfNeeded();
              } else {
                setUrlError("URL does not exist.");
              }
            } catch {
              setUrlError("Failed to fetch URL.");
            }
          }
        }}
      />
      <Form.TextField
        id="titleField"
        title="Title"
        placeholder="Enter Clipping Title"
        info="Used as the file name. If a clipping with this title exists, a number is added instead of overwriting it."
        error={titleError}
        onChange={dropTitleErrorIfNeeded}
        onBlur={(event) => {
          const title = normalizeTitle(String(event.target.value ?? ""));
          if (!title) {
            setTitleError("Field is empty");
          } else {
            const problem = validateFileName(title);
            if (problem) {
              setTitleError(problem);
            } else {
              dropTitleErrorIfNeeded();
            }
          }
        }}
      />
      <Form.TextField
        id="folderField"
        title="Sub-Folder"
        placeholder="Enter Sub-Folder (Optional)"
        info="The clippings sub-folder, e.g. Reading/Articles. If empty, will be saved in Vault Clipping Location."
        error={folderError}
        onChange={dropFolderErrorIfNeeded}
        onBlur={(event) => {
          const { error } = parseSubFolder(String(event.target.value ?? ""));
          if (error) {
            setFolderError(error);
          } else {
            dropFolderErrorIfNeeded();
          }
        }}
      />
      <Form.TextField
        id="tagField"
        title="Tag(s)"
        placeholder="Enter Tag(s)"
        info="Must be comma separated"
        error={tagError}
        onChange={dropTagErrorIfNeeded}
        onBlur={(event) => {
          const tag = String(event.target.value);
          const numTags = tag.split(",");
          if (!tag) {
            setTagError("Field is empty.");
          } else if (numTags.length > 1 && !tag.includes(", ")) {
            setTagError("Separate with commas.");
          } else {
            const pattern = /^[a-zA-Z_/-]*[a-zA-Z][a-zA-Z_/-]*$/;
            for (let i = 0; i < numTags.length; i++) {
              const trimmedTag = numTags[i].trim();
              if (!pattern.test(trimmedTag)) {
                setTagError("Invalid tag format.");
                return;
              }
            }
            dropTagErrorIfNeeded();
          }
        }}
      />
      <Form.TextArea id="commentField" title="Comment(s)" placeholder={description} enableMarkdown />
      <Form.Checkbox
        id="extractContent"
        label="Extract Page Content"
        info="Saves the article text with Mozilla Readability."
        value={extractContent}
        onChange={setExtractContent}
      />
      {extractContent && (
        <Form.Checkbox
          id="summarizeContent"
          label="Summarize with AI"
          info={`Uses ${providerName}. Change the provider, model and prompt in the extension preferences.`}
          value={summarizeContent}
          onChange={setSummarizeContent}
        />
      )}
      {showModelPicker && (
        <Form.Dropdown
          id="model"
          title="Model"
          info={
            modelsError
              ? `Couldn't list ${providerName} models: ${modelsError.message}`
              : `Models offered by ${providerName}. "Default" uses the Model set in the extension preferences.`
          }
          isLoading={modelsLoading}
          value={chosenModel}
          onChange={setChosenModel}
          filtering
        >
          <Form.Dropdown.Item value={DEFAULT_MODEL} title={defaultModelLabel} icon={Icon.Gear} />
          <Form.Dropdown.Section title={providerName}>
            {modelOptions.map((model) => (
              <Form.Dropdown.Item
                key={model.id}
                value={model.id}
                title={model.name}
                keywords={[model.id]}
                icon={Icon.Stars}
              />
            ))}
          </Form.Dropdown.Section>
        </Form.Dropdown>
      )}
    </Form>
  );
}
