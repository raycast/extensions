import { extensionOf } from "../filesystem/names";
import type { FileTemplate } from "./types";

const t = (template: FileTemplate) => template;

export const BUILT_IN_TEMPLATES: readonly FileTemplate[] = [
  // General
  t({
    id: "txt",
    label: "Plain Text",
    category: "General",
    extension: "txt",
    content: "",
    icon: "Text",
    keywords: ["text", "note"],
  }),
  t({
    id: "md",
    label: "Markdown",
    category: "General",
    extension: "md",
    content: "# {{name}}\n\n",
    icon: "Paragraph",
    keywords: ["markdown", "note", "doc"],
  }),
  t({
    id: "rtf",
    label: "Rich Text",
    category: "General",
    extension: "rtf",
    content: "{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Helvetica;}}\n\\f0\\fs24 \n}\n",
    icon: "Document",
    keywords: ["rich text", "textedit"],
  }),
  t({
    id: "csv",
    label: "CSV",
    category: "General",
    extension: "csv",
    content: "column1,column2\n",
    icon: "List",
    keywords: ["spreadsheet", "table", "comma"],
  }),
  t({
    id: "empty",
    label: "Empty File",
    category: "General",
    content: "",
    icon: "BlankDocument",
    keywords: ["blank", "no extension"],
  }),

  // Programming
  t({
    id: "js",
    label: "JavaScript",
    category: "Programming",
    extension: "js",
    content: "",
    icon: "Code",
    keywords: ["node", "javascript"],
  }),
  t({
    id: "ts",
    label: "TypeScript",
    category: "Programming",
    extension: "ts",
    content: "export {};\n",
    icon: "Code",
    keywords: ["typescript"],
  }),
  t({
    id: "jsx",
    label: "React (JSX)",
    category: "Programming",
    extension: "jsx",
    content: "export default function Component() {\n  return <div />;\n}\n",
    icon: "Code",
    keywords: ["react", "component"],
  }),
  t({
    id: "tsx",
    label: "React (TSX)",
    category: "Programming",
    extension: "tsx",
    content: "export default function Component() {\n  return <div />;\n}\n",
    icon: "Code",
    keywords: ["react", "component", "typescript"],
  }),
  t({
    id: "py",
    label: "Python",
    category: "Programming",
    extension: "py",
    content: 'def main() -> None:\n    pass\n\n\nif __name__ == "__main__":\n    main()\n',
    icon: "Code",
    keywords: ["python", "script"],
  }),
  t({
    id: "java",
    label: "Java",
    category: "Programming",
    extension: "java",
    content: "public class {{name}} {\n    public static void main(String[] args) {\n    }\n}\n",
    icon: "Code",
  }),
  t({
    id: "c",
    label: "C",
    category: "Programming",
    extension: "c",
    content: "#include <stdio.h>\n\nint main(void) {\n    return 0;\n}\n",
    icon: "Code",
  }),
  t({
    id: "cpp",
    label: "C++",
    category: "Programming",
    extension: "cpp",
    content: "#include <iostream>\n\nint main() {\n    return 0;\n}\n",
    icon: "Code",
    keywords: ["cplusplus", "cxx"],
  }),
  t({
    id: "go",
    label: "Go",
    category: "Programming",
    extension: "go",
    content: "package main\n\nfunc main() {\n}\n",
    icon: "Code",
    keywords: ["golang"],
  }),
  t({
    id: "rs",
    label: "Rust",
    category: "Programming",
    extension: "rs",
    content: "fn main() {\n}\n",
    icon: "Code",
    keywords: ["rust"],
  }),
  t({
    id: "swift",
    label: "Swift",
    category: "Programming",
    extension: "swift",
    content: "import Foundation\n",
    icon: "Code",
  }),

  // Web
  t({
    id: "html",
    label: "HTML",
    category: "Web",
    extension: "html",
    content:
      '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>{{name}}</title>\n  </head>\n  <body>\n  </body>\n</html>\n',
    icon: "Globe",
    keywords: ["web", "page"],
  }),
  t({
    id: "css",
    label: "CSS",
    category: "Web",
    extension: "css",
    content: "",
    icon: "Brush",
    keywords: ["style", "stylesheet"],
  }),
  t({
    id: "scss",
    label: "SCSS",
    category: "Web",
    extension: "scss",
    content: "",
    icon: "Brush",
    keywords: ["sass", "style"],
  }),
  t({
    id: "svg",
    label: "SVG",
    category: "Web",
    extension: "svg",
    content: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">\n</svg>\n',
    icon: "Image",
    keywords: ["vector", "image", "icon"],
  }),

  // Config
  t({
    id: "json",
    label: "JSON",
    category: "Config",
    extension: "json",
    content: "{}\n",
    icon: "CodeBlock",
    keywords: ["data", "config"],
  }),
  t({
    id: "yaml",
    label: "YAML",
    category: "Config",
    extension: "yaml",
    content: "",
    icon: "CodeBlock",
    keywords: ["yml", "config"],
  }),
  t({
    id: "toml",
    label: "TOML",
    category: "Config",
    extension: "toml",
    content: "",
    icon: "CodeBlock",
    keywords: ["config"],
  }),
  t({
    id: "ini",
    label: "INI",
    category: "Config",
    extension: "ini",
    content: "",
    icon: "Gear",
    keywords: ["config", "settings"],
  }),
  t({
    id: "xml",
    label: "XML",
    category: "Config",
    extension: "xml",
    content: '<?xml version="1.0" encoding="UTF-8"?>\n',
    icon: "CodeBlock",
    keywords: ["plist"],
  }),
  t({
    id: "env",
    label: ".env",
    category: "Config",
    fixedName: ".env",
    content: "",
    icon: "Key",
    keywords: ["environment", "dotenv", "secrets"],
  }),

  // DevOps
  t({
    id: "dockerfile",
    label: "Dockerfile",
    category: "DevOps",
    fixedName: "Dockerfile",
    content: "FROM alpine:3\n",
    icon: "Box",
    keywords: ["docker", "container"],
  }),
  t({
    id: "compose",
    label: "Docker Compose",
    category: "DevOps",
    fixedName: "compose.yaml",
    content: "services:\n",
    icon: "Box",
    keywords: ["docker", "compose", "yaml"],
  }),
  t({
    id: "terraform",
    label: "Terraform",
    category: "DevOps",
    fixedName: "main.tf",
    content: "",
    icon: "Cloud",
    keywords: ["tf", "hcl", "infrastructure"],
  }),
  t({
    id: "sh",
    label: "Shell Script",
    category: "DevOps",
    extension: "sh",
    content: "#!/usr/bin/env bash\nset -euo pipefail\n\n",
    executable: true,
    icon: "Terminal",
    keywords: ["bash", "zsh", "script"],
  }),
  t({
    id: "makefile",
    label: "Makefile",
    category: "DevOps",
    fixedName: "Makefile",
    content: ".PHONY: all\n\nall:\n",
    icon: "Hammer",
    keywords: ["make", "build"],
  }),

  // Git
  t({
    id: "gitignore",
    label: ".gitignore",
    category: "Git",
    fixedName: ".gitignore",
    content: ".DS_Store\nnode_modules/\n.env\n",
    icon: "EyeDisabled",
    keywords: ["git", "ignore"],
  }),
  t({
    id: "gitattributes",
    label: ".gitattributes",
    category: "Git",
    fixedName: ".gitattributes",
    content: "* text=auto\n",
    icon: "Tag",
    keywords: ["git"],
  }),
  t({
    id: "gitkeep",
    label: ".gitkeep",
    category: "Git",
    fixedName: ".gitkeep",
    content: "",
    icon: "Pin",
    keywords: ["git", "empty folder"],
  }),

  // Docs
  t({
    id: "readme",
    label: "README",
    category: "Docs",
    fixedName: "README.md",
    content: "# {{folder}}\n\n",
    icon: "Book",
    keywords: ["readme", "docs"],
  }),
  t({
    id: "changelog",
    label: "CHANGELOG",
    category: "Docs",
    fixedName: "CHANGELOG.md",
    content: "# Changelog\n\n## [Unreleased]\n\n",
    icon: "Clock",
    keywords: ["changes", "release notes"],
  }),
  t({
    id: "license",
    label: "LICENSE (MIT)",
    category: "Docs",
    fixedName: "LICENSE",
    content:
      'MIT License\n\nCopyright (c) {{year}}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n',
    icon: "Document",
    keywords: ["mit", "license", "legal"],
  }),

  // Database
  t({
    id: "sql",
    label: "SQL",
    category: "Database",
    extension: "sql",
    content: "",
    icon: "HardDrive",
    keywords: ["database", "query"],
  }),
];

