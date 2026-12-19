import { Icon } from "@raycast/api";
import { isAnyAudio, isAnyVideo, isEditableImage } from "../../lib/media/kit";
import type { FileAction } from "../file-action-types";
import { MediaInfoView, PhotoInfoView } from "./MediaForms";
import { MediaToolkit } from "./MediaToolkit";

const media = (p: string) => isEditableImage(p) || isAnyVideo(p) || isAnyAudio(p);

/** Media actions for File Actions and Home. */
export function mediaFileActions(): FileAction[] {
  return [
    {
      id: "media-toolkit",
      section: "Convert & Compress",
      title: "Media Toolkit…",
      icon: Icon.Image,
      keywords: ["image", "video", "audio", "crop", "trim", "frames", "watermark", "palette", "exif"],
      applies: (i) => i.folders === 0 && i.paths.every(media),
      view: (p, prefs) => <MediaToolkit paths={p} prefs={prefs} />,
    },
    {
      id: "media-info",
      section: "Convert & Compress",
      title: "Media Info",
      icon: Icon.Info,
      keywords: ["codec", "exif", "duration", "camera"],
      applies: (i) => i.paths.length === 1 && i.folders === 0 && media(i.paths[0]),
      view: (p) => (isEditableImage(p[0]) ? <PhotoInfoView path={p[0]} /> : <MediaInfoView path={p[0]} />),
    },
  ];
}
