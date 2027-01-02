export interface WPUser {
  ID: number;
  display_name: string;
  user_email?: string;
  photo?: string;
}

export interface BoardBackground {
  id?: string;
  is_image?: boolean;
  image_url?: string | null;
  color?: string;
}

export interface Board {
  id: number;
  title: string;
  slug?: string;
  description?: string | null;
  type: "to-do" | "roadmap" | string;
  currency?: string;
  background?: BoardBackground | string;
  folder_id?: number | null;
  created_by?: number;
  archived_at?: string | null;
  isUserOnlyViewer?: boolean;
  stages?: Stage[];
  labels?: Label[];
  users?: WPUser[];
  created_at?: string;
  updated_at?: string;
}

export interface Stage {
  id: number;
  board_id: number | string;
  title: string;
  slug?: string | null;
  type?: string;
  position?: string | number;
  color?: string | null;
  bg_color?: string | null;
  settings?: {
    default_task_status?: "open" | "closed";
    default_task_assignees?: number[];
  };
  archived_at?: string | null;
}

export interface Label {
  id: number;
  board_id?: number;
  title: string;
  slug?: string;
  bg_color?: string;
  color?: string;
  settings?: {
    color_preset?: string;
  } | null;
}

export type TaskPriority = "urgent" | "high" | "medium" | "low" | "" | string;

export interface Task {
  id: number;
  parent_id?: number | null;
  board_id: number | string;
  stage_id?: number | string | null;
  title: string;
  slug?: string;
  description?: string | null;
  type?: string;
  status: "open" | "closed" | string;
  priority?: TaskPriority;
  position?: string | number;
  due_at?: string | null;
  started_at?: string | null;
  remind_at?: string | null;
  reminder_type?: string | null;
  archived_at?: string | null;
  meta?: {
    subtask_group_id?: string | number;
    is_template?: string;
    [key: string]: unknown;
  };
  isOverdue?: boolean;
  isUpcoming?: boolean;
  is_watching?: boolean;
  notifications?: number;
  assignees?: WPUser[];
  labels?: Label[];
  watchers?: WPUser[];
  stage?: Stage;
  board?: Board;
  subtasks_count?: number;
  comments_count?: number;
  created_by?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Comment {
  id: number;
  board_id: number;
  task_id: number;
  parent_id?: number | null;
  type: "comment" | "reply" | string;
  privacy?: "public" | "private" | string;
  description: string;
  settings?: {
    raw_description?: string;
    mentioned_id?: number[];
  };
  user?: WPUser;
  replies?: Comment[];
  created_at?: string;
  updated_at?: string;
}

export interface Activity {
  id: number;
  object_id: number;
  object_type: string;
  action: string;
  column?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  description?: string | null;
  action_key?: string;
  column_key?: string;
  user?: WPUser;
  task?: Pick<Task, "id" | "board_id" | "title">;
  created_at?: string;
}

export interface CustomField {
  id: number;
  board_id: number;
  title: string;
  slug: string;
  type: string;
  settings?: Record<string, unknown>;
}

export interface CustomFieldValue {
  id: number;
  foreign_id: number;
  object_id: number;
  settings?: {
    value?: unknown;
  };
}

export interface SubtaskGroup {
  id: number;
  task_id: number;
  value: string;
  subtasks: Task[];
}

export interface Paginated<T> {
  current_page: number;
  data: T[];
  per_page: number;
  total: number;
  last_page: number;
}
