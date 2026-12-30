import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import {
  downloadPackage,
  fetchPackageDetails,
  ignorePackageUpdates,
  installPackage,
  reinstallPackage,
  repairPackage,
  showPackageInApp,
  unignorePackageUpdates,
  uninstallPackage,
  updatePackage,
} from "../lib/client";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  escapeMarkdownText,
  formatBytes,
  formatDependencyLabel,
  formatManagerLabel,
  getManagerColor,
  getShowInFileManagerTitle,
  isHttpUrl,
  modShortcut,
  sanitizeExternalMarkdown,
} from "../lib/format";
import type { PackageDetailsInfo, PackageRecord } from "../lib/types";
import { runUniGetAction } from "./ErrorEmptyView";
import { PackageVersionsView } from "./PackageVersionsView";

export type PackageDetailContext = "updates" | "installed" | "search";

export interface PackageDetailViewProps {
  pkg: PackageRecord;
  context: PackageDetailContext;
  onMutated?: () => void;
}

function buildDetailMarkdown(pkg: PackageRecord, details: PackageDetailsInfo | undefined, error?: Error): string {
  const sections: string[] = [];

  if (error && !details) {
    sections.push(
      `# ${escapeMarkdownText(pkg.name)}\n\nCould not load extended package metadata: ${escapeMarkdownText(error.message)}`,
    );
  } else {
    sections.push(`# ${escapeMarkdownText(details?.name || pkg.name)}`);

    if (details?.description?.trim()) {
      sections.push(sanitizeExternalMarkdown(details.description));
    }

    if (pkg.systemRestartPending) {
      sections.push(
        "> **Restart Pending:** This package finished an operation that requires a machine restart to complete.",
      );
    }

    if (details?.releaseNotes?.trim()) {
      sections.push(`## Release Notes\n\n${sanitizeExternalMarkdown(details.releaseNotes)}`);
    }

    const technicalRows: [string, string][] = [];
    if (details?.installerType) technicalRows.push(["Installer Type", details.installerType]);
    if (details?.installerSize && details.installerSize > 0) {
      technicalRows.push(["Installer Size", formatBytes(details.installerSize)]);
    }
    if (details?.installerHash) technicalRows.push(["Installer Hash", details.installerHash]);
    if (details?.installLocation) technicalRows.push(["Install Location", details.installLocation]);
    if (details?.ignoredVersion) technicalRows.push(["Ignored Version", details.ignoredVersion]);

    if (technicalRows.length > 0) {
      sections.push(`## Technical Details\n\n${buildKeyValueTable(technicalRows)}`);
    }

    if (details?.dependencies && details.dependencies.length > 0) {
      const depRows = details.dependencies.slice(0, 25).map((dep) => [formatDependencyLabel(dep)]);
      sections.push(
        `## Dependencies (${details.dependencies.length})\n\n${buildMarkdownTable(["Dependency"], depRows)}`,
      );
    }
  }

  return sections.join("\n\n");
}

