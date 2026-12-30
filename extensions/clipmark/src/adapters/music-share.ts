import { LinkingError } from "../link";
import { readWindow } from "./accessibility";

// Song > Share targets the selection. The player's More menu targets Now Playing.
// Neither menu can safely substitute for the other.
const shareScript = String.raw`
  const music = Application(argv[0]);
  const playing = argv[1] === "playing";
  function sameTrack() {
    const selection = music.selection();
    const rows = selection == null ? [] : Array.isArray(selection) ? selection : [selection];
    if (rows.length !== (playing ? 0 : 1)) return false;
    const track = playing ? music.currentTrack() : rows[0];
    return track && track.persistentID() === argv[2];
  }

  function playerButton() {
    const queue = [window];
    for (let i = 0; queue.length && i < 160; i++) {
      const node = queue.shift();
      const role = text(node, "AXRole");
      if (["AXButton", "AXMenuButton", "AXPopUpButton"].includes(role)) {
        const id = text(node, "AXIdentifier");
        if (id === "Music.nowPlaying.contextMenu" || id === "AX_PLAYER_MORE_BUTTON") return node;
      } else if (["AXWindow", "AXToolbar", "AXGroup", "AXSplitGroup", "AXLayoutArea"].includes(role)) {
        queue.push(...children(node));
      }
    }
    return null;
  }

  function menuOf(node) {
    return children(node).find(child => text(child, "AXRole") === "AXMenu");
  }
  function command(menu, label) {
    return children(menu).find(entry => {
      if (text(entry, "AXRole") !== "AXMenuItem" || !label.test(text(entry, "AXTitle").trim())) return false;
      const enabled = attribute(entry, "AXEnabled");
      return enabled && ObjC.unwrap(enabled);
    });
  }
  function waitFor(get) {
    for (let i = 0; i < 15; i++) {
      const result = get();
      if (result) return result;
      delay(0.04);
    }
  }

  const root = playing ? playerButton() : children(attribute(app, "AXMenuBar")).find(
    top => /^(Song|Titel|歌曲)$/i.test(text(top, "AXTitle"))
  );
  if (!root) return null;
  if (!sameTrack()) return { changed: true };
  const parent = playing && attribute(root, "AXParent");
  let menu, submenu, result;
  try {
    if (!press(root, 0.4)) return null;
    // In the full player the menu is a sibling of the More button, not its child.
    menu = waitFor(() => menuOf(root) || (parent && menuOf(parent)));
    if (!menu) return null;
    const share = waitFor(() => command(menu, /^(Share( Song)?|Teilen|Titel teilen|分享|共享|分享歌曲|共享歌曲)(…|\.{3})?$/i));
    if (!share || !menuOf(share) || !press(share, 0.4)) return null;
    const copy = waitFor(() => {
      submenu = menuOf(share);
      return command(submenu, /^(Copy (Song )?Link|Link kopieren|拷贝链接|复制链接|拷貝連結|複製連結)$/i);
    });
    if (!copy) return null;
    result = withTemporaryClipboard(() => press(copy, 0.4), board => {
      for (const type of ["public.url", "com.apple.Music.itms", "public.utf8-plain-text"]) {
        const value = ObjC.unwrap(board.stringForType($(type)));
        if (typeof value !== "string") continue;
        const url = value.trim();
        if (/^https:\/\/music\.apple\.com\/\S+$/i.test(url)) return { url };
      }
      return { url: "" };
    });
  } finally {
    if (submenu) $.AXUIElementPerformAction(submenu, $("AXCancel"));
    $.AXUIElementPerformAction(menu || root, $("AXCancel"));
  }
  // Music can block Apple events while a menu is tracking.
  if (result && !sameTrack()) return { changed: true };
  return result;
`;

export async function musicShareUrl(id: string, playing: boolean, hasFallback: boolean) {
  if (!/^[\da-f]{16}$/i.test(id)) return;
  const result = await readWindow<{ url?: string; changed?: boolean }>(
    "com.apple.Music",
    shareScript,
    true,
    playing ? "playing" : "selected",
    id,
  ).catch((error) => {
    if (!hasFallback) throw error;
    return null;
  });
  if (result?.changed) throw new LinkingError("The Music track changed. Copy the link again.");
  return result?.url;
}
