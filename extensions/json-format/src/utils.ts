import {
  Clipboard,
  closeMainWindow,
  environment,
  getPreferenceValues,
  LaunchType,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";

import beautify from "js-beautify";

export async function formatJS(text: string) {
  const trimmedText = text.trim();

  const firstChar = trimmedText[0];
  let json;
  if (firstChar === '"') {
    json = await convert(await parse(trimmedText));
  } else {
    json = await convert(trimmedText);
  }
  if (!json) return;

  const { indent, prettierStyle } = getPreferenceValues<Preferences>();
  if (prettierStyle) {
    return formatLikePrettier(json, indent === "tab" ? "\t" : " ".repeat(parseInt(indent, 10)));
  }

  const options = {
    indent_size: indent === "tab" ? 1 : parseInt(indent, 10),
    space_in_empty_paren: true,
    indent_with_tabs: indent === "tab",
  };

  return beautify(json, options);
}

const PRINT_WIDTH = 80;

// Formats JSON the way Prettier does: objects get one property per line, an array of plain values
// stays on one line if it fits in 80 columns, and a longer array of numbers fills each line.
// Works on the JSON text instead of JSON.parse, so numbers and strings stay exactly as written.
export function formatLikePrettier(json: string, indentUnit: string) {
  let out = "";
  let depth = 0;
  let column = 0;
  // Count a tab as 2 columns, like Prettier's default tab width.
  const width = (text: string) => text.replace(/\t/g, "  ").length;
  const write = (text: string) => {
    out += text;
    column += width(text);
  };
  const newline = () => {
    out += "\n" + indentUnit.repeat(depth);
    column = width(indentUnit) * depth;
  };

  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    const array = char === "[" ? plainArray(json, i) : undefined;

    if (array && array.items.length > 0) {
      const inline = "[" + array.items.join(", ") + "]";
      if (column + inline.length + (array.trailingComma ? 1 : 0) <= PRINT_WIDTH) {
        write(inline);
        i = array.end;
        continue;
      }
      if (array.items.length > 1 && array.items.every((item) => /^-?\d/.test(item))) {
        write("[");
        depth++;
        newline();
        array.items.forEach((item, index) => {
          const piece = index < array.items.length - 1 ? item + "," : item;
          if (index === 0) write(piece);
          else if (column + 1 + piece.length <= PRINT_WIDTH) write(" " + piece);
          else {
            newline();
            write(piece);
          }
        });
        depth--;
        newline();
        write("]");
        i = array.end;
        continue;
      }
    }

    if (char === '"') {
      const end = stringEnd(json, i);
      write(json.slice(i, end + 1));
      i = end;
    } else if (char === "{" || char === "[") {
      let next = i + 1;
      while (/\s/.test(json[next])) next++;
      if (json[next] === (char === "{" ? "}" : "]")) {
        write(char + json[next]);
        i = next;
      } else {
        write(char);
        depth++;
        newline();
      }
    } else if (char === "}" || char === "]") {
      depth--;
      newline();
      write(char);
    } else if (char === ",") {
      write(",");
      newline();
    } else if (char === ":") {
      write(": ");
    } else if (!/\s/.test(char)) {
      write(char);
    }
  }

  return out;
}

// Index of the closing quote of the string that starts at `start`.
function stringEnd(json: string, start: number) {
  let end = start + 1;
  while (end < json.length && json[end] !== '"') end += json[end] === "\\" ? 2 : 1;
  return end;
}

// The items of the array that starts at `start`, if it holds only plain values (no objects or arrays).
function plainArray(json: string, start: number) {
  const items: string[] = [];
  let item = "";
  let i = start + 1;
  for (; i < json.length && json[i] !== "]"; i++) {
    const char = json[i];
    if (char === "{" || char === "[") return undefined;
    if (char === '"') {
      const end = stringEnd(json, i);
      item += json.slice(i, end + 1);
      i = end;
    } else if (char === ",") {
      items.push(item);
      item = "";
    } else if (!/\s/.test(char)) {
      item += char;
    }
  }
  if (item) items.push(item);
  let next = i + 1;
  while (/\s/.test(json[next])) next++;
  return { items, end: i, trailingComma: json[next] === "," };
}

function unescapeJsonString(str: string): string {
  // Only unscape if the entire payload is deemed escaped.
  // Test for this by cheking if the starting quote character for the first key in the JSON payload is escaped.
  // If it is, its most-likely the entire payload is escaped. Hence un-escape.
  return /^[^"]+\\".*$/.test(str)
    ? str.replace(/\\(["\\/bfnrt]|u[0-9a-fA-F]{4})/g, function (match, p1) {
        const unescapeMap: { [key: string]: string } = {
          '"': '"',
          "\\": "\\",
          "/": "/",
          b: "\b",
          f: "\f",
          n: "\n",
          r: "\r",
          t: "\t",
        };

        if (p1[0] === "u") {
          return String.fromCharCode(parseInt(p1.slice(1), 16));
        } else {
          return unescapeMap[p1] || p1;
        }
      })
    : str;
}

export async function copyFormattedJs(result: string) {
  const { autopaste } = getPreferenceValues<Preferences>();
  if (autopaste) {
    await Clipboard.paste(result);
    if (environment.launchType === LaunchType.Background) {
      await showHUD("✅ Pasted to foremost application");
    } else {
      await closeMainWindow();
      await showToast(Toast.Style.Success, "Pasted to foremost application");
    }
  } else {
    await Clipboard.copy(result);
    if (environment.launchType === LaunchType.Background) {
      await showHUD("✅ Copied to clipboard");
    } else {
      await closeMainWindow();
      await showToast(Toast.Style.Success, "Copied to clipboard");
    }
  }
}

async function convert(input: string) {
  let processedInput = input;
  try {
    processedInput = unescapeJsonString(processedInput);
  } catch (error) {
    console.error("Error unescaping JSON string:", error);
  }
  if (isJson(processedInput)) return processedInput;
  if (processedInput.endsWith(";")) processedInput = processedInput.slice(0, -1);
  try {
    if (isExecuteable(processedInput)) throw new Error("executeable");
    const result = Function(`"use strict";return (${processedInput})`)();
    return JSON.stringify(result);
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Please copy a valid JSON/JS Object",
    });
  }
}

function isExecuteable(input: string) {
  return /\([\s\S]*?\)|[\w$]\s*`[\s\S]*?`/.test(input);
}

async function parse(input: string) {
  try {
    return JSON.parse(input);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Please enter a valid JSON string",
    });
    return;
  }
}

export async function formatToJSONLines(input: string) {
  if (!isJson(input) || !isArray(input)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Please enter a valid JSON/JS Array Object",
    });
    return;
  }

  const jsonVal = JSON.parse(`{"data":${input}}`);
  return jsonVal.data.map(JSON.stringify);
}

function isJson(str: string) {
  try {
    JSON.parse(str);
  } catch (e) {
    return false;
  }
  return true;
}

function isArray(str: string) {
  return str.startsWith("[") && str.endsWith("]");
}
