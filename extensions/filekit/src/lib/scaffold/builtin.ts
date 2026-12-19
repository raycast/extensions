import type { Scaffold } from "./types";

const gitignoreNode = "node_modules/\ndist/\ncoverage/\n.env\n.DS_Store\n";

export const BUILT_IN_SCAFFOLDS: readonly Scaffold[] = [
  {
    id: "node-ts",
    name: "Node.js + TypeScript",
    description: "package.json, tsconfig, src/index.ts",
    git: true,
    builtIn: true,
    files: [
      {
        path: "package.json",
        content:
          '{\n  "name": "{{slug}}",\n  "version": "0.1.0",\n  "private": true,\n  "type": "module",\n  "scripts": {\n    "build": "tsc",\n    "start": "node dist/index.js"\n  }\n}\n',
      },
      {
        path: "tsconfig.json",
        content:
          '{\n  "compilerOptions": {\n    "target": "ES2022",\n    "module": "NodeNext",\n    "moduleResolution": "NodeNext",\n    "outDir": "dist",\n    "rootDir": "src",\n    "strict": true,\n    "skipLibCheck": true\n  },\n  "include": ["src"]\n}\n',
      },
      { path: "src/index.ts", content: 'console.log("Hello from {{project}}");\n' },
      { path: "README.md", content: "# {{project}}\n\n```sh\nnpm install\nnpm run build && npm start\n```\n" },
      { path: ".gitignore", content: gitignoreNode },
    ],
  },
  {
    id: "python",
    name: "Python Package",
    description: "pyproject.toml, package and tests",
    git: true,
    builtIn: true,
    files: [
      {
        path: "pyproject.toml",
        content:
          '[project]\nname = "{{slug}}"\nversion = "0.1.0"\nrequires-python = ">=3.10"\n\n[build-system]\nrequires = ["hatchling"]\nbuild-backend = "hatchling.build"\n',
      },
      { path: "src/{{module}}/__init__.py", content: '"""{{project}}."""\n\n__version__ = "0.1.0"\n' },
      { path: "tests/test_basic.py", content: "def test_truth() -> None:\n    assert True\n" },
      { path: "README.md", content: "# {{project}}\n" },
      { path: ".gitignore", content: "__pycache__/\n*.pyc\n.venv/\ndist/\n.DS_Store\n" },
    ],
  },
  {
    id: "website",
    name: "Static Website",
    description: "index.html, styles and script",
    builtIn: true,
    files: [
      {
        path: "index.html",
        content:
          '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>{{project}}</title>\n    <link rel="stylesheet" href="css/style.css" />\n  </head>\n  <body>\n    <h1>{{project}}</h1>\n    <script src="js/main.js"></script>\n  </body>\n</html>\n',
      },
      { path: "css/style.css", content: "body {\n  font-family: system-ui, sans-serif;\n  margin: 2rem;\n}\n" },
      { path: "js/main.js", content: "" },
    ],
    folders: ["images"],
  },
  {
    id: "go",
    name: "Go Module",
    description: "go.mod and main.go",
    git: true,
    builtIn: true,
    files: [
      { path: "go.mod", content: "module {{slug}}\n\ngo 1.23\n" },
      {
        path: "main.go",
        content: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello from {{project}}")\n}\n',
      },
      { path: ".gitignore", content: "/{{slug}}\n.DS_Store\n" },
    ],
  },
  {
    id: "shell-tool",
    name: "Shell Script Tool",
    description: "An executable bash script with a README",
    builtIn: true,
    files: [
      {
        path: "{{slug}}.sh",
        content: '#!/usr/bin/env bash\nset -euo pipefail\n\nmain() {\n  echo "{{project}}"\n}\n\nmain "$@"\n',
        executable: true,
      },
      { path: "README.md", content: "# {{project}}\n\n```sh\n./{{slug}}.sh\n```\n" },
    ],
  },
  {
    id: "notes",
    name: "Notes Folder",
    description: "Inbox, projects and an index",
    builtIn: true,
    files: [{ path: "Index.md", content: "# {{project}}\n\nCreated {{date}}.\n\n- [[Inbox]]\n- [[Projects]]\n" }],
    folders: ["Inbox", "Projects", "Archive"],
  },
];
