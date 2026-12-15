import { GalleryQueryResult, getFullExtensionID, getGalleryQuery } from "../lib/gallery";
import { getExtensionsGalleryItemUrl } from "../lib/vscode";

type Input = {
  /** Extension name, publisher, ID, or keyword to search for. */
  query: string;
};

export default async function searchMarketplace({ query }: Input) {
  const search = query.trim();
  if (!search) throw new Error("Enter an extension to search for.");

  const { url, options } = getGalleryQuery(search, 10);
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Marketplace search failed (HTTP ${response.status}).`);

  const data = (await response.json()) as GalleryQueryResult;
  return (data.results[0]?.extensions ?? []).map((extension) => {
    const id = getFullExtensionID(extension);
    return {
      id,
      name: extension.displayName,
      publisher: extension.publisher.displayName,
      description: extension.shortDescription,
      url: getExtensionsGalleryItemUrl(id),
    };
  });
}
