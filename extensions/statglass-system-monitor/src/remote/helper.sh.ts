// Scripts that install and remove the Statglass helper on a remote Mac. They run only when the user asks for it on that
// machine. Everything stays in one folder in the user's own Library, without sudo. Pure.

/** Raise this whenever the helper's output or arguments change, so remote copies are offered an update. */
export const HELPER_VERSION = 1;
/** Inside the home folder. */
export const HELPER_FOLDER = "Library/Application Support/Statglass";
export const HELPER_FILE = `StatglassHelper-${HELPER_VERSION}`;

export type HelperResult = "installed" | "removed" | "not-mac" | "no-folder" | "damaged" | "cannot-run" | "unknown";
const RESULTS = new Set<HelperResult>(["installed", "removed", "not-mac", "no-folder", "damaged", "cannot-run"]);

/** The program travels inside the script, because Tinycast can send input only once and this needs a single connection. */
export function installScript(base64: string, sha256: string): string {
  const body = base64.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body)) throw new Error("The helper is not base64.");
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("The checksum is not SHA-256.");
  return `say() { printf '@@helper %s\\n' "$1"; exit 0; }
[ "$(uname -s)" = Darwin ] || say not-mac
PATH=/usr/bin:/bin:/usr/sbin:/sbin
folder="$HOME/${HELPER_FOLDER}"
new="$folder/.new.$$"
mkdir -p "$folder" || say no-folder
trap 'rm -f "$new"' EXIT
base64 -D >"$new" <<'STATGLASS'
${body.replace(/(.{76})/g, "$1\n").trimEnd()}
STATGLASS
[ "$(shasum -a 256 "$new" | cut -d ' ' -f 1)" = ${sha256} ] || say damaged
chmod 755 "$new" || say no-folder
# Only a copy that really answers on this Mac replaces what is there.
"$new" sampleOnce 0 </dev/null 2>/dev/null | grep -q memory || say cannot-run
rm -f "$folder"/StatglassHelper-*
mv -f "$new" "$folder/${HELPER_FILE}" || say no-folder
say installed
`;
}

/** Removes only what the install put there, and the folder if nothing else is in it. */
export function removeScript(): string {
  return `[ "$(uname -s)" = Darwin ] || { echo '@@helper not-mac'; exit 0; }
folder="$HOME/${HELPER_FOLDER}"
rm -f "$folder"/StatglassHelper-* "$folder"/.new.*
rmdir "$folder" 2>/dev/null
if ls "$folder"/StatglassHelper-* >/dev/null 2>&1; then echo '@@helper no-folder'; else echo '@@helper removed'; fi
`;
}

export function parseHelperResult(stdout: string): HelperResult {
  const word = /^@@helper (\S+)$/m.exec(stdout)?.[1] as HelperResult | undefined;
  return word && RESULTS.has(word) ? word : "unknown";
}
