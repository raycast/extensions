import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { execFileSync } from "node:child_process";
import { useMemo, useState } from "react";
import { InstallerActions } from "./components/installers";
import { FeedActions, PlatformDropdown, PlatformFilter, platformIcon, SofaEmptyView } from "./components/shared";
import { useSofa } from "./hooks";
import { installersFor, isAppleSilicon, latestReleaseForModel, shortName } from "./sofa/normalize";
import { PLATFORMS, platformName } from "./sofa/platforms";
import { Dataset, Family, Installer, Model, Release } from "./sofa/types";

interface SupportedFamily {
  family: Family;
  release: Release;
  build?: string;
}

interface ModelSupport {
  /** Newest first */
  supported: SupportedFamily[];
  /** Major versions newer than the newest supported one, newest first */
  tooNew: Family[];
  installers: Installer[];
}

function supportOf(model: Model, dataset: Dataset): ModelSupport {
  const families = dataset.families.filter((family) => family.platform === model.platform);
  const supported = families
    .filter((family) => model.familyKeys.includes(family.key))
    .map((family) => ({ family, ...latestReleaseForModel(model, family) }));
  const newestMajor = supported.length > 0 ? Number(supported[0].family.major) : -1;
  const tooNew = supported.length > 0 ? families.filter((family) => Number(family.major) > newestMajor) : [];

  let installers: Installer[] = [];
  if (model.platform === "macos" && supported.length > 0) {
    const newest = supported[0];
    installers = installersFor(dataset.installers, newest.release.version, newest.build).filter(
      (installer) => installer.kind !== "IPSW" || isAppleSilicon(model.id),
    );
  }
  return { supported, tooNew, installers };
}

/** The model identifier of the Mac Raycast runs on, e.g. "Mac14,2". */
function thisMacModelId(): string | undefined {
  try {
    return (
      execFileSync("/usr/sbin/sysctl", ["-n", "hw.model"], { encoding: "utf8", timeout: 2000 }).trim() || undefined
    );
  } catch {
    return undefined;
  }
}

function versionText(entry: SupportedFamily): string {
  return `${entry.release.version}${entry.build ? ` (${entry.build})` : ""}`;
}

function modelMarkdown(model: Model, support: ModelSupport): string {
  const parts = [`# ${model.name}`];
  if (support.supported.length > 0) {
    const newest = support.supported[0];
    parts.push(`Newest supported release: **${shortName(newest.release)}**${newest.build ? ` (${newest.build})` : ""}`);
    if (support.tooNew.length > 0) {
      parts.push(`Not supported: ${support.tooNew.map((family) => family.label).join(", ")}`);
    }
  } else {
    parts.push("None of the versions in the SOFA feed lists this model as supported.");
  }
  return parts.join("\n\n");
}

function ModelItem(props: { model: Model; dataset: Dataset; onReload: () => void; isThisMac?: boolean }) {
  const { model, dataset } = props;
  const support = useMemo(() => supportOf(model, dataset), [model, dataset]);
  const newest = support.supported[0];
  const Metadata = List.Item.Detail.Metadata;
  return (
    <List.Item
      title={model.name}
      keywords={[model.id, ...model.boardIds, platformName(model.platform)]}
      icon={props.isThisMac ? { source: Icon.Star, tintColor: Color.Yellow } : platformIcon(model.platform)}
      accessories={[{ text: model.id }]}
      detail={
        <List.Item.Detail
          markdown={modelMarkdown(model, support)}
          metadata={
            <Metadata>
              <Metadata.Label title="Identifier" text={model.id} />
              {model.boardIds.length > 0 && (
                <Metadata.Label
                  title={model.boardIds.length > 1 ? "Board IDs" : "Board ID"}
                  text={model.boardIds.join(", ")}
                />
              )}
              <Metadata.Label
                title="Platform"
                text={platformName(model.platform)}
                icon={platformIcon(model.platform)}
              />
              <Metadata.Separator />
              {support.tooNew.map((family) => (
                <Metadata.Label
                  key={family.key}
                  title={family.label}
                  text="Not supported"
                  icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                />
              ))}
              {support.supported.map((entry) => (
                <Metadata.Label
                  key={entry.family.key}
                  title={entry.family.label}
                  text={versionText(entry)}
                  icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
                />
              ))}
            </Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Identifier" content={model.id} />
            {newest && (
              <Action.CopyToClipboard
                title="Copy Newest Supported Version"
                content={versionText(newest)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            {newest?.release.securityInfo && (
              <Action.OpenInBrowser
                title={`Open Security Notes of ${shortName(newest.release)}`}
                url={newest.release.securityInfo}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
          </ActionPanel.Section>
          <InstallerActions installers={support.installers} />
          <FeedActions onReload={props.onReload} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const sofa = useSofa();
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const { dataset } = sofa;
  const thisMacId = useMemo(thisMacModelId, []);

  const models = useMemo(
    () => (dataset?.models ?? []).filter((model) => platform === "all" || model.platform === platform),
    [dataset, platform],
  );
  const thisMac = models.find((model) => model.platform === "macos" && model.id === thisMacId);

  return (
    <List
      isLoading={sofa.isLoading}
      isShowingDetail={models.length > 0}
      searchBarPlaceholder="Search by model name or identifier, e.g. Mac14,2"
      searchBarAccessory={<PlatformDropdown onChange={setPlatform} />}
    >
      <SofaEmptyView sofa={sofa} noMatchTitle="No model matches" />
      {dataset && thisMac && (
        <List.Section title="This Mac">
          <ModelItem key={`this/${thisMac.key}`} model={thisMac} dataset={dataset} onReload={sofa.reload} isThisMac />
        </List.Section>
      )}
      {dataset &&
        PLATFORMS.map((entry) => {
          const platformModels = models.filter((model) => model.platform === entry.id);
          if (platformModels.length === 0) return null;
          return (
            <List.Section key={entry.id} title={entry.name} subtitle={`${platformModels.length} models`}>
              {platformModels.map((model) => (
                <ModelItem key={model.key} model={model} dataset={dataset} onReload={sofa.reload} />
              ))}
            </List.Section>
          );
        })}
    </List>
  );
}