const EXTENSION_RE = /^[a-z0-9][a-z0-9_+-]{0,15}$/;

/** Parses the "Extra File Types" preference into empty templates, skipping ones that already exist. */
export function customTemplates(
  raw: string | undefined,
  existing: readonly FileTemplate[] = BUILT_IN_TEMPLATES,
): FileTemplate[] {
  if (!raw) {
    return [];
  }
  const taken = new Set(existing.map((tpl) => tpl.extension).filter(Boolean));
  const result: FileTemplate[] = [];
  for (const part of raw.split(",")) {
    const ext = part.trim().replace(/^\./, "").toLowerCase();
    if (!EXTENSION_RE.test(ext) || taken.has(ext)) {
      continue;
    }
    taken.add(ext);
    result.push({
      id: `custom-${ext}`,
      label: `.${ext}`,
      category: "Custom",
      extension: ext,
      content: "",
      icon: "Document",
    });
  }
  return result;
}

/** Built-in templates, then the user's own templates, then empty types from the Extra File Types preference. */
export function allTemplates(customExtensions?: string, userTemplates: readonly FileTemplate[] = []): FileTemplate[] {
  const base = [...BUILT_IN_TEMPLATES, ...userTemplates];
  return [...base, ...customTemplates(customExtensions, base)];
}

export function findTemplate(templates: readonly FileTemplate[], id: string): FileTemplate | undefined {
  return templates.find((tpl) => tpl.id === id);
}

/**
 * Matches a typed filename to a template: exact names first (Dockerfile, .gitignore, README.md),
 * then the extension. Returns undefined for an unknown extension or no extension.
 */
export function matchTemplateForName(templates: readonly FileTemplate[], name: string): FileTemplate | undefined {
  const lower = name.toLowerCase();
  const exact = templates.find((tpl) => tpl.fixedName?.toLowerCase() === lower);
  if (exact) {
    return exact;
  }
  const ext = extensionOf(name);
  if (!ext) {
    return undefined;
  }
  if (ext === "yml") {
    return templates.find((tpl) => tpl.extension === "yaml");
  }
  return templates.find((tpl) => tpl.extension === ext);
}

/** The filename a template gets when the user doesn't type one. */
export function defaultNameFor(template: FileTemplate, baseName: string): string {
  if (template.fixedName) {
    return template.fixedName;
  }
  return template.extension ? `${baseName}.${template.extension}` : baseName;
}

/** Short subtitle: ".ts" for extension templates, the exact name for fixed ones. */
export function templateHint(template: FileTemplate): string {
  if (template.fixedName) {
    return template.fixedName;
  }
  return template.extension ? `.${template.extension}` : "no extension";
}
