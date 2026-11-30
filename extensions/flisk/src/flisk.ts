import { getPreferenceValues, getSelectedText, Clipboard } from "@raycast/api";

const INFERENCE = "https://inference.flisk.si/v1/chat/completions";
export const CHAT = "https://chat.flisk.si/";

export const LANGUAGES = [
  "English",
  "Ukrainian",
  "Slovenian",
  "German",
  "French",
  "Spanish",
  "Italian",
  "Polish",
  "Portuguese",
  "Russian",
  "Japanese",
  "Chinese",
  "Korean",
  "Turkish",
  "Arabic",
  "Dutch",
  "Czech",
];

export async function translateText(text: string, to: string, from = "auto-detect"): Promise<string> {
  const { apiKey } = getPreferenceValues<{ apiKey: string }>();
  const res = await fetch(INFERENCE, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}`, "user-agent": "flisk-raycast" },
    body: JSON.stringify({
      model: "flisk-wolf-chat",
      temperature: 0,
      max_tokens: 1024,
      messages: [
        {
          role: "system",
          content: `You are a translator. Translate the user's text from ${from} to ${to}. Reply with the translation only: no quotes, no notes, no explanation. Keep line breaks and formatting.`,
        },
        { role: "user", content: text },
      ],
    }),
  });
  const body = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: string } }[];
    error?: { message?: string };
  } | null;
  if (!res.ok) {
    if (res.status === 401) throw new Error("Invalid API key. Create a free one at inference.flisk.si");
    if (res.status === 429) throw new Error("Rate limit reached. Try again in a minute.");
    throw new Error(body?.error?.message || `Flisk Inference answered ${res.status}`);
  }
  const out = body?.choices?.[0]?.message?.content?.trim();
  if (!out) throw new Error("The model returned nothing. Try again.");
  return out;
}

/** Selected text if there is any, else the clipboard text, else "". */
export async function selectionOrClipboard(): Promise<string> {
  try {
    const s = await getSelectedText();
    if (s.trim()) return s;
  } catch {
    // nothing selected, or the frontmost app does not expose a selection
  }
  return (await Clipboard.readText())?.trim() ?? "";
}

export const chatUrl = (q: string) => `${CHAT}?q=${encodeURIComponent(q.slice(0, 2000))}`;
