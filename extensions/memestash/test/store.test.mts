import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  changeManifest,
  detectImageType,
  download,
  fullGiphyUrl,
  isPostUrl,
  isVideo,
  loadManifest,
  pickSource,
  saveMeme,
  sha256,
} from "../src/lib/store.ts";

// Smallest valid GIF89a and PNG files. The store checks magic bytes, not extensions.
const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function newLibrary() {
  const folder = await mkdtemp(join(tmpdir(), "memestash-"));
  return { folder, thumbnails: `${folder}-thumbs` };
}

const index = async (folder: string) =>
  JSON.parse(await readFile(join(folder, "index.json"), "utf8"));

function ffmpeg(...args: string[]): boolean {
  try {
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
    return true;
  } catch {
    return false;
  }
}

test("pickSource prefers the <img> URL, so a browser 'Copy Image' keeps the GIF animation", () => {
  // Chrome puts a static bitmap, the page HTML, and sometimes a temp file on the clipboard.
  assert.deepEqual(
    pickSource({
      text: "",
      file: "/var/folders/x/clipboard.png",
      html: `<meta charset="utf-8"><img src="https://media.example.com/cat.gif?a=1&amp;b=2" alt="cat">`,
    }),
    {
      kind: "url",
      url: "https://media.example.com/cat.gif?a=1&b=2",
      fallback: { kind: "file", path: "/var/folders/x/clipboard.png" },
    },
  );
  assert.deepEqual(
    pickSource({ html: `<img src="https://media.example.com/cat.gif">` }),
    {
      kind: "url",
      url: "https://media.example.com/cat.gif",
      fallback: { kind: "raw-image" },
    },
  );
  assert.deepEqual(
    pickSource({ file: "file:///Users/me/My%20Memes/dance.gif" }),
    {
      kind: "file",
      path: "/Users/me/My Memes/dance.gif",
    },
  );
  assert.deepEqual(pickSource({ text: "  https://x.com/a/status/123 \n" }), {
    kind: "url",
    url: "https://x.com/a/status/123",
  });
  // A PDF, a TIFF (macOS also copies its bitmap), or a sentence uses the raw bitmap.
  assert.deepEqual(pickSource({ file: "/Users/me/report.pdf" }), {
    kind: "raw-image",
  });
  assert.deepEqual(pickSource({ file: "/Users/me/scan.tiff" }), {
    kind: "raw-image",
  });
  assert.deepEqual(pickSource({ text: "look https://x.com/a.gif" }), {
    kind: "raw-image",
  });
});

test("saveMeme keeps an existing MemeStash index and skips images it already has", async () => {
  const { folder, thumbnails } = await newLibrary();
  // An index written by MemeStash 1.0, which had no sourceHash or use counts.
  await writeFile(join(folder, "Cat.gif"), GIF);
  const old = {
    version: 1,
    items: {
      [sha256(GIF)]: {
        file: "Cat.gif",
        name: "Cat",
        keywords: ["cat", "typing"],
        w: 1,
        h: 1,
        bytes: GIF.length,
        updatedAt: "2026-09-10T00:00:00.000Z",
      },
    },
  };
  await writeFile(join(folder, "index.json"), JSON.stringify(old));

  const again = await saveMeme({
    folder,
    thumbnails,
    data: GIF,
    fileName: "x.gif",
  });
  assert.equal(again.duplicate, true);
  assert.equal(again.entry.name, "Cat");

  const png = await saveMeme({
    folder,
    thumbnails,
    data: PNG,
    fileName: "thumbs-up.png",
  });
  assert.equal(png.duplicate, false);
  assert.equal(png.entry.name, "Thumbs Up");
  assert.equal(png.entry.file, "thumbs-up.png");
  assert.equal(png.id, sha256(PNG));
  // The downloaded name says .gif but the bytes are a PNG: the stored file is .png.
  const other = Buffer.concat([PNG, Buffer.from([1])]);
  const renamed = await saveMeme({
    folder,
    thumbnails,
    data: other,
    fileName: "thumbs-up.gif",
  });
  assert.match(renamed.entry.file, /^thumbs-up-[0-9a-f]{8}\.png$/);

  const saved = await index(folder);
  assert.deepEqual(saved.items[sha256(GIF)], old.items[sha256(GIF)]);
  assert.equal(Object.keys(saved.items).length, 3);
  await assert.rejects(
    saveMeme({ folder, thumbnails, data: Buffer.from("<html>nope</html>") }),
    /not a GIF/,
  );
});

test("a meme deleted in Finder comes back with its name and keywords", async () => {
  const { folder, thumbnails } = await newLibrary();
  const first = await saveMeme({
    folder,
    thumbnails,
    data: GIF,
    fileName: "dance.gif",
  });
  await changeManifest(folder, (manifest) => {
    manifest.items[first.id].keywords = ["back"];
    manifest.items[first.id].useCount = 3;
  });
  await rm(join(folder, first.entry.file));
  const restored = await saveMeme({ folder, thumbnails, data: GIF });
  assert.equal(restored.duplicate, false);
  assert.deepEqual(await readFile(join(folder, restored.entry.file)), GIF);
  assert.deepEqual(
    [restored.entry.name, restored.entry.keywords, restored.entry.useCount],
    ["Dance", ["back"], 3],
  );
  assert.equal(Object.keys((await index(folder)).items).length, 1);
});

