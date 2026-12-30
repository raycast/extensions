import { parse } from "node:path";
import { linkingUrl } from "../deeplink";
import { Link, LinkingError } from "../link";
import { readApplication, runOSA } from "./automation";

const bundleId = "com.apple.Photos";

type Photo = { id: string; filename: string; taken: number | null };

function isPhoto(value: unknown): value is Photo {
  if (!value || typeof value !== "object") return false;
  const { id, filename, taken } = value as Partial<Photo>;
  return (
    typeof id === "string" &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}(?:\/L\d+\/\d+)?$/i.test(id) &&
    typeof filename === "string" &&
    !!filename.trim() &&
    filename.length <= 1024 &&
    !/[\0/]/.test(filename) &&
    (taken === null || Number.isSafeInteger(taken))
  );
}

export async function photoLinks(includeTitle = true): Promise<Link[]> {
  const items = await readApplication<(Photo & { title: string })[]>(
    bundleId,
    // In single-photo view, Photos can return an album reference that fails with -1728.
    // Resolve the media item's own ID against the library instead.
    String.raw`function optional(read) {
      try { return read(); } catch (error) {
        if (error.errorNumber === -1743 || error.number === -1743) throw error;
        return null;
      }
    }
    return (app.selection() || []).map(selected => {
      const ref = Automation.getDisplayString(selected).match(/\.mediaItems\.byId\("([^"]+)"\)/);
      const item = ref ? app.mediaItems.byId(ref[1]) : selected;
      const taken = optional(() => item.date().getTime());
      return {
        id: item.id(),
        filename: item.filename(),
        title: ${includeTitle} ? optional(() => item.name()) || "" : "",
        taken: Number.isFinite(taken) ? taken : null
      };
    });`,
  );
  if (!items.length) throw new LinkingError("Select a photo or video in Photos first.");
  return items.map(({ title, ...photo }) => {
    if (!isPhoto(photo)) throw new LinkingError("Photos did not provide a usable ID or filename for an item.");
    const { filename } = photo;
    return {
      kind: "photo",
      app: "Photos",
      title: title.trim() || filename,
      filename,
      url: `photos://asset?identifier=${photo.id.split("/", 1)[0]}`,
      raycastUrl: linkingUrl({ kind: "photo", ...photo }),
      searchUrl: `photos-navigation://search?searchTerm=${encodeURIComponent(parse(filename).name)}`,
    };
  });
}

// Other Macs can assign different IDs. Only reveal a search result when both metadata fields match uniquely.
const revealScript = `
function run(argv) {
  const app = Application(argv[0]);
  const photo = JSON.parse(argv[1]);
  app.activate();
  let target;
  try {
    const local = app.mediaItems.byId(photo.id);
    if (local.exists()) target = local;
  } catch (error) {
    if (error.errorNumber !== -1728 && error.number !== -1728) throw error;
  }
  if (!target) {
    if (photo.taken === null) return "missing";
    const matches = (app.search({ for: argv[2] }) || []).filter(item => {
      if (item.filename() !== photo.filename) return false;
      const date = item.date();
      return date && date.getTime() === photo.taken;
    });
    if (!matches.length) return "missing";
    if (matches.length > 1) return "ambiguous";
    target = matches[0];
  }
  app.spotlight(target);
  return "opened";
}`;

export async function openPhoto(photo: unknown) {
  if (!isPhoto(photo)) throw new LinkingError("Copy a Mac photo link from Clipmark first.");
  const { id, filename, taken } = photo;
  const status = await runOSA(
    "JavaScript",
    revealScript,
    bundleId,
    JSON.stringify({ id, filename, taken }),
    parse(filename).name,
  );
  if (status === "ambiguous") throw new LinkingError("Multiple photos match this link. Search by filename in Photos.");
  if (status !== "opened") throw new LinkingError("Photo not found. Check the open library and iCloud sync.");
}
