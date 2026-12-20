import { Grid } from "@raycast/api";
import { ReactNode } from "react";
import { getBase64SvgUrl } from "../utils/svg";
import { SearchResult } from "../types";

interface KaomojiGridItemProps {
  searchResult: SearchResult;
  actions: ReactNode;
}

export function KaomojiGridItem({ searchResult, actions }: KaomojiGridItemProps) {
  return (
    <Grid.Item
      content={{
        source: {
          dark: getBase64SvgUrl(searchResult.name, true),
          light: getBase64SvgUrl(searchResult.name, false),
        },
      }}
      title={searchResult.description}
      actions={actions}
    />
  );
}
