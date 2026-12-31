import type { IssueTemplateResult } from "../api/getIssueTemplates";

type IssueTemplateData = Partial<{
  title: unknown;
  description: unknown;
  descriptionData: unknown;
  stateId: unknown;
  statusId: unknown;
  priority: unknown;
  assigneeId: unknown;
  labelIds: unknown;
  labels: unknown;
  estimate: unknown;
  dueDate: unknown;
  cycleId: unknown;
  projectId: unknown;
}>;

export type CreateIssueTemplateValues = {
  title: string;
  description: string;
  stateId: string;
  priority: string;
  assigneeId: string;
  labelIds: string[];
  estimate: string;
  dueDate: Date | null;
  cycleId: string;
  projectId: string;
  milestoneId: string;
};

export function getEmptyTemplateFieldValues(
  overrides: Partial<CreateIssueTemplateValues> = {},
): CreateIssueTemplateValues {
  return {
    title: "",
    description: "",
    stateId: "",
    priority: "",
    assigneeId: "",
    labelIds: [],
    estimate: "",
    dueDate: null,
    cycleId: "",
    projectId: "",
    milestoneId: "",
    ...overrides,
  };
}

function parseTemplateData(templateData: unknown): IssueTemplateData {
  if (typeof templateData === "string") {
    try {
      const parsed = JSON.parse(templateData);
      return typeof parsed === "object" && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }

  return typeof templateData === "object" && templateData !== null ? templateData : {};
}

function getString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function getStringFromNumber(value: unknown) {
  return typeof value === "number" ? String(value) : getString(value);
}

function getStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const strings = value.filter((item): item is string => typeof item === "string");

  return strings.length > 0 ? strings : undefined;
}

function getDueDate(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date;
}

type ProseMirrorMark = { type?: string; attrs?: Record<string, unknown> };

type ProseMirrorNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: ProseMirrorMark[];
  content?: ProseMirrorNode[];
};

// Node and mark names appear in both snake_case and camelCase depending on the editor schema.
function normalizeType(type?: string) {
  return String(type ?? "")
    .replace(/_/g, "")
    .toLowerCase();
}

function getAttribute(node: ProseMirrorNode | ProseMirrorMark, ...names: string[]) {
  for (const name of names) {
    const value = node.attrs?.[name];
    if (typeof value === "string" && value) {
      return value;
    }
  }

  return undefined;
}

// Templates come from the API as untyped JSON, so skip children that aren't nodes.
function getChildren(node: ProseMirrorNode) {
  return Array.isArray(node.content) ? node.content.filter(isObject) : [];
}

function isObject<T>(value: T): value is T & object {
  return typeof value === "object" && value !== null;
}

function getText(node: ProseMirrorNode) {
  return typeof node.text === "string" ? node.text : "";
}

