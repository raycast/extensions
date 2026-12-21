import { Color, Image } from "@raycast/api";
import { Channel, Source } from "./stories";

export const palette = {
  pain: { light: "#bb4914", dark: "#ff9d71" },
  switching: { light: "#007965", dark: "#76dcc0" },
  repos: { light: "#6946b9", dark: "#bcacff" },
  launches: { light: "#945c05", dark: "#f7cb76" },
  requests: { light: "#225fb7", dark: "#92beff" },
} satisfies Record<Channel, Color.Dynamic>;

export function channelTile(channel: Channel): Image {
  return {
    source: {
      light: `channels/${channel}-light.png`,
      dark: `channels/${channel}-dark.png`,
    },
  };
}

export function glyph(channel: Channel): Image {
  return { source: `icons/${channel}.png`, tintColor: palette[channel] };
}

export const sourceIcons: Record<Source, Image> = {
  Reddit: { source: "sources/reddit.png" },
  X: { source: "sources/x.png", tintColor: Color.SecondaryText },
  GitHub: { source: "sources/github.png", tintColor: Color.PrimaryText },
  "Product Hunt": {
    source: "sources/product-hunt.png",
    tintColor: palette.launches,
  },
};
