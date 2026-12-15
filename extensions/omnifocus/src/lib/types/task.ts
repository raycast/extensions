export type OmniFocusTask = {
  id: string;
  name: string;
  completed: boolean;
  flagged: boolean;
  note?: string;
  deferDate?: string;
  plannedDate?: string;
  dueDate?: string;
  dropped: boolean;
  tags: string[];
  /** The project's name with its folders, e.g. "Work › Single Action". */
  projectName?: string;
};

export type CreateOmniFocusTaskOptions = {
  name: string;
  flagged?: boolean;
  note?: string;
  deferDate?: Date | null;
  plannedDate?: Date | null;
  dueDate?: Date | null;
  projectId?: string;
  tags: string[];
};
