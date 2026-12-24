import { getSegments, preferredLanguages } from "../input";
import { fetchVideo, pickTrack, toText, toTimestampedText, videoIdFromInput } from "../youtube";

type Input = {
  /** The YouTube link or 11-character video ID */
  video: string;
  /** The language code of the captions, such as "en". Leave it out unless the user asks for a language. */
  language?: string;
  /** Set to true to start each line with its time, for quoting or finding a moment in the video */
  timestamps?: boolean;
};

/** Gets what is said in a YouTube video, to summarize it, quote it or answer questions about it. */
export default async function tool({ video: link, language, timestamps }: Input) {
  const id = videoIdFromInput(link);
  if (!id) throw new Error("That is not a YouTube video link");
  const video = await fetchVideo(id);
  const track = pickTrack(video, language ? [language] : preferredLanguages());
  const segments = await getSegments(video, track);
  return {
    title: video.title,
    channel: video.channel,
    captions: track.name,
    availableLanguages: video.tracks.map((other) => other.language),
    transcript: timestamps ? toTimestampedText(segments) : toText(segments),
  };
}
