import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import {
  InstallExtensionByIDAction,
  OpenExtensionByIDInBrowserAction,
  OpenExtensionByIDInVSCodeAction,
  UninstallExtensionByIDAction,
} from "./lib/extension-actions";
import { Shortcut } from "./lib/shortcuts";
import { useLocalExtensions } from "./extensions";
import { Extension, getExtensionsGalleryName } from "./lib/vscode";
import { GalleryExtension, GalleryQueryResult, getFullExtensionID, getGalleryQuery } from "./lib/gallery";
import { compactNumberFormat } from "./lib/utils";

function GalleryExtensionListItem(props: {
  extension: GalleryExtension;
  installedExtensions: Extension[] | undefined;
  reloadLocalExtensions: () => void;
}) {
  const e = props.extension;
  const ie = props.installedExtensions;
  const iconURI = (): string | undefined => {
    if (!e.versions || e.versions.length <= 0) {
      return undefined;
    }
    const files = e.versions[0].files;
    const file = files.find((f) => f.assetType === "Microsoft.VisualStudio.Services.Icons.Default");
    if (file) {
      return file.source;
    }
  };
  const getInstallCount = (): number | undefined => {
    const item = e.statistics?.find((s) => s.statisticName === "install");
    return item?.value;
  };
  const installCount = getInstallCount();
  const newstVersion = e.versions && e.versions.length > 0 ? e.versions[0] : undefined;
  const version = newstVersion ? newstVersion.version : undefined;
  const lastUpdated = newstVersion ? new Date(newstVersion.lastUpdated) : undefined;
  const installedIDs = ie ? ie.map((ext) => ext.id.toLocaleLowerCase()) : [];
  const alreadyInstalled = installedIDs.includes(getFullExtensionID(e).toLocaleLowerCase());
  return (
    <List.Item
      title={{ value: e.displayName, tooltip: e.shortDescription }}
      subtitle={e.publisher?.displayName}
      icon={iconURI() || "icon.png"}
      accessories={[
        {
          tag: alreadyInstalled ? { value: "Installed", color: Color.Blue } : "",
          tooltip: alreadyInstalled ? "Already Installed" : "",
        },
        {
          icon: installCount !== undefined ? Icon.Download : undefined,
          text: installCount !== undefined ? compactNumberFormat(installCount) : undefined,
          tooltip: installCount !== undefined ? `${compactNumberFormat(installCount)} Installs` : undefined,
        },
        { tag: version, tooltip: lastUpdated ? `Last Update: ${lastUpdated?.toLocaleString()}` : "" },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {alreadyInstalled ? (
              <UninstallExtensionByIDAction
                extensionID={getFullExtensionID(props.extension)}
                extensionName={props.extension.displayName}
                afterUninstall={props.reloadLocalExtensions}
              />
            ) : (
              <InstallExtensionByIDAction
                extensionID={getFullExtensionID(e)}
                afterInstall={props.reloadLocalExtensions}
              />
            )}
            <OpenExtensionByIDInVSCodeAction extensionID={getFullExtensionID(e)} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <OpenExtensionByIDInBrowserAction extensionID={getFullExtensionID(e)} />
            <Action.CopyToClipboard
              content={getFullExtensionID(e)}
              title="Copy Extension ID"
              shortcut={Shortcut.Copy}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function getTotalResultCount(data: GalleryQueryResult | undefined): number | undefined {
  if (!data || !data?.results || data.results.length <= 0) {
    return;
  }
  const result = data.results[0];
  const resultCountObject = result.resultMetadata?.find((e) => e.metadataType === "ResultCount");
  if (resultCountObject) {
    const totalCountObject = resultCountObject.metadataItems.find((e) => e.name === "TotalCount");
    if (totalCountObject) {
      return totalCountObject.count;
    }
  }
}

export default function InstallExtensionRootCommand() {
  const [searchText, setSearchText] = useState("");
  const { extensions: installExtensions, refresh } = useLocalExtensions();
  const { isLoading, error, data } = useGalleryQuery(searchText);
  if (error) {
    showToast({ style: Toast.Style.Failure, title: "Error", message: error });
  }
  const extensions = data?.results ? data?.results[0].extensions : undefined;
  const totalExtensionCount = getTotalResultCount(data);
  // Gallery name comes from the selected app's own product.json, so custom
  // marketplace URLs configured in the app are reflected here.
  const galleryName = getExtensionsGalleryName();
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={`Search by Name or ID in ${galleryName}`}
      onSearchTextChange={setSearchText}
      throttle
    >
      <List.Section
        title="Found Extensions"
        subtitle={
          totalExtensionCount !== undefined ? `${extensions?.length}/${totalExtensionCount}` : `${extensions?.length}`
        }
      >
        {extensions?.map((e) => (
          <GalleryExtensionListItem
            key={e.extensionId}
            extension={e}
            installedExtensions={installExtensions}
            reloadLocalExtensions={refresh}
          />
        ))}
      </List.Section>
    </List>
  );
}

function useGalleryQuery(searchText: string): {
  data: GalleryQueryResult | undefined;
  error: string | undefined;
  isLoading: boolean;
} {
  const { url, options } = getGalleryQuery(searchText);
  const execute = searchText.length > 0;
  const { isLoading, error, data } = useFetch<GalleryQueryResult | undefined>(url, {
    ...options,
    keepPreviousData: false,
    execute: execute,
  });
  return {
    isLoading: execute ? isLoading : false,
    error: error?.message,
    data: searchText.length <= 0 ? undefined : data,
  };
}
