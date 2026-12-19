export type TemplateCategory =
  "General" | "Programming" | "Web" | "Config" | "DevOps" | "Git" | "Docs" | "Database" | "Custom";

export const CATEGORY_ORDER: readonly TemplateCategory[] = [
  "General",
  "Programming",
  "Web",
  "Config",
  "DevOps",
  "Git",
  "Docs",
  "Database",
  "Custom",
];

export interface FileTemplate {
  id: string;
  label: string;
  category: TemplateCategory;
  /** Extension without the dot. Absent for exact-name templates such as Dockerfile. */
  extension?: string;
  /** When set, the file always gets this exact name (Dockerfile, .gitignore, README.md). */
  fixedName?: string;
  /** Starter content. Supports {{name}}, {{date}} and {{year}}. */
  content: string;
  executable?: boolean;
  keywords?: string[];
  /** Name of a Raycast `Icon` member. Kept as a string so this module has no Raycast import. */
  icon: string;
}
