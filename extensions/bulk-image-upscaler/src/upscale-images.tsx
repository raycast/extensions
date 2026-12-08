import {
  Action,
  ActionPanel,
  Color,
  Form,
  getPreferenceValues,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import {
  BulkImageUpscaler,
  type ImageInfo,
  type QuoteResponse,
  type UpscaleBatchResult,
  type UpscaleMode,
} from "bulk-image-upscaler";
import { useEffect, useMemo, useState } from "react";
import {
  type ExtensionPreferences,
  formatBytes,
  getAvailableScalesForMode,
  getModePoliciesList,
  getModePolicy,
  loadImageEntriesFromPaths,
  loadSelectedFinderImages,
  resolveOutputDirectory,
  safeNormalizeMode,
  SITE_URLS,
} from "./lib/images";

interface UpscaleImagesViewProps {
  initialFiles?: string[];
  initialMode?: UpscaleMode;
  initialScale?: number | null;
}

function UpscaleResultsView({
  result,
  outputDir,
}: {
  result: UpscaleBatchResult;
  outputDir: string;
}) {
  return (
    <List
      navigationTitle={`Upscale Results (${result.succeededCount}/${result.results.length})`}
      searchBarPlaceholder="Filter upscaled images..."
    >
      <List.Section
        title={`Mode: ${result.modeName} | Credits charged: ${result.creditsCharged} (quoted: ${result.quotedCredits})`}
      >
        {result.results.map((item) => {
          const isDone = item.status === "done";
          const fileName = item.fileName ?? `Image ${item.index + 1}`;
          return (
            <List.Item
              key={`${item.index}-${fileName}`}
              icon={
                isDone
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.XMarkCircle, tintColor: Color.Red }
              }
              title={fileName}
              subtitle={isDone ? (item.outputPath ?? outputDir) : item.error}
              accessories={[
                ...(item.bytes ? [{ text: formatBytes(item.bytes) }] : []),
                {
                  tag: {
                    value: isDone
                      ? `${item.credits ?? 0} cr`
                      : "Failed (refunded)",
                    color: isDone ? Color.Green : Color.Red,
                  },
                },
              ]}
              actions={
                <ActionPanel>
                  {isDone && item.outputPath && (
                    <>
                      <Action.ShowInFinder path={item.outputPath} />
                      <Action.Open
                        title="Open Image"
                        target={item.outputPath}
                      />
                    </>
                  )}
                  <Action.ShowInFinder
                    title="Open Output Folder"
                    path={outputDir}
                  />
                  <Action.OpenInBrowser
                    title="Open Bulk Image Upscaler"
                    url={SITE_URLS.home}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

export function UpscaleImagesView({
  initialFiles,
  initialMode,
  initialScale,
}: UpscaleImagesViewProps) {
  const preferences = getPreferenceValues<ExtensionPreferences>();
  const { push } = useNavigation();

  const apiKey = (preferences.apiKey ?? "").trim();
  const hasApiKey = apiKey.length > 0;

  const [files, setFiles] = useState<string[]>(initialFiles ?? []);
  const [imageInfos, setImageInfos] = useState<ImageInfo[]>([]);
  const [mode, setMode] = useState<UpscaleMode>(() =>
    safeNormalizeMode(initialMode ?? preferences.defaultMode),
  );
  const [scale, setScale] = useState<string>(() =>
    initialScale !== undefined && initialScale !== null
      ? String(initialScale)
      : "",
  );
  const [outputDirs, setOutputDirs] = useState<string[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      return;
    }
    let cancelled = false;
    void loadSelectedFinderImages().then((entries) => {
      if (cancelled) {
        return;
      }
      const validPaths = entries
        .filter((entry) => entry.info !== null)
        .map((entry) => entry.filePath);
      if (validPaths.length > 0) {
        setFiles(validPaths);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialFiles]);

  useEffect(() => {
    let cancelled = false;
    if (files.length === 0) {
      setImageInfos([]);
      return;
    }
    void loadImageEntriesFromPaths(files).then((entries) => {
      if (cancelled) {
        return;
      }
      setImageInfos(
        entries
          .map((entry) => entry.info)
          .filter((info): info is ImageInfo => info !== null),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [files]);

  const activePolicy = getModePolicy(mode);
  const modePolicies = useMemo(() => getModePoliciesList(), []);
  const availableScales = useMemo(
    () => getAvailableScalesForMode(mode, imageInfos),
    [mode, imageInfos],
  );

  useEffect(() => {
    if (activePolicy.scaleSelectionType === "none") {
      setScale("");
      return;
    }
    if (availableScales.length === 0) {
      setScale("");
      return;
    }
    const parsed = Number(scale);
    if (!Number.isFinite(parsed) || !availableScales.includes(parsed)) {
      const preferred =
        activePolicy.defaultScale !== null &&
        availableScales.includes(activePolicy.defaultScale)
          ? activePolicy.defaultScale
          : availableScales[0];
      setScale(String(preferred));
    }
  }, [activePolicy, availableScales, scale]);

  function getSelectedScaleNumber(): number | null {
    if (activePolicy.scaleSelectionType === "none") {
      return null;
    }
    const parsed = Number(scale);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  async function resolveValidatedFiles(): Promise<string[] | null> {
    if (files.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No images selected",
        message: "Select at least one JPG, PNG, or WebP file.",
      });
      return null;
    }
    const entries = await loadImageEntriesFromPaths(files);
    const valid = entries
      .filter((entry) => entry.info !== null)
      .map((entry) => entry.filePath);
    if (valid.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No valid images found",
        message: "Only JPG, PNG, and WebP files are supported.",
      });
      return null;
    }
    return valid;
  }

  async function handlePreviewQuote() {
    if (!hasApiKey) {
      await showToast({
        style: Toast.Style.Failure,
        title: "API key required",
        message: "Configure your Personal API Key in extension preferences.",
      });
      return;
    }
    const validFiles = await resolveValidatedFiles();
    if (!validFiles) {
      return;
    }

    setIsBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Fetching credit quote...",
    });

    try {
      const client = new BulkImageUpscaler({ apiKey });
      const response = await client.quote(validFiles, {
        mode,
        scale: getSelectedScaleNumber(),
      });
      setQuote(response);
      toast.style = Toast.Style.Success;
      toast.title = `Quote: ${response.credits} credit(s)`;
      toast.message = `Current balance: ${response.balance} credits (${response.items.length} image${response.items.length === 1 ? "" : "s"})`;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Quote failed";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsBusy(false);
    }
  }

  async function handleRunUpscale() {
    if (!hasApiKey) {
      await showToast({
        style: Toast.Style.Failure,
        title: "API key required",
        message: "Configure your Personal API Key in extension preferences.",
      });
      return;
    }
    const validFiles = await resolveValidatedFiles();
    if (!validFiles) {
      return;
    }

    const outDir = resolveOutputDirectory(
      validFiles,
      outputDirs,
      preferences.defaultOutputSubfolder,
    );

    setIsBusy(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Upscaling ${validFiles.length} image${validFiles.length === 1 ? "" : "s"}...`,
      message: `Mode: ${activePolicy.modeName}`,
    });

    try {
      const client = new BulkImageUpscaler({ apiKey });
      const result = await client.upscale(validFiles, {
        mode,
        scale: getSelectedScaleNumber(),
        outDir,
      });
      setQuote(null);
      toast.style =
        result.failedCount > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title =
        result.failedCount > 0
          ? `Completed with ${result.failedCount} error(s)`
          : `Upscaled ${result.succeededCount} image${result.succeededCount === 1 ? "" : "s"}`;
      toast.message = `Credits charged: ${result.creditsCharged}`;
      push(<UpscaleResultsView result={result} outputDir={outDir} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Batch upscale failed";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsBusy(false);
    }
  }

  const resolvedOutputPreview = resolveOutputDirectory(
    files,
    outputDirs,
    preferences.defaultOutputSubfolder,
  );

  return (
    <Form
      isLoading={isBusy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Batch Upscale"
            icon={Icon.Wand}
            onSubmit={() => void handleRunUpscale()}
          />
          <Action
            title="Preview Credit Quote"
            icon={Icon.Coins}
            shortcut={{ modifiers: ["cmd"], key: "q" }}
            onAction={() => void handlePreviewQuote()}
          />
          <Action
            title="Configure Api Key"
            icon={Icon.Key}
            onAction={() => void openExtensionPreferences()}
          />
          <Action.OpenInBrowser
            title="Get Api Key in Dashboard"
            url={SITE_URLS.dashboard}
          />
          <Action.OpenInBrowser
            title="View Credit Plans & Pricing"
            url={SITE_URLS.pricing}
          />
        </ActionPanel>
      }
    >
      {!hasApiKey && (
        <Form.Description
          title="API Key Not Configured"
          text="Add your Personal API Key (biu_live_...) in Extension Preferences to run cloud quotes and batch upscaling. New accounts receive 10 free credits at bulkimageupscaler.com/dashboard."
        />
      )}

      <Form.FilePicker
        id="files"
        title="Images"
        allowMultipleSelection
        canChooseDirectories
        canChooseFiles
        value={files}
        onChange={(nextFiles) => {
          setFiles(nextFiles);
          setQuote(null);
        }}
      />

      <Form.Dropdown
        id="mode"
        title="AI Mode"
        value={mode}
        onChange={(value) => {
          setMode(safeNormalizeMode(value));
          setQuote(null);
        }}
      >
        {modePolicies.map((policy) => (
          <Form.Dropdown.Item
            key={policy.modeCode}
            value={policy.modeCode}
            title={`${policy.modeName} (${policy.creditHint})`}
          />
        ))}
      </Form.Dropdown>

      {activePolicy.scaleSelectionType === "none" ? (
        <Form.Description
          title="Scale Factor"
          text={`${activePolicy.modeName} determines output resolution automatically and does not take a manual scale factor.`}
        />
      ) : availableScales.length === 0 ? (
        <Form.Description
          title="Scale Factor"
          text={`Selected image exceeds ${activePolicy.modeName}'s ${activePolicy.maxOutputMegapixels} MP output cap. Choose another mode or smaller image.`}
        />
      ) : (
        <Form.Dropdown
          id="scale"
          title="Scale Factor"
          value={scale}
          onChange={(value) => {
            setScale(value);
            setQuote(null);
          }}
        >
          {availableScales.map((factor) => (
            <Form.Dropdown.Item
              key={factor}
              value={String(factor)}
              title={`${factor}x`}
            />
          ))}
        </Form.Dropdown>
      )}

      <Form.FilePicker
        id="outputDir"
        title="Output Folder (Optional)"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        value={outputDirs}
        onChange={setOutputDirs}
        info={`Leave empty to save into: ${resolvedOutputPreview}`}
      />

      {quote && (
        <Form.Description
          title="Latest Quote Preview"
          text={`Total: ${quote.credits} credit(s) | Balance: ${quote.balance} credits | ${quote.items
            .map(
              (item) =>
                `${item.fileName} (${item.credits} cr${item.estimatedOutputWidth ? `, ${item.estimatedOutputWidth}×${item.estimatedOutputHeight}` : ""})`,
            )
            .join(" · ")}`}
        />
      )}
    </Form>
  );
}

export default function UpscaleImagesCommand() {
  return <UpscaleImagesView />;
}
