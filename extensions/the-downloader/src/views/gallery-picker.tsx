import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Grid,
  Icon,
  Image,
  Keyboard,
  Toast,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { listGallery } from "../lib/gallery-list.js";
import {
  GalleryItem,
  GalleryItemKind,
  GalleryListing,
  GalleryMedia,
  PickNotice,
  canOpenItem,
  downloadTitle,
  gallerySelection,
  listingFailure,
  listingNotes,
  onceUntilLeft,
  pickPositions,
  previewSource,
  sectionTitle,
  stoppedEarly,
} from "../lib/gallery-pick.js";
import { safeImageUrl } from "../lib/kinds.js";
import { AbortError } from "../lib/run.js";
import { DESELECT_ALL, SELECT_ALL } from "./selection-shortcuts.js";

// Pick Items: a gallery's files in a grid, listed once when the view opens (the site is asked for the list only
// then), picked with Enter and downloaded with ⌘↵ by the Download form that opened it (see `onDownload`).

export type GalleryPick = {
  /** The link the listing read: a short link's target, which the download must use. */
  url: string;
  /** The picked positions, as `--range` counts them. */
  items: number[];
};

type GalleryPickerProps = {
  url: string;
  media: GalleryMedia;
  binaryPath: string;
  /** Most items listed (`galleryPickLimit`). */
  limit: number;
  sleepRequest?: number;
  cookiesFromBrowser?: string;
  idleMs: number;
  /** What a login wall says, the download's own words (`galleryLoginHint`). */
  loginHint: string;
  /** Called once with the pick; the form goes back to itself and starts the download. */
  onDownload: (pick: GalleryPick) => void;
};

type Phase =
  | { status: "loading" }
  | { status: "failed"; notice: PickNotice }
  | { status: "listed"; url: string; listing: GalleryListing };

const KIND_ICON: Record<GalleryItemKind, Icon> = { image: Icon.Image, video: Icon.Video, other: Icon.Document };

const NOTICE_ICON: Record<PickNotice["kind"], Icon> = {
  login: Icon.Lock,
  block: Icon.Hourglass,
  error: Icon.Warning,
  empty: Icon.Image,
  galleries: Icon.AppWindowGrid3x3,
};

function contentOf(item: GalleryItem): Image.ImageLike {
  const preview = previewSource(item, safeImageUrl);
  const icon = { source: KIND_ICON[item.kind], tintColor: Color.SecondaryText };
  return preview ? { source: preview, fallback: KIND_ICON[item.kind] } : icon;
}

