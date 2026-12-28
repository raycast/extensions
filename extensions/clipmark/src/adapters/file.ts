import { homedir } from "node:os";
import { basename, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { Link } from "../link";

export function fileLink(path: string, app: string, base?: string, kind: "file" | "folder" = "file"): Link {
  const root = base?.replace(/^~(?=\/|$)/, homedir()) || homedir();
  const filename = basename(path) || "/";
  const relativePath = relative(root, path) || ".";
  return {
    kind,
    title: filename,
    app,
    filename,
    absolutePath: path,
    relativePath,
    relativeUrl: relativePath.split("/").map(encodeURIComponent).join("/"),
    url: pathToFileURL(path).href,
  };
}
