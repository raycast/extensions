import { updateCommandMetadata } from "@raycast/api";
import { useEffect } from "react";
import { RemindersView } from "./components/RemindersView";
import { dayDiff, isDueByToday, shownDate } from "./lib/dates";
import { cachedSnapshot } from "./lib/store";
import { withRemctl } from "./components/SetupScreen";

function Command() {
  // Keep the root-search subtitle honest: "4 today · 1 overdue".
  useEffect(() => {
    const snapshot = cachedSnapshot();
    if (!snapshot) return;
    const items = snapshot.items.filter((item) => !item.completed && isDueByToday(item));
    const overdue = items.filter((item) => dayDiff(shownDate(item)!) < 0).length;
    const parts = [`${items.length - overdue} today`, overdue ? `${overdue} overdue` : undefined].filter(Boolean);
    updateCommandMetadata({ subtitle: parts.join(" · ") }).catch(() => undefined);
  });
  return <RemindersView initialView="today" isRoot />;
}

export default withRemctl(Command);
