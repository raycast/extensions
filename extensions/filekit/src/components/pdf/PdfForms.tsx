import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  List,
  showHUD,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useState } from "react";
import { saveNextTo } from "../../lib/actions/dev-flows";
import { formatBytes, runProcessTask } from "../../lib/actions/process-flows";
import { unifiedDiff } from "../../lib/dev/diff";
import { showFailure } from "../../lib/feedback";
import { splitName } from "../../lib/filesystem/names";
import {
  type Angle,
  type CompressLevel,
  compressPdf,
  deletePages,
  extractPages,
  imagesToPdf,
  type NumberPosition,
  type PageSize,
  type Passwords,
  pdfFormFields,
  type PdfInfo,
  pdfText,
  pdfToImages,
  protectPdf,
  recognizeClipboardImage,
  recognizeImages,
  recognizePdf,
  reorderPdf,
  rotatePages,
  searchablePdf,
  splitPdf,
  stampPdf,
  unlockPdf,
} from "../../lib/pdf/kit";
import { parsePageList, reorderPages, splitByRanges, splitEvery, uniqueSorted } from "../../lib/pdf/ranges";
import type { Preferences } from "../../lib/prefs";

export interface PdfFormProps {
  paths: string[];
  info: PdfInfo[];
  prefs: Preferences;
  passwords: Passwords;
}

const pagesOf = (info: PdfInfo[], path: string) => info.find((i) => i.path === path)?.pages ?? 0;
const name = (path: string) => basename(path);

/** Vision's languages for accurate recognition. Automatic lets Vision pick. */
export const OCR_LANGUAGES: [string, string][] = [
  ["", "Automatic"],
  ["en-US", "English"],
  ["de-DE", "German"],
  ["fr-FR", "French"],
  ["es-ES", "Spanish"],
  ["it-IT", "Italian"],
  ["pt-BR", "Portuguese"],
  ["nl-NL", "Dutch"],
  ["ru-RU", "Russian"],
  ["uk-UA", "Ukrainian"],
  ["ar-SA", "Arabic"],
  ["zh-Hans", "Chinese (Simplified)"],
  ["zh-Hant", "Chinese (Traditional)"],
  ["ja-JP", "Japanese"],
  ["ko-KR", "Korean"],
  ["th-TH", "Thai"],
  ["vi-VT", "Vietnamese"],
];

function Submit({ title, icon, onSubmit }: { title: string; icon?: Icon; onSubmit: (v: never) => void }) {
  return (
    <ActionPanel>
      <Action.SubmitForm title={title} icon={icon ?? Icon.Checkmark} onSubmit={onSubmit} />
    </ActionPanel>
  );
}

/** A form with one page-list field, validated against the document's page count. */
export function PageListForm({
  title,
  path,
  count,
  help,
  placeholder,
  submitTitle,
  run,
}: {
  title: string;
  path: string;
  count: number;
  help: string;
  placeholder: string;
  submitTitle: string;
  run: (pages: number[]) => Promise<string[]>;
}) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  async function submit(values: { pages: string }) {
    const r = parsePageList(values.pages, count);
    if (!r.ok) return setError(r.reason);
    if ((await run(r.pages)).length > 0) pop();
  }
  return (
    <Form navigationTitle={title} actions={<Submit title={submitTitle} onSubmit={submit} />}>
      <Form.Description title="Document" text={`${name(path)} · ${count} ${count === 1 ? "page" : "pages"}`} />
      <Form.TextField
        id="pages"
        title="Pages"
        placeholder={placeholder}
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
      <Form.Description text={help} />
    </Form>
  );
}

export function ExtractForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const path = paths[0];
  return (
    <PageListForm
      title="Extract Pages"
      path={path}
      count={pagesOf(info, path)}
      placeholder="1-3, 5, 8-"
      help="The pages go into a new PDF in the order you list them. 8- means page 8 to the end; last is the last page."
      submitTitle="Extract Pages"
      run={(pages) => runProcessTask("Extract pages", prefs, (ctx) => extractPages(path, pages, ctx), passwords)}
    />
  );
}

