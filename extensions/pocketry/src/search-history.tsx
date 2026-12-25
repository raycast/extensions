import EntryList from "./entry-list";

export default function Command() {
  return (
    <EntryList
      placeholder="Search your clipboard history…"
      argsFor={(search) => (search ? ["search", ...search.split(/\s+/), "-n", "20"] : ["recent", "20"])}
    />
  );
}
