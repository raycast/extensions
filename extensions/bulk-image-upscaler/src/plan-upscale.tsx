import {
  Action,
  ActionPanel,
  Color,
  Form,
  getPreferenceValues,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  type ImageInfo,
  planUpscale,
  type PlanItem,
  type UpscaleMode,
} from "bulk-image-upscaler";
import { useMemo, useState } from "react";
import {
  formatBytes,
  getAvailableScalesForMode,
  getModePoliciesList,
  getModePolicy,
  type LoadedImageEntry,
  loadImageEntriesFromPaths,
  loadSelectedFinderImages,
  safeNormalizeMode,
  safeNormalizeTarget,
  SITE_URLS,
  TARGET_OPTIONS,
  type TargetPresetKey,
} from "./lib/images";
import { UpscaleImagesView } from "./upscale-images";

interface PlannedRow {
  entry: LoadedImageEntry;
  planItem: PlanItem | null;
  isBelowTarget: boolean | null;
}

type SelectionSource = { type: "finder" } | { type: "manual"; paths: string[] };

interface ScaleGroup {
  scale: number | null;
  filePaths: string[];
}

interface BatchScaleRecommendation {
  scale: number | null;
  label: string;
}

function groupRowsByScale(batchRows: readonly PlannedRow[]): ScaleGroup[] {
  const groups = new Map<number | null, string[]>();
  for (const row of batchRows) {
    if (!row.entry.info) {
      continue;
    }
    const scale = row.planItem?.recommendedScale ?? null;
    const existing = groups.get(scale);
    if (existing) {
      existing.push(row.entry.filePath);
    } else {
      groups.set(scale, [row.entry.filePath]);
    }
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => {
      if (a === null) return 1;
      if (b === null) return -1;
      return a - b;
    })
    .map(([scale, filePaths]) => ({ scale, filePaths }));
}

function computeBatchScale(
  mode: UpscaleMode,
  batchRows: readonly PlannedRow[],
): BatchScaleRecommendation {
  const policy = getModePolicy(mode);
  if (policy.scaleSelectionType === "none") {
    return { scale: null, label: "Auto" };
  }

  const infos = batchRows
    .map((row) => row.entry.info)
    .filter((info): info is ImageInfo => info !== null);
  const allowedScales = getAvailableScalesForMode(mode, infos);
  if (allowedScales.length === 0) {
    return { scale: null, label: "Exceeds Mode Cap" };
  }

  const neededScales = batchRows
    .map((row) => row.planItem?.recommendedScale ?? null)
    .filter((scale): scale is number => scale !== null && scale > 0);
  if (neededScales.length === 0) {
    return { scale: allowedScales[0], label: `${allowedScales[0]}x` };
  }

  const maxNeeded = Math.max(...neededScales);
  const allEqual = neededScales.every((scale) => scale === maxNeeded);
  const matchingScale = allowedScales.find((scale) => scale >= maxNeeded);
  if (matchingScale !== undefined) {
    return {
      scale: matchingScale,
      label: allEqual
        ? `${matchingScale}x`
        : `${matchingScale}x — Highest Needed`,
    };
  }

  const cappedScale = allowedScales[allowedScales.length - 1];
  return {
    scale: cappedScale,
    label: `${cappedScale}x — Capped for Batch`,
  };
}

function SelectImagesForPlanForm({
  onSelect,
}: {
  onSelect: (paths: string[]) => void;
}) {
  const { pop } = useNavigation();
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);

  function handleSubmit() {
    if (selectedPaths.length === 0) {
      return;
    }
    onSelect(selectedPaths);
    pop();
  }

  return (
    <Form
      navigationTitle="Select Images to Plan"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Plan Selected Images"
            icon={Icon.Check}
            onSubmit={() => void handleSubmit()}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Images or Folder"
        allowMultipleSelection
        canChooseDirectories
        canChooseFiles
        value={selectedPaths}
        onChange={setSelectedPaths}
        info="Choose one or more JPG, PNG, or WebP files (or a folder) to calculate 4K/8K/300-DPI scale factors offline."
      />
    </Form>
  );
}

