import { fetchManifest } from "./install";
import { htmlToMarkdown } from "./html";
import { getLogger } from "./logger";
import { parseGoogleJson } from "./urls";

const log = getLogger("About");

export type FamilyAbout = {
  /** Markdown converted from Google's description HTML. */
  description: string;
  designers: { name: string; bio: string }[];
  license: string;
};

export const LICENSE_NAMES: Record<string, string> = {
  ofl: "SIL Open Font License 1.1",
  apache: "Apache License 2.0",
  ufl: "Ubuntu Font Licence 1.0", // us-english-ok: the license's own title
};

/** The data fonts.google.com's About page loads: `metadata/fonts/<Family>`, behind the same `)]}'` guard. */
export async function fetchAbout(familyName: string): Promise<FamilyAbout> {
  const done = log.time(`About ${familyName}`);
  const res = await fetch(`https://fonts.google.com/metadata/fonts/${encodeURIComponent(familyName)}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`fonts.google.com returned HTTP ${res.status} for ${familyName}'s details`);
  const body = parseGoogleJson(await res.text()) as {
    description?: unknown;
    article?: unknown;
    license?: unknown;
    designers?: { name?: unknown; bio?: unknown }[];
  };
  done();
  return {
    // Google's About page shows the long-form article when a family has one; its description is then empty.
    description: htmlToMarkdown(
      Array.isArray(body.article) && body.article.some((a) => typeof a === "string" && a.trim())
        ? body.article.filter((a): a is string => typeof a === "string").join("\n")
        : typeof body.description === "string"
          ? body.description
          : "",
    ),
    designers: (Array.isArray(body.designers) ? body.designers : [])
      .filter((d) => typeof d?.name === "string")
      .map((d) => ({ name: String(d.name), bio: typeof d.bio === "string" ? htmlToMarkdown(d.bio) : "" })),
    license: typeof body.license === "string" ? body.license : "",
  };
}

/** The license file Google ships in the family's download (OFL.txt, LICENSE.txt, UFL.txt). */
export async function fetchLicenseText(familyName: string): Promise<{ filename: string; text: string }> {
  const manifest = await fetchManifest({ family: familyName });
  const file = manifest.files.find((f) => /^(OFL|LICENSE|UFL)/i.test(f.filename));
  if (!file) throw new Error(`${familyName}'s download has no license file`);
  log.debug(`License for ${familyName}`, { filename: file.filename, bytes: file.contents.length });
  return { filename: file.filename, text: file.contents.replace(/\r\n/g, "\n") };
}
