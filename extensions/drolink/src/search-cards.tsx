// Drolink for Raycast: the cards you can open (GET /api/v1/cards with your personal key),
// searched here on your Mac, so what you type never leaves it. Enter copies a card's team link;
// ⌘⇧C fetches that one card's code and copies it, hidden from clipboard history; ⌘O opens the
// card in Drolink; ⌘L opens its main link.
import {
  Action,
  ActionPanel,
  Clipboard,
  getPreferenceValues,
  Icon,
  List,
  showHUD,
  showToast,
  Toast,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { useFetch } from "@raycast/utils";

type Card = {
  id: string;
  title: string;
  aliases: string[];
  space: string;
  team_link: string | null;
  open: string;
  url: string | null;
  note: string;
  codes: number;
  verified_at: string | null;
  updated_at: string;
};
type Code = { label: string; text: string; hidden: boolean; network: string | null };

function checked(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "Checked today" : days === 1 ? "Checked yesterday" : `Checked ${days} days ago`;
}

export default function SearchCards() {
  const { apiKey, baseUrl } = getPreferenceValues<Preferences>();
  const base = (baseUrl?.trim() || "https://drolink.com").replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${apiKey.trim()}` };
  const { data, isLoading, error, revalidate } = useFetch<{ cards: Card[] }>(`${base}/api/v1/cards`, {
    headers,
    keepPreviousData: true,
    parseResponse: async (res) => {
      const body = (await res.json().catch(() => ({}))) as { cards?: Card[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Drolink didn't answer.");
      return { cards: body.cards ?? [] };
    },
  });

  async function copyCode(card: Card) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Getting the code…" });
    try {
      const res = await fetch(`${base}/api/v1/codes?card=${encodeURIComponent(card.id)}`, { headers });
      const body = (await res.json().catch(() => ({}))) as { codes?: Code[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Drolink didn't answer.");
      const code = body.codes?.find((c) => c.hidden) ?? body.codes?.[0];
      if (!code) throw new Error("This card has no code.");
      await Clipboard.copy(code.text, { concealed: true });
      await toast.hide();
      await showHUD(`Copied ${code.label || "the code"}`);
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = e instanceof Error ? e.message : "Couldn't copy the code.";
    }
  }

  if (error && !data)
    return (
      <List>
        <List.EmptyView
          icon={Icon.Key}
          title="Couldn't load your cards"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a card…">
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No cards match"
        description="Try another word, or one of its other names."
      />
      {(data?.cards ?? []).map((card) => (
        <List.Item
          key={card.id}
          title={card.title}
          subtitle={card.space}
          keywords={[...card.aliases, card.space]}
          accessories={[
            ...(card.codes > 0 ? [{ icon: Icon.Key, tooltip: "Has a code" }] : []),
            { text: checked(card.verified_at) },
          ]}
          actions={
            <ActionPanel>
              {card.team_link && <Action.CopyToClipboard title="Copy Team Link" content={`${base}${card.team_link}`} />}
              {card.codes > 0 && (
                <Action
                  title="Copy Code"
                  icon={Icon.Key}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={() => void copyCode(card)}
                />
              )}
              <Action.OpenInBrowser
                title="Open in Drolink"
                url={`${base}${card.open}`}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              {card.url && (
                <Action.OpenInBrowser
                  title="Open Main Link"
                  url={card.url}
                  shortcut={{ modifiers: ["cmd"], key: "l" }}
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
