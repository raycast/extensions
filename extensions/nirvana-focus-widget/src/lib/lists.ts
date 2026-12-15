import { Color, Icon } from "@raycast/api";
import type { View } from "./model";

export const sections: { title: string; views: View[] }[] = [
  { title: "Lists", views: ["inbox", "focus", "next", "waiting", "scheduled", "later", "someday"] },
  { title: "Organize", views: ["projects", "reference", "all", "search"] },
  { title: "Review", views: ["deadlines", "overdue", "completed", "trash"] },
];

export const listIcons: Record<View, { source: Icon; tintColor: Color }> = {
  inbox: { source: Icon.Tray, tintColor: Color.Blue },
  focus: { source: Icon.Star, tintColor: Color.Yellow },
  next: { source: Icon.ArrowRightCircle, tintColor: Color.Green },
  waiting: { source: Icon.Hourglass, tintColor: Color.Orange },
  scheduled: { source: Icon.Calendar, tintColor: Color.Red },
  later: { source: Icon.Clock, tintColor: Color.Purple },
  someday: { source: Icon.Cloud, tintColor: Color.SecondaryText },
  projects: { source: Icon.Folder, tintColor: Color.Blue },
  reference: { source: Icon.Book, tintColor: Color.Purple },
  all: { source: Icon.Layers, tintColor: Color.PrimaryText },
  search: { source: Icon.MagnifyingGlass, tintColor: Color.PrimaryText },
  deadlines: { source: Icon.Flag, tintColor: Color.Orange },
  overdue: { source: Icon.ExclamationMark, tintColor: Color.Red },
  completed: { source: Icon.CheckCircle, tintColor: Color.Green },
  trash: { source: Icon.Trash, tintColor: Color.SecondaryText },
};
