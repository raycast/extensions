import { Color, Icon, Image } from "@raycast/api";

export * from "./text.ts";

export function conversationIcon(c: { type: string; name: string }): Image.ImageLike {
  if (c.name === "Note to Self") return { source: Icon.Bookmark, tintColor: Color.Blue };
  return c.type === "group"
    ? { source: Icon.TwoPeople, tintColor: Color.Blue }
    : { source: Icon.Person, tintColor: Color.Blue };
}
