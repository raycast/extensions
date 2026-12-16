export type PolishMode = "clean" | "agent_prompt" | "bullets";

export async function polishTranscriptWithGemini(options: {
  apiKey: string;
  sourceText: string;
  mode: PolishMode;
  customVocabulary?: string;
}): Promise<string> {
  const trimmedKey = options.apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Missing Gemini API Key in Raycast Preferences.");
  }

  const vocab = (options.customVocabulary ?? "").trim();
  const vocabNote = vocab
    ? `Preserve technical terms accurately (${vocab}).`
    : "";

  let instruction: string;
  switch (options.mode) {
    case "agent_prompt":
      instruction = `Rewrite and clean this voice-dictated developer transcript into a crisp, unambiguous prompt for an AI coding agent. Remove all filler words, stutters, and false starts, resolve spoken self-corrections, and organize multi-part instructions cleanly while preserving the speaker's exact technical intent and identifiers. ${vocabNote} Output ONLY the cleaned prompt text without surrounding quotes or commentary.`;
      break;
    case "bullets":
      instruction = `Clean this voice-dictated transcript by removing filler words and false starts, and format the key points into a concise, clean bulleted list. ${vocabNote} Output ONLY the bulleted list without preamble.`;
      break;
    case "clean":
    default:
      instruction = `Clean this voice-dictated transcript by removing conversational filler words (um, uh, like, you know), stutters, and false starts. Resolve any mid-sentence self-corrections naturally and apply clean punctuation and capitalization while keeping the speaker's natural wording. ${vocabNote} Output ONLY the cleaned text without quotes or commentary.`;
      break;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(trimmedKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `${instruction}\n\nTranscript:\n${options.sourceText}`,
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Gemini API error (${response.status}): ${errText.slice(0, 220)}`,
    );
  }

  const json = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const resultText =
    json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  if (!resultText) {
    throw new Error("Gemini returned an empty response.");
  }

  return resultText;
}