export function GalleryPicker(props: GalleryPickerProps) {
  const { limit, loginHint, onDownload } = props;
  const [phase, setPhase] = useState<Phase>({ status: "loading" });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // The pick is handed over once: a second ⌘↵ before the form has taken it does nothing.
  const handedOver = useRef(false);

  // One listing per opening of the grid: neither a re-render nor a selection starts another, and leaving the grid
  // ends it. The props of the first render are the ones listed.
  const listing = useRef<ReturnType<typeof onceUntilLeft> | null>(null);
  if (!listing.current) {
    listing.current = onceUntilLeft((signal) => {
      listGallery(props.binaryPath, props.url, {
        limit: props.limit,
        sleepRequest: props.sleepRequest,
        cookiesFromBrowser: props.cookiesFromBrowser,
        idleMs: props.idleMs,
        signal,
      }).then(
        ({ url, listing }) => {
          if (signal.aborted) return;
          setPhase({ status: "listed", url, listing });
          // Why the list stopped early is too long for the section's subtitle: said once, here.
          const stopped = stoppedEarly(listing, loginHint);
          if (stopped && gallerySelection(listing, props.media, loginHint).items.length) {
            void showToast({
              style: Toast.Style.Failure,
              title: stopped.title,
              message: stopped.text,
              ...(stopped.kind === "login"
                ? { primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() } }
                : {}),
            });
          }
        },
        (error: unknown) => {
          if (signal.aborted || error instanceof AbortError) return;
          const message = error instanceof Error ? error.message : String(error);
          setPhase({ status: "failed", notice: listingFailure({ message }, loginHint) });
        },
      );
    });
  }
  useEffect(() => listing.current?.attach(), []);

  const selection = phase.status === "listed" ? gallerySelection(phase.listing, props.media, loginHint) : undefined;
  const notice = phase.status === "failed" ? phase.notice : selection?.notice;
  const items = selection?.items ?? [];
  const picked = items.filter((item) => selected.has(item.index));

  const toggle = (item: GalleryItem) => {
    const next = new Set(selected);
    if (next.has(item.index)) next.delete(item.index);
    else next.add(item.index);
    setSelected(next);
  };

  const download = async () => {
    if (phase.status !== "listed" || handedOver.current) return;
    const positions = pickPositions(picked.map((item) => item.index));
    if (positions.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Items Selected",
        message: "Press Enter on an item to select it.",
      });
      return;
    }
    handedOver.current = true;
    onDownload({ url: phase.url, items: positions });
  };

  const navigationTitle = picked.length > 0 ? `Pick Items · ${picked.length} selected` : "Pick Items";

  if (phase.status === "loading" || notice) {
    return (
      <Grid isLoading={phase.status === "loading"} navigationTitle={navigationTitle}>
        {phase.status === "loading" ? (
          <Grid.EmptyView
            icon={Icon.Download}
            title="Listing the Gallery's Items…"
            description={`gallery-dl asks the site for up to ${limit} items. Nothing is downloaded yet.`}
          />
        ) : notice ? (
          <Grid.EmptyView
            icon={NOTICE_ICON[notice.kind]}
            title={notice.title}
            description={notice.text}
            actions={
              notice.kind === "login" ? (
                <ActionPanel>
                  <Action
                    icon={Icon.Gear}
                    title="Open Extension Preferences"
                    onAction={() => openExtensionPreferences()}
                  />
                </ActionPanel>
              ) : undefined
            }
          />
        ) : null}
      </Grid>
    );
  }

  const notes = phase.status === "listed" ? listingNotes(phase.listing) : [];
  return (
    <Grid columns={5} navigationTitle={navigationTitle} searchBarPlaceholder="Filter items by name">
      <Grid.Section
        title={
          phase.status === "listed"
            ? `${props.media === "all" ? "" : `${items.length} of `}${sectionTitle(phase.listing)}`
            : undefined
        }
        subtitle={notes.join(" · ") || undefined}
      >
        {items.map((item) => {
          const isPicked = selected.has(item.index);
          return (
            <Grid.Item
              key={item.index}
              id={String(item.index)}
              content={{ value: contentOf(item), tooltip: item.name }}
              title={item.title}
              subtitle={item.subtitle}
              keywords={[item.name, String(item.index)]}
              accessory={
                isPicked
                  ? { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Selected" }
                  : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    icon={isPicked ? Icon.Circle : Icon.CheckCircle}
                    title={isPicked ? "Deselect Item" : "Select Item"}
                    onAction={() => toggle(item)}
                  />
                  <Action icon={Icon.Download} title={downloadTitle(picked.length)} onAction={download} />
                  <ActionPanel.Section>
                    <Action
                      icon={Icon.CheckCircle}
                      title="Select All"
                      shortcut={SELECT_ALL}
                      onAction={() => setSelected(new Set(items.map((each) => each.index)))}
                    />
                    <Action
                      icon={Icon.Circle}
                      title="Deselect All"
                      shortcut={DESELECT_ALL}
                      onAction={() => setSelected(new Set())}
                    />
                    {canOpenItem(item) && (
                      <Action.OpenInBrowser url={item.url} shortcut={Keyboard.Shortcut.Common.Open} />
                    )}
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </Grid.Section>
    </Grid>
  );
}
