import { Action, ActionPanel, Color, Form, Icon, List, showToast, Toast, useNavigation, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { PDF_TOOL_ICONS, toolIcon } from "../tool-icons";
import { basename } from "node:path";
import { type ReactNode, useState } from "react";
import { capabilities } from "../../lib/actions/convert-flows";
import { backupRoot } from "../../lib/actions/dev-flows";
import { recordOperation } from "../../lib/actions/flows";
import { IMAGE_EXTENSIONS } from "../../lib/apps/catalog";
import { showFailure } from "../../lib/feedback";
import { extensionOf } from "../../lib/filesystem/names";
import { fingerprint } from "../../lib/filesystem/stat";
import { mergePdfs, type Passwords, pdfInfo, type PdfInfo, setPdfMetadata } from "../../lib/pdf/kit";
import type { Preferences } from "../../lib/prefs";
import { runProcessTask } from "../../lib/actions/process-flows";
import {
  CompareTextView,
  CompressForm,
  copyPdfText,
  DeleteForm,
  ExtractForm,
  FormFieldsView,
  ImagesToPdfForm,
  NumbersForm,
  OcrForm,
  PasswordForm,
  type PdfFormProps,
  ProtectForm,
  RecognizedTextView,
  ReorderForm,
  RotateForm,
  SplitForm,
  ToImagesForm,
  WatermarkForm,
} from "./PdfForms";

/** Images Vision and ImageIO can read. */
export const OCR_IMAGE_EXTENSIONS = new Set([...IMAGE_EXTENSIONS].filter((e) => e !== "svg" && e !== "psd"));

/** "1 page", "12 pages". */
export const pagesText = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

export const isPdf = (p: string) => extensionOf(basename(p)) === "pdf";
export const isOcrImage = (p: string) => OCR_IMAGE_EXTENSIONS.has(extensionOf(basename(p)));

interface Op {
  id: string;
  title: string;
  subtitle: string;
  icon: Icon;
  section: "Page Operations" | "Processing" | "Images";
  /** A form or view to push, or an action to run directly. */
  view?: () => ReactNode;
  run?: () => Promise<unknown>;
}

function MetadataForm({ path, info, prefs }: { path: string; info: PdfInfo; prefs: Preferences }) {
  const { pop } = useNavigation();
  async function submit(v: { title: string; author: string; subject: string; keywords: string }) {
    try {
      const { backupPath } = await setPdfMetadata(
        path,
        {
          title: v.title.trim(),
          author: v.author.trim(),
          subject: v.subject.trim(),
          keywords: v.keywords
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean),
        },
        backupRoot(),
      );
      const print = await fingerprint(path);
      if (print)
        await recordOperation(prefs, "edit", `Edited details of ${basename(path)}`, [
          { path, fingerprint: print, backupPath },
        ]);
      await showToast({ style: Toast.Style.Success, title: "Details saved", message: "Undo restores the original" });
      pop();
    } catch (e) {
      await showFailure(e, "Couldn't save the details");
    }
  }
  return (
    <Form
      navigationTitle="Edit Details"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Details" icon={Icon.SaveDocument} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Document" text={basename(path)} />
      <Form.TextField placeholder="Document title" id="title" title="Title" defaultValue={info.title ?? ""} />
      <Form.TextField placeholder="Author" id="author" title="Author" defaultValue={info.author ?? ""} />
      <Form.TextField placeholder="Subject" id="subject" title="Subject" defaultValue={info.subject ?? ""} />
      <Form.TextField
        id="keywords"
        title="Keywords"
        defaultValue={(info.keywords ?? []).join(", ")}
        placeholder="Comma separated"
      />
      <Form.Description text="Changes the file itself. The original is kept so Undo can restore it." />
    </Form>
  );
}

