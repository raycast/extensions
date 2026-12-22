import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api") {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const getPreferenceValues = () => ({ exceptions: "iPhone" })',
      };
    }
    return nextResolve(specifier === "./customCases" ? "./customCases.ts" : specifier, context);
  },
});
const { cases, convert, modifyCasesWrapper } = await import("../src/cases.ts");
hooks.deregister();

const text =
  "\nif you  can wait—don’t,\n    or being lied about;  \n\n\n\tIF YOU CAN DREAM…\r\n \t\r\n\rWHY?\u2028yes!\u2029\n";

test("all commands keep blank lines, indentation and line endings", () => {
  const layout = (value) =>
    value
      .split(/([\r\n\u2028\u2029])/)
      .map((part) => (part.trim() ? part.replace(part.trim(), "x") : part))
      .join("");
  for (const name of cases) {
    assert.equal(layout(convert(text, name)), layout(text), name);
  }
});

test("prose conversions only change casing, including in list actions", () => {
  for (const name of [
    "Lower Case",
    "Upper Case",
    "Capital Case",
    "Title Case",
    "Sentence Case",
    "Upper First",
    "Lower First",
    "Alternating Case",
    "Random Case",
    "Swap Case",
  ]) {
    assert.equal(convert(text, name).toLowerCase(), text.toLowerCase(), name);
    assert.equal(modifyCasesWrapper(text, name).rawText.toLowerCase(), text.toLowerCase(), name);
  }
  assert.equal(convert(text, "Upper Case"), text.toUpperCase());
  assert.equal(convert("  MY IPHONE!\n\n\n  NEXT LINE.", "Sentence Case"), "  My iPhone!\n\n\n  Next line.");
});

test("code conversions still replace separators within each line", () => {
  assert.equal(convert("  oneTwo\r\n\r\n\tthree four ", "Snake Case"), "  one_two\r\n\r\n\tthree_four ");
});
