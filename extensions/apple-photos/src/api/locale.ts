import { execFile } from "child_process";
import { promisify } from "util";

import { localeFromAppleLocale } from "./model";

const execFileAsync = promisify(execFile);

let locale: Promise<string | undefined> | undefined;

/** The Mac's region, for dates: an extension's process does not inherit it. */
export function systemLocale(): Promise<string | undefined> {
  locale ??= execFileAsync("/usr/bin/defaults", ["read", "-g", "AppleLocale"]).then(
    ({ stdout }) => localeFromAppleLocale(stdout),
    () => undefined,
  );
  return locale;
}
