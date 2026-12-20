export interface SearchResult {
  id: string;
  name: string;
  description: string;
  category: string;
}

export interface KaomojiUsage extends SearchResult {
  count: number;
  lastUsed: number;
}
