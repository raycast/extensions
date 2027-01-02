const filler =
  /^(?:yes|yep|yeah|no|nope|sure|ok(?:ay)?|done|absolutely|of course|all set|got it|will do|sounds good|sure thing|thanks|thank you|hello|hi|you're right|that makes sense|summary|update|status|changes|results|next steps|validation|here(?:'s| is) (?:the|a) (?:summary|update))$/i;

export function previewSentences(text: unknown) {
  if (typeof text !== "string") return [];
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^(#|\||<|https?:)/.test(line))
    .flatMap((line) =>
      line
        .replace(/^(?:[-*+]\s+|\d+[.)]\s+|>\s*)/, "")
        .replace(/[*`]/g, "")
        .replace(/\s+/g, " ")
        .split(/(?<=[.!?])\s+(?=[A-Z])/),
    )
    .map((sentence) => {
      const opener = /^(.*?)\s*(?:\s[—–]\s|:\s+)(.+)$/.exec(sentence);
      return opener && filler.test(opener[1].replaceAll("’", "'"))
        ? opener[2]
        : sentence;
    })
    .filter(
      (sentence) =>
        /[\p{L}\p{N}]/u.test(sentence) &&
        !filler.test(sentence.replace(/[ .!?…:]+$/, "").replaceAll("’", "'")),
    );
}

export function excerpt(text: unknown) {
  return trimPreview(previewSentences(text)[0] || "", 170);
}

export function trimPreview(text: string, limit: number) {
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

export function responseText(text: unknown) {
  if (typeof text !== "string") return;
  return (
    trimPreview(
      text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim(),
      3000,
    ) || undefined
  );
}