export function DeleteForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const path = paths[0];
  return (
    <PageListForm
      title="Delete Pages"
      path={path}
      count={pagesOf(info, path)}
      placeholder="2, 4-6"
      help="Creates a copy without these pages. The original stays as it is."
      submitTitle="Delete Pages"
      run={(pages) =>
        runProcessTask("Delete pages", prefs, (ctx) => deletePages(path, uniqueSorted(pages), ctx), passwords)
      }
    />
  );
}

export function ReorderForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const path = paths[0];
  const count = pagesOf(info, path);
  return (
    <PageListForm
      title="Reorder Pages"
      path={path}
      count={count}
      placeholder={count > 2 ? `${count}-1 (reverse)` : "2, 1"}
      help="List the new order. Pages you leave out follow in their current order, so 3, 1 on a 4-page document gives 3, 1, 2, 4."
      submitTitle="Reorder Pages"
      run={async (order) => {
        const r = reorderPages(order, count);
        if (!r.ok) {
          await showFailure(new Error(r.reason), "Can't reorder");
          return [];
        }
        return runProcessTask("Reorder pages", prefs, (ctx) => reorderPdf(path, r.pages, ctx), passwords);
      }}
    />
  );
}

export function SplitForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  const path = paths[0];
  const count = pagesOf(info, path);
  const [mode, setMode] = useState("every");
  const [error, setError] = useState<string>();
  async function submit(values: { mode: string; value: string }) {
    let groups: number[][];
    if (values.mode === "every") {
      const n = Number(values.value || "1");
      if (!Number.isInteger(n) || n < 1) return setError("Enter a whole number of pages, such as 1 or 10");
      groups = splitEvery(n, count);
    } else {
      const r = splitByRanges(values.value, count);
      if (!r.ok) return setError(r.reason);
      groups = r.groups;
    }
    const done = await runProcessTask("Split PDF", prefs, (ctx) => splitPdf(path, groups, ctx), passwords);
    if (done.length > 0) pop();
  }
  return (
    <Form navigationTitle="Split PDF" actions={<Submit title="Split PDF" onSubmit={submit} />}>
      <Form.Description title="Document" text={`${name(path)} · ${count} ${count === 1 ? "page" : "pages"}`} />
      <Form.Dropdown id="mode" title="Split" value={mode} onChange={setMode}>
        <Form.Dropdown.Item value="every" title="Every N pages" />
        <Form.Dropdown.Item value="ranges" title="By page ranges" />
      </Form.Dropdown>
      <Form.TextField
        id="value"
        title={mode === "every" ? "Pages per File" : "Ranges"}
        placeholder={mode === "every" ? "1" : "1-3, 4-6, 7-"}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description
        text={
          mode === "every"
            ? "1 makes one file per page."
            : "Each comma-separated range becomes its own file. The files go into a new folder next to the PDF."
        }
      />
    </Form>
  );
}

