import EntryList from "./entry-list";

export default function Command() {
  return <EntryList placeholder="Filter recent copies…" argsFor={() => ["recent", "50"]} searches={false} />;
}
