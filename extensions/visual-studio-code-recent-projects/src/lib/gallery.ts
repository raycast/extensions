import { getExtensionsGalleryQueryUrl } from "./vscode";

export function getValidatedExtensionID(extensionID: string): string {
  const id = extensionID.trim();
  if (!/^[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_.-]*$/i.test(id)) {
    throw new Error("Enter an extension ID in publisher.extension format.");
  }
  return id;
}

export interface GalleryQueryResult {
  results: Result[];
}

export interface Result {
  extensions: GalleryExtension[];
  pagingToken: string | null;
  resultMetadata: ResultMetadaum[];
}

export interface StatisticItem {
  statisticName: string;
  value: number;
}

export interface GalleryExtension {
  publisher: Publisher;
  extensionId: string;
  extensionName: string;
  displayName: string;
  flags: string;
  lastUpdated: string;
  publishedDate: string;
  releaseDate: string;
  shortDescription?: string;
  versions: Version[];
  deploymentType: number;
  statistics?: StatisticItem[];
}

export interface Publisher {
  publisherId: string;
  publisherName: string;
  displayName: string;
  flags: string;
  domain?: string;
  isDomainVerified: boolean;
}

export interface Version {
  version: string;
  flags: string;
  lastUpdated: string;
  files: File[];
  properties: Property[];
  assetUri: string;
  fallbackAssetUri: string;
}

export interface File {
  assetType: string;
  source: string;
}

export interface Property {
  key: string;
  value: string;
}

export interface ResultMetadaum {
  metadataType: string;
  metadataItems: MetadataItem[];
}

export function getFullExtensionID(extension: GalleryExtension): string {
  return `${extension.publisher.publisherName}.${extension.extensionName}`;
}

export interface MetadataItem {
  name: string;
  count: number;
}

enum Flags {
  None = 0x0,
  IncludeVersions = 0x1,
  IncludeFiles = 0x2,
  IncludeCategoryAndTags = 0x4,
  IncludeSharedAccounts = 0x8,
  IncludeVersionProperties = 0x10,
  ExcludeNonValidated = 0x20,
  IncludeInstallationTargets = 0x40,
  IncludeAssetUri = 0x80,
  IncludeStatistics = 0x100,
  IncludeLatestVersionOnly = 0x200,
  Unpublished = 0x1000,
}

enum FilterType {
  Tag = 1,
  ExtensionId = 4,
  Category = 5,
  ExtensionName = 7,
  Target = 8,
  Featured = 9,
  SearchText = 10,
  ExcludeWithFlags = 12,
}

function flagsToString(...flags: Flags[]): string {
  return String(flags.reduce((r, f) => r | f, 0));
}

export function getGalleryQuery(searchText: string, pageSize = 100) {
  // reference for impl. https://github.com/microsoft/vscode/blob/12ae331012923024bedaf873ba4259a8c64db020/src/vs/platform/extensionManagement/common/extensionGalleryService.ts
  // The endpoint comes from the selected app's own product.json, so forks
  // search their configured gallery (Open VSX, Cursor's proxy, custom URLs).
  const url = getExtensionsGalleryQueryUrl();
  const headers = {
    "content-type": "application/json",
    "accept-encoding": "gzip",
  };
  const allFlags: Flags[] = [
    Flags.IncludeAssetUri,
    Flags.IncludeStatistics,
    Flags.IncludeCategoryAndTags,
    Flags.IncludeFiles,
    Flags.IncludeVersionProperties,
    Flags.ExcludeNonValidated,
  ];
  const flags = allFlags.reduce((r, f) => r | f, 0);
  const request = {
    filters: [
      {
        criteria: [
          {
            filterType: FilterType.Target,
            value: "Microsoft.VisualStudio.Code",
          },
          {
            filterType: FilterType.SearchText,
            value: searchText,
          },
          {
            filterType: FilterType.ExcludeWithFlags,
            value: flagsToString(Flags.Unpublished),
          },
        ],
        pageNumber: 1,
        pageSize,
        sortBy: 0,
        sortOrder: 0,
      },
    ],
    assetTypes: [],
    flags: flags,
  };
  return { url, options: { headers, body: JSON.stringify(request), method: "POST" } };
}
