/**
 * jsonc-parser's default (UMD) entry loads its parts with a dynamic `require` that esbuild — and so
 * `ray build` — can't bundle. Its ES module build bundles cleanly, so import it from here only.
 */
export { applyEdits, modify, parse, printParseErrorCode } from "jsonc-parser/lib/esm/main.js";
export type { FormattingOptions, ParseError } from "jsonc-parser/lib/esm/main.js";
