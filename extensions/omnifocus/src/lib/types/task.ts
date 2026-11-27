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
