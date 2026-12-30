import os from "node:os";
import { FolderBrowser } from "./components/FolderBrowser";

/** Browse from the home folder to a project and open its OpenCode config. */
export default function Command() {
  return <FolderBrowser dir={os.homedir()} />;
}