export function RotateForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  const single = paths.length === 1;
  const [error, setError] = useState<string>();
  async function submit(values: { angle: string; pages: string }) {
    const angle = Number(values.angle) as Angle;
    const jobs: { path: string; pages: number[] }[] = [];
    for (const path of paths) {
      const count = pagesOf(info, path);
      const spec = single && values.pages.trim() ? values.pages : "1-";
      const r = parsePageList(spec, count);
      if (!r.ok) return setError(r.reason);
      jobs.push({ path, pages: r.pages });
    }
    const done = await runProcessTask(
      "Rotate pages",
      prefs,
      async (ctx) => {
        const results = [];
        for (const j of jobs) results.push(await rotatePages(j.path, j.pages, angle, ctx));
        return results;
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Rotate Pages"
      actions={<Submit title="Rotate" icon={Icon.RotateClockwise} onSubmit={submit} />}
    >
      <Form.Dropdown id="angle" title="Rotate" defaultValue="90">
        <Form.Dropdown.Item value="90" title="90° clockwise" icon={Icon.RotateClockwise} />
        <Form.Dropdown.Item value="270" title="90° counterclockwise" icon={Icon.RotateAntiClockwise} />
        <Form.Dropdown.Item value="180" title="180°" />
      </Form.Dropdown>
      {single ? (
        <Form.TextField
          id="pages"
          title="Pages"
          placeholder="All pages, or 1, 3-4"
          error={error}
          onChange={() => setError(undefined)}
        />
      ) : (
        <Form.Description title="Pages" text={`All pages of ${paths.length} PDFs`} />
      )}
      <Form.Description text="Creates rotated copies; bookmarks and links are kept." />
    </Form>
  );
}

export function CompressForm({ paths, prefs, passwords, ghostscript }: PdfFormProps & { ghostscript?: string }) {
  const { pop } = useNavigation();
  async function submit(values: { level: CompressLevel }) {
    let before = 0;
    let after = 0;
    const done = await runProcessTask(
      "Compress PDF",
      prefs,
      async (ctx) => {
        const results = [];
        const failures: string[] = [];
        for (const path of paths) {
          try {
            const r = await compressPdf(path, ctx, { level: values.level, ghostscript });
            before += r.before;
            after += r.after;
            results.push(r.result);
          } catch (error) {
            if (paths.length === 1) throw error;
            failures.push(name(path));
          }
        }
        const saved = before > 0 ? Math.round((1 - after / before) * 100) : 0;
        return {
          results,
          message: `${formatBytes(before)} → ${formatBytes(after)} (${saved}% smaller)${failures.length ? `; ${failures.length} already small` : ""}`,
        };
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form navigationTitle="Compress PDF" actions={<Submit title="Compress" icon={Icon.ArrowDown} onSubmit={submit} />}>
      <Form.Dropdown id="level" title="Quality" defaultValue="balanced">
        <Form.Dropdown.Item value="small" title="Smallest file (screen)" />
        <Form.Dropdown.Item value="balanced" title="Balanced (e-book)" />
        <Form.Dropdown.Item value="high" title="High quality (print)" />
      </Form.Dropdown>
      <Form.Description
        title="How"
        text={
          ghostscript
            ? "Ghostscript compresses everything, including images inside text pages. Copies are kept only if they're smaller."
            : "Built in: scanned and image-only pages are re-encoded; pages with real text stay as they are. Install Ghostscript (brew install ghostscript) to compress text pages too. Copies are kept only if they're smaller."
        }
      />
    </Form>
  );
}

export function ToImagesForm({ paths, info, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  const single = paths.length === 1;
  const [error, setError] = useState<string>();
  async function submit(values: { format: "png" | "jpeg"; dpi: string; pages: string }) {
    const pageLists: (number[] | undefined)[] = [];
    for (const path of paths) {
      if (single && values.pages.trim()) {
        const r = parsePageList(values.pages, pagesOf(info, path));
        if (!r.ok) return setError(r.reason);
        pageLists.push(uniqueSorted(r.pages));
      } else pageLists.push(undefined);
    }
    const done = await runProcessTask(
      "Convert to images",
      prefs,
      async (ctx) => {
        const results = [];
        for (const [i, path] of paths.entries()) {
          results.push(
            await pdfToImages(path, ctx, {
              dpi: Number(values.dpi),
              format: values.format,
              quality: prefs.quality,
              pages: pageLists[i],
            }),
          );
        }
        return results;
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form navigationTitle="Convert to Images" actions={<Submit title="Convert" icon={Icon.Image} onSubmit={submit} />}>
      <Form.Dropdown id="format" title="Format" defaultValue="png">
        <Form.Dropdown.Item value="png" title="PNG" />
        <Form.Dropdown.Item value="jpeg" title="JPEG" />
      </Form.Dropdown>
      <Form.Dropdown id="dpi" title="Resolution" defaultValue="150">
        <Form.Dropdown.Item value="72" title="72 dpi (screen)" />
        <Form.Dropdown.Item value="150" title="150 dpi" />
        <Form.Dropdown.Item value="300" title="300 dpi (print)" />
      </Form.Dropdown>
      {single && (
        <Form.TextField
          id="pages"
          title="Pages"
          placeholder="All pages, or 1-3"
          error={error}
          onChange={() => setError(undefined)}
        />
      )}
      <Form.Description text="One image per page, in a new folder next to the PDF." />
    </Form>
  );
}

export function OcrForm({ paths, prefs, passwords }: PdfFormProps) {
  const { push, pop } = useNavigation();
  async function submit(values: { output: string; language: string; fast: boolean }) {
    const options = { languages: values.language ? [values.language] : [], fast: values.fast };
    if (values.output === "searchable") {
      const done = await runProcessTask(
        "Make searchable",
        prefs,
        async (ctx) => {
          const results = [];
          for (const path of paths) results.push(await searchablePdf(path, ctx, options));
          return results;
        },
        passwords,
      );
      if (done.length > 0) pop();
      return;
    }
    push(<RecognizedTextView paths={paths} prefs={prefs} passwords={passwords} options={options} />);
  }
  return (
    <Form
      navigationTitle="Recognize Text"
      actions={<Submit title="Recognize Text" icon={Icon.Text} onSubmit={submit} />}
    >
      <Form.Dropdown id="output" title="Result" defaultValue="searchable">
        <Form.Dropdown.Item value="searchable" title="Searchable PDF (a copy you can select and search)" />
        <Form.Dropdown.Item value="text" title="Show the text" />
      </Form.Dropdown>
      <Form.Dropdown id="language" title="Language" defaultValue="">
        {OCR_LANGUAGES.map(([value, title]) => (
          <Form.Dropdown.Item key={value || "auto"} value={value} title={title} />
        ))}
      </Form.Dropdown>
      <Form.Checkbox id="fast" label="Fast (less accurate)" defaultValue={false} />
      <Form.Description text="Runs on your Mac with Apple's Vision. Pages that already have text keep it. The first run can take a few seconds longer." />
    </Form>
  );
}

async function recognizeAll(
  paths: string[],
  passwords: Passwords,
  options: { languages: string[]; fast: boolean },
): Promise<{ path: string; text: string }[]> {
  const pdfs = paths.filter((p) => splitName(name(p)).ext.toLowerCase() === ".pdf");
  const images = paths.filter((p) => !pdfs.includes(p));
  const out: { path: string; text: string }[] = [];
  for (const path of pdfs) {
    const pages = await recognizePdf(path, options, { passwords });
    out.push({ path, text: pages.map((t, i) => (pages.length > 1 ? `--- Page ${i + 1} ---\n${t}` : t)).join("\n\n") });
  }
  if (images.length > 0) out.push(...(await recognizeImages(images, options)));
  return out;
}

/** Recognized or extracted text, with copy, paste and save actions. */
export function RecognizedTextView({
  paths,
  prefs,
  passwords,
  options,
  extractOnly = false,
  clipboardImage = false,
}: {
  paths: string[];
  prefs: Preferences;
  passwords: Passwords;
  options?: { languages: string[]; fast: boolean };
  extractOnly?: boolean;
  /** Read the image on the clipboard instead of files; saving goes to the default folder. */
  clipboardImage?: boolean;
}) {
  const { data, isLoading, error } = usePromise(
    async () => {
      if (clipboardImage) {
        const text = await recognizeClipboardImage(options);
        return [{ path: `${prefs.defaultFolder}/Clipboard Text`, text: text ?? "" }];
      }
      return extractOnly
        ? Promise.all(paths.map(async (path) => ({ path, text: (await pdfText(path, { passwords })).join("\n\n") })))
        : recognizeAll(paths, passwords, options ?? { languages: [], fast: false });
    },
    [],
    { onError: () => undefined },
  );
  if (error) return <Detail markdown={`## Couldn't read the text\n\n${error.message}`} />;
  const all = (data ?? []).map((r) => r.text.trim()).join("\n\n");
  const empty = data && all === "";
  const markdown = isLoading
    ? `Reading ${clipboardImage ? "the clipboard image" : paths.length === 1 ? name(paths[0]) : `${paths.length} files`}…`
    : empty
      ? extractOnly
        ? "No text layer found. Use **Recognize Text (OCR)** for scanned documents."
        : "No text found."
      : (data ?? [])
          .map((r) => `${data && data.length > 1 ? `### ${name(r.path)}\n\n` : ""}\`\`\`\n${r.text.trim()}\n\`\`\``)
          .join("\n\n");
  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        data && !empty ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Characters" text={all.length.toLocaleString()} />
            <Detail.Metadata.Label title="Words" text={(all.match(/\S+/g)?.length ?? 0).toLocaleString()} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        data && !empty ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Text" content={all} />
            <Action.Paste title="Paste Text" content={all} />
            <Action
              title="Save as Text File"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={async () => {
                try {
                  for (const r of data) {
                    await saveNextTo(r.path, `${splitName(name(r.path)).base}.txt`, r.text.trim() + "\n", prefs);
                  }
                } catch (e) {
                  await showFailure(e);
                }
              }}
            />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export function ProtectForm({ paths, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  async function submit(values: { password: string; confirm: string; owner: string }) {
    if (!values.password) return setError("Enter a password");
    if (values.password !== values.confirm) return setError("The passwords don't match");
    const done = await runProcessTask(
      "Protect PDF",
      prefs,
      async (ctx) => {
        const results = [];
        for (const path of paths) results.push(await protectPdf(path, values.password, ctx, values.owner || undefined));
        return results;
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Protect with Password"
      actions={<Submit title="Protect" icon={Icon.Lock} onSubmit={submit} />}
    >
      <Form.PasswordField
        placeholder="Password"
        id="password"
        title="Password"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.PasswordField placeholder="Same password again" id="confirm" title="Confirm" />
      <Form.PasswordField
        placeholder="Owner password (optional)"
        id="owner"
        title="Owner Password"
        info="Optional: needed to change permissions. Defaults to the password above."
      />
      <Form.Description text="Creates a protected copy. FileKit never stores or logs the password; if you forget it, the copy can't be opened." />
    </Form>
  );
}

/** Asks for a document's password, then either remembers it for this session or removes it. */
export function PasswordForm({
  path,
  mode,
  prefs,
  onUnlock,
}: {
  path: string;
  mode: "session" | "remove";
  prefs: Preferences;
  onUnlock?: (password: string) => void;
}) {
  const { pop } = useNavigation();
  async function submit(values: { password: string }) {
    if (mode === "session") {
      onUnlock?.(values.password);
      pop();
      return;
    }
    const done = await runProcessTask("Remove password", prefs, (ctx) => unlockPdf(path, values.password, ctx));
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle={mode === "session" ? "Enter Password" : "Remove Password"}
      actions={
        <Submit title={mode === "session" ? "Unlock" : "Remove Password"} icon={Icon.LockUnlocked} onSubmit={submit} />
      }
    >
      <Form.Description title="Document" text={name(path)} />
      <Form.PasswordField placeholder="Password" id="password" title="Password" autoFocus />
      <Form.Description
        text={
          mode === "session"
            ? "Used only while PDF Toolkit is open, and never saved."
            : "Creates a copy without the password. The protected original stays as it is."
        }
      />
    </Form>
  );
}

export function WatermarkForm({ paths, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  async function submit(values: { text: string; size: string; opacity: string; angle: string }) {
    if (!values.text.trim()) return setError("Enter the watermark text");
    const watermark = {
      text: values.text.trim(),
      size: Number(values.size),
      opacity: Number(values.opacity),
      angle: Number(values.angle),
    };
    const done = await runProcessTask(
      "Add watermark",
      prefs,
      async (ctx) => {
        const results = [];
        for (const path of paths) results.push(await stampPdf(path, { watermark }, ctx));
        return results;
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Add Watermark"
      actions={<Submit title="Add Watermark" icon={Icon.Highlight} onSubmit={submit} />}
    >
      <Form.TextField
        id="text"
        title="Text"
        placeholder="DRAFT, CONFIDENTIAL…"
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
      <Form.Dropdown id="size" title="Size" defaultValue="72">
        <Form.Dropdown.Item value="48" title="Small" />
        <Form.Dropdown.Item value="72" title="Medium" />
        <Form.Dropdown.Item value="110" title="Large" />
      </Form.Dropdown>
      <Form.Dropdown id="opacity" title="Opacity" defaultValue="0.15">
        <Form.Dropdown.Item value="0.1" title="10%" />
        <Form.Dropdown.Item value="0.15" title="15%" />
        <Form.Dropdown.Item value="0.25" title="25%" />
        <Form.Dropdown.Item value="0.4" title="40%" />
      </Form.Dropdown>
      <Form.Dropdown id="angle" title="Angle" defaultValue="45">
        <Form.Dropdown.Item value="45" title="Diagonal" />
        <Form.Dropdown.Item value="0" title="Horizontal" />
      </Form.Dropdown>
      <WhatRedrawsNote />
    </Form>
  );
}

export function NumbersForm({ paths, prefs, passwords }: PdfFormProps) {
  const { pop } = useNavigation();
  async function submit(values: { format: string; position: NumberPosition; start: string }) {
    const numbers = { format: values.format, position: values.position, start: Math.max(1, Number(values.start) || 1) };
    const done = await runProcessTask(
      "Add page numbers",
      prefs,
      async (ctx) => {
        const results = [];
        for (const path of paths) results.push(await stampPdf(path, { numbers }, ctx));
        return results;
      },
      passwords,
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Add Page Numbers"
      actions={<Submit title="Add Page Numbers" icon={Icon.Hashtag} onSubmit={submit} />}
    >
      <Form.Dropdown id="format" title="Format" defaultValue="{n}">
        <Form.Dropdown.Item value="{n}" title="1" />
        <Form.Dropdown.Item value="{n} / {total}" title="1 / 12" />
        <Form.Dropdown.Item value="Page {n}" title="Page 1" />
        <Form.Dropdown.Item value="Page {n} of {total}" title="Page 1 of 12" />
      </Form.Dropdown>
      <Form.Dropdown id="position" title="Position" defaultValue="bottom-center">
        <Form.Dropdown.Item value="bottom-center" title="Bottom center" />
        <Form.Dropdown.Item value="bottom-right" title="Bottom right" />
        <Form.Dropdown.Item value="bottom-left" title="Bottom left" />
        <Form.Dropdown.Item value="top-center" title="Top center" />
        <Form.Dropdown.Item value="top-right" title="Top right" />
        <Form.Dropdown.Item value="top-left" title="Top left" />
      </Form.Dropdown>
      <Form.TextField placeholder="1" id="start" title="Start At" defaultValue="1" />
      <WhatRedrawsNote />
    </Form>
  );
}

function WhatRedrawsNote() {
  return (
    <Form.Description text="Creates a copy with the stamp drawn on every page. Links and form fields aren't carried over to the copy." />
  );
}

export function ImagesToPdfForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { pop } = useNavigation();
  async function submit(values: { pageSize: PageSize; margin: string; order: string }) {
    const ordered =
      values.order === "name"
        ? [...paths].sort((a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }))
        : paths;
    const done = await runProcessTask("Images to PDF", prefs, (ctx) =>
      imagesToPdf(ordered, ctx, {
        pageSize: values.pageSize,
        margin: values.pageSize === "image" ? 0 : Number(values.margin),
      }),
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Images to PDF"
      actions={<Submit title="Create PDF" icon={Icon.Document} onSubmit={submit} />}
    >
      <Form.Description title="Images" text={`${paths.length} selected`} />
      <Form.Dropdown id="pageSize" title="Page Size" defaultValue="image">
        <Form.Dropdown.Item value="image" title="Same as each image" />
        <Form.Dropdown.Item value="a4" title="A4" />
        <Form.Dropdown.Item value="letter" title="US Letter" />
      </Form.Dropdown>
      <Form.Dropdown id="margin" title="Margin" defaultValue="36">
        <Form.Dropdown.Item value="0" title="None" />
        <Form.Dropdown.Item value="18" title="Small" />
        <Form.Dropdown.Item value="36" title="Medium" />
        <Form.Dropdown.Item value="72" title="Large" />
      </Form.Dropdown>
      <Form.Dropdown id="order" title="Order" defaultValue="name">
        <Form.Dropdown.Item value="name" title="By name (1, 2, 10)" />
        <Form.Dropdown.Item value="selection" title="As selected in Finder" />
      </Form.Dropdown>
      <Form.Description text="One page per image; pages are turned to match landscape images." />
    </Form>
  );
}

export function FormFieldsView({ path, passwords }: { path: string; passwords: Passwords }) {
  const { data, isLoading } = usePromise(() => pdfFormFields(path, { passwords }));
  return (
    <List searchBarPlaceholder="Search form fields…" isLoading={isLoading} navigationTitle="Form Fields">
      <List.EmptyView
        icon={Icon.TextInput}
        title="No form fields"
        description={`${name(path)} has no fillable fields.`}
      />
      {(data ?? []).map((f, i) => (
        <List.Item
          key={`${f.name}-${i}`}
          title={f.name || "(unnamed)"}
          subtitle={f.value}
          icon={Icon.TextInput}
          accessories={[
            { tag: f.type },
            { text: `Page ${f.page}` },
            ...(f.readOnly ? [{ icon: Icon.Lock, tooltip: "Read-only" }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Value" content={f.value} />
              <Action.CopyToClipboard
                title="Copy All as JSON"
                content={JSON.stringify(data, null, 2)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function CompareTextView({ paths, passwords }: { paths: string[]; passwords: Passwords }) {
  const { data, isLoading, error } = usePromise(
    async () => {
      const [a, b] = await Promise.all(paths.map((p) => pdfText(p, { passwords })));
      return unifiedDiff(a.join("\n"), b.join("\n"), name(paths[0]), name(paths[1]));
    },
    [],
    { onError: () => undefined },
  );
  const markdown = error
    ? `## Couldn't compare\n\n${error.message}`
    : !data
      ? ""
      : data.summary.identical
        ? `**${name(paths[0])}** and **${name(paths[1])}** have the same text.`
        : `\`\`\`diff\n${data.text.split("\n").slice(0, 2000).join("\n")}\n\`\`\``;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Compare Text"
      markdown={markdown}
      actions={
        data && !data.summary.identical ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Diff" content={data.text} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

/** Copies the text layer of each PDF to the clipboard without opening a view. */
export async function copyPdfText(paths: string[], passwords: Passwords) {
  try {
    const texts = await Promise.all(paths.map(async (p) => (await pdfText(p, { passwords })).join("\n\n").trim()));
    const all = texts.join("\n\n");
    if (!all) {
      await showFailure(new Error("No text layer found: use Recognize Text (OCR) for scans"), "No text");
      return;
    }
    await Clipboard.copy(all);
    await showHUD(`Copied ${all.length.toLocaleString()} characters`);
  } catch (e) {
    await showFailure(e);
  }
}
