import { Icon } from "@raycast/api";
import { basename } from "node:path";
import { extensionOf } from "../../lib/filesystem/names";
import type { FileAction, SelectionInfo } from "../file-action-types";
import {
  copyGitLink,
  DriftView,
  EnvCompareView,
  ExportContextForm,
  InfraView,
  LogView,
  openRepository,
  ProjectInsightsView,
  ReplaceInProjectForm,
} from "./AdvancedDevViews";

const oneFolder = (i: SelectionInfo) => i.paths.length === 1 && i.folders === 1;
const one = (i: SelectionInfo) => i.paths.length === 1;
const twoFiles = (i: SelectionInfo) => i.paths.length === 2 && i.folders === 0;
const name = (p: string) => basename(p);
const isEnv = (p: string) => /^\.env(\..+)?$|\.env$/.test(name(p));
const isConfig = (p: string) => ["json", "yaml", "yml"].includes(extensionOf(name(p)));
const isInfra = (p: string) => /^(Dockerfile|Containerfile)(\..+)?$|\.dockerfile$|\.tf$|\.ya?ml$/i.test(name(p));
const isLog = (p: string) => /\.(log|jsonl|ndjson|out)$/i.test(name(p));

/** Project-level developer actions. */
export function advancedDevActions(): FileAction[] {
  return [
    {
      id: "export-context",
      section: "Developer Tools",
      title: "Export Project Context…",
      icon: Icon.Document,
      keywords: ["ai", "llm", "claude", "prompt", "codebase", "context"],
      applies: oneFolder,
      view: (p, prefs) => <ExportContextForm root={p[0]} prefs={prefs} />,
    },
    {
      id: "replace-in-files",
      section: "Developer Tools",
      title: "Replace in Files…",
      icon: Icon.Switch,
      keywords: ["find", "replace", "refactor", "regex", "project"],
      view: (p, prefs) => <ReplaceInProjectForm paths={p} prefs={prefs} />,
    },
    {
      id: "project-insights",
      section: "Developer Tools",
      title: "Project Insights",
      icon: Icon.BarChart,
      keywords: ["code", "lines", "statistics", "health", "mermaid", "structure"],
      applies: oneFolder,
      view: (p) => <ProjectInsightsView root={p[0]} />,
    },
    {
      id: "git-link",
      section: "Clipboard",
      title: "Copy Git Link",
      icon: Icon.Link,
      keywords: ["github", "gitlab", "bitbucket", "url", "share"],
      applies: one,
      run: (p) => copyGitLink(p[0], false),
    },
    {
      id: "git-permalink",
      section: "Clipboard",
      title: "Copy Git Permalink",
      icon: Icon.Link,
      keywords: ["github", "gitlab", "commit", "permanent"],
      applies: one,
      run: (p) => copyGitLink(p[0], true),
    },
    {
      id: "open-repo",
      section: "Developer Tools",
      title: "Open Repository in Browser",
      icon: Icon.Globe,
      keywords: ["github", "gitlab", "remote"],
      applies: one,
      run: (p) => openRepository(p[0]),
    },
    {
      id: "compare-env",
      section: "Developer Tools",
      title: "Compare .env Files",
      icon: Icon.Key,
      keywords: ["environment", "variables", "missing"],
      applies: (i) => twoFiles(i) && i.paths.every(isEnv),
      view: (p) => <EnvCompareView paths={p} />,
    },
    {
      id: "config-drift",
      section: "Developer Tools",
      title: "Compare Configurations",
      icon: Icon.Sidebar,
      keywords: ["drift", "json", "yaml", "diff", "structure"],
      applies: (i) => twoFiles(i) && i.paths.every(isConfig),
      view: (p) => <DriftView paths={p} />,
    },
    {
      id: "inspect-infra",
      section: "Developer Tools",
      title: "Inspect Infrastructure File",
      icon: Icon.HardDrive,
      keywords: ["docker", "compose", "kubernetes", "k8s", "terraform"],
      applies: (i) => one(i) && i.folders === 0 && isInfra(i.paths[0]),
      view: (p) => <InfraView path={p[0]} />,
    },
    {
      id: "analyze-log",
      section: "Developer Tools",
      title: "Analyze Log",
      icon: Icon.LineChart,
      keywords: ["errors", "levels", "timeline", "jsonl"],
      applies: (i) => one(i) && i.folders === 0 && isLog(i.paths[0]),
      view: (p, prefs) => <LogView path={p[0]} prefs={prefs} />,
    },
  ];
}
