import { LinkingError } from "../link";
import { readApplication, runOSA } from "./automation";

const mail = "com.apple.mail";

const exportMessage = String.raw`
  ObjC.import("Foundation");
  function run(argv) {
    const app = Application(argv[0]);
    const items = app.running() && app.selection();
    if (!items || items.length !== 1 || items[0].id() !== Number(argv[1])) return "changed";
    const message = items[0];
    const source = message.source();
    if (!source || message.mailAttachments().some(item => !item.downloaded())) return "missing";

    // Mail can expose raw MIME bytes as Latin-1 text, including UTF-8 body bytes.
    const encoding = /[^\x00-\xff]/.test(source) ? $.NSUTF8StringEncoding : $.NSISOLatin1StringEncoding;
    const data = $(source).dataUsingEncoding(encoding);
    return data.writeToFileOptionsError(argv[2], $.NSDataWritingWithoutOverwriting, null) ? "saved" : "failed";
  }`;

export async function captureMailFile() {
  const message = await readApplication<{ id: number; subject: string } | null>(
    mail,
    `const items = app.selection() || [];
     if (items.length !== 1) return null;
     return { id: items[0].id(), subject: items[0].subject() || "" };`,
  );
  if (!message || !Number.isSafeInteger(message.id) || message.id <= 0) {
    throw new LinkingError("Select exactly one saved message in Apple Mail.");
  }
  return {
    title: message.subject.trim() || "No Subject",
    async write(path: string) {
      const status = await runOSA("JavaScript", exportMessage, mail, String(message.id), path);
      if (status === "changed") throw new LinkingError("The Mail selection changed. Select the message and try again.");
      if (status === "missing") throw new LinkingError("Download the message and its attachments in Apple Mail first.");
      if (status !== "saved") throw new LinkingError("Could not save the selected message as an EML file.");
    },
  };
}