export default function PlanUpscaleCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const { push } = useNavigation();

  const [source, setSource] = useState<SelectionSource>({ type: "finder" });
  const [target, setTarget] = useState<TargetPresetKey>(() =>
    safeNormalizeTarget(preferences.defaultTarget),
  );
  const [mode, setMode] = useState<UpscaleMode>(() =>
    safeNormalizeMode(preferences.defaultMode),
  );

  const {
    data: entries = [],
    isLoading,
    revalidate,
  } = usePromise(
    async (currentSource: SelectionSource) => {
      if (currentSource.type === "finder") {
        return loadSelectedFinderImages();
      }
      return loadImageEntriesFromPaths(currentSource.paths);
    },
    [source],
  );

  function refreshSelection() {
    if (source.type === "finder") {
      void revalidate();
    } else {
      setSource({ type: "finder" });
    }
  }

  function loadManualPaths(paths: string[]) {
    setSource({ type: "manual", paths });
  }

  const validInfos = useMemo(
    () =>
      entries
        .map((entry) => entry.info)
        .filter((info): info is ImageInfo => info !== null),
    [entries],
  );

  const plan = useMemo(() => {
    if (validInfos.length === 0) {
      return null;
    }
    return planUpscale(validInfos, { mode, target });
  }, [validInfos, mode, target]);

  const rows: PlannedRow[] = useMemo(() => {
    let validIndex = 0;
    return entries.map((entry) => {
      if (!entry.info || !plan) {
        return { entry, planItem: null, isBelowTarget: null };
      }
      const planItem = plan.items[validIndex] ?? null;
      validIndex += 1;
      const longEdge = Math.max(entry.info.width, entry.info.height);
      const isBelowTarget = longEdge < plan.targetLongEdge;
      return { entry, planItem, isBelowTarget };
    });
  }, [entries, plan]);

  const summaryMarkdownText = useMemo(() => {
    if (!plan) {
      return "";
    }
    const lines = [
      `Bulk Image Upscaler Plan — Mode: ${plan.modeName} (${plan.mode}) | Target: ${plan.targetLabel}`,
      ...plan.items.map((item) => {
        const scale =
          item.recommendedScale === null ? "auto" : `${item.recommendedScale}x`;
        const output = item.estimatedOutputWidth
          ? `${item.estimatedOutputWidth}x${item.estimatedOutputHeight} (${item.estimatedOutputMegapixels} MP)`
          : "auto";
        return `- ${item.fileName}: ${item.inputWidth}x${item.inputHeight} -> ${scale} -> ${output} (${item.note})`;
      }),
    ];
    return lines.join("\n");
  }, [plan]);

  const selectedValidRows = useMemo(
    () => rows.filter((row) => row.entry.info !== null),
    [rows],
  );

  const selectedValidPaths = useMemo(
    () => selectedValidRows.map((row) => row.entry.filePath),
    [selectedValidRows],
  );

  const belowTargetRows = useMemo(
    () =>
      rows.filter(
        (row) => row.entry.info !== null && row.isBelowTarget === true,
      ),
    [rows],
  );

  const belowTargetPaths = useMemo(
    () => belowTargetRows.map((row) => row.entry.filePath),
    [belowTargetRows],
  );

  const belowTargetScaleGroups = useMemo(
    () => groupRowsByScale(belowTargetRows),
    [belowTargetRows],
  );

  const belowTargetBatchScale = useMemo(
    () => computeBatchScale(mode, belowTargetRows),
    [mode, belowTargetRows],
  );

  const allSelectedBatchScale = useMemo(
    () => computeBatchScale(mode, selectedValidRows),
    [mode, selectedValidRows],
  );

  const modePolicies = useMemo(() => getModePoliciesList(), []);
  const activePolicy = getModePolicy(mode);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={rows.length > 0}
      searchBarPlaceholder="Filter selected Finder images..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Target Resolution"
          value={target}
          onChange={(value) => setTarget(safeNormalizeTarget(value))}
        >
          {TARGET_OPTIONS.map((option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={option.value}
            />
          ))}
        </List.Dropdown>
      }
    >
      {!isLoading && rows.length === 0 ? (
        <List.EmptyView
          icon={Icon.Image}
          title="No Images Loaded"
          description="Select JPG, PNG, or WebP files in Finder / File Explorer, or press Enter to pick files manually for offline 4K / 8K scale planning."
          actions={
            <ActionPanel>
              <Action
                title="Select Images"
                icon={Icon.PlusCircle}
                onAction={() =>
                  push(<SelectImagesForPlanForm onSelect={loadManualPaths} />)
                }
              />
              <Action
                title="Refresh Finder Selection"
                icon={Icon.ArrowClockwise}
                onAction={() => void refreshSelection()}
              />
              <Action
                title="Pick Files in Batch Upscale"
                icon={Icon.Wand}
                onAction={() => push(<UpscaleImagesView initialMode={mode} />)}
              />
              <Action.OpenInBrowser
                title="Open Online Resolution Scaler"
                url={SITE_URLS.resolutionScaler}
              />
              <Action.OpenInBrowser
                title="Open 4K Image Upscaler"
                url={SITE_URLS.fourK}
              />
            </ActionPanel>
          }
        />
      ) : (
        rows.map(({ entry, planItem, isBelowTarget }) => {
          const recommendedScale = planItem?.recommendedScale ?? null;
          const statusTag = entry.error
            ? { value: "Invalid", color: Color.Red }
            : isBelowTarget
              ? {
                  value:
                    recommendedScale === null
                      ? "Auto"
                      : `${recommendedScale}x needed`,
                  color: Color.Orange,
                }
              : { value: "Meets Target", color: Color.Green };

          const detailMarkdown = entry.error
            ? `### ${entry.fileName}\n\n**Error:** ${entry.error}`
            : `### ${entry.fileName}\n\n${planItem?.note ?? ""}`;

          return (
            <List.Item
              key={entry.filePath}
              icon={entry.error ? Icon.ExclamationMark : Icon.Image}
              title={entry.fileName}
              accessories={[{ tag: statusTag }]}
              detail={
                <List.Item.Detail
                  markdown={detailMarkdown}
                  metadata={
                    entry.info && planItem ? (
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title="Input Dimensions"
                          text={`${entry.info.width} × ${entry.info.height} px`}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Input Megapixels"
                          text={`${planItem.inputMegapixels} MP (${formatBytes(entry.info.fileSize)})`}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Selected Mode"
                          text={`${activePolicy.modeName} (${activePolicy.creditHint})`}
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Recommended Scale"
                          text={
                            recommendedScale === null
                              ? "Auto (no scale)"
                              : `${recommendedScale}x`
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Estimated Output"
                          text={
                            planItem.estimatedOutputWidth
                              ? `${planItem.estimatedOutputWidth} × ${planItem.estimatedOutputHeight} px`
                              : "Determined automatically"
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Estimated Output MP"
                          text={
                            planItem.estimatedOutputMegapixels !== null
                              ? `${planItem.estimatedOutputMegapixels} MP`
                              : "Auto"
                          }
                        />
                        <List.Item.Detail.Metadata.Label
                          title="Mode Output Cap"
                          text={
                            activePolicy.maxOutputMegapixels !== null
                              ? `${activePolicy.maxOutputMegapixels} MP max`
                              : "Auto"
                          }
                        />
                      </List.Item.Detail.Metadata>
                    ) : undefined
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Upscale">
                    {belowTargetScaleGroups.length === 1 && (
                      <Action
                        title={`Upscale Below Target Images (${belowTargetPaths.length} at ${belowTargetBatchScale.label})`}
                        icon={Icon.Wand}
                        onAction={() =>
                          push(
                            <UpscaleImagesView
                              initialFiles={belowTargetPaths}
                              initialMode={mode}
                              initialScale={belowTargetScaleGroups[0].scale}
                            />,
                          )
                        }
                      />
                    )}
                    {belowTargetScaleGroups.length > 1 && (
                      <>
                        <ActionPanel.Submenu
                          title={`Upscale Below Target by Scale (${belowTargetScaleGroups.length} Groups)`}
                          icon={Icon.Wand}
                        >
                          {belowTargetScaleGroups.map((group) => (
                            <Action
                              key={String(group.scale)}
                              title={
                                group.scale === null
                                  ? `Auto (${group.filePaths.length} ${group.filePaths.length === 1 ? "Image" : "Images"})`
                                  : `Upscale ${group.filePaths.length} ${group.filePaths.length === 1 ? "Image" : "Images"} at ${group.scale}x`
                              }
                              icon={Icon.Wand}
                              onAction={() =>
                                push(
                                  <UpscaleImagesView
                                    initialFiles={group.filePaths}
                                    initialMode={mode}
                                    initialScale={group.scale}
                                  />,
                                )
                              }
                            />
                          ))}
                        </ActionPanel.Submenu>
                        <Action
                          title={`Upscale All Below Target (${belowTargetPaths.length} at ${belowTargetBatchScale.label})`}
                          icon={Icon.Layers}
                          onAction={() =>
                            push(
                              <UpscaleImagesView
                                initialFiles={belowTargetPaths}
                                initialMode={mode}
                                initialScale={belowTargetBatchScale.scale}
                              />,
                            )
                          }
                        />
                      </>
                    )}
                    {selectedValidPaths.length > 0 &&
                      belowTargetPaths.length !== selectedValidPaths.length && (
                        <Action
                          title={`Upscale All Selected Images (${selectedValidPaths.length} at ${allSelectedBatchScale.label})`}
                          icon={Icon.Layers}
                          onAction={() =>
                            push(
                              <UpscaleImagesView
                                initialFiles={selectedValidPaths}
                                initialMode={mode}
                                initialScale={allSelectedBatchScale.scale}
                              />,
                            )
                          }
                        />
                      )}
                    {entry.info && selectedValidPaths.length > 1 && (
                      <Action
                        title={`Upscale This Image (${recommendedScale === null ? "Auto" : `${recommendedScale}x`})`}
                        icon={Icon.Image}
                        onAction={() =>
                          push(
                            <UpscaleImagesView
                              initialFiles={[entry.filePath]}
                              initialMode={mode}
                              initialScale={recommendedScale}
                            />,
                          )
                        }
                      />
                    )}
                    <ActionPanel.Submenu
                      title={`Switch AI Mode (${activePolicy.modeName})`}
                      icon={Icon.Layers}
                    >
                      {modePolicies.map((policy) => (
                        <Action
                          key={policy.modeCode}
                          title={`${policy.modeName} (${policy.creditHint})`}
                          icon={
                            policy.modeCode === mode
                              ? Icon.CheckCircle
                              : Icon.Circle
                          }
                          onAction={() => setMode(policy.modeCode)}
                        />
                      ))}
                    </ActionPanel.Submenu>
                  </ActionPanel.Section>

                  <ActionPanel.Section title="File & Export">
                    <Action
                      title="Select Other Images"
                      icon={Icon.PlusCircle}
                      onAction={() =>
                        push(
                          <SelectImagesForPlanForm
                            onSelect={loadManualPaths}
                          />,
                        )
                      }
                    />
                    {summaryMarkdownText && (
                      <Action.CopyToClipboard
                        title="Copy Plan Summary"
                        content={summaryMarkdownText}
                      />
                    )}
                    <Action.ShowInFinder path={entry.filePath} />
                    <Action
                      title="Refresh Finder Selection"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void refreshSelection()}
                    />
                  </ActionPanel.Section>

                  <ActionPanel.Section title="Web Calculators">
                    <Action.OpenInBrowser
                      title="Open Online Resolution Scaler"
                      url={SITE_URLS.resolutionScaler}
                    />
                    <Action.OpenInBrowser
                      title="Open 4K Image Upscaler"
                      url={SITE_URLS.fourK}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
