export function draftLink(title: string, notes: string) {
  return (
    "mocha://new-task?title=" +
    encodeURIComponent(title.trim()) +
    (notes.trim() ? "&notes=" + encodeURIComponent(notes.trim()) : "")
  );
}