test("a converted or compressed meme is found again from the original or the stored bytes", async (t) => {
  const { folder, thumbnails } = await newLibrary();
  const work = await mkdtemp(join(tmpdir(), "media-"));
  const mp4 = join(work, "clip.mp4");
  const big = join(work, "big.gif");
  if (
    !ffmpeg(
      "-f",
      "lavfi",
      "-i",
      "testsrc=duration=1:size=640x360:rate=30",
      "-pix_fmt",
      "yuv420p",
      mp4,
    ) ||
    !ffmpeg(
      "-f",
      "lavfi",
      "-i",
      "testsrc2=duration=1:size=480x270:rate=20",
      "-vf",
      "noise=alls=15:allf=t",
      big,
    )
  ) {
    t.skip("ffmpeg is not installed");
    return;
  }

  // An X "GIF" is an MP4: it is stored as a looping GIF.
  const video = await readFile(mp4);
  assert.equal(isVideo(video), true);
  const fromVideo = await saveMeme({
    folder,
    thumbnails,
    data: video,
    fileName: "clip.mp4",
  });
  const storedGif = await readFile(join(folder, fromVideo.entry.file));
  assert.equal(fromVideo.entry.file, "clip.gif");
  assert.equal(detectImageType(storedGif), "gif");
  assert.ok(storedGif.includes(Buffer.from("NETSCAPE2.0")), "the GIF loops");
  assert.equal(fromVideo.id, sha256(storedGif));
  assert.equal(fromVideo.entry.sourceHash, sha256(video));

  // Saving the same post again, or copying the stored GIF and saving it, adds nothing.
  assert.equal(
    (await saveMeme({ folder, thumbnails, data: video })).duplicate,
    true,
  );
  assert.equal(
    (await saveMeme({ folder, thumbnails, data: storedGif })).duplicate,
    true,
  );

  // A GIF over 1 MB is compressed with gifsicle (when it is installed).
  const original = await readFile(big);
  assert.ok(
    original.length > 1_000_000,
    `test GIF is ${original.length} bytes`,
  );
  const compressed = await saveMeme({
    folder,
    thumbnails,
    data: original,
    fileName: "big.gif",
  });
  const stored = await readFile(join(folder, compressed.entry.file));
  assert.equal(compressed.id, sha256(stored));
  assert.equal(compressed.entry.bytes, stored.length);
  if (stored.length < original.length) {
    assert.equal(compressed.entry.sourceHash, sha256(original));
    // This was the duplicate bug: the stored (compressed) bytes saved again.
    assert.equal(
      (await saveMeme({ folder, thumbnails, data: stored })).duplicate,
      true,
    );
  }
  assert.equal(
    (await saveMeme({ folder, thumbnails, data: original })).duplicate,
    true,
  );
  assert.equal(Object.keys((await index(folder)).items).length, 2);
  await rm(work, { recursive: true });
});

test("saves at the same time keep every entry, and a damaged index is kept as a backup", async () => {
  const { folder, thumbnails } = await newLibrary();
  const images = Array.from({ length: 6 }, (_, i) =>
    Buffer.concat([GIF, Buffer.from([i])]),
  );
  // Each Raycast command runs in its own JavaScript context, like this second copy of the module.
  const other = await import("../src/lib/store.ts?other-command");
  const results = await Promise.all(
    images.map((data, i) =>
      (i % 2 ? other.saveMeme : saveMeme)({
        folder,
        thumbnails,
        data,
        fileName: `meme-${i}.gif`,
      }),
    ),
  );
  assert.deepEqual(
    Object.keys((await index(folder)).items).sort(),
    results.map((r) => r.id).sort(),
  );

  const damaged = '{"version":1,"items":{"abc": {"name": "trunc';
  await writeFile(join(folder, "index.json"), damaged);
  assert.throws(
    () => loadManifest(join(folder, "index.json")),
    /Could not parse/,
  );
  await saveMeme({ folder, thumbnails, data: PNG, fileName: "after.png" });
  const backup = (await readdir(folder)).find((f) =>
    f.startsWith("index.damaged-"),
  );
  assert.ok(backup, "the damaged index is kept as a backup");
  assert.equal(await readFile(join(folder, backup), "utf8"), damaged);
  assert.deepEqual(Object.keys((await index(folder)).items), [sha256(PNG)]);
  assert.ok(
    !(await readdir(folder)).includes(".memestash.lock"),
    "the lock is released",
  );
});

test("download stops a slow server after the time limit", async () => {
  const server = createServer(() => {}); // Never answers.
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as { port: number }).port;
  try {
    await assert.rejects(
      download(`http://127.0.0.1:${port}/slow.gif`, 200),
      /timed out after 0 s/,
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("post links and Giphy links are recognized", async () => {
  assert.equal(
    isPostUrl("https://x.com/someone/status/1850000000000000000?s=20"),
    true,
  );
  assert.equal(isPostUrl("https://twitter.com/someone/status/1"), true);
  assert.equal(
    isPostUrl("https://www.threads.com/@someone/post/DAbc123"),
    true,
  );
  assert.equal(isPostUrl("https://x.com/someone"), false);
  // Threads embeds a 200 px Giphy preview; the save uses the original GIF.
  assert.equal(
    fullGiphyUrl(
      "https://media2.giphy.com/media/v1.Y2lkPTc5/l0HlBO7eyXzSZkJri/200.gif?cid=1&rid=200.gif",
    ),
    "https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif",
  );
  assert.equal(
    fullGiphyUrl(
      "https://giphy.com/gifs/theoffice-the-office-tv-l0HlBO7eyXzSZkJri?utm_source=share",
    ),
    "https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif",
  );
  assert.equal(
    fullGiphyUrl("https://giphy.com/explore/cats"),
    "https://giphy.com/explore/cats",
  );
  assert.equal(
    fullGiphyUrl("https://media.example.com/cat.gif"),
    "https://media.example.com/cat.gif",
  );
});
