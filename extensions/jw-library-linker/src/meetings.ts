import { isCancellation, publicationDatabasePath, queryDatabase, type Library } from "./library";
import { getDocumentLink } from "./publications";

type Meeting = { title: string; subtitle: string; url?: string };
type Article = { id: number; title: string };

// The workbook dates the program itself. The Watchtower dates a range of
// paragraphs in its contents page, where the link points to the study article.
const WATCHTOWER_JOIN = `
  JOIN DocumentInternalLink link ON link.DocumentId = week.DocumentId
    AND link.BeginParagraphOrdinal BETWEEN week.BeginParagraphOrdinal AND week.EndParagraphOrdinal
  JOIN InternalLink target ON target.InternalLinkId = link.InternalLinkId
  JOIN Document article ON article.MepsDocumentId = target.MepsDocumentId AND article.Class = 40`;

export async function resolveMeeting(library: Library | null, today: Date, signal?: AbortSignal): Promise<Meeting> {
  const weekend = today.getDay() === 0 || today.getDay() === 6;
  const title = weekend ? "Wachtturm-Studium" : "Leben und Dienst";
  const date = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const sql = `SELECT article.MepsDocumentId AS id, article.Title AS title
    FROM DatedText week
    ${weekend ? WATCHTOWER_JOIN : "JOIN Document article ON article.DocumentId = week.DocumentId"}
    WHERE ${date} BETWEEN week.FirstDateOffset AND week.LastDateOffset
      AND article.MepsDocumentId > 0 LIMIT 1`;

  signal?.throwIfAborted();
  if (library?.publicationsPath) {
    // Study issues precede their meeting dates by several months. Bound the
    // search so a missing download never triggers a scan of the entire archive.
    for (let offset = 0; offset <= 4; offset++) {
      const month = new Date(today.getFullYear(), today.getMonth() - offset, 1);
      const issue = month.getFullYear() * 100 + month.getMonth() + 1;
      const folder = `${weekend ? "w" : "mwb"}_X_${issue}`;
      const publication = library.publications.find((pub) => pub.folderName === folder);
      if (!publication) continue;
      try {
        const path = publicationDatabasePath(library.publicationsPath, publication);
        const [article] = await queryDatabase<Article>(path, sql, { signal });
        if (article) return { title, subtitle: article.title, url: getDocumentLink(article.id) };
      } catch (error) {
        if (isCancellation(error)) throw error;
        // An incomplete download should not prevent checking another issue.
      }
    }
  }
  return {
    title: "Meetings",
    subtitle: `${title} unavailable · Open the Meetings tab in JW Library`,
  };
}
