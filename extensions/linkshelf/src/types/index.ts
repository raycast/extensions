export interface Collection {
  id: string;
  name: string;
  count: number;
}

export interface Bookmark {
  id: string;
  url: string;
  title: string;
  description: string;
  tags: string[];
  collection: { id: string; name: string } | null;
  createdAt: string;
}
export interface SaveInput {
  url: string;
  title?: string;
  description?: string;
  tags?: string[];
  collectionId?: string;
}
