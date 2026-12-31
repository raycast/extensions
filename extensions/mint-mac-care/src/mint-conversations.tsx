import { Action, ActionPanel, Icon, Keyboard, List, Toast, environment, showToast, useNavigation } from "@raycast/api";
import { AskingMintRow } from "./asking-mint";
import { showFailureToast, usePromise } from "@raycast/utils";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { formatCompact, openMint, plural, shortPath } from "./mint-cli";
import { MissingMint } from "./missing-mint";
import { NeedsNewerMint, RetryActions, chosenAccessory, runConfirmedInMint, useChosen } from "./confirm-in-mint";
import { usePlanWall } from "./plan-wall";
import {
  NATIVE_APPROVAL_CAPABILITY,
  PICTURES_PER_REQUEST,
  conversationReceipt,
  hasCapability,
  notApprovedText,
  pictureRemovalReceipt,
  pictureRows,
  picturesChanged,
  runParity,
  transcriptReceipt,
} from "./mint-parity";
import type {
  ConversationFamily,
  ConversationResult,
  ConversationScan,
  ConversationVerb,
  Picture,
  PicturePreview,
  PictureResult,
  PictureScan,
  Transcript,
  TranscriptResult,
  TranscriptScan,
} from "./mint-parity";
import { useMintCLI } from "./use-mint-cli";
import { keptSizes } from "./mint-plan";
import { conversationLook, conversationRowId } from "./conversations-selection";
import {
  actsNow,
  foldersOf,
  claudeListed,
  codexListed,
  familyFiles,
  familyKey,
  heldSections,
  landed,
  openedList,
  sameRows,
  spent,
  transcriptFiles,
  transcriptKey,
  withoutGone,
} from "./conversations-kept";
import type { Tool } from "./conversations-kept";
import { stillThere } from "./older-scan";
import { keepConversations, readConversations, writtenAt } from "./recent-store";
import { useRead } from "./use-read";

export default function Command() {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  if (!hasCapability(resolution.version, NATIVE_APPROVAL_CAPABILITY))
    return <NeedsNewerMint command="AI Conversations" onRetry={recheck} />;
  return <Conversations cli={resolution.path} />;
}

type Archive = { id: string; title: string; path: string; sizeBytes: number; estimatedSaving: number };
type ArchiveScan = { sessionID: string; agentArchives?: { complete: boolean; candidates: Archive[] } };
type ArchiveResult = { optimizedCount?: number; savedBytes?: number; quotaBlockedCount?: number; failures?: unknown[] };

const CODEX_UNREAD = "Mint could not read Codex's conversations";
const CLAUDE_UNREAD = "Mint could not read Claude Code's conversations";
/** The picked conversations are gone from Mint's fresh answer: said in Mint's words for it. */
const LISTED_CHANGED = { cancelled: true, started: false, approval: "review_changed" };

/** Where a picture's preview is written for Raycast to draw: copies of the person's pictures. */
function previewFolder(): string {
  return join(environment.supportPath, "pictures");
}

/**
 * Previews live only while a picture review is open: cleared when a review
 * opens and closes, after pictures are removed, and when the command opens
 * (a review Raycast closed without unmounting it). Best effort: the next of
 * those clears what this one could not.
 */
function clearPreviews(): void {
  try {
    rmSync(previewFolder(), { recursive: true, force: true });
  } catch {
    // Left for the next clear; nothing the person did depends on it.
  }
}

/**
 * The conversations AI tools keep, as Mint's Disk page lists them: Codex's,
 * family by family (a conversation and its linked copies go together), and
 * Claude Code's transcripts that hold pictures. Optimize, remove pictures or
 * delete; every change is confirmed in Mint's own window. Archived Codex
 * conversations Mint can store smaller are found on request (a full Scan).
 */
