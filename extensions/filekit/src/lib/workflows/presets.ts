import { randomUUID } from "node:crypto";
import { DEFAULT_RULES } from "../rename/plan";
import type { Workflow } from "./types";

function wf(name: string, rest: Omit<Workflow, "id" | "name">): Workflow {
  return { id: `workflow-${randomUUID()}`, name, ...rest };
}

/** Ready-made workflows to start from. Each call returns fresh copies with new ids. */
export function workflowPresets(): { description: string; workflow: Workflow }[] {
  return [
    {
      description: "PNG screenshots over 1 MB → JPEG → 1920 px → screenshot-date-n → ~/Pictures/Screenshots",
      workflow: wf("Optimize Screenshots", {
        removeIntermediates: true,
        inputs: [],
        steps: [
          {
            type: "filter",
            filter: { extensions: ["png"], namePattern: "^(Screenshot|Screen Shot|CleanShot)", minBytes: 1_000_000 },
          },
          { type: "convert", conversionId: "image:jpg" },
          { type: "convert", conversionId: "image:resize", maxDimension: 1920 },
          { type: "rename", rules: { ...DEFAULT_RULES, template: "screenshot-{date}-{n}", pad: 2 } },
          { type: "move", destination: "~/Pictures/Screenshots" },
          { type: "copyPaths", format: "path" },
        ],
      }),
    },
    {
      description: "Sort the selected files into folders by type (preview first with Dry Run)",
      workflow: wf("Clean Downloads", {
        removeIntermediates: true,
        inputs: [],
        steps: [{ type: "organize", ruleId: "preset-by-type" }],
      }),
    },
    {
      description: "Markdown → Word, date prefix, then one zip named after your input",
      workflow: wf("Prepare Documents", {
        removeIntermediates: false,
        inputs: [{ key: "package", label: "Archive Name", defaultValue: "Documents" }],
        steps: [
          { type: "convert", conversionId: "doc:docx" },
          { type: "filter", filter: { extensions: ["docx", "pdf", "rtf", "pages"] } },
          { type: "rename", rules: { ...DEFAULT_RULES, prefix: "{date} " } },
          { type: "compress", name: "{input.package} {date}" },
        ],
      }),
    },
    {
      description: "Copy to ~/Backups, zip the copies, and write a SHA256SUMS next to the zip",
      workflow: wf("Developer Backup", {
        removeIntermediates: true,
        inputs: [{ key: "project", label: "Backup Name", defaultValue: "backup" }],
        steps: [
          { type: "copy", destination: "~/Backups/{input.project} {date}" },
          { type: "compress", name: "{input.project} {date}" },
          { type: "checksum" },
        ],
      }),
    },
    {
      description: "1600 px, smaller files, no location or camera metadata",
      workflow: wf("Prepare Images for Web", {
        removeIntermediates: true,
        inputs: [],
        steps: [
          { type: "filter", filter: { kinds: ["Images"] } },
          { type: "convert", conversionId: "image:resize", maxDimension: 1600, parallel: true },
          { type: "convert", conversionId: "image:optimize", parallel: true, onError: "skip" },
          { type: "convert", conversionId: "image:strip-metadata", parallel: true },
        ],
      }),
    },
    {
      description: "Write a TREE.md into each selected folder",
      workflow: wf("Export Project Structure", { removeIntermediates: false, inputs: [], steps: [{ type: "tree" }] }),
    },
    {
      description: "Format JSON and YAML in place (Undo restores), then save YAML copies of JSON files",
      workflow: wf("Process Data Files", {
        removeIntermediates: false,
        inputs: [],
        steps: [
          { type: "filter", filter: { extensions: ["json", "yaml", "yml", "xml"] } },
          { type: "formatData" },
          { type: "convert", conversionId: "data:yaml", when: { extensions: ["json"] } },
        ],
      }),
    },
    {
      description:
        "Give the selected files one name with a counter, such as “Trip 01”, “Trip 02” (preview first with Dry Run)",
      workflow: wf("Batch Rename", {
        removeIntermediates: false,
        inputs: [{ key: "base", label: "New Name", defaultValue: "File" }],
        steps: [{ type: "rename", rules: { ...DEFAULT_RULES, template: "{input.base} {n}", pad: 2 } }],
      }),
    },
    {
      description: "Name photos and videos by the date they were taken and the camera",
      workflow: wf("Rename Photos by Date Taken", {
        removeIntermediates: false,
        inputs: [],
        steps: [
          { type: "filter", filter: { kinds: ["Images", "Video"] } },
          { type: "rename", rules: { ...DEFAULT_RULES, template: "{taken} {camera} {n}", pad: 3 } },
        ],
      }),
    },
    {
      description: "Sync the selected folders into ~/Backups. Replaced files are kept, and Undo reverses it",
      workflow: wf("Back Up Folders", {
        removeIntermediates: false,
        inputs: [],
        steps: [{ type: "sync", destination: "~/Backups", mode: "update" }],
      }),
    },
    {
      description: "Write a README.md into each selected folder",
      workflow: wf("Add README", {
        removeIntermediates: false,
        inputs: [],
        steps: [{ type: "createFile", name: "README.md", content: "# {{folder}}\n" }],
      }),
    },
    {
      description:
        "Save what's on the clipboard (text, a screenshot, a link or a copied file) into the selected folder, or next to the selected files",
      workflow: wf("Save Clipboard Here", {
        removeIntermediates: false,
        inputs: [{ key: "name", label: "File Name", defaultValue: "Clipboard" }],
        steps: [{ type: "createFile", name: "{input.name} {date} {time}", from: "clipboard" }],
      }),
    },
    {
      description: "Start a dated notes file in the selected folder, or next to the selected files",
      workflow: wf("Add Notes for Today", {
        removeIntermediates: false,
        inputs: [{ key: "topic", label: "Topic", defaultValue: "Notes" }],
        steps: [
          {
            type: "createFile",
            name: "{date} {input.topic}.md",
            content: "# {input.topic}\n\n{{folder}}, {{date}}\n\n- ",
          },
        ],
      }),
    },
    {
      description:
        "Make the copy on an external drive match the selected folders. Items you removed are set aside on the drive, not deleted",
      workflow: wf("Mirror to a Drive", {
        removeIntermediates: false,
        inputs: [{ key: "drive", label: "Drive Name", defaultValue: "Backup" }],
        steps: [{ type: "sync", destination: "/Volumes/{input.drive}/Mirror", mode: "mirror" }],
      }),
    },
    {
      description: "Write a TREE.md into each selected folder, sync the folders into ~/Backups, then zip the copies",
      workflow: wf("Back Up and Zip Projects", {
        removeIntermediates: false,
        inputs: [{ key: "name", label: "Archive Name", defaultValue: "Projects" }],
        steps: [
          { type: "tree" },
          { type: "sync", destination: "~/Backups", mode: "update" },
          { type: "compress", name: "{input.name} {date}" },
        ],
      }),
    },
  ];
}

/** The two simplest presets, for the "Add Example Workflows" action. */
export function exampleWorkflows(): Workflow[] {
  const all = workflowPresets();
  return [all[4].workflow, all[5].workflow];
}
