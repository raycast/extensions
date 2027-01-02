// The parts of motif's `--json` output the extension reads. motif's own
// definitions live in src/shared/types.ts, at the root of this repository.

/** What search results and shortlist items both say about a component. */
interface ComponentSummary {
  name: string;
  /** The library's display name. Its source id is the first segment of the component's id. */
  library: string;
  description: string | null;
  framework: string;
  license: string | null;
  licenseRestricted: boolean;
  engines: string[];
  upstreamUrl: string | null;
  /** Animated clip (GIF or WebP). Views play one at a time. */
  preview: string | null;
  /** Still image: a frame of the clip, or a thumbnail that Motif.app rendered. */
  poster: string | null;
}

/** One component as the views show it, wherever it came from. */
export interface Card extends ComponentSummary {
  id: string;
  /** False when a shortlist names a component that is no longer in the index. */
  available: boolean;
  /** Other records from the same library with the same name and framework. */
  copies?: string[];
  favourite: boolean;
  /** A page where the component runs. Unknown (undefined) for shortlist items. */
  demoUrl?: string | null;
}

/** One hit of `motif search`. */
export interface SearchResult extends ComponentSummary {
  id: string;
  copies: string[];
  favourite: boolean;
  demoUrl: string | null;
}

export interface SearchResponse {
  total: number;
  totalIsLowerBound: boolean;
  results: SearchResult[];
}

/** `motif categories`. Copies of one component count once. */
export interface CategoryCounts {
  sources: { id: string; name: string; count: number; dye?: string | null }[];
  categories: { sourceId: string; category: string; count: number }[];
  /** Largest first. Missing from engines that predate it. */
  frameworks?: { framework: string; count: number }[];
}

export interface ShortlistItem extends ComponentSummary {
  position: number;
  componentId: string;
  /** Why the agent proposed it. */
  reason: string | null;
  available: boolean;
}

export interface Shortlist {
  id: number;
  task: string | null;
  createdBy: "agent" | "user";
  origin: "proposal" | "agent-choice" | "user";
  status: "pending" | "picked" | "rejected";
  pickedComponentId: string | null;
  decidedBy: "agent" | "user" | null;
  note: string | null;
  agent: string | null;
  project: string | null;
  createdAt: string;
  decidedAt: string | null;
  items: ShortlistItem[];
}

/** `motif inspect`, in its concise form. */
export interface InspectResponse {
  description: string | null;
  framework: { value: string };
  language: string;
  styling: string[];
  license: { restrictions?: string[] } | null;
  licenseGuidance: string;
  animation: { engines: string[] } | null;
  dependencies: { runtime: { name: string }[]; registry: string[] };
  tags: { value: string }[];
  variants: { label: string }[];
  api: { exports: { name: string }[] };
  preview: string | null;
  poster: string | null;
  favourite: boolean;
  demoUrl: string | null;
}

/** One library of `motif catalog`. */
export interface CatalogEntry {
  id: string;
  name: string;
  repository: string;
  description: string;
  frameworks: string[];
  license: string;
  stars: number;
  website: string;
  note?: string | null;
  dye?: string | null;
  installed: { sourceId: string; components: number } | null;
}

/** One library of `motif catalog --directory`. */
export interface DirectoryLibrary {
  /** `@name`, which `motif add` accepts. */
  name: string;
  description: string;
  website: string | null;
  components: number | null;
  installed: boolean;
}

/** `motif add`. */
export interface AddResult {
  source: { id: string; name: string; componentCount: number };
  index: { total: number } | null;
  warnings: string[];
}

/** `motif fav list`. */
export interface Favourite {
  componentId: string;
}

/** `motif source`. */
export interface SourceResponse {
  licenseGuidance: string;
  files: { label: string; content?: string | null; truncated?: boolean }[];
}

export const cardFromResult = (result: SearchResult): Card => ({ ...result, available: true });
export const cardFromItem = (item: ShortlistItem, favourite = false): Card => ({
  ...item,
  id: item.componentId,
  favourite,
});
export const sourceIdOf = (componentId: string) => componentId.split("/")[0];