/** Every PDF and OCR operation for the selected PDFs and images, following the PDF Toolkit layout. */
export function PdfToolkit({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const pdfs = paths.filter(isPdf);
  const images = paths.filter(isOcrImage);
  const [passwords, setPasswords] = useState<Passwords>({});
  const info = usePromise(pdfInfo, [pdfs, passwords], { onError: () => undefined });
  const caps = usePromise(() => capabilities(prefs), [], { onError: () => undefined });
  const list = info.data ?? [];
  const totalPages = list.reduce((n, i) => n + (i.pages ?? 0), 0);
  const locked = list.filter((i) => i.locked);
  const props: PdfFormProps = { paths: pdfs, info: list, prefs, passwords };
  const one = pdfs.length === 1;
  const ready = info.data !== undefined;

  const ops: Op[] = [];
  if (pdfs.length >= 2) {
    ops.push({
      id: "merge",
      title: "Merge PDFs",
      subtitle: `${pdfs.length} documents, ${pagesText(totalPages)}`,
      icon: Icon.Layers,
      section: "Page Operations",
      run: () => runProcessTask("Merge PDFs", prefs, (ctx) => mergePdfs(pdfs, ctx), passwords),
    });
  }
  if (one) {
    ops.push(
      {
        id: "split",
        title: "Split PDF",
        subtitle: "Every N pages or by ranges",
        icon: Icon.AppWindowGrid2x2,
        section: "Page Operations",
        view: () => <SplitForm {...props} />,
      },
      {
        id: "extract",
        title: "Extract Pages",
        subtitle: "Selected pages into a new PDF",
        icon: Icon.Document,
        section: "Page Operations",
        view: () => <ExtractForm {...props} />,
      },
      {
        id: "delete",
        title: "Delete Pages",
        subtitle: "A copy without some pages",
        icon: Icon.Trash,
        section: "Page Operations",
        view: () => <DeleteForm {...props} />,
      },
      {
        id: "reorder",
        title: "Reorder Pages",
        subtitle: "Custom order",
        icon: Icon.Switch,
        section: "Page Operations",
        view: () => <ReorderForm {...props} />,
      },
    );
  }
  if (pdfs.length > 0) {
    ops.push(
      {
        id: "rotate",
        title: "Rotate Pages",
        subtitle: "90° / 180° / 270°",
        icon: Icon.RotateClockwise,
        section: "Page Operations",
        view: () => <RotateForm {...props} />,
      },
      {
        id: "compress",
        title: "Compress PDF",
        subtitle: caps.data?.tools.gs ? "With Ghostscript" : "Scanned pages",
        icon: Icon.ArrowDown,
        section: "Processing",
        view: () => <CompressForm {...props} ghostscript={caps.data?.tools.gs} />,
      },
      {
        id: "ocr",
        title: "Recognize Text (OCR)",
        subtitle: "Searchable PDF or text",
        icon: Icon.Eye,
        section: "Processing",
        view: () => <OcrForm {...props} />,
      },
      {
        id: "images",
        title: "Convert to Images",
        subtitle: "PNG or JPEG per page",
        icon: Icon.Image,
        section: "Processing",
        view: () => <ToImagesForm {...props} />,
      },
      {
        id: "text",
        title: "Extract Text",
        subtitle: "Show, copy or save the text layer",
        icon: Icon.Text,
        section: "Processing",
        view: () => <RecognizedTextView paths={pdfs} prefs={prefs} passwords={passwords} extractOnly />,
      },
      {
        id: "copy-text",
        title: "Copy Text",
        subtitle: "Text layer to the clipboard",
        icon: Icon.Clipboard,
        section: "Processing",
        run: () => copyPdfText(pdfs, passwords),
      },
      {
        id: "protect",
        title: "Protect with Password",
        subtitle: "A protected copy",
        icon: Icon.Lock,
        section: "Processing",
        view: () => <ProtectForm {...props} />,
      },
      {
        id: "watermark",
        title: "Add Watermark",
        subtitle: "Text across every page",
        icon: Icon.Highlight,
        section: "Processing",
        view: () => <WatermarkForm {...props} />,
      },
      {
        id: "numbers",
        title: "Add Page Numbers",
        subtitle: "1, 1 / 12, Page 1 of 12",
        icon: Icon.Hashtag,
        section: "Processing",
        view: () => <NumbersForm {...props} />,
      },
    );
  }
  if (one && list[0] && !list[0].locked) {
    ops.push(
      {
        id: "details",
        title: "Edit Details",
        subtitle: "Title, author, subject, keywords",
        icon: Icon.Pencil,
        section: "Processing",
        view: () => <MetadataForm path={pdfs[0]} info={list[0]} prefs={prefs} />,
      },
      {
        id: "fields",
        title: "Inspect Form Fields",
        subtitle: "Fillable fields and values",
        icon: Icon.TextInput,
        section: "Processing",
        view: () => <FormFieldsView path={pdfs[0]} passwords={passwords} />,
      },
    );
  }
  if (pdfs.length === 2) {
    ops.push({
      id: "compare",
      title: "Compare Text",
      subtitle: `${basename(pdfs[0])} ↔ ${basename(pdfs[1])}`,
      icon: Icon.Sidebar,
      section: "Processing",
      view: () => <CompareTextView paths={pdfs} passwords={passwords} />,
    });
  }
  if (images.length > 0) {
    ops.push(
      {
        id: "images-to-pdf",
        title: "Images to PDF",
        subtitle: `${images.length} ${images.length === 1 ? "image" : "images"}, one page each`,
        icon: Icon.Document,
        section: "Images",
        view: () => <ImagesToPdfForm paths={images} prefs={prefs} />,
      },
      {
        id: "image-ocr",
        title: "Recognize Text in Images",
        subtitle: "Copy, paste or save the text",
        icon: Icon.Eye,
        section: "Images",
        view: () => <RecognizedTextView paths={images} prefs={prefs} passwords={{}} />,
      },
    );
  }

  const summary =
    pdfs.length > 0
      ? `${pdfs.length === 1 ? basename(pdfs[0]) : `${pdfs.length} PDFs`}${ready ? ` · ${pagesText(totalPages)}` : ""}`
      : `${images.length} ${images.length === 1 ? "image" : "images"}`;

  return (
    <List isLoading={info.isLoading} searchBarPlaceholder={`PDF Toolkit · ${summary}`}>
      {pdfs.length === 0 && images.length === 0 && (
        <List.EmptyView
          icon={{ source: "pdf-toolkit.png" }}
          title="Select PDFs or images in Finder"
          description="PDF Toolkit works on the PDFs and images in your Finder selection."
        />
      )}
      {pdfs.length > 0 && (
        <List.Section title="Documents" subtitle={summary}>
          {pdfs.map((path) => {
            const i = list.find((x) => x.path === path);
            return (
              <List.Item
                key={path}
                title={basename(path)}
                icon={{ fileIcon: path }}
                quickLook={{ path, name: basename(path) }}
                accessories={[
                  ...(i?.error ? [{ tag: { value: i.error, color: Color.Red } }] : []),
                  ...(i?.locked
                    ? [{ icon: { source: Icon.Lock, tintColor: Color.Orange }, tooltip: "Password protected" }]
                    : []),
                  ...(i?.encrypted && !i.locked
                    ? [{ icon: Icon.LockUnlocked, tooltip: "Protected, unlocked for this session" }]
                    : []),
                  ...(i?.pages !== undefined ? [{ text: `${i.pages} ${i.pages === 1 ? "page" : "pages"}` }] : []),
                ]}
                actions={
                  <ActionPanel>
                    {i?.locked && (
                      <Action.Push
                        title="Enter Password"
                        icon={Icon.Key}
                        target={
                          <PasswordForm
                            path={path}
                            mode="session"
                            prefs={prefs}
                            onUnlock={(pw) => setPasswords((p) => ({ ...p, [path]: pw }))}
                          />
                        }
                      />
                    )}
                    {i?.encrypted && (
                      <Action.Push
                        title="Remove Password"
                        icon={Icon.LockUnlocked}
                        target={<PasswordForm path={path} mode="remove" prefs={prefs} />}
                      />
                    )}
                    <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                    <Action.ShowInFinder path={path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      {locked.length > 0 && (
        <List.Section title="Locked">
          <List.Item
            title={`${locked.length === 1 ? basename(locked[0].path) : `${locked.length} PDFs`} need a password`}
            subtitle="Select a document above and choose Enter Password"
            icon={{ source: Icon.Lock, tintColor: Color.Orange }}
          />
        </List.Section>
      )}
      {(["Page Operations", "Processing", "Images"] as const).map((section) => (
        <List.Section key={section} title={section}>
          {ops
            .filter((o) => o.section === section)
            .map((o) => (
              <List.Item
                key={o.id}
                title={o.title}
                subtitle={o.subtitle}
                icon={PDF_TOOL_ICONS[o.id] ? toolIcon(PDF_TOOL_ICONS[o.id]) : o.icon}
                actions={
                  <ActionPanel>
                    {o.view ? (
                      <Action.Push title={o.title} icon={o.icon} target={o.view()} />
                    ) : (
                      <Action title={o.title} icon={o.icon} onAction={() => void o.run?.().catch(showFailure)} />
                    )}
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