function escapeMarkdown(text: string) {
  return (
    text
      // Backslashes don't work inside URLs, so leave those as they are.
      .split(/(\bhttps?:\/\/[^\s<]+)/)
      .map((part, index) =>
        index % 2
          ? part
          : part.replace(
              /\\(?=[!-/:-@[-`{-~]|$)|[*_`]|~(?=~)|(?<=~)~|<(?=[a-z/!?])|\](?=[([:])/gi,
              (character, offset: number) => {
                const before = part[offset - 1] ?? "";
                const after = part[offset + 1] ?? "";
                const isPlain =
                  (character === "_" && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) ||
                  ("*_".includes(character) && before === " " && after === " ");
                return isPlain ? character : `\\${character}`;
              },
            ),
      )
      .join("")
  );
}

// Escapes what Markdown would read as a heading, list, quote or divider at the start of a line.
function escapeLineStarts(markdown: string) {
  return markdown
    .replace(/^(\s*)(#{1,6}(?=\s|$)|[-+](?=\s|$)|>|-{2,}\s*$|=+\s*$|\[(?=[ x]\]\s))/gim, "$1\\$2")
    .replace(/^(\s*\d+)([.)])(?=\s|$)/gm, "$1\\$2");
}

function getFence(text: string, minimumLength: number) {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  return "`".repeat(Math.max(minimumLength, longestRun + 1));
}

function wrapCode(text: string) {
  const fence = getFence(text, 1);
  return /^`|`$/.test(text) ? `${fence} ${text} ${fence}` : wrap(text, fence);
}

function wrap(text: string, delimiter: string) {
  // Markdown ignores emphasis when the delimiter is next to whitespace, so keep the whitespace outside.
  const [, leading, inner, trailing] = text.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? [];
  return inner ? `${leading}${delimiter}${inner}${delimiter}${trailing}` : text;
}

function serializeText(node: ProseMirrorNode) {
  const markList = Array.isArray(node.marks) ? node.marks.filter(isObject) : [];
  const marks = new Map(markList.map((mark) => [normalizeType(mark.type), mark]));
  let text = getText(node);

  text = marks.has("code") ? wrapCode(text) : escapeMarkdown(text);
  if (marks.has("strikethrough") || marks.has("strike")) text = wrap(text, "~~");
  if (marks.has("em") || marks.has("italic")) text = wrap(text, "_");
  if (marks.has("strong") || marks.has("bold")) text = wrap(text, "**");

  const link = marks.get("link");
  const href = link && getAttribute(link, "href");

  return href ? `[${text}](${href})` : text;
}

function serializeInline(parent: ProseMirrorNode): string {
  return getChildren(parent)
    .map((node) => {
      switch (normalizeType(node.type)) {
        case "text":
          return serializeText(node);
        case "hardbreak":
          return "  \n";
        case "image":
          return serializeImage(node);
        default:
          return node.content ? serializeInline(node) : (getAttribute(node, "label", "title", "href") ?? "");
      }
    })
    .join("");
}

function serializeImage(node: ProseMirrorNode) {
  const src = getAttribute(node, "src");
  return src ? `![${getAttribute(node, "alt") ?? ""}](${src})` : "";
}

function serializeListItem(item: ProseMirrorNode, marker: string) {
  const indent = " ".repeat(marker.length);
  const [first = "", ...rest] = serializeBlocks(item, "\n").split("\n");
  return [`${marker}${first}`, ...rest.map((line) => (line ? `${indent}${line}` : line))].join("\n").trimEnd();
}

function serializeList(node: ProseMirrorNode, getMarker: (item: ProseMirrorNode, index: number) => string) {
  return getChildren(node)
    .map((item, index) => serializeListItem(item, getMarker(item, index)))
    .join("\n");
}

function getHeadingLevel(node: ProseMirrorNode) {
  return Math.min(Math.max(Math.trunc(Number(node.attrs?.level)) || 1, 1), 6);
}

function serializeBlock(node: ProseMirrorNode): string {
  switch (normalizeType(node.type)) {
    case "heading":
      return `${"#".repeat(getHeadingLevel(node))} ${serializeInline(node)}`;
    case "bulletlist":
      return serializeList(node, () => "- ");
    case "orderedlist": {
      const start = Number(node.attrs?.order ?? node.attrs?.start ?? 1);
      return serializeList(node, (_, index) => `${start + index}. `);
    }
    case "todolist":
    case "tasklist":
      return serializeList(node, (item) => (item.attrs?.done || item.attrs?.checked ? "- [x] " : "- [ ] "));
    case "blockquote":
      return serializeBlocks(node)
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
    case "codeblock": {
      const code = getChildren(node).map(getText).join("");
      const fence = getFence(code, 3);
      return `${fence}${getAttribute(node, "language", "params") ?? ""}\n${code}\n${fence}`;
    }
    case "horizontalrule":
      return "---";
    case "image":
      return serializeImage(node);
    case "text":
      return escapeLineStarts(serializeText(node));
    default:
      return hasBlockContent(node) ? serializeBlocks(node) : escapeLineStarts(serializeInline(node));
  }
}

const inlineTypes = new Set(["text", "hardbreak"]);

function hasBlockContent(node: ProseMirrorNode) {
  const children = getChildren(node);
  return (
    normalizeType(node.type) !== "paragraph" &&
    children.length > 0 &&
    !children.some((child) => inlineTypes.has(normalizeType(child.type)))
  );
}

function serializeBlocks(parent: ProseMirrorNode, separator = "\n\n") {
  return getChildren(parent).map(serializeBlock).join(separator);
}

function prosemirrorToMarkdown(document: unknown): string | undefined {
  let root = document;

  if (typeof root === "string") {
    try {
      root = JSON.parse(root);
    } catch {
      return undefined;
    }
  }

  if (typeof root !== "object" || root === null || !Array.isArray((root as ProseMirrorNode).content)) {
    return undefined;
  }

  return serializeBlocks(root as ProseMirrorNode).trim() || undefined;
}

export function getCreateIssueValuesFromTemplate(
  template: IssueTemplateResult,
  fallbackDefaults: Partial<CreateIssueTemplateValues> = {},
): CreateIssueTemplateValues {
  const data = parseTemplateData(template.templateData);
  const defaults = getEmptyTemplateFieldValues(fallbackDefaults);
  const description = getString(data.description);
  const labelIds = getStringArray(data.labelIds) ?? getStringArray(data.labels);

  return {
    title: getString(data.title) ?? defaults.title,
    description:
      description ||
      prosemirrorToMarkdown(data.descriptionData) ||
      // An empty string means the template's body was left empty, so don't fill it with something else.
      (description ?? getString(template.description) ?? defaults.description),
    stateId: getString(data.stateId) ?? getString(data.statusId) ?? defaults.stateId,
    priority: getStringFromNumber(data.priority) ?? defaults.priority,
    assigneeId: getString(data.assigneeId) ?? defaults.assigneeId,
    labelIds: labelIds ?? defaults.labelIds,
    estimate: getStringFromNumber(data.estimate) ?? defaults.estimate,
    dueDate: data.dueDate !== undefined ? (getDueDate(data.dueDate) ?? null) : defaults.dueDate,
    cycleId: getString(data.cycleId) ?? defaults.cycleId,
    projectId: getString(data.projectId) ?? defaults.projectId,
    milestoneId: defaults.milestoneId,
  };
}
