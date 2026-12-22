// The look Grid and the full-width preview, and the actions both share.
import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Grid,
  Icon,
  Keyboard,
  environment,
  open,
  showHUD,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { REPO_SECTIONS } from "glancecard";
import { STARS } from "glancecard/setup";
import { runAppleScript, showFailureToast, usePromise } from "@raycast/utils";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { useState, type ReactElement } from "react";
import {
  cardFile,
  exportFile,
  exportName,
  targetTitle,
  targetUrl,
  type Card,
  type CardOptions,
  type Target,
} from "../lib/cards";
import { parseLogin, viewerLogin } from "../lib/github";
import { useCard, useCardOptions } from "../lib/hooks";
import { choiceFor, defaultLook, lookGroups, lookTitle, otherSide, seasonNote } from "../lib/looks";
import type { SetupRequest } from "../lib/setup";
import { UseOnGitHub } from "./setup-form";

/** A login's card, the profile's or its year's: the login typed, or whoever signed in. */
export function LoginLookGrid({ kind, typed: raw }: { kind: "profile" | "year"; typed?: string }) {
  const typed = raw?.trim() ?? "";
  const login = typed ? parseLogin(typed) : null;
  // No login typed: the card of whoever signed in.
  const { data: viewer, error } = usePromise(viewerLogin, [], { execute: !typed });
  if (typed && !login) return <Detail markdown={`# "${typed}" is not a GitHub login`} />;
  if (error) return <Detail markdown={`# Could not read your GitHub\n\n${error.message}`} />;
  const who = login ?? viewer;
  if (!who) return <Detail isLoading markdown="" />;
  return <LookGrid target={{ kind, login: who }} />;
}

/** Every look of a card, each drawn with the card's own data: picking a look is seeing it. */
export function LookGrid({ target, pushed = false }: { target: Target; pushed?: boolean }) {
  const { card, isLoading, error, revalidate } = useCard(target);
  const [options, setOptions] = useCardOptions();
  const [selected, setSelected] = useState(defaultLook(environment.appearance));
  // A repository's card is long: its Grid shows the top of it. A profile's and a year's are shown whole.
  const thumb = target.kind === "repo";
  return (
    <Grid
      onSelectionChange={(id) => id && setSelected(id)}
      isLoading={isLoading}
      columns={3}
      aspectRatio={thumb ? "3/2" : "3/4"}
      fit={Grid.Fit.Contain}
      navigationTitle={pushed ? targetTitle(card?.target ?? target) : undefined}
      searchBarPlaceholder="Filter looks"
      selectedItemId={defaultLook(environment.appearance)}
    >
      {!card ? (
        <Grid.EmptyView
          icon={error ? Icon.Warning : Icon.Hourglass}
          title={error ? `Could not read ${targetTitle(target)}` : `Reading ${targetTitle(target)}…`}
          description={error?.message ?? "Its cards are drawn here once GitHub answers."}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        lookGroups().map((group) => (
          <Grid.Section key={group.title} title={group.title}>
            {group.looks.map((look) => (
              <Grid.Item
                key={look}
                id={look}
                content={{ source: cardFile(card, look, options, thumb) }}
                // The full card is drawn for the selected look alone: 25 of them on every render filled the support folder.
                quickLook={
                  look === selected ? { path: cardFile(card, look, options), name: exportName(card, look) } : undefined
                }
                title={lookTitle(look)}
                subtitle={seasonNote(look) ?? undefined}
                keywords={[look, group.title]}
                actions={
                  <CardActions
                    card={card}
                    look={look}
                    options={options}
                    setOptions={setOptions}
                    onRefresh={revalidate}
                    show={<CardPreview target={card.target} look={look} />}
                  />
                }
              />
            ))}
          </Grid.Section>
        ))
      )}
    </Grid>
  );
}

/** One card at full width, in one look; ⌘T turns it to its other side. */
export function CardPreview({ target, look: first }: { target: Target; look: string }) {
  const [look, setLook] = useState(first);
  const [options, setOptions] = useCardOptions();
  // Its own read of the card, kept or fresh, so Read Again redraws this view and not only the Grid behind it.
  const { card, isLoading, revalidate: onRefresh } = useCard(target);
  if (!card) return <Detail isLoading={isLoading} markdown="" />;
  const file = cardFile(card, look, options);
  const title = targetTitle(card.target);
  return (
    <Detail
      navigationTitle={`${title} · ${lookTitle(look)}`}
      markdown={`![${title} in ${lookTitle(look)}](${pathToFileURL(file).href})`}
      actions={
        <CardActions
          card={card}
          look={look}
          options={options}
          setOptions={setOptions}
          onRefresh={onRefresh}
          onSide={setLook}
        />
      }
    />
  );
}

interface CardActionsProps {
  card: Card;
  look: string;
  options: CardOptions;
  setOptions: (options: CardOptions) => void;
  onRefresh: () => void;
  /** The preview to push: set in the Grid, absent in the preview itself. */
  show?: ReactElement;
  /** Turns the preview to another look: set in the preview only. */
  onSide?: (look: string) => void;
}

