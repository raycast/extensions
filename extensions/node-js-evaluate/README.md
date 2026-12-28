# Evaluate - Code Runner

Evaluate expressions or run multiline code in JavaScript (Node.js), TypeScript, Python and Go. Everything runs locally on your Mac.

**Only run code you trust.** Code runs with your user permissions, not in a sandbox. It can access your files and the network. Time and output limits help keep Raycast responsive; they do not make untrusted code safe.

## Evaluate Code

Choose a language in the search bar, enter an expression and press Return. Try `6 * 7` in any language. Press Return again to copy the result, or use **Show Details** for long output and errors.

- **JavaScript:** `[7, 3, 14].map(n => n * 2)`
- **TypeScript:** `[1, 2, 3].map((n: number) => n ** 2)`
- **Python:** `sum(n*n for n in range(5))`
- **Go:** `len([]int{2, 3, 5})`

![Python expression and deduplicated result in the web preview](media/python-expression.jpg)

_These screenshots show a web preview running the extension commands. The native Raycast layout differs._

The optional **Live Evaluation** preference runs JavaScript as you type, including pasted or incomplete code. It is off by default. Changing languages does not run code. TypeScript, Python, Go and multiline snippets always require an explicit run.

## Run Code Snippet

Choose a language, enter code and select **Run Snippet**. Use `console.log`, `print` or `fmt.Println` for output. Each run starts fresh in a temporary directory; no variables carry over.

Choose **Open in Snippet Editor** from Evaluate Code to keep editing the same expression. **Evaluate as an expression** stays on so `6 * 7` still gives `42`. Turn it off for programs that print their own output.

In Go, write a function body with `fmt` already imported:

```go
for n := 1; n <= 5; n++ {
    fmt.Printf("%d² = %d\n", n, n*n)
}
```

![Web preview of a multiline Go loop in Run Code Snippet](media/go-editor.jpg)

For other standard library imports, enter a complete `package main` program. The first Go run may take longer while Go builds its cache.

TypeScript example:

```ts
const prices: number[] = [10, 25, 40];
const discounted = prices.map((p) => p * 0.8);
console.log(discounted.join(" · "));
```

![Web preview showing TypeScript code, its output and Copy Result](media/typescript-result.jpg)

## Runtimes

- **JavaScript and TypeScript** use Raycast's Node.js runtime. Use `require` for Node built-ins. TypeScript uses Node's type stripping, not a type checker or project compiler. Use erasable types; enums, JSX and static ES module imports are not supported.
- **Python** requires `python3` (3.7 or later) and runs in isolated mode. **Go** requires the `go` toolchain. Only install the languages you use. For example, with Homebrew, use `brew install python` or `brew install go`.
- The extension checks the executable search path and common Homebrew and Go locations. It does not install tools or fetch packages. Go uses `go run` without module downloads.
- Output is limited to 64 KiB per run. JavaScript, TypeScript and Python have a 5-second timeout; Go has 30 seconds including compilation. Use **Cancel Run** to stop earlier.

## Development

Use the repository's Node.js version and install Python and Go to run the full test suite. Run `npm ci`, `npm test`, `npm run lint` and `npm run build`. On macOS, use `npm run dev` with Raycast installed.
