/** Named as in Motif.app. A framework motif could not tell has no name. */
const NAMES: Record<string, string> = {
  react: "React",
  vue: "Vue",
  svelte: "Svelte",
  solid: "Solid",
  angular: "Angular",
  html: "HTML and CSS",
};

export const frameworkName = (framework: string): string | undefined => NAMES[framework];

/**
 * Some libraries ship one component for several frameworks under one name. A
 * list says which is which only when it holds more than one framework.
 */
export const mixesFrameworks = (components: { framework: string }[]): boolean =>
  new Set(components.map(({ framework }) => framework)).size > 1;
