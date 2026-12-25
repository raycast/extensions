import { List } from "@raycast/api";
import { ReactNode } from "react";
import { SearchResult } from "../types";

interface KaomojiListItemProps {
  searchResult: SearchResult;
  actions: ReactNode;
}

export function KaomojiListItem({ searchResult, actions }: KaomojiListItemProps) {
  return <List.Item title={searchResult.name} accessories={[{ text: searchResult.description }]} actions={actions} />;
}
