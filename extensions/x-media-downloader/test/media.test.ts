import { describe, expect, it } from "vitest";

import { describeMedia, filterMedia, toTweetMedia } from "../src/lib/media";

const photo = { type: "image" as const, url: "https://pbs.twimg.com/media/A7EiDWcCYAAZT1D.jpg" };
const png = { type: "image" as const, url: "https://pbs.twimg.com/media/GabcPngId.png" };
const video = { type: "video" as const, url: "https://video.twimg.com/ext_tw_video/1/pu/vid/1920x1080/a.mp4" };
const gif = { type: "gif" as const, url: "https://video.twimg.com/tweet_video/b.mp4" };

describe("toTweetMedia", () => {
  it("requests original-size images and keeps their format", () => {
    expect(toTweetMedia([photo, png])).toEqual([
      { kind: "image", url: "https://pbs.twimg.com/media/A7EiDWcCYAAZT1D?format=jpg&name=orig", extension: "jpg" },
      { kind: "image", url: "https://pbs.twimg.com/media/GabcPngId?format=png&name=orig", extension: "png" },
    ]);
  });

  it("keeps videos and GIFs as mp4 in post order", () => {
    expect(toTweetMedia([video, photo, gif]).map((item) => [item.kind, item.extension])).toEqual([
      ["video", "mp4"],
      ["image", "jpg"],
      ["gif", "mp4"],
    ]);
  });
});

describe("filterMedia", () => {
  const media = toTweetMedia([photo, video, gif]);

  it("keeps everything for all", () => {
    expect(filterMedia(media, "all")).toHaveLength(3);
  });

  it("keeps only images", () => {
    expect(filterMedia(media, "images").map((item) => item.kind)).toEqual(["image"]);
  });

  it("treats GIFs as videos", () => {
    expect(filterMedia(media, "videos").map((item) => item.kind)).toEqual(["video", "gif"]);
  });
});

describe("describeMedia", () => {
  it("names each kind with its count", () => {
    expect(describeMedia(toTweetMedia([photo, png, video]))).toBe("2 images and 1 video");
    expect(describeMedia(toTweetMedia([photo]))).toBe("1 image");
    expect(describeMedia(toTweetMedia([video, gif]))).toBe("2 videos");
  });
});
