import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Form,
  getPreferenceValues,
  getSelectedText,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
  type LaunchProps,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  appendRichClipboardLinks,
  checkLink,
  clipboardText,
  extractLinks,
  insertedRange,
  MAX_LINKS,
  planLinkCheck,
  restoreRichPaste,
  type CheckResult,
  type ProviderCredentials,
  type SharedLink,
} from "./links";

const maxDraftLength = 32_000;
const noLinksError = "Paste at least one web link.";
const checksAtOnce = 4;
const reviewId = "check-preview";
const summaryId = "results-summary";
const googleSharingHelp = "https://support.google.com/drive/answer/7166529";
const accessNote = "People you’ve invited may already have access.";

const outcomes = {
  access: {
    title: "Needs Access",
    icon: Icon.Lock,
    color: Color.Orange,
  },
  signIn: { title: "Sign-In Required", icon: Icon.Lock, color: Color.Orange },
  unknown: { title: "Couldn’t Check", icon: Icon.QuestionMarkCircle, color: Color.SecondaryText },
  open: { title: "Anyone Can Open", icon: Icon.CheckCircle, color: Color.Green },
  reported: {
    title: "Sharing Information",
    icon: Icon.Globe,
    color: Color.Blue,
  },
  pending: { title: "Checking", icon: Icon.CircleProgress, color: Color.SecondaryText },
} as const;
const outcomeOrder = ["access", "signIn", "unknown", "open", "reported", "pending"] as const;

type Source = "Selected Text" | "Clipboard" | "Draft";
type SetupProvider = "Figma" | "Notion";
type Row = { link: SharedLink; result?: CheckResult };
type Batch = {
  draft: string;
  source: Source;
  rows: Row[];
  phase: "preview" | "results";
  example?: true;
  error?: string;
};
type Context = { example?: boolean; state?: "empty" | "example-preview" | "example-results" };
type Counts = Record<Exclude<keyof typeof outcomes, "pending">, number>;

const exampleResults: CheckResult[] = [
  {
    link: {
      url: "https://docs.google.com/document/d/example-event-checklist/edit",
      provider: "Google",
      label: "Event checklist",
    },
    status: "access",
    reason: "sign-in",
    detail: "This link opens a Google sign-in page.",
  },
  {
    link: {
      url: "https://docs.google.com/document/d/example-event-agenda/edit",
      provider: "Google",
      label: "Event agenda",
    },
    status: "open",
    detail: "This Google Doc opened without signing in.",
  },
  {
    link: {
      url: "https://docs.google.com/spreadsheets/d/example-session-schedule/edit",
      provider: "Google",
      label: "Session schedule",
    },
    status: "open",
    detail: "This Google Sheet opened without signing in.",
  },
  {
    link: {
      url: "https://drive.google.com/drive/folders/example-workshop-resources",
      provider: "Google",
      label: "Workshop resources",
    },
    status: "open",
    detail: "This Google Drive folder opened without signing in.",
  },
];
const exampleDraft = `Here are the links for Saturday’s workshop:

${exampleResults.map(({ link }) => `[${link.label}](${link.url})`).join("\n")}`;
const example: Batch = {
  draft: exampleDraft,
  source: "Draft",
  phase: "results",
  example: true,
  rows: exampleResults.map((result) => ({ link: result.link, result })),
};
const examplePreview: Batch = {
  ...example,
  phase: "preview",
  rows: exampleResults.map(({ link }) => ({ link })),
};

function outcomeFor(result?: CheckResult): (typeof outcomeOrder)[number] {
  if (!result) return "pending";
  if (result.status === "access" && result.reason === "sign-in") return "signIn";
  if (result.source === "sharing" && result.status === "open") return "reported";
  return result.status;
}

function getDraftError(text: string, links: SharedLink[]): string | undefined {
  if (text.length > maxDraftLength) return "This draft is too long. Check one part at a time.";
  if (links.length > MAX_LINKS) return `Check up to ${MAX_LINKS} distinct links at a time.`;
  if (links.length === 0) return noLinksError;
}

