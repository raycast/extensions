import type { ItemDefinition } from "./learning-item";

export interface SuggestionTarget {
  type: "EXAMPLE" | "DEFINITION" | "TRANSLATION" | "DEFINITION_TEXT";
  definitionIndex?: number;
}

export interface SuggestionRequest {
  text: string;
  comment?: string;
  imageUrl?: string;
  definitions?: ItemDefinition[];
  groupIds?: string[];
  maxDefinitions?: number;
  suggestionTarget?: SuggestionTarget;
}

export interface SuggestionResponse {
  text: string;
  comment?: string;
  imageUrl?: string;
  definitions?: ItemDefinition[];
  groupIds?: string[];
}
