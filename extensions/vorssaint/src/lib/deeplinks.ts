import { execFile } from "child_process";
import { join } from "path";
import { promisify } from "util";
import { DEEP_LINK_SCHEME, PLUTIL_BIN } from "./constants";

const execFileAsync = promisify(execFile);

/** `vorssaint://run/<id>`: runs the Command Bar row with that stable identifier. */
export function rowUrl(rowId: string): string {
  return `${DEEP_LINK_SCHEME}://run/${encodeURIComponent(rowId)}`;
}

interface UrlType {
  CFBundleURLSchemes?: unknown;
}

/** Whether a list of `CFBundleURLTypes` entries declares the link scheme. */
export function declaresDeepLinks(urlTypes: unknown): boolean {
  if (!Array.isArray(urlTypes)) return false;
  return urlTypes.some((entry: UrlType | null) => {
    const schemes = entry?.CFBundleURLSchemes;
    return (
      Array.isArray(schemes) &&
      schemes.some(
        (scheme) =>
          typeof scheme === "string" &&
          scheme.toLowerCase() === DEEP_LINK_SCHEME,
      )
    );
  });
}

/**
 * Whether the installed app registers `vorssaint://`. Only a confirmed missing
 * key means "no"; an unreadable Info.plist is an error, not an answer.
 */
export async function supportsDeepLinks(
  appPath: string,
  plutilBin: string = PLUTIL_BIN,
): Promise<boolean> {
  const infoPlist = join(appPath, "Contents", "Info.plist");
  try {
    const { stdout } = await execFileAsync(
      plutilBin,
      ["-extract", "CFBundleURLTypes", "json", "-o", "-", infoPlist],
      { timeout: 5000 },
    );
    return declaresDeepLinks(JSON.parse(stdout));
  } catch (error) {
    const output = `${(error as { stdout?: string }).stdout ?? ""}${(error as { stderr?: string }).stderr ?? ""}`;
    if (output.includes("No value at that key path")) return false;
    throw error;
  }
}
