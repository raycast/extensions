export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

export function commandScript(cliPath: string, args: string[]): string {
  return [
    "#!/bin/sh",
    'rm -f -- "$0"',
    'cd "$HOME" || exit 1',
    "clear",
    `exec ${[cliPath, ...args].map(shellQuote).join(" ")}`,
    "",
  ].join("\n");
}
