/**
 * Quotes one argument so that CommandLineToArgvW and the C runtime read it back unchanged:
 * backslashes are literal unless they precede a quote. Always adds the quotes.
 */
export function quoteWindowsArg(arg: string): string {
  let result = '"';
  let backslashes = 0;
  for (const c of arg) {
    if (c === "\\") {
      backslashes++;
      continue;
    }
    if (c === '"') {
      result += "\\".repeat(backslashes * 2 + 1) + '"';
    } else {
      result += "\\".repeat(backslashes) + c;
    }
    backslashes = 0;
  }
  return result + "\\".repeat(backslashes * 2) + '"';
}

/**
 * Characters that need no quotes, not even when cmd.exe reads the line (as it does for .cmd
 * and .bat programs): no spaces, quotes or & | < > ^ ( ) % ! , ; =.
 */
const BARE = /^[A-Za-z0-9_\-+.:/\\@]+$/;

/** Joins arguments into a Windows command line, quoting those that need it. */
export function windowsCommandLine(args: readonly string[]): string {
  return args.map((arg) => (BARE.test(arg) ? arg : quoteWindowsArg(arg))).join(" ");
}

/**
 * Splits a command line the way a POSIX shell splits words: whitespace separates arguments,
 * '…' is literal, "…" keeps a backslash only before \ " $ and `, and a bare backslash escapes
 * the next character. No variables, globs or operators. An unclosed quote runs to the end.
 */
export function splitPosixCommandLine(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let inArg = false;
  let quote: "'" | '"' | undefined;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote === "'") {
      if (c === "'") {
        quote = undefined;
      } else {
        current += c;
      }
      continue;
    }
    if (quote === '"') {
      if (c === '"') {
        quote = undefined;
      } else if (c === "\\" && i + 1 < text.length && '\\"$`'.includes(text[i + 1])) {
        current += text[++i];
      } else {
        current += c;
      }
      continue;
    }
    if (/\s/.test(c)) {
      if (inArg) {
        args.push(current);
        current = "";
        inArg = false;
      }
      continue;
    }
    inArg = true;
    if (c === "'" || c === '"') {
      quote = c;
    } else if (c === "\\" && i + 1 < text.length) {
      current += text[++i];
    } else {
      current += c;
    }
  }
  if (inArg) {
    args.push(current);
  }
  return args;
}
