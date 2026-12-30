import { useState, useRef, useCallback } from "react";
import {
  ActionPanel,
  Action,
  Grid,
  Icon,
  Clipboard,
  Toast,
  showToast,
  closeMainWindow,
  getPreferenceValues,
} from "@raycast/api";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { showFailureToast, usePromise } from "@raycast/utils";
import { fileTypeFromBuffer } from "file-type";

// Constants
const SEARCH_DEBOUNCE_MS = 500;
const MAX_RESULTS = 10;
const GRID_COLUMNS = 4;
const SUPPORTED_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "tiff"] as const;

// Types
interface ImageResult {
  link: string;
  title: string;
  displayLink: string;
}

interface GoogleSearchResponse {
  items?: ImageResult[];
  error?: {
    message: string;
    code: number;
  };
}

// Utility functions
const isValidImageExtension = (extension: string): extension is (typeof SUPPORTED_IMAGE_EXTENSIONS)[number] => {
  return SUPPORTED_IMAGE_EXTENSIONS.includes(extension as (typeof SUPPORTED_IMAGE_EXTENSIONS)[number]);
};

const extractFileExtension = (url: string): string => {
  const fileName = url.split("/").pop() || "";
  return fileName.split(".").pop()?.toLowerCase() || "";
};

const createTempImageFile = async (buffer: Buffer, extension: string): Promise<string> => {
  const tempFileName = `${randomUUID()}.${extension}`;
  const tempFilePath = path.join(os.tmpdir(), tempFileName);
  await writeFile(tempFilePath, buffer);
  return tempFilePath;
};

const determineImageExtension = async (buffer: Buffer, originalExtension: string): Promise<string> => {
  if (originalExtension && isValidImageExtension(originalExtension)) {
    return originalExtension;
  }

  const fileType = await fileTypeFromBuffer(buffer);
  const detectedExtension = fileType?.ext;

  if (detectedExtension && isValidImageExtension(detectedExtension)) {
    return detectedExtension;
  }

  throw new Error("Unsupported image format");
};

// API functions
const buildSearchUrl = (apiKey: string, cxId: string, query: string): string => {
  const params = new URLSearchParams({
    key: apiKey,
    cx: cxId,
    q: query,
    searchType: "image",
    num: MAX_RESULTS.toString(),
  });

  return `https://www.googleapis.com/customsearch/v1?${params.toString()}`;
};

const fetchSearchResults = async (
  apiKey: string,
  cxId: string,
  query: string,
  signal?: AbortSignal,
): Promise<ImageResult[]> => {
  if (!query.trim()) {
    return [];
  }

  const url = buildSearchUrl(apiKey, cxId, query);
  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  const data = (await response.json()) as GoogleSearchResponse;

  if (data.error) {
    throw new Error(`API Error: ${data.error.message}`);
  }

  return data.items || [];
};

const downloadImageBuffer = async (imageUrl: string): Promise<Buffer> => {
  const response = await fetch(imageUrl);

  if (!response.ok) {
    throw new Error(`Failed to download image: HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
};

// Main component
export default function SearchImagesCommand() {
  const [searchText, setSearchText] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const { apiKey, cxId, searchOnEnter } = getPreferenceValues<Preferences.SearchImages>();
  const query = searchOnEnter ? submittedQuery : searchText.trim();
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async (term: string) => {
      if (!term) return [];
      const signal = abortable.current?.signal;
      if (!searchOnEnter) await delay(SEARCH_DEBOUNCE_MS, undefined, { signal });
      return fetchSearchResults(apiKey, cxId, term, signal);
    },
    [query],
    {
      abortable,
      // Keep retry in the grid so a toast cannot retry a different query.
      onError: () => undefined,
    },
  );

  const handleCopyImageToClipboard = useCallback(async (imageUrl: string) => {
    await showToast({
      title: "Copying image to clipboard...",
      style: Toast.Style.Animated,
    });

    try {
      const buffer = await downloadImageBuffer(imageUrl);
      const originalExtension = extractFileExtension(imageUrl);
      const extension = await determineImageExtension(buffer, originalExtension);
      const tempFilePath = await createTempImageFile(buffer, extension);

      await Clipboard.copy({ file: tempFilePath });
      closeMainWindow();

      await showToast({
        title: "Image copied to clipboard",
        style: Toast.Style.Success,
      });
    } catch (error) {
      await showFailureToast(error, {
        title: "Failed to copy image to clipboard",
      });
    }
  }, []);

  if (query && error && !isLoading) {
    return (
      <Grid onSearchTextChange={handleSearchTextChange} searchBarPlaceholder="Search for images...">
        <Grid.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn’t Search Images"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </Grid>
    );
  }

  function handleSearchTextChange(text: string) {
    setSearchText(text);
    setSubmittedQuery("");
  }

  const images = query && !isLoading ? (data ?? []) : [];
  const readyToSubmit = searchOnEnter && !submittedQuery && !!searchText.trim();

  return (
    <Grid
      columns={GRID_COLUMNS}
      isLoading={isLoading}
      fit={Grid.Fit.Fill}
      onSearchTextChange={handleSearchTextChange}
      actions={
        readyToSubmit ? (
          <ActionPanel>
            <Action title="Search Images" onAction={() => setSubmittedQuery(searchText.trim())} />
          </ActionPanel>
        ) : undefined
      }
      searchBarPlaceholder="Search for images..."
    >
      <Grid.EmptyView
        title={
          readyToSubmit
            ? "Press Enter to search"
            : isLoading
              ? "Searching…"
              : query
                ? "No images found"
                : "Type an image search"
        }
      />
      {images.map((image, index) => (
        <Grid.Item
          key={`${image.link}-${index}`}
          content={image.link}
          actions={
            <ActionPanel>
              <Action title="Copy Image to Clipboard" onAction={() => handleCopyImageToClipboard(image.link)} />
              <Action.CopyToClipboard content={image.link} title="Copy Image URL" />
              <Action.OpenInBrowser url={image.link} title="Open Image in Browser" />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