function CardActions({ card, look, options, setOptions, onRefresh, show, onSide }: CardActionsProps) {
  const repo = card.target.kind === "repo";
  const year = card.target.kind === "year";
  const side = otherSide(look);
  // The full card is drawn only when an action needs it, not for every look of the Grid.
  const svg = () => readFileSync(cardFile(card, look, options), "utf8");
  const toggle = (section: string) => {
    const on = options.sections.includes(section);
    const sections = REPO_SECTIONS.filter((s) => (s === section ? !on : options.sections.includes(s)));
    if (!sections.length) return showToast({ style: Toast.Style.Failure, title: "A card needs one section at least" });
    setOptions({ ...options, sections });
  };
  // What the setup takes from this card: the card itself, its look and how it is drawn. The year is
  // drawn beside the profile card, by its step: it asks for both, and leaves its stars chart alone.
  const request: SetupRequest = year
    ? { profile: true, year: true, choice: { ...choiceFor(look), calendar: options.calendar } }
    : {
        profile: card.target.kind === "profile",
        repo: card.target.kind === "repo" ? card.target.full : undefined,
        choice: { ...choiceFor(look), calendar: options.calendar, stars: options.starsChart },
        sections: repo ? options.sections : undefined,
      };
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {show ? <Action.Push title="Show Card" icon={Icon.Eye} target={show} /> : null}
        {show ? <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} /> : null}
        {onSide ? (
          <Action
            title="Quick Look"
            icon={Icon.Eye}
            shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
            onAction={() => quickLook(exportFile(card, look, options))}
          />
        ) : null}
        <Action
          title="Open in Browser"
          icon={Icon.Globe}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={async () => {
            try {
              await open(exportFile(card, look, options), await defaultBrowser());
            } catch (error) {
              await showFailureToast(error, { title: "Could not open the card" });
            }
          }}
        />
        {card.mine ? (
          <Action.Push title="Use on GitHub" icon={Icon.Upload} target={<UseOnGitHub request={request} />} />
        ) : repo ? (
          <Action.Push
            title="Add to My Glancecard Workflow"
            icon={Icon.PlusCircle}
            target={<UseOnGitHub request={request} />}
          />
        ) : null}
        {onSide && side ? (
          <Action
            title={`Show ${lookTitle(side)}`}
            icon={Icon.CircleProgress50}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => onSide(side)}
          />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Copy SVG"
          icon={Icon.CopyClipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={async () => {
            await Clipboard.copy(svg());
            await showHUD("Copied the SVG");
          }}
        />
        <Action
          title="Copy SVG File"
          icon={Icon.Document}
          onAction={async () => {
            await Clipboard.copy({ file: exportFile(card, look, options) });
            await showHUD(`Copied ${exportName(card, look)}`);
          }}
        />
        <Action
          title="Save to Downloads"
          icon={Icon.Download}
          shortcut={Keyboard.Shortcut.Common.Save}
          onAction={async () => {
            const file = freeName(path.join(homedir(), "Downloads", exportName(card, look)));
            copyFileSync(cardFile(card, look, options), file);
            await showInFinder(file);
          }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Drawing">
        <ActionPanel.Submenu title="Year" icon={Icon.Calendar} shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}>
          {[
            ["chart", "A Line of Daily Counts"],
            ["grid", "GitHub's Calendar"],
          ].map(([value, title]) => (
            <Action
              key={value}
              title={title}
              icon={options.calendar === value ? Icon.CheckCircle : Icon.Circle}
              onAction={() => setOptions({ ...options, calendar: value })}
            />
          ))}
        </ActionPanel.Submenu>
        {/* The year's stars are a tile, not a chart. */}
        {year ? null : (
          <ActionPanel.Submenu title="Stars" icon={Icon.Star}>
            {STARS.map((value) => (
              <Action
                key={value}
                title={lookTitle(value)}
                icon={options.starsChart === value ? Icon.CheckCircle : Icon.Circle}
                onAction={() => setOptions({ ...options, starsChart: value })}
              />
            ))}
          </ActionPanel.Submenu>
        )}
        {repo ? (
          <ActionPanel.Submenu
            title="Sections"
            icon={Icon.AppWindowList}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          >
            {REPO_SECTIONS.map((section) => (
              <Action
                key={section}
                title={lookTitle(section)}
                icon={options.sections.includes(section) ? Icon.CheckCircle : Icon.Circle}
                onAction={() => toggle(section)}
              />
            ))}
          </ActionPanel.Submenu>
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open on GitHub" url={targetUrl(card.target)} />
        <Action.OpenInBrowser
          title="Open Glancecard Website"
          icon={Icon.Globe}
          url="https://gfazioli.github.io/glancecard/"
        />
        <Action
          title="Read Again from GitHub"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/**
 * The system's Quick Look panel on a file, as the space bar opens it in Finder: Raycast's own
 * Quick Look belongs to List and Grid items, and the preview is a Detail.
 */
function quickLook(file: string) {
  spawn("qlmanage", ["-p", file], { detached: true, stdio: "ignore" }).unref();
}

/**
 * The app that opens web links, asked of macOS: Raycast's getDefaultApplication answers for files
 * and folders only. Without an answer, the card opens in whatever opens an SVG.
 */
async function defaultBrowser(): Promise<string | undefined> {
  const script =
    'ObjC.import("AppKit"); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://github.com")).path.js';
  try {
    return (await runAppleScript(script, { language: "JavaScript", timeout: 5000 })).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** `file`, or `file` with " 2", " 3"… before its extension when it is taken: a save never overwrites. */
function freeName(file: string): string {
  const { dir, name, ext } = path.parse(file);
  let candidate = file;
  for (let n = 2; existsSync(candidate); n++) candidate = path.join(dir, `${name} ${n}${ext}`);
  return candidate;
}
