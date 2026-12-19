export interface ScaffoldFile {
  /** Relative POSIX path inside the project, e.g. "src/index.ts". */
  path: string;
  content: string;
  executable?: boolean;
}

export interface Scaffold {
  id: string;
  name: string;
  description: string;
  files: ScaffoldFile[];
  /** Empty folders to create. */
  folders?: string[];
  /** Suggest running `git init`. */
  git?: boolean;
  builtIn?: boolean;
}
