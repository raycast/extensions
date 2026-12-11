export function withEmoji(item: { emojiCharacter: null | string; name: string }) {
  return item.emojiCharacter ? `${item.emojiCharacter} ${item.name}` : item.name;
}
