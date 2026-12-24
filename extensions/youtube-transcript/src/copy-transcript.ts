import { Clipboard, LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { addToHistory, findVideoId, getSegments, preferredLanguages } from "./input";
import { fetchVideo, pickTrack, toText } from "./youtube";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CopyTranscript }>) {
  try {
    await showToast({ style: Toast.Style.Animated, title: "Getting transcript" });
    const id = await findVideoId(props.arguments.url);
    if (!id) throw new Error("Copy a YouTube link first, or type one after the command");
    const video = await fetchVideo(id);
    const track = pickTrack(video, preferredLanguages());
    await Clipboard.copy(toText(await getSegments(video, track)));
    await addToHistory(video);
    await showHUD(`Copied transcript: ${video.title} (${track.name})`);
  } catch (error) {
    await showFailureToast(error, { title: "Could not get transcript" });
  }
}
