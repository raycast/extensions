function shellQuote(value: string): string {
  if (/^[\w./:@-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

export function commandLine(command: string[]): string {
  return command.map(shellQuote).join(" ");
}