export function PackageDetailView({ pkg, context, onMutated }: PackageDetailViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const {
    data: details,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async (id: string, manager: string, source: string, scope: string | null) => {
      const signal = abortable.current?.signal;
      return fetchPackageDetails({ id, manager, source, reportedScope: scope }, signal);
    },
    [pkg.id, pkg.manager, pkg.source, pkg.reportedScope],
    {
      abortable,
      failureToastOptions: {
        title: `Failed to Load Details for ${pkg.name}`,
      },
    },
  );

  const homepageUrl = details?.homepageUrl && isHttpUrl(details.homepageUrl) ? details.homepageUrl : "";
  const releaseNotesUrl = details?.releaseNotesUrl && isHttpUrl(details.releaseNotesUrl) ? details.releaseNotesUrl : "";
  const manifestUrl = details?.manifestUrl && isHttpUrl(details.manifestUrl) ? details.manifestUrl : "";
  const licenseUrl = details?.licenseUrl && isHttpUrl(details.licenseUrl) ? details.licenseUrl : "";
  const installerUrl = details?.installerUrl && isHttpUrl(details.installerUrl) ? details.installerUrl : "";
  const installLocation = details?.installLocation?.trim() || "";
  const isUpgradable = pkg.isUpgradable || Boolean(details?.newVersion || pkg.newVersion);
  const newVersion = details?.newVersion || pkg.newVersion;
  const currentVersion = details?.version || pkg.version;

  const handleUpdate = async (elevated = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing update for ${pkg.name}...`,
      successTitle: "Update Queued",
      successMessage: (res) => res.message || `${pkg.name} queued in UniGetUI`,
      failureTitle: `Failed to Update ${pkg.name}`,
      action: () => updatePackage(pkg, { elevated }),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleInstall = async (elevated = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing install for ${pkg.name}...`,
      successTitle: "Install Queued",
      successMessage: (res) => res.message || `${pkg.name} queued in UniGetUI`,
      failureTitle: `Failed to Install ${pkg.name}`,
      action: () => installPackage(pkg, { elevated }),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleReinstall = async () => {
    await runUniGetAction({
      loadingTitle: `Queuing reinstall for ${pkg.name}...`,
      successTitle: "Reinstall Queued",
      successMessage: (res) => res.message || `${pkg.name} reinstall queued`,
      failureTitle: `Failed to Reinstall ${pkg.name}`,
      confirm: {
        title: `Reinstall ${pkg.name}?`,
        message: `Queue a reinstall of ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: "Reinstall",
      },
      action: () => reinstallPackage(pkg),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleRepair = async () => {
    await runUniGetAction({
      loadingTitle: `Queuing repair for ${pkg.name}...`,
      successTitle: "Repair Queued",
      successMessage: (res) => res.message || `${pkg.name} repair queued`,
      failureTitle: `Failed to Repair ${pkg.name}`,
      confirm: {
        title: `Repair ${pkg.name}?`,
        message: `UniGetUI will uninstall and then reinstall ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: "Repair Package",
        destructive: true,
      },
      action: () => repairPackage(pkg),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleUninstall = async (removeData = false) => {
    await runUniGetAction({
      loadingTitle: `Queuing uninstall for ${pkg.name}...`,
      successTitle: "Uninstall Queued",
      successMessage: (res) => res.message || `${pkg.name} uninstall queued`,
      failureTitle: `Failed to Uninstall ${pkg.name}`,
      confirm: {
        title: removeData ? `Uninstall ${pkg.name} and Remove Data?` : `Uninstall ${pkg.name}?`,
        message: removeData
          ? `This will uninstall ${pkg.id} and attempt to remove its application data.`
          : `Uninstall ${pkg.id} via ${formatManagerLabel(pkg.manager)}.`,
        primaryTitle: removeData ? "Uninstall & Remove Data" : "Uninstall",
        destructive: true,
      },
      action: () => uninstallPackage(pkg, { removeData }),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleDownload = async () => {
    await runUniGetAction({
      loadingTitle: `Starting installer download for ${pkg.name}...`,
      successTitle: "Download Queued",
      successMessage: (res) => res.message || `Downloading installer for ${pkg.name}`,
      failureTitle: `Failed to Download ${pkg.name}`,
      action: () => downloadPackage(pkg),
      onSuccess: () => onMutated?.(),
    });
  };

  const handleToggleIgnore = async () => {
    if (details?.ignoredVersion) {
      await runUniGetAction({
        loadingTitle: `Removing ignore rule for ${pkg.name}...`,
        successTitle: "Updates Unignored",
        failureTitle: `Failed to Unignore ${pkg.name}`,
        action: () => unignorePackageUpdates(pkg),
        onSuccess: () => {
          revalidate();
          onMutated?.();
        },
      });
      return;
    }

    await runUniGetAction({
      loadingTitle: `Ignoring updates for ${pkg.name}...`,
      successTitle: "Updates Ignored",
      successMessage: `${pkg.name} will be excluded from update checks`,
      failureTitle: `Failed to Ignore ${pkg.name}`,
      confirm: {
        title: `Ignore Updates for ${pkg.name}?`,
        message: `Add an ignore rule for ${pkg.id} (${formatManagerLabel(pkg.manager)}). You can remove it anytime from Ignored Updates.`,
        primaryTitle: "Ignore Updates",
      },
      action: () => ignorePackageUpdates(pkg),
      onSuccess: () => {
        revalidate();
        onMutated?.();
      },
    });
  };

  const handleShowInApp = async () => {
    await runUniGetAction({
      loadingTitle: `Opening ${pkg.name} in UniGetUI...`,
      successTitle: "Opened in UniGetUI",
      failureTitle: "Failed to Open in UniGetUI",
      action: () => showPackageInApp(pkg),
    });
  };

  const tags = details?.tags?.filter(Boolean).slice(0, 12) ?? [];

  return (
    <Detail
      navigationTitle={pkg.name}
      isLoading={isLoading}
      markdown={buildDetailMarkdown(pkg, details, error)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Package ID" text={pkg.id} />
          <Detail.Metadata.TagList title="Manager">
            <Detail.Metadata.TagList.Item text={formatManagerLabel(pkg.manager)} color={getManagerColor(pkg.manager)} />
            {pkg.source && <Detail.Metadata.TagList.Item text={pkg.source} color={Color.SecondaryText} />}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Version"
            text={isUpgradable && newVersion ? `${currentVersion || "?"} → ${newVersion}` : currentVersion || "Unknown"}
          />
          {pkg.reportedScope && <Detail.Metadata.Label title="Scope" text={pkg.reportedScope} />}
          {details?.publisher && <Detail.Metadata.Label title="Publisher" text={details.publisher} />}
          {details?.author && details.author !== details.publisher && (
            <Detail.Metadata.Label title="Author" text={details.author} />
          )}
          {details?.license && <Detail.Metadata.Label title="License" text={details.license} />}
          {details?.updateDate && <Detail.Metadata.Label title="Updated" text={details.updateDate} />}
          {details?.versions && details.versions.length > 0 && (
            <Detail.Metadata.Label title="Known Versions" text={`${details.versions.length}`} />
          )}
          {tags.length > 0 && (
            <Detail.Metadata.TagList title="Tags">
              {tags.map((tag) => (
                <Detail.Metadata.TagList.Item key={tag} text={tag} color={Color.SecondaryText} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {(homepageUrl || releaseNotesUrl || manifestUrl || licenseUrl || installerUrl) && (
            <>
              <Detail.Metadata.Separator />
              {homepageUrl && <Detail.Metadata.Link title="Homepage" target={homepageUrl} text="Open Homepage" />}
              {releaseNotesUrl && (
                <Detail.Metadata.Link title="Release Notes" target={releaseNotesUrl} text="View Release Notes" />
              )}
              {manifestUrl && <Detail.Metadata.Link title="Manifest" target={manifestUrl} text="View Manifest" />}
              {licenseUrl && <Detail.Metadata.Link title="License" target={licenseUrl} text="View License" />}
              {installerUrl && <Detail.Metadata.Link title="Installer" target={installerUrl} text="Installer URL" />}
            </>
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Inspect">
            {homepageUrl && <Action.OpenInBrowser title="Open Homepage" url={homepageUrl} />}
            <Action.CopyToClipboard
              title="Copy Package ID"
              content={pkg.id}
              shortcut={homepageUrl ? Keyboard.Shortcut.Common.Copy : undefined}
            />
            <Action.Push
              title="Browse Installable Versions"
              icon={Icon.Tag}
              shortcut={modShortcut([], "v")}
              target={<PackageVersionsView pkg={pkg} onActionComplete={onMutated} />}
            />
            <Action title="Show in UniGetUI" icon={Icon.AppWindow} onAction={handleShowInApp} />
            {installLocation && <Action.ShowInFinder title={getShowInFileManagerTitle()} path={installLocation} />}
          </ActionPanel.Section>

          <ActionPanel.Section title="Package Operations">
            {isUpgradable && (
              <>
                <Action
                  title="Update Package"
                  icon={Icon.ArrowUpCircle}
                  shortcut={modShortcut([], "u")}
                  onAction={() => handleUpdate(false)}
                />
                <Action
                  title="Update Package as Administrator"
                  icon={Icon.Shield}
                  shortcut={modShortcut(["shift"], "u")}
                  onAction={() => handleUpdate(true)}
                />
              </>
            )}
            {context === "search" && (
              <>
                <Action
                  title="Install Package"
                  icon={Icon.Download}
                  shortcut={modShortcut([], "i")}
                  onAction={() => handleInstall(false)}
                />
                <Action
                  title="Install Package as Administrator"
                  icon={Icon.Shield}
                  shortcut={modShortcut(["shift"], "i")}
                  onAction={() => handleInstall(true)}
                />
              </>
            )}
            {context !== "search" && (
              <Action title="Reinstall Package" icon={Icon.ArrowClockwise} onAction={handleReinstall} />
            )}
            <Action title="Download Installer" icon={Icon.SaveDocument} onAction={handleDownload} />
            {context !== "search" && (
              <Action
                title={details?.ignoredVersion ? "Unignore Updates" : "Ignore Updates"}
                icon={details?.ignoredVersion ? Icon.Eye : Icon.EyeDisabled}
                onAction={handleToggleIgnore}
              />
            )}
          </ActionPanel.Section>

          <ActionPanel.Section title="Links & Copy">
            {releaseNotesUrl && <Action.OpenInBrowser title="Open Release Notes" url={releaseNotesUrl} />}
            {manifestUrl && <Action.OpenInBrowser title="Open Manifest" url={manifestUrl} />}
            {currentVersion && <Action.CopyToClipboard title="Copy Version" content={currentVersion} />}
            {details?.installerHash && (
              <Action.CopyToClipboard title="Copy Installer Hash" content={details.installerHash} />
            )}
            <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={modShortcut([], "r")} onAction={revalidate} />
          </ActionPanel.Section>

          {context !== "search" && (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Repair Package"
                icon={Icon.WrenchScrewdriver}
                style={Action.Style.Destructive}
                onAction={handleRepair}
              />
              <Action
                title="Uninstall Package"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => handleUninstall(false)}
              />
              <Action
                title="Uninstall and Remove Data"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => handleUninstall(true)}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
