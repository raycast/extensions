import { logger } from "@chrismessina/raycast-logger";
import { VolumeItem } from "../types/google-books.dt";
import { getISBN, getLargeCover } from "./books";

export const bookLogger = logger.child("[Book]");

export function summarizeBook(item: VolumeItem) {
  const { title, authors, publisher, publishedDate, pageCount, categories, description } = item.volumeInfo;
  return {
    id: item.id,
    title,
    authors,
    publisher,
    publishedDate,
    pageCount,
    categories,
    isbn: getISBN(item),
    descriptionLength: description?.length ?? 0,
    cover: getLargeCover(item),
  };
}
