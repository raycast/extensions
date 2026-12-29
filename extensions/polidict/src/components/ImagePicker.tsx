import {
  Action,
  ActionPanel,
  AI,
  environment,
  Grid,
  Icon,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { useCachedPromise } from "@raycast/utils";
import { createApiClient, type ImageSource } from "../api";

const SOURCE_NAMES: Record<ImageSource, string> = {
  FLICKR: "Flickr",
  PEXELS: "Pexels",
  UNSPLASH: "Unsplash",
};

interface ImagePickerProps {
  initialSearchText: string;
  languageCode?: string;
  meaning?: string;
  onSelect: (imageUrl: string) => void;
}

async function generateLocalSearchPrompt(text: string, languageCode?: string, meaning?: string): Promise<string> {
  const prompt = `You are a search query optimizer for stock photo search engines (Unsplash, Pexels, Flickr).
Given a word or phrase that someone is learning, generate one stable English image search query (3-8 words) that would find a memorable image for the meaning. The same input must produce the same query regardless of image source, page number, or retry.

Core rules:
- ALWAYS output English search terms, even when the input word is not English
- Translate the meaning first, then search for a clear visual representation of that meaning
- Do NOT just echo the input text, transliterate it, or return the same word in another script
- Do NOT search for dictionary pages, text signs, captions, letters, or typography
- Prefer concrete nouns and common, searchable stock-photo concepts
- Include the main subject plus one or two visual qualifiers when useful
- For abstract concepts, choose a concrete everyday scene that communicates the meaning
- For verbs, search for a person or object performing the action
- For adjectives, search for a concrete object clearly showing the quality
- For phrases or idioms, extract the meaning and use the key visual concept, not the literal wording

Do not include words like "photo", "image", or "picture" in the query.
Return ONLY the search query, nothing else.

Input: ${text}${languageCode ? `\nLanguage: ${languageCode}` : ""}${meaning ? `\nMeaning to show: ${meaning}` : ""}`;

  return AI.ask(prompt, {
    creativity: "low",
  });
}

export function ImagePicker({ initialSearchText, languageCode, meaning, onSelect }: ImagePickerProps) {
  const { pop } = useNavigation();
  const [searchText, setSearchText] = useState(initialSearchText);
  const [source, setSource] = useState<ImageSource | "ALL">("ALL");
  const [searchPrompt, setSearchPrompt] = useState<string | undefined>();
  const hasRaycastAI = environment.canAccess(AI);

  // The language and meaning describe the word itself, not another text typed into the search.
  const isWord = searchText.trim() === initialSearchText.trim();

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (query: string, imageSource: ImageSource | "ALL", wordLanguageCode?: string, wordMeaning?: string) => {
      if (!query || query.length < 2) return null;

      const client = createApiClient();
      const resolvedSource = imageSource === "ALL" ? undefined : imageSource;
      let resolvedSearchPrompt = searchPrompt;

      if (!resolvedSearchPrompt && hasRaycastAI) {
        try {
          resolvedSearchPrompt = (await generateLocalSearchPrompt(query, wordLanguageCode, wordMeaning)).trim();
        } catch {
          resolvedSearchPrompt = undefined;
        }
      }

      return client.images.searchImages({
        text: query,
        searchPrompt: resolvedSearchPrompt,
        languageCode: wordLanguageCode,
        meaning: wordMeaning,
        source: resolvedSource,
        size: "normal",
        pageSize: 30,
      });
    },
    [searchText, source, isWord ? languageCode : undefined, isWord ? meaning : undefined],
    {
      execute: searchText.length >= 2,
      keepPreviousData: true,
    },
  );

  useEffect(() => {
    if (data?.searchPrompt) {
      setSearchPrompt(data.searchPrompt);
    }
  }, [data?.searchPrompt]);

  function handleSearchTextChange(text: string) {
    setSearchText(text);
    setSearchPrompt(undefined);
  }

  async function handleSelect(selectedUrl: string) {
    const selectedImage = data?.results.find((img) => img.url === selectedUrl);
    if (selectedImage?.downloadTrackingUrl) {
      const client = createApiClient();
      client.images.trackDownload(selectedImage.downloadTrackingUrl).catch(() => {});
    }
    onSelect(selectedUrl);
    await showToast({ style: Toast.Style.Success, title: "Image selected" });
    pop();
  }

  return (
    <Grid
      columns={5}
      aspectRatio="3/2"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={handleSearchTextChange}
      searchBarPlaceholder="Search images..."
      navigationTitle="Search Images"
      throttle
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Image Source"
          value={source}
          onChange={(value) => {
            setSource(value as ImageSource | "ALL");
          }}
        >
          <Grid.Dropdown.Item title="All Sources" value="ALL" icon={Icon.MagnifyingGlass} />
          <Grid.Dropdown.Item title="Unsplash" value="UNSPLASH" icon={Icon.Image} />
          <Grid.Dropdown.Item title="Pexels" value="PEXELS" icon={Icon.Camera} />
          <Grid.Dropdown.Item title="Flickr" value="FLICKR" icon={Icon.Globe} />
        </Grid.Dropdown>
      }
    >
      {data?.results && data.results.length > 0 ? (
        <Grid.Section
          title={data.source in SOURCE_NAMES ? `Photos provided by ${SOURCE_NAMES[data.source]}` : undefined}
        >
          {data.results.map((image, index) => (
            <Grid.Item
              key={`${source}-${index}`}
              content={image.url}
              title={image.attribution?.photographerName}
              actions={
                <ActionPanel>
                  <Action title="Select Image" icon={Icon.CheckCircle} onAction={() => handleSelect(image.url)} />
                  {image.attribution && (
                    <>
                      <Action.OpenInBrowser
                        title={`View Photographer on ${SOURCE_NAMES[data.source]}`}
                        url={image.attribution.photographerUrl}
                        shortcut={{ modifiers: ["opt"], key: "p" }}
                      />
                      <Action.OpenInBrowser
                        title={`View Photo on ${SOURCE_NAMES[data.source]}`}
                        url={image.attribution.photoUrl}
                        shortcut={Keyboard.Shortcut.Common.OpenWith}
                      />
                    </>
                  )}
                  <Action.OpenInBrowser
                    title="Open Image URL"
                    url={image.url}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                  <Action.CopyToClipboard
                    title="Copy URL"
                    content={image.url}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </Grid.Section>
      ) : !isLoading ? (
        <Grid.EmptyView
          icon={Icon.Image}
          title={
            searchText.length < 2
              ? "Start typing to search"
              : error
                ? "Photos aren’t available right now"
                : "No images found"
          }
          description={
            searchText.length < 2
              ? "Enter at least 2 characters"
              : error
                ? "Sorry, we couldn’t search for photos. Press ↵ to try again."
                : "Try a different search term or source"
          }
          actions={
            error && searchText.length >= 2 ? (
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            ) : undefined
          }
        />
      ) : null}
    </Grid>
  );
}
