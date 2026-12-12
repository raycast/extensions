import { Color, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { fetchPackageDetails } from "../lib/client";
import {
  escapeMarkdownText,
  formatBytes,
  formatManagerLabel,
  getManagerColor,
  getPackageIdentityKey,
  isHttpUrl,
  sanitizeExternalMarkdown,
} from "../lib/format";
import type { PackageDetailsInfo, PackageRecord } from "../lib/types";

export interface PackageDetailPaneProps {
  pkg: PackageRecord;
  isSelected: boolean;
  canFetchExtended: boolean;
}

export function PackageDetailPane({ pkg, isSelected, canFetchExtended }: PackageDetailPaneProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const currentKey = getPackageIdentityKey(pkg);

  const { data: result, isLoading } = usePromise(
    async (
      key: string,
      id: string,
      manager: string,
      source: string,
      scope: string | null,
    ): Promise<{ key: string; details: PackageDetailsInfo }> => {
      const signal = abortable.current?.signal;
      const details = await fetchPackageDetails({ id, manager, source, reportedScope: scope }, signal);
      return { key, details };
    },
    [currentKey, pkg.id, pkg.manager, pkg.source, pkg.reportedScope],
    {
      execute: isSelected && canFetchExtended,
      abortable,
      onError: () => {
        // Deliberately silent on secondary preview pane
      },
    },
  );

  const details = result?.key === currentKey ? result.details : undefined;
  const sections: string[] = [`### ${escapeMarkdownText(pkg.name)}`];

  if (details?.description?.trim()) {
    sections.push(sanitizeExternalMarkdown(details.description));
  } else if (!canFetchExtended) {
    sections.push("_Extended package metadata requires UniGetUI 2026.3+._");
  }

  if (pkg.systemRestartPending) {
    sections.push("> **Restart Pending:** Reboot required to finish updating this package.");
  }

  if (details?.releaseNotes?.trim()) {
    const notes = sanitizeExternalMarkdown(details.releaseNotes);
    sections.push(`#### Release Notes\n\n${notes.length > 900 ? `${notes.slice(0, 900)}…` : notes}`);
  }

  const homepageUrl = details?.homepageUrl && isHttpUrl(details.homepageUrl) ? details.homepageUrl : "";

  return (
    <List.Item.Detail
      isLoading={isSelected && canFetchExtended && isLoading && !details}
      markdown={sections.join("\n\n")}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Package ID" text={pkg.id} />
          <List.Item.Detail.Metadata.TagList title="Manager">
            <List.Item.Detail.Metadata.TagList.Item
              text={formatManagerLabel(pkg.manager)}
              color={getManagerColor(pkg.manager)}
            />
            {pkg.source && <List.Item.Detail.Metadata.TagList.Item text={pkg.source} color={Color.SecondaryText} />}
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label
            title="Version"
            text={pkg.newVersion ? `${pkg.version || "?"} → ${pkg.newVersion}` : pkg.version || "Unknown"}
          />
          {pkg.reportedScope && <List.Item.Detail.Metadata.Label title="Scope" text={pkg.reportedScope} />}
          {details?.publisher && <List.Item.Detail.Metadata.Label title="Publisher" text={details.publisher} />}
          {details?.license && <List.Item.Detail.Metadata.Label title="License" text={details.license} />}
          {details?.installerSize && details.installerSize > 0 ? (
            <List.Item.Detail.Metadata.Label title="Installer Size" text={formatBytes(details.installerSize)} />
          ) : null}
          {details?.updateDate && <List.Item.Detail.Metadata.Label title="Updated" text={details.updateDate} />}
          {homepageUrl && <List.Item.Detail.Metadata.Link title="Homepage" target={homepageUrl} text="Open Homepage" />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
