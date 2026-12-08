export type DirectoryBrowserProps = {
  path: string;
  /** Reloads the parent list one level up when the folder disappears. */
  onMissing: () => void;
};
