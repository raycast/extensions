import { queryDatabase, type Library } from "./library";
import { getDocumentLink } from "./publications";

type Meeting = { title: string; subtitle: string; url?: string };

export async function resolveMeeting(library: Library | null, today: Date, signal?: AbortSignal): Promise<Meeting> {
  signal?.throwIfAborted();
  const weekend = today.getDay() === 0 || today.getDay() === 6;
  const title = weekend ? "Wachtturm-Studium" : "Leben und Dienst";
  if (library?.centralDb) {
    const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    const rows = await queryDatabase<{ identifier: string; title: string }>(
      library.centralDb,
      `
      SELECT baseIdentifier AS identifier,title FROM ContentItem
      WHERE partitionID='jw' AND source='jwpub' AND languageCode='X'
        AND sourceQualifier GLOB '${weekend ? "w" : "mwb"}_X_[0-9]*.jwpub' AND lank LIKE 'doc-%'
        AND CAST(json_extract(details,'$.mepsDocumentClass') AS INTEGER)=${weekend ? 40 : 106}
        AND '${date}' BETWEEN json_extract(details,'$.datedMaterial.firstDate')
                          AND json_extract(details,'$.datedMaterial.lastDate')
      ORDER BY sourceQualifier DESC`,
      { signal },
    );
    const article = rows.find((row) => /^doc-[1-9]\d*$/.test(row.identifier));
    if (article) return { title, subtitle: article.title || date, url: getDocumentLink(article.identifier.slice(4)) };
  }
  return {
    title,
    subtitle: weekend
      ? "Download the German Watchtower study issue and refresh."
      : "Download the German meeting workbook and refresh.",
  };
}