function prepareRows(links: SharedLink[], preferences: ProviderCredentials): Row[] {
  return links.map((link) => {
    const plan = planLinkCheck(link, preferences);
    return { link, result: "result" in plan ? plan.result : undefined };
  });
}

function makeBatch(draft: string, source: Source): Batch {
  const links = extractLinks(draft.slice(0, maxDraftLength));
  const error = getDraftError(draft, links);
  return {
    draft: draft.slice(0, maxDraftLength),
    rows: error ? [] : prepareRows(links, getPreferenceValues<ProviderCredentials>()),
    source,
    error,
    phase: "preview",
  };
}

function pluralLinks(count: number): string {
  return `${count} ${count === 1 ? "link" : "links"}`;
}

function readyCount(rows: Row[]): number {
  return rows.filter(({ result }) => !result).length;
}

function linkReadiness(rows: Row[]): string {
  const ready = readyCount(rows);
  const needsSetup = rows.filter(({ result }) => result?.setup).length;
  const skipped = rows.length - ready - needsSetup;
  return [
    ready > 0 && `${ready} ready to check`,
    needsSetup > 0 && `${needsSetup} need${needsSetup === 1 ? "s" : ""} setup`,
    skipped > 0 && `${skipped} can’t be checked`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function checkTitle(rows: Row[]): string {
  const count = readyCount(rows);
  if (!rows.length) return "Check Links";
  if (!count) return "View Link Status";
  return count === 1 ? "Check 1 Link" : `Check ${count} Links`;
}

function resultHeadline(counts: Counts, checking: boolean): string {
  if (checking) return "Checking links";
  if (counts.access && counts.signIn) return `${pluralLinks(counts.access + counts.signIn)} to review`;
  if (counts.access) return `${pluralLinks(counts.access)} ${counts.access === 1 ? "needs" : "need"} access`;
  if (counts.signIn) return `${pluralLinks(counts.signIn)} ${counts.signIn === 1 ? "requires" : "require"} sign-in`;
  if (counts.unknown) return `Couldn’t check ${pluralLinks(counts.unknown)}`;
  if (counts.reported) return "Links checked";
  return "Opens without signing in";
}

async function readClipboard(): Promise<string> {
  const clipboard = await Clipboard.read();
  const text = clipboardText(clipboard);
  return text.length > maxDraftLength ? text : appendRichClipboardLinks(text, clipboard.html);
}

async function readInitialSource(): Promise<{ text: string; source: Source }> {
  const selected = await getSelectedText().catch(() => "");
  if (selected.trim()) return { text: selected, source: "Selected Text" };
  return { text: await readClipboard(), source: "Clipboard" };
}

function makeSummary(rows: Row[], isExample: boolean): string {
  const lines = [
    isExample ? "Shared link check (example)" : "Shared link check",
    ...outcomeOrder.flatMap((outcome) => {
      const count = rows.filter(({ result }) => outcomeFor(result) === outcome).length;
      return count ? [`${outcomes[outcome].title}: ${count}`] : [];
    }),
    "",
    accessNote,
  ];
  return lines.join("\n");
}

function linkReference(value: string): string {
  const url = new URL(value);
  const path = url.pathname.replace(/\/(?:edit|view|preview|pub|pubhtml|present|embed)\/?$/, "").replace(/\/$/, "");
  const identifier =
    url.hostname === "drive.google.com" && path === "/open" ? url.searchParams.get("id") : path.split("/").pop();
  return identifier ? `…${identifier.slice(-8)}` : url.hostname;
}

export default function CheckSharedLinks({
  launchContext,
}: Pick<LaunchProps<{ launchContext: Context }>, "launchContext">) {
  const shouldReadContext = !launchContext?.example && !launchContext?.state;
  const [batch, setBatch] = useState<Batch | undefined>(() => {
    if (launchContext?.state === "example-preview") return examplePreview;
    if (launchContext?.state === "example-results" || launchContext?.example) return example;
  });
  const [initialLoading, setInitialLoading] = useState(shouldReadContext);
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>(() => {
    if (launchContext?.state === "example-preview") return reviewId;
    if (launchContext?.state === "example-results" || launchContext?.example) return summaryId;
  });
  const activeRun = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  const preview = useCallback((input: Batch) => {
    if (!mounted.current) return;
    activeRun.current?.abort();
    activeRun.current = new AbortController();
    setInitialLoading(false);
    setFilter("");
    setSelectedId(reviewId);

    setBatch(input);
  }, []);

  const start = useCallback((input: Batch) => {
    if (!mounted.current || input.error || !input.rows.length) return;
    activeRun.current?.abort();
    const controller = new AbortController();
    activeRun.current = controller;
    setFilter("");
    setSelectedId(summaryId);
    if (input.example) {
      setBatch(example);
      return;
    }
    const preferences = getPreferenceValues<ProviderCredentials>();
    const prepared = prepareRows(
      input.rows.map(({ link }) => link),
      preferences,
    );
    setBatch({ ...input, rows: prepared, phase: "results" });
    const remaining = prepared.entries();
    async function checkNextLinks() {
      for (const [index, row] of remaining) {
        if (controller.signal.aborted) return;
        if (row.result) continue;
        const { link } = row;
        const result = await checkLink(link, controller.signal, preferences).catch((): CheckResult => ({
          link,
          status: "unknown",
          detail: "This check could not be completed. Try again or open the original link.",
        }));
        setBatch((current) => {
          if (!current || controller.signal.aborted) return current;
          const rows = current.rows.slice();
          rows[index] = { link, result };
          return { ...current, rows };
        });
      }
    }
    for (let worker = 0; worker < Math.min(checksAtOnce, readyCount(prepared)); worker++) {
      void checkNextLinks();
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    const startingRun = activeRun.current;
    if (shouldReadContext) {
      void readInitialSource()
        .then(({ text, source }) => {
          if (!active || startingRun !== activeRun.current) return;
          if (extractLinks(text.slice(0, maxDraftLength)).length > 0) preview(makeBatch(text, source));
        })
        .catch(() => {
          if (active && startingRun === activeRun.current) {
            void showToast({ style: Toast.Style.Failure, title: "Couldn’t read the clipboard" });
          }
        })
        .finally(() => {
          if (active) setInitialLoading(false);
        });
    }
    return () => {
      active = false;
      mounted.current = false;
      activeRun.current?.abort();
    };
  }, [shouldReadContext, preview]);

  const rows = batch?.rows ?? [];
  const isPreview = batch?.phase === "preview";
  const counts: Counts = { access: 0, signIn: 0, unknown: 0, open: 0, reported: 0 };
  for (const { result } of rows) {
    const outcome = outcomeFor(result);
    if (outcome !== "pending") counts[outcome]++;
  }
  const completed = counts.access + counts.signIn + counts.unknown + counts.open + counts.reported;
  const checking = !isPreview && completed < rows.length;
  const isExample = batch?.example === true;
  const draft = isExample ? "" : (batch?.draft ?? "");
  const filterText = filter.trim().toLowerCase();
  const labelCounts = new Map<string, number>();
  for (const { link, result } of rows) {
    const label = result?.link.label ?? link.label;
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }
  const visibleRows = rows.filter(({ link, result }) =>
    `${result?.link.label ?? link.label} ${link.provider} ${link.url} ${result?.detail ?? ""}`
      .toLowerCase()
      .includes(filterText),
  );
  const firstReview =
    rows.find(({ result }) => result?.status === "access") ?? rows.find(({ result }) => result?.status === "unknown");
  const summaryTitle = resultHeadline(counts, checking);
  const summaryOutcome = checking
    ? "pending"
    : (outcomeOrder.find((outcome) => outcome !== "pending" && outcome !== "open" && counts[outcome] > 0) ?? "open");

  const editAction = (
    <Action.Push
      title={draft ? "Edit Message" : "Paste Links"}
      icon={Icon.Pencil}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={<DraftForm draft={draft} onCheck={start} onPreview={preview} />}
    />
  );
  const clipboardAction = (
    <Action
      title="Use Copied Links"
      icon={Icon.Clipboard}
      onAction={async () => {
        const startingRun = activeRun.current;
        try {
          const text = await readClipboard();
          if (startingRun === activeRun.current) preview(makeBatch(text, "Clipboard"));
        } catch {
          await showToast({ style: Toast.Style.Failure, title: "Couldn’t read the clipboard" });
        }
      }}
    />
  );
  const showExamplePreview = (
    <Action
      title="Review Example Links"
      icon={Icon.List}
      onAction={() => {
        setFilter("");
        setSelectedId(reviewId);
        setBatch(examplePreview);
      }}
    />
  );
  const checkButtonTitle = isExample ? "Show Example Results" : checkTitle(rows);
  const checkAction = batch && <Action title={checkButtonTitle} icon={Icon.CheckList} onAction={() => start(batch)} />;
  const batchActions = (
    <ActionPanel.Section>
      {!isExample && editAction}
      {!isExample && clipboardAction}
      {batch && !isPreview && !!rows.length && !isExample && (
        <Action
          title={checking ? "Restart Checks" : "Check Again"}
          icon={Icon.ArrowClockwise}
          onAction={() => start(batch)}
        />
      )}
      {isExample ? !isPreview && showExamplePreview : <ExampleAction />}
    </ActionPanel.Section>
  );
  const title = isExample
    ? "Can They Open It? · Example"
    : isPreview && rows.length
      ? "Detected Links"
      : "Can They Open It?";
  if (!batch && !initialLoading) {
    return <DraftForm draft="" onCheck={start} onPreview={preview} isWelcome />;
  }

  const showEmpty = rows.length === 0 || (!isPreview && visibleRows.length === 0);
  const showSummary = !isPreview && !showEmpty && rows.length > 0 && !filterText;

  return (
    <List
      key={isPreview ? "review" : "results"}
      navigationTitle={title}
      isLoading={initialLoading || checking}
      isShowingDetail={!showEmpty && rows.length > 0}
      searchBarPlaceholder="Find a link…"
      searchText={filter}
      onSearchTextChange={setFilter}
      selectedItemId={selectedId}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
    >
      {showEmpty && (
        <List.EmptyView
          icon={rows.length === 0 ? Icon.Link : Icon.MagnifyingGlass}
          title={
            initialLoading
              ? "Looking for Links"
              : rows.length
                ? "No Matching Links"
                : batch?.error
                  ? "Add Links to Check"
                  : "Check Links Before You Share"
          }
          description={
            batch?.error ??
            (rows.length ? "Try the link name or the site it’s from." : "Paste a link or a message to get started.")
          }
          actions={<ActionPanel>{batchActions}</ActionPanel>}
        />
      )}
      {isPreview && rows.length > 0 && (
        <>
          <List.Item
            id={reviewId}
            title={checkButtonTitle}
            icon={{ source: Icon.CheckList, tintColor: Color.Blue }}
            detail={<ReviewOverview rows={rows} isExample={isExample} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>{checkAction}</ActionPanel.Section>
                {batchActions}
              </ActionPanel>
            }
          />
          <List.Section
            title={
              isExample ? "Example Links" : batch.source === "Draft" ? "From Your Message" : `From ${batch.source}`
            }
          >
            {visibleRows.map(({ link, result }) => (
              <List.Item
                key={link.url}
                id={link.url}
                title={link.label}
                subtitle={(labelCounts.get(link.label) ?? 0) > 1 ? linkReference(link.url) : undefined}
                icon={Icon.Link}
                accessories={result ? [{ text: result.setup ? "Needs Setup" : "Can’t Check" }] : undefined}
                detail={
                  <List.Item.Detail
                    markdown={`## ${escapeMarkdown(link.label)}\n\n${result?.detail ?? "This link is ready to check."}`}
                    metadata={<LinkMetadata link={link} />}
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {checkAction}
                      {!isExample && <Action.CopyToClipboard title="Copy Original Link" content={link.url} concealed />}
                    </ActionPanel.Section>
                    {batchActions}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
      {showSummary && (
        <List.Item
          id={summaryId}
          title={summaryTitle}
          icon={{ source: outcomes[summaryOutcome].icon, tintColor: outcomes[summaryOutcome].color }}
          detail={<BatchOverview counts={counts} total={rows.length} completed={completed} firstReview={firstReview} />}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {firstReview && (
                  <Action
                    title="Review First Link"
                    icon={Icon.ArrowRight}
                    onAction={() => setSelectedId(firstReview.link.url)}
                  />
                )}
                {!checking && <Action.CopyToClipboard title="Copy Summary" content={makeSummary(rows, isExample)} />}
              </ActionPanel.Section>
              {batchActions}
            </ActionPanel>
          }
        />
      )}
      {!isPreview &&
        outcomeOrder.map((outcome) => {
          const group = visibleRows.filter(({ result }) => outcomeFor(result) === outcome);
          if (!group.length) return null;
          const decoration = outcomes[outcome];
          return (
            <List.Section
              key={outcome}
              title={decoration.title}
              subtitle={outcome === "pending" ? `${completed} of ${rows.length} checked` : `${group.length}`}
            >
              {group.map(({ link, result }) => {
                const title = result?.link.label ?? link.label;
                return (
                  <List.Item
                    key={link.url}
                    id={link.url}
                    title={title}
                    subtitle={(labelCounts.get(title) ?? 0) > 1 ? linkReference(link.url) : undefined}
                    icon={{ source: decoration.icon, tintColor: decoration.color }}
                    detail={<ResultDetail row={{ link, result }} />}
                    actions={
                      <ActionPanel>
                        {result && (
                          <ActionPanel.Section>
                            {!isExample && (
                              <>
                                {result.setup && (
                                  <Action.Push
                                    title={result.setup === "Figma" ? "Connect Figma" : "Connect Notion"}
                                    icon={Icon.Gear}
                                    target={<ProviderSetup provider={result.setup} />}
                                  />
                                )}
                                {result.publicUrl && (
                                  <Action.OpenInBrowser title="Open Public Link" url={result.publicUrl} />
                                )}
                                {link.provider !== "Other" && (
                                  <Action.OpenInBrowser title={`Open in ${providerName(link)}`} url={link.url} />
                                )}
                                <Action.CopyToClipboard title="Copy Original Link" content={link.url} concealed />
                              </>
                            )}
                            {!checking && (
                              <Action.CopyToClipboard title="Copy Summary" content={makeSummary(rows, isExample)} />
                            )}
                          </ActionPanel.Section>
                        )}
                        {!isExample && result && link.provider === "Other" && (
                          <ActionPanel.Section>
                            <Action.OpenInBrowser title={`Open ${new URL(link.url).hostname}`} url={link.url} />
                          </ActionPanel.Section>
                        )}
                        {!isExample && result?.status === "access" && link.provider === "Google" && (
                          <ActionPanel.Section>
                            <Action.OpenInBrowser title="Google Drive Sharing Help" url={googleSharingHelp} />
                          </ActionPanel.Section>
                        )}
                        {batchActions}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          );
        })}
    </List>
  );
}

function ExampleAction() {
  return (
    <Action.Push
      title="Try an Example"
      icon={Icon.LightBulb}
      shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
      target={<CheckSharedLinks launchContext={{ state: "example-preview" }} />}
    />
  );
}

function DraftForm({
  draft,
  onCheck,
  onPreview,
  isWelcome = false,
}: {
  draft: string;
  onCheck: (batch: Batch) => void;
  onPreview: (batch: Batch) => void;
  isWelcome?: boolean;
}) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const [text, setText] = useState(draft);
  const current = useRef(draft);
  const pendingPaste = useRef<{ text: string; restored: Promise<string> } | undefined>(undefined);
  const input = makeBatch(text, "Draft");

  function updateText(value: string) {
    current.current = value;
    setError(undefined);
    setText(value);
  }

  function change(value: string) {
    const range = insertedRange(current.current, value);
    updateText(value);
    pendingPaste.current = undefined;
    if (range.end - range.start < 2 || value.length > maxDraftLength) return;
    const restored = Clipboard.read()
      .then((clipboard) => restoreRichPaste(value, range, clipboard))
      .catch(() => value);
    const pending = { text: value, restored };
    pendingPaste.current = pending;
    void restored.then((withLinks) => {
      if (pendingPaste.current === pending && current.current === value && withLinks !== value) {
        updateText(withLinks);
      }
    });
  }

  async function pasteCopiedMessage() {
    try {
      const copied = await readClipboard();
      if (!copied.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "No text on the clipboard" });
        return;
      }
      pendingPaste.current = undefined;
      updateText([current.current, copied].filter(Boolean).join("\n"));
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Couldn’t read the clipboard" });
    }
  }

  async function submit({ text }: { text: string }, next: (batch: Batch) => void) {
    const pending = pendingPaste.current;
    const value = pending?.text === text ? await pending.restored : text;
    if (current.current !== text && current.current !== value) return false;
    const batch = makeBatch(value, "Draft");
    if (batch.error) {
      setError(batch.error);
      return false;
    }
    next(batch);
    if (!isWelcome) pop();
  }

  const guidance = text.trim()
    ? (input.error ??
      `${linkReadiness(input.rows)}. ${readyCount(input.rows) ? "Press ⌘↵ to check." : "Press ⌘↵ for details."}`)
    : undefined;

  return (
    <Form
      navigationTitle={isWelcome ? "Can They Open It?" : "Edit Message"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={checkTitle(input.rows)}
            icon={Icon.CheckList}
            onSubmit={(values: { text: string }) => submit(values, onCheck)}
          />
          <Action.SubmitForm
            title="View Detected Links"
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onSubmit={(values: { text: string }) => submit(values, onPreview)}
          />
          <Action
            title="Paste Copied Message"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={pasteCopiedMessage}
          />
          {isWelcome && <ExampleAction />}
        </ActionPanel>
      }
    >
      {isWelcome && <Form.Description text="Are your links public?" />}
      <Form.TextArea
        id="text"
        title="Message"
        placeholder="Paste a link or a whole message…"
        autoFocus
        value={text}
        error={error}
        onChange={change}
      />
      {guidance && !error && <Form.Description text={guidance} />}
      {(error ?? input.error) === noLinksError && !!text.trim() && (
        <Form.Description text="For formatted hyperlinks, try Paste Copied Message (⌘⇧V)." />
      )}
    </Form>
  );
}

function providerName(link: SharedLink): string {
  if (link.provider === "Google") return "Google Drive";
  return link.provider === "Other" ? new URL(link.url).hostname : link.provider;
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()<>~]/g, "\\$&");
}

function ReviewOverview({ rows, isExample }: { rows: Row[]; isExample: boolean }) {
  const providers = new Set(rows.map(({ link }) => (link.provider === "Other" ? "Other sites" : providerName(link))));
  return (
    <List.Item.Detail
      markdown={
        isExample
          ? "## Try a sample check\n\nSee what a result looks like using fictional links."
          : `## ${pluralLinks(rows.length)} found\n\n${linkReadiness(rows)}.\n\n${readyCount(rows) ? "Press Return to check. The rest of your message stays on your Mac." : "Press Return to see why these links can’t be checked."}`
      }
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title={`${rows.length} ${rows.length === 1 ? "Link" : "Links"} From`}>
            {[...providers].map((provider) => (
              <List.Item.Detail.Metadata.TagList.Item key={provider} text={provider} color={Color.SecondaryText} />
            ))}
          </List.Item.Detail.Metadata.TagList>
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function BatchOverview({
  counts,
  total,
  completed,
  firstReview,
}: {
  counts: Counts;
  total: number;
  completed: number;
  firstReview?: Row;
}) {
  const checking = completed < total;
  const body: string[] = [];
  if (checking) body.push(`${completed} of ${total} checked.`);
  if (counts.open) body.push(`${pluralLinks(counts.open)} opened without signing in.`);
  if (counts.unknown && (counts.access || counts.signIn)) body.push(`Couldn’t check ${pluralLinks(counts.unknown)}.`);
  if (counts.reported) body.push(`Sharing information for ${pluralLinks(counts.reported)}.`);
  if (!checking && firstReview) body.push(`Start with **${escapeMarkdown(firstReview.link.label)}**.`);

  return <List.Item.Detail markdown={`# ${resultHeadline(counts, checking)}\n\n${body.join("\n\n")}`} />;
}

function LinkMetadata({ link, result }: Row) {
  const status = outcomeFor(result);
  const outcome = outcomes[status];
  return (
    <List.Item.Detail.Metadata>
      {result && result.status !== "access" && (
        <List.Item.Detail.Metadata.TagList title="Access">
          <List.Item.Detail.Metadata.TagList.Item
            text={
              result.publicUrl ? "Published Link Available" : status === "reported" ? "Set to Public" : outcome.title
            }
            color={outcome.color}
          />
        </List.Item.Detail.Metadata.TagList>
      )}
      {result?.status === "access" && (
        <>
          <List.Item.Detail.Metadata.Label title="Link" text={link.label} />
          <List.Item.Detail.Metadata.Label
            title="Checked"
            text={result.source === "sharing" ? "Figma sharing settings" : "Without signing in"}
          />
        </>
      )}
      <List.Item.Detail.Metadata.Label title="Website" text={new URL(link.url).hostname} />
    </List.Item.Detail.Metadata>
  );
}

function ResultDetail({ row: { link, result } }: { row: Row }) {
  if (result?.status === "access") {
    const signIn = result.reason === "sign-in";
    const heading = signIn ? "Sign-in required" : "Needs access";
    const explanation = signIn ? accessNote : `${result.detail} ${accessNote}`;
    const nextSteps =
      link.provider === "Google"
        ? [
            "- **Keep it private.** Add the recipient under **Share**.",
            "- **Share with anyone.** Check **Share → General access**.",
          ].join("\n")
        : "In Figma, open **Share** to check access or invite the recipient.";
    return (
      <List.Item.Detail
        markdown={`## ${heading}\n\n${explanation}\n\n### Before you send\n\n${nextSteps}`}
        metadata={<LinkMetadata link={link} result={result} />}
      />
    );
  }

  return (
    <List.Item.Detail
      markdown={`## ${escapeMarkdown(link.label)}\n\n${result?.detail ?? "Checking who can open this link."}`}
      metadata={<LinkMetadata link={link} result={result} />}
    />
  );
}

const providerGuides = {
  Figma: {
    url: "https://developers.figma.com/docs/rest-api/personal-access-tokens/",
    steps:
      "Create a personal access token with the `file_metadata:read` scope. Paste it into **Figma Personal Access Token** in Raycast.",
    scope:
      "You’ll see if the file link is public or limited to your team. For prototypes, check the Share menu in Figma.",
  },
  Notion: {
    url: "https://developers.notion.com/guides/connections-and-tokens/internal-connections",
    steps:
      "Create an internal connection with **Read content**, share the page with that connection, and paste the token into **Notion Integration Token** in Raycast.",
    scope: "You’ll see a public link when the page is published to the web.",
  },
} as const;

function ProviderSetup({ provider }: { provider: SetupProvider }) {
  const guide = providerGuides[provider];
  return (
    <Detail
      navigationTitle={`Set Up ${provider}`}
      markdown={`## Connect ${provider}\n\n${guide.steps}\n\n${guide.scope}`}
      actions={
        <ActionPanel>
          <Action title="Open Extension Settings" icon={Icon.Gear} onAction={() => openExtensionPreferences()} />
          <Action.OpenInBrowser title={`Read ${provider} Setup Guide`} url={guide.url} />
        </ActionPanel>
      }
    />
  );
}
