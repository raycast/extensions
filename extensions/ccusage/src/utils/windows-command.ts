/**
 * Launch a `.cmd` shim (such as `npx`) on Windows without Node's `shell` option.
 *
 * `execFile` cannot start a `.cmd` shim directly (spawn ENOENT/EINVAL), so the shim has to go
 * through `cmd.exe`. Passing `shell: true` together with an argument array joins everything into
 * one unescaped string, which lets shell metacharacters in a user-supplied path run as commands,
 * and Node deprecates it (DEP0190). Instead this builds the `cmd.exe /d /s /c "..."` call that
 * Node itself would build, but quotes the executable, refuses anything `cmd.exe` would still
 * interpret inside quotes, and only accepts plain arguments.
 */

// Inside double quotes `& | < > ^ ( )` are literal, but `"` closes the quote, `%` still expands
// environment variables and `!` expands under delayed expansion. Control characters end the line.
// eslint-disable-next-line no-control-regex
const UNSAFE_IN_QUOTES = /["%!\u0000-\u001f]/;

// ccusage's own arguments are fixed flags and section lists, so a strict allow-list is enough.
const SAFE_ARGUMENT = /^[\w@.,:=+/\\-]+$/;

type WindowsInvocation = { file: string; args: string[] };

export function buildWindowsInvocation(command: string, args: string[]): WindowsInvocation {
  if (command.length === 0 || UNSAFE_IN_QUOTES.test(command)) {
    throw new Error(
      `The command path "${command}" contains a character that cannot be passed safely to Windows (a quote, %, ! or a control character). Choose a path without it in the extension preferences.`,
    );
  }

  const unsafeArgument = args.find((arg) => !SAFE_ARGUMENT.test(arg));
  if (unsafeArgument !== undefined) {
    throw new Error(`Refusing to run ccusage with the argument "${unsafeArgument}" on Windows.`);
  }

  // `/s` strips only the outer pair of quotes, so the quoted executable keeps its own.
  const commandLine = [`"${command}"`, ...args].join(" ");

  return {
    file: process.env.ComSpec || "cmd.exe",
    args: ["/d", "/s", "/c", `"${commandLine}"`],
  };
}
