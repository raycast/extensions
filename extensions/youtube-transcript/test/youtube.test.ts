import assert from "node:assert/strict";
import { test } from "node:test";
import * as yt from "../src/youtube.ts";

const ID = "aircAruvnKk";

test("finds the ID in every link form", () => {
  for (const link of [
    `https://www.youtube.com/watch?v=${ID}&t=30s`,
    `https://www.youtube.com/watch?list=PL123&v=${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://m.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `youtube.com/watch?v=${ID}`,
    ` https://music.youtube.com/watch?v=${ID}\n`,
  ])
    assert.equal(yt.videoIdFromLink(link), ID, link);
});

test("ignores text that is not a video link", () => {
  for (const text of [
    "",
    "hello-world",
    "https://example.com/watch?v=" + ID,
    "https://www.youtube.com/@jawed",
    `see https://youtu.be/${ID}`,
  ])
    assert.equal(yt.videoIdFromLink(text), undefined, text);
  assert.equal(yt.videoIdFromInput(ID), ID);
});

test("picks the first preferred language, then falls back to the default", () => {
  const video = videoWith("de", "en-GB");
  assert.equal(yt.pickTrack(video, ["en"]), video.tracks[1]);
  assert.equal(yt.pickTrack(video, ["ja", "en-US"]), video.tracks[1]);
  assert.equal(yt.pickTrack(video, ["ja"]), video.defaultTrack);
});

test("formats times", () => {
  assert.equal(yt.clock(65_000), "1:05");
  assert.equal(yt.clock(3_725_000), "1:02:05");
  assert.equal(yt.toSrt([{ start: 3_725_042, end: 3_726_000, text: "hi" }]), "1\n01:02:05,042 --> 01:02:06,000\nhi\n");
});

const panel = (lines: [seconds: number, text: string][]) => ({
  content: {
    engagementPanelSectionListRenderer: {
      content: {
        sectionListRenderer: {
          contents: lines.map(([startTimeSeconds, simpleText]) => ({
            itemSectionRenderer: {
              contents: [
                {
                  macroMarkersPanelItemViewModel: {
                    item: { timelineItemViewModel: { contentItems: [{ transcriptSegmentViewModel: { simpleText } }] } },
                    onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds } } },
                  },
                },
              ],
            },
          })),
        },
      },
    },
  },
});

test("reads transcript lines and drops blank ones", () => {
  const segments = yt.parseTranscriptPanel(
    panel([
      [0.1, "two  words\nhere"],
      [1.5, " "],
      [1.7, "next"],
      [9, "after a pause"],
    ]),
  );
  assert.deepEqual(segments, [
    { start: 100, end: 1700, text: "two words here" },
    { start: 1700, end: 3700, text: "next" },
    { start: 9000, end: 11000, text: "after a pause" },
  ]);
  assert.equal(yt.toText(segments), "two words here next\n\nafter a pause");
  assert.throws(() => yt.parseTranscriptPanel({}), /empty/);
});

const videoWith = (...languages: string[]) => {
  const tracks = languages.map((language) => ({ id: language, language, name: language, generated: false }));
  return { id: ID, title: "", channel: "", tracks, defaultTrack: tracks[0] };
};

test("asks YouTube for the language and rejects a substitute", async (t) => {
  const captions: Record<string, string> = { en: "hello", de: "hallo" };
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.params, "qgkPCgthaXJjQXJ1dm5LaxgB"); // captured from YouTube's website
    asked.push(body.context.client.hl);
    return Response.json(panel([[0, captions[body.context.client.hl] ?? captions.en]]));
  });
  const video = videoWith("en", "de", "tlh");
  const [en, de, klingon] = video.tracks;

  assert.equal((await yt.fetchSegments(video, en))[0].text, "hello");
  assert.deepEqual(asked, ["en"]);
  assert.equal((await yt.fetchSegments(video, de))[0].text, "hallo");
  await assert.rejects(yt.fetchSegments(video, klingon), /did not return this language/);
});

test("checks default captions that have a custom name", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(panel([[0, "hola"]])));
  const video = videoWith("en", "es");
  video.tracks[0].id = ".en.nP7-2PuUl7o";
  await assert.rejects(yt.fetchSegments(video, video.tracks[0]), /did not return this language/);
  video.tracks.pop();
  assert.equal((await yt.fetchSegments(video, video.tracks[0]))[0].text, "hola");
});

test("retries once when YouTube refuses a transcript request", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++calls === 1 ? new Response("", { status: 400 }) : Response.json(panel([[0, "hello"]])),
  );
  const video = videoWith("en");
  assert.equal((await yt.fetchSegments(video, video.tracks[0]))[0].text, "hello");
});

test("keeps one track for each language, written captions first", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "en", kind: "asr", vssId: "a.en" },
            { languageCode: "en", vssId: ".en" },
            { languageCode: "de", kind: "asr", vssId: "a.de" },
          ],
        },
      },
    }),
  );
  const video = await yt.fetchVideo(ID);
  assert.deepEqual(
    video.tracks.map(({ id }) => id),
    [".en", "a.de"],
  );
  assert.equal(video.defaultTrack.id, ".en");
});

test("lists regional versions of a language as one", async (t) => {
  const track = (languageCode: string, name: string) => ({ languageCode, name: { simpleText: name } });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            track("de-DE", "German (Germany)"),
            track("pt-BR", "Portuguese (Brazil)"),
            track("pt", "Portuguese"),
          ],
        },
      },
    }),
  );
  const video = await yt.fetchVideo(ID);
  assert.deepEqual(
    video.tracks.map(({ name }) => name),
    ["German (Germany)", "Portuguese"],
  );
  assert.equal(yt.pickTrack(video, ["pt-PT"]).name, "Portuguese");
});

test("defaults to the original language of a dubbed video", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "ar", kind: "asr" },
            { languageCode: "es", kind: "asr" },
          ],
          audioTracks: [{ captionTrackIndices: [0, 1] }, { captionTrackIndices: [1, 0] }],
          defaultAudioTrackIndex: 1,
        },
      },
    }),
  );
  assert.equal((await yt.fetchVideo(ID)).defaultTrack.language, "es");
});

test("tells a block apart from a problem with the video", async (t) => {
  let reply = () => new Response("", { status: 429 });
  t.mock.method(globalThis, "fetch", async (url: string) =>
    String(url).includes("/watch?") ? new Response('"INNERTUBE_API_KEY": "k"') : reply(),
  );
  const refuse = (reason: string) => () => Response.json({ playabilityStatus: { status: "LOGIN_REQUIRED", reason } });
  const video = videoWith("en");

  await assert.rejects(yt.fetchSegments(video, video.tracks[0]), yt.BlockedError);
  await assert.rejects(yt.fetchVideo(ID), yt.BlockedError);
  reply = refuse("Sign in to confirm you’re not a bot");
  await assert.rejects(yt.fetchVideo(ID), yt.BlockedError);
  reply = refuse("Sign in to confirm your age");
  await assert.rejects(yt.fetchVideo(ID), (error) => !(error instanceof yt.BlockedError));
});
