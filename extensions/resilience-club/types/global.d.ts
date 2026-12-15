type HabitActivityStatus = "completed" | "missed" | "paused" | "unscheduled";

type TodayFilter = "all" | "habits" | "tasks";

interface HabitHistoryDay {
  completed: boolean;
  status: HabitActivityStatus;
}

interface ItemStep {
  completed: boolean;
  id: number;
  name: string;
  order: number;
}

interface Habit {
  emojiCharacter: null | string;
  history: Record<string, HabitHistoryDay>;
  id: number;
  name: string;
  notes: string;
  notesActive: boolean;
  order: number;
  steps: ItemStep[];
  stepsActive: boolean;
  time: string;
  timeActive: boolean;
}

interface HabitCreation {
  days: number[];
  name: string;
}

interface HabitFormValues {
  days: string[];
  name: string;
}

interface Task {
  completedAt: null | string;
  deadline: string;
  deadlineActive: boolean;
  deadlineTime: string;
  id: number;
  name: string;
  notes: string;
  notesActive: boolean;
  steps: ItemStep[];
  stepsActive: boolean;
  taskListId: number;
  userId: null | number;
}

interface TaskUpdate {
  completedAt?: null | string;
  deadline?: string;
  deadlineActive?: boolean;
  deadlineTime?: string;
  name?: string;
  notes?: string;
  notesActive?: boolean;
  taskListId?: number;
}

interface TaskCreation {
  deadline?: string;
  deadlineTime?: string;
  name: string;
  notes?: string;
  taskListId: number;
}

interface TasksQuery {
  deadlineScope?: "overdue" | "today";
  includeShared?: boolean;
}

interface TaskList {
  emojiCharacter: null | string;
  id: number;
  isDefault: boolean;
  name: string;
  order: number;
  slug: string;
}

interface TasksPage {
  items: Task[];
}

interface User {
  id: number;
  restModeStartedAt: null | string;
  timeZone: string;
}

interface TodayData {
  dayKey: string;
  habits: Habit[];
  isResting: boolean;
  taskLists: TaskList[];
  tasks: Task[];
  userId: number;
}

interface TaskFormValues {
  deadline: Date | null;
  name: string;
  notes: string;
  taskListId: string;
}