function Conversations({ cli }: { cli: string }) {
  useEffect(clearPreviews, []);
  const wall = usePlanWall(cli);
  // The last answer is listed at once (`conversations-kept.ts`). Mint is asked behind it, a tool at a time, only when
  // its review can no longer be sent, or one of its files or a new one beside them was written since.
  const [held, setHeld] = useState(() => openedList(readConversations(), Date.now(), stillThere));
  const [onOpen] = useState(() => {
    const files = {
      codex: held?.codex.rows.flatMap(familyFiles) ?? [],
      claude: held?.claude.rows.flatMap(transcriptFiles) ?? [],
    };
    const serves = (tool: "codex" | "claude") =>
      actsNow(held?.[tool], [...files[tool], ...foldersOf(tool, files[tool])], writtenAt);
    return { codex: !serves("codex"), claude: !serves("claude") };
  });
  // Both reads end with this view (`runMintSurface`'s signal): closing the command stops them.
  const codex = useRead<ConversationScan>(
    (signal) => runParity(cli, { action: "agents.scan" }, 10 * 60_000, signal),
    onOpen.codex,
  );
  const claude = useRead<TranscriptScan>(
    (signal) => runParity(cli, { action: "disk.compress.scan" }, 10 * 60_000, signal),
    onOpen.claude,
  );
  const answered = {
    codex: codex.data && !codex.loading && !codex.error ? codexListed(codex.data, codex.at) : undefined,
    claude: claude.data && !claude.loading && !claude.error ? claudeListed(claude.data, claude.at) : undefined,
  };
  // The reviews an action has sent: one that lands while it is being sent is not offered again.
  const [used] = useState(() => new Set<string>());
  const landedNow = landed(held, answered);
  const listed = landedNow && spent(landedNow, used);
  const now = useRef({ listed, answered });
  now.current = { listed, answered };
  useEffect(() => {
    if (listed !== held) setHeld(listed);
  }, [listed, held]);
  useEffect(() => {
    if (held) keepConversations({ codex: held.codex, claude: held.claude });
  }, [held]);
  // With a list on screen a failed read has no row of its own: it is said once, and the list stays.
  useEffect(() => {
    if (held && codex.error) void showFailureToast(codex.error, { title: CODEX_UNREAD });
  }, [codex.error]);
  useEffect(() => {
    if (held && claude.error) void showFailureToast(claude.error, { title: CLAUDE_UNREAD });
  }, [claude.error]);
  const [archivesAsked, setArchivesAsked] = useState(false);
  // The whole-Mac look ends with this view (`runMintSurface`'s signal).
  const archivesEnd = useRef<AbortController>(undefined);
  const archives = usePromise(
    async (path: string) =>
      runParity<ArchiveScan>(
        path,
        { action: "disk.scan", includeAgentArchives: true },
        30 * 60_000,
        archivesEnd.current?.signal,
      ),
    [cli],
    { execute: archivesAsked, abortable: archivesEnd },
  );
  const { chosen, toggle, clear } = useChosen();
  // With nothing listed yet, the two reads land in either order, and a row drawn above the selected one pushes it off
  // screen: nothing is drawn until both have answered, then every row at once, so Raycast starts on the top row (VM
  // walks 12-03 V-F4 and W2-R2, `conversations-selection.ts`). Later answers change the list in place, never above a
  // row (`landed`). The list asks Raycast for no row.
  const reading = codex.loading || claude.loading;
  const look = conversationLook(
    listed
      ? { loading: false, failed: false, rows: listed.codex.rows }
      : { loading: codex.loading, failed: Boolean(codex.error), rows: answered.codex?.rows ?? [] },
    listed
      ? { loading: false, failed: false, rows: listed.claude.rows }
      : { loading: claude.loading, failed: Boolean(claude.error), rows: answered.claude?.rows ?? [] },
    archivesAsked
      ? {
          // Drawn last, once the conversations above them are settled.
          loading: archives.isLoading || reading,
          failed: Boolean(archives.error),
          rows: archives.data?.agentArchives?.candidates ?? [],
        }
      : undefined,
  );
  const families = look.codex;
  const transcripts = look.claude;
  const sections = listed
    ? heldSections(listed)
    : [
        { tool: "codex" as const, rows: families },
        { tool: "claude" as const, rows: transcripts },
      ];
  const chosenFamilies = families.filter((family) => chosen.has(familyKey(family)));
  const chosenTranscripts = transcripts.filter((transcript) => chosen.has(transcriptKey(transcript)));

  const lookAgain = () => {
    clear();
    codex.read();
    claude.read();
    if (archivesAsked) archives.revalidate();
  };

  /**
   * The picked rows with a review Mint takes: the listed one while it can be sent, else a fresh read's, for the same
   * files. No rows when they are gone.
   */
  async function codexReview(picked: ConversationFamily[], waiting?: () => Promise<unknown>) {
    let from = now.current.listed?.codex ?? now.current.answered.codex;
    if (!from || !actsNow(from, picked.flatMap(familyFiles), writtenAt)) {
      await waiting?.();
      from = codexListed(await codex.next(), Date.now());
    }
    return { sessionID: from.sessionID, rows: sameRows(from.rows, picked, familyKey) };
  }
  async function claudeReview(picked: Transcript[], waiting?: () => Promise<unknown>) {
    let from = now.current.listed?.claude ?? now.current.answered.claude;
    if (!from || !actsNow(from, picked.flatMap(transcriptFiles), writtenAt)) {
      await waiting?.();
      from = claudeListed(await claude.next(), Date.now());
    }
    return { sessionID: from.sessionID, rows: sameRows(from.rows, picked, transcriptKey) };
  }

  /** An action's review, saying so while Mint reads; undefined, with the reason said, when there is none to send. */
  async function reviewed<Review extends { rows: unknown[] }>(
    find: (waiting: () => Promise<unknown>) => Promise<Review>,
    unread: string,
  ): Promise<Review | undefined> {
    try {
      const review = await find(() => showToast({ style: Toast.Style.Animated, title: "Reading AI conversations…" }));
      if (review.rows.length) return review;
      await showToast({ style: Toast.Style.Failure, title: notApprovedText(LISTED_CHANGED) ?? unread });
    } catch (error) {
      await showFailureToast(error, { title: unread });
    }
    return undefined;
  }

  /** `tool`'s rows after an action on them: a deleted conversation leaves at once, and Mint is asked for the rest. */
  const changed = (tool: Tool) => {
    clear();
    setHeld((last) => last && withoutGone(spent(last, used), stillThere));
    (tool === "codex" ? codex : claude).read();
    if (archivesAsked && tool === "codex") archives.revalidate();
  };

  async function onFamilies(verb: ConversationVerb, picked: ConversationFamily[]) {
    if (picked.length === 0) return;
    const review = await reviewed((waiting) => codexReview(picked, waiting), CODEX_UNREAD);
    if (!review) return;
    const { rows } = review;
    used.add(review.sessionID);
    setHeld((last) => last && spent(last, used));
    await runConfirmedInMint<ConversationResult>(
      cli,
      {
        action: verb,
        sessionID: review.sessionID,
        itemIDs: rows.map((row) => row.id),
        ...(verb === "agents.delete" ? { permanent: true } : {}),
      },
      {
        done: (result) => conversationReceipt(verb, result),
        failed: "Mint could not change these conversations",
        kept: (result) =>
          keptSizes(
            result.failures,
            rows,
            (row) => row.paths,
            (row) => row.bytes,
          ),
      },
      wall,
    );
    changed("codex");
  }

  async function onTranscripts(picked: Transcript[]) {
    if (picked.length === 0) return;
    const review = await reviewed((waiting) => claudeReview(picked, waiting), CLAUDE_UNREAD);
    if (!review) return;
    const { rows } = review;
    used.add(review.sessionID);
    setHeld((last) => last && spent(last, used));
    await runConfirmedInMint<TranscriptResult>(
      cli,
      { action: "disk.compress", sessionID: review.sessionID, itemIDs: rows.map((row) => row.id) },
      {
        done: transcriptReceipt,
        failed: "Mint could not remove these pictures",
        kept: (result) =>
          keptSizes(
            result.failures,
            rows,
            (row) => [row.path],
            (row) => row.sizeBytes,
          ),
      },
      wall,
    );
    changed("claude");
  }

  async function onArchives(rows: Archive[]) {
    if (!archives.data || rows.length === 0) return;
    await runConfirmedInMint<ArchiveResult>(
      cli,
      { action: "agent.optimize", sessionID: archives.data.sessionID, agentIDs: rows.map((row) => row.id) },
      {
        done: (result) =>
          `${plural(result.optimizedCount ?? 0, "archive")} optimized · ${formatCompact(result.savedBytes ?? 0)} back`,
        failed: "Mint could not optimize these archives",
        held: (result) => (result.quotaBlockedCount ?? 0) > 0,
      },
      wall,
    );
    // A whole look: the archives' rows are drawn last, and Codex's sizes change with them.
    lookAgain();
  }

  const isLoading = reading || (archivesAsked && archives.isLoading);
  const total =
    families.reduce((sum, family) => sum + family.bytes, 0) + transcripts.reduce((sum, row) => sum + row.sizeBytes, 0);

  const common = (
    <ActionPanel.Section>
      {!archivesAsked ? (
        <Action
          title="Find Archived Conversations to Optimize"
          icon={Icon.MagnifyingGlass}
          onAction={() => setArchivesAsked(true)}
        />
      ) : null}
      <Action
        title="Look Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={lookAgain}
      />
      <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
    </ActionPanel.Section>
  );

  const codexRow = (family: ConversationFamily) => {
    const isChosen = chosen.has(familyKey(family));
    const rows = isChosen && chosenFamilies.length ? chosenFamilies : [family];
    const many = rows.length > 1 ? ` ${plural(rows.length, "Conversation")}` : "";
    return (
      <List.Item
        key={familyKey(family)}
        id={conversationRowId.codex(familyKey(family))}
        icon={Icon.Message}
        title={family.title || "Untitled conversation"}
        subtitle={[
          family.archived ? "Archived" : undefined,
          family.conversations > 1 ? `${family.conversations} linked copies` : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
        accessories={[{ text: formatCompact(family.bytes) }, chosenAccessory(isChosen)]}
        actions={
          <ActionPanel>
            <Action
              title={isChosen ? "Deselect" : "Choose"}
              icon={isChosen ? Icon.Circle : Icon.CheckCircle}
              onAction={() => toggle(familyKey(family))}
            />
            <Action.Push
              title="Review Pictures"
              icon={Icon.Image}
              target={
                <Pictures
                  cli={cli}
                  source="conversations"
                  review={() => codexReview(rows)}
                  onRemoved={() => changed("codex")}
                />
              }
            />
            {(listed?.codex ?? answered.codex)?.optimizationAvailable ? (
              <Action
                title={`Optimize${many}…`}
                icon={Icon.Stars}
                shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                onAction={() => onFamilies("agents.optimize", rows)}
              />
            ) : null}
            <Action
              title={`Remove Pictures${many ? ` from${many}` : ""}…`}
              icon={Icon.EyeDisabled}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={() => onFamilies("agents.remove-media", rows)}
            />
            <Action
              title={`Delete${many || " Conversation"}…`}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.RemoveAll}
              onAction={() => onFamilies("agents.delete", rows)}
            />
            {family.paths[0] ? <Action.ShowInFinder path={family.paths[0]} /> : null}
            {common}
          </ActionPanel>
        }
      />
    );
  };

  const claudeRow = (transcript: Transcript) => {
    const isChosen = chosen.has(transcriptKey(transcript));
    const rows = isChosen && chosenTranscripts.length ? chosenTranscripts : [transcript];
    const many = rows.length > 1 ? ` from ${plural(rows.length, "Conversation")}` : "";
    return (
      <List.Item
        key={transcriptKey(transcript)}
        id={conversationRowId.claude(transcriptKey(transcript))}
        icon={Icon.Message}
        title={transcript.label}
        subtitle={shortPath(transcript.path)}
        accessories={[{ text: `${formatCompact(transcript.sizeBytes)} in pictures` }, chosenAccessory(isChosen)]}
        actions={
          <ActionPanel>
            <Action
              title={isChosen ? "Deselect" : "Choose"}
              icon={isChosen ? Icon.Circle : Icon.CheckCircle}
              onAction={() => toggle(transcriptKey(transcript))}
            />
            <Action.Push
              title="Review Pictures"
              icon={Icon.Image}
              target={
                <Pictures
                  cli={cli}
                  source="compression"
                  review={() => claudeReview(rows)}
                  onRemoved={() => changed("claude")}
                />
              }
            />
            <Action
              title={`Remove Pictures${many}…`}
              icon={Icon.EyeDisabled}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={() => onTranscripts(rows)}
            />
            <Action.ShowInFinder path={transcript.path} />
            {common}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={
        isLoading && !total ? "Reading AI conversations…" : `${formatCompact(total)} in AI conversations`
      }
    >
      {look.reading ? <AskingMintRow title="Mint is reading your AI conversations…" /> : null}
      {look.codexFailed ? (
        <List.Section title="Codex">
          <List.Item
            id={conversationRowId.codexError}
            icon={Icon.Warning}
            title={CODEX_UNREAD}
            subtitle={codex.error?.message}
            actions={<RetryActions onRetry={codex.read} />}
          />
        </List.Section>
      ) : null}
      {sections.map((section, index) =>
        section.tool === "codex" ? (
          <List.Section
            key={index}
            title="Codex"
            subtitle={index === 0 && families.length ? plural(families.length, "conversation") : undefined}
          >
            {section.rows.map(codexRow)}
          </List.Section>
        ) : (
          <List.Section key={index} title="Claude Code" subtitle="Conversations with pictures">
            {section.rows.map(claudeRow)}
          </List.Section>
        ),
      )}
      {look.claudeFailed ? (
        <List.Section title="Claude Code">
          <List.Item
            id={conversationRowId.claudeError}
            icon={Icon.Warning}
            title={CLAUDE_UNREAD}
            subtitle={claude.error?.message}
            actions={<RetryActions onRetry={claude.read} />}
          />
        </List.Section>
      ) : null}
      {archivesAsked ? (
        <List.Section title="Codex archives Mint can store smaller">
          {look.archivesFailed ? (
            <List.Item
              id={conversationRowId.archiveError}
              icon={Icon.Warning}
              title="Mint could not look"
              subtitle={archives.error?.message}
              actions={<RetryActions onRetry={lookAgain} />}
            />
          ) : null}
          {look.archives.map((archive) => {
            const isChosen = chosen.has(archive.id);
            const rows = isChosen ? look.archives.filter((row) => chosen.has(row.id)) : [archive];
            return (
              <List.Item
                key={archive.id}
                id={conversationRowId.archive(archive.id)}
                icon={Icon.Box}
                title={archive.title}
                subtitle={`saves about ${formatCompact(archive.estimatedSaving)}`}
                accessories={[{ text: formatCompact(archive.sizeBytes) }, chosenAccessory(isChosen)]}
                actions={
                  <ActionPanel>
                    <Action
                      title={isChosen ? "Deselect" : "Choose"}
                      icon={isChosen ? Icon.Circle : Icon.CheckCircle}
                      onAction={() => toggle(archive.id)}
                    />
                    <Action.ShowInFinder path={archive.path} />
                    <Action
                      title={rows.length > 1 ? `Optimize ${plural(rows.length, "Archive")}…` : "Optimize Archive…"}
                      icon={Icon.Stars}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                      onAction={() => onArchives(rows)}
                    />
                    {common}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}
    </List>
  );
}

/**
 * The pictures inside the chosen conversations, one by one, with a preview on
 * the right. Keep spares a picture from later picture removal; Remove takes
 * only the ticked ones (unticked ones are kept, as the app's drawer does), at
 * most PICTURES_PER_REQUEST at a time.
 */
function Pictures({
  cli,
  source,
  review: find,
  onRemoved,
}: {
  cli: string;
  source: "conversations" | "compression";
  /** The conversations with a review Mint takes now: the listed one, or a fresh read's when that one is over. */
  review: () => Promise<{ sessionID: string; rows: Array<{ id: string }> }>;
  /** Their sizes changed. */
  onRemoved: () => void;
}) {
  const { pop } = useNavigation();
  const wall = usePlanWall(cli);
  useEffect(() => {
    clearPreviews();
    return clearPreviews;
  }, []);
  const [review, setReview] = useState<PictureScan | undefined>();
  const scan = usePromise(
    async (path: string) => {
      const { sessionID, rows: conversations } = await find();
      if (!conversations.length) throw new Error(notApprovedText(LISTED_CHANGED));
      const itemIDs = conversations.map((row) => row.id);
      return runParity<PictureScan>(path, { action: "pictures.scan", source, sessionID, itemIDs }, 5 * 60_000);
    },
    [cli],
    { onData: setReview },
  );
  const [selected, setSelected] = useState<string | undefined>();
  const { chosen, toggle, clear } = useChosen();
  const rows = pictureRows(review);
  const picked = rows.filter((row) => chosen.has(row.id));
  const preview = usePromise(
    async (path: string, session: string, id: string) => {
      const answer = await runParity<PicturePreview>(
        path,
        { action: "pictures.preview", sessionID: session, itemID: id },
        60_000,
      );
      const folder = previewFolder();
      mkdirSync(folder, { recursive: true });
      const file = join(folder, `${id.replace(/[^A-Za-z0-9]/g, "")}.png`);
      writeFileSync(file, Buffer.from(answer.previewImage.data, "base64"));
      return { id, file };
    },
    [cli, review?.sessionID ?? "", selected ?? ""],
    { execute: Boolean(review?.sessionID && selected) },
  );

  /** Ticks one more picture, up to what one request to Mint takes. */
  function choose(id: string) {
    if (!chosen.has(id) && picked.length >= PICTURES_PER_REQUEST) {
      void showToast({
        style: Toast.Style.Failure,
        title: `Choose up to ${PICTURES_PER_REQUEST} pictures at a time`,
        message: "Remove or keep these, then choose more.",
      });
      return;
    }
    toggle(id);
  }

  async function keep(pictures: Picture[], kept: boolean) {
    if (!review || pictures.length === 0) return;
    const itemIDs = pictures.slice(0, PICTURES_PER_REQUEST).map((picture) => picture.id);
    const request = { action: "pictures.keep", sessionID: review.sessionID, itemIDs, kept };
    // What Mint says it changed, never what was asked (Mint's own count without a fresh review).
    const changed = (answer: PictureResult) =>
      picturesChanged(itemIDs, answer, kept) ?? answer.updatedPictureCount ?? 0;
    let result: PictureResult | undefined;
    if (kept) {
      // Keeping only spares pictures: Mint saves it without its window, as in MCP.
      try {
        result = await runParity<PictureResult>(cli, { ...request, confirmed: true });
        await showToast({ style: Toast.Style.Success, title: `Keeping ${plural(changed(result), "picture")}` });
      } catch (keepError) {
        await showFailureToast(keepError, { title: "Mint could not save the Keep choice" });
      }
    } else {
      result = await runConfirmedInMint<PictureResult>(cli, request, {
        done: (answer) => `${plural(changed(answer), "picture")} no longer kept`,
        failed: "Mint could not save the Keep choice",
      });
    }
    // The choice stays ticked when nothing was saved, to try again.
    if (result) clear();
    if (result?.review) setReview(result.review);
    else scan.revalidate();
  }

  async function remove(pictures: Picture[]) {
    if (!review || pictures.length === 0) return;
    const itemIDs = pictures.slice(0, PICTURES_PER_REQUEST).map((picture) => picture.id);
    const result = await runConfirmedInMint<PictureResult>(
      cli,
      { action: "pictures.remove", sessionID: review.sessionID, itemIDs },
      {
        done: (answer) => pictureRemovalReceipt(itemIDs, answer),
        failed: "Mint could not remove these pictures",
        kept: (answer) =>
          keptSizes(
            answer.failures,
            pictures.slice(0, PICTURES_PER_REQUEST),
            (picture) => [picture.id, ...picture.files],
            (picture) => picture.estimatedSavingBytes,
          ),
      },
      wall,
    );
    if (result) {
      clear();
      // The removed pictures' previews go with them.
      clearPreviews();
      onRemoved();
    }
    if (result?.review) setReview(result.review);
    else if (result) pop();
    else scan.revalidate();
  }

  return (
    <List
      isLoading={scan.isLoading || preview.isLoading}
      isShowingDetail={rows.length > 0}
      navigationTitle={picked.length ? `${plural(picked.length, "picture")} chosen` : "Pictures"}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
      searchBarPlaceholder={
        review
          ? rows.length > PICTURES_PER_REQUEST
            ? `${plural(rows.length, "picture")} · choose up to ${PICTURES_PER_REQUEST} at a time`
            : plural(rows.length, "picture")
          : "Reading the pictures…"
      }
    >
      {scan.error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Mint could not read the pictures"
          description={scan.error.message}
          actions={<RetryActions onRetry={scan.revalidate} />}
        />
      ) : null}
      {rows.map((picture) => {
        const isChosen = chosen.has(picture.id);
        // Free Disk's words for the same choice (Yukun, 2026-12-03, FM7).
        const toggleTitle = isChosen ? "Leave Out" : "Choose";
        // Only this picture's own preview: the one before stays in `data` while the next loads.
        const markdown =
          selected === picture.id && preview.data?.id === picture.id
            ? `![](${encodeURI(`file://${preview.data.file}`)}?raycast-height=350)`
            : "";
        return (
          <List.Item
            key={picture.id}
            id={picture.id}
            // The detail pane hides accessories, so the icon says what is chosen.
            icon={isChosen ? Icon.CheckCircle : picture.kept ? Icon.Pin : Icon.Image}
            title={picture.kept ? "Kept" : formatCompact(picture.estimatedSavingBytes)}
            subtitle={picture.copies > 1 ? `${picture.copies} copies` : undefined}
            detail={<List.Item.Detail markdown={markdown} />}
            actions={
              <ActionPanel>
                <Action
                  title={toggleTitle}
                  icon={isChosen ? Icon.Circle : Icon.CheckCircle}
                  onAction={() => choose(picture.id)}
                />
                {picture.files[0] ? (
                  <Action.ShowInFinder title="Show Conversation in Finder" path={picture.files[0]} />
                ) : null}
                {picture.kept ? (
                  <Action title="Stop Keeping…" icon={Icon.PinDisabled} onAction={() => keep([picture], false)} />
                ) : (
                  <Action
                    title={picked.length ? `Keep ${plural(picked.length, "Chosen Picture")}` : "Keep This Picture"}
                    icon={Icon.Pin}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                    onAction={() => keep(picked.length ? picked : [picture], true)}
                  />
                )}
                <Action
                  title={picked.length ? `Remove ${plural(picked.length, "Chosen Picture")}…` : "Remove This Picture…"}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(picked.length ? picked : [picture])}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
