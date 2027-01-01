// Ends one process on a remote machine, after checking that its ID still belongs to the process the user chose. Pure.
import { utf8Bytes } from "../core/encoding";
import type { EndResult } from "../core/process-list";
import type { Process } from "../core/snapshot";

/** The name as octal escapes for printf. Only digits and backslashes ever reach the script, whatever the name holds. */
function octal(text: string): string {
  return utf8Bytes(text)
    .map((b) => `\\${b.toString(8).padStart(3, "0")}`)
    .join("");
}

/** Returns nothing for IDs that could reach more than one process or the system itself. */
export function endScript(p: Pick<Process, "pid" | "name">, force: boolean): string | undefined {
  if (!Number.isInteger(p.pid) || p.pid <= 1 || !p.name) return undefined;
  return `LC_ALL=C
export LC_ALL
id=${p.pid}
want=$(printf '${octal(p.name)}')
if [ -r /proc/self/comm ]; then
  name=$(cat /proc/$id/comm 2>/dev/null)
else
  # The built-in commands and the helper spell accented names differently, so either spelling will do.
  name=$(ps -c -p $id -o comm= 2>/dev/null | sed 's/ *$//')
  [ "$name" = "$want" ] || name=$(LC_ALL=en_US.UTF-8 ps -c -p $id -o comm= 2>/dev/null | sed 's/ *$//')
fi
say() { printf '@@end-process %s\\n' "$1"; exit 0; }
[ -n "$name" ] || say gone
[ "$name" = "$want" ] || say changed
if why=$(kill -${force ? "KILL" : "TERM"} $id 2>&1); then say sent; fi
case "$why" in
  *ermitted*) say refused ;;
  *o\\ such\\ process*) say gone ;;
  *) say failed ;;
esac
`;
}

const RESULTS = new Set<EndResult>(["sent", "gone", "changed", "refused", "failed"]);
export function parseEnd(stdout: string): EndResult {
  const word = /^@@end-process (\S+)$/m.exec(stdout)?.[1] as EndResult | undefined;
  return word && RESULTS.has(word) ? word : "failed";
}
